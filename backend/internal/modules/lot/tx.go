package lot

import (
	"context"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
)

func ComputeStockStatus(qty, reserved, sold float64) string {
	if sold >= qty {
		return "terjual"
	}
	free := qty - reserved - sold
	if free <= 0 {
		return "teralokasi_penuh"
	}
	if reserved > 0 || sold > 0 {
		return "teralokasi_sebagian"
	}
	return "tersedia"
}

func MaskPhone(wa *string, isDemo, approved bool) *string {
	if wa == nil || *wa == "" {
		return nil
	}
	if approved || isDemo {
		return wa
	}
	s := *wa
	if len(s) <= 6 {
		masked := "628***"
		return &masked
	}
	masked := s[:5] + "****" + s[len(s)-2:]
	return &masked
}

type lotStockAlloc struct {
	StockID    string
	QtyKg      float64
	TotalKg    float64
	ReservedKg float64
	SoldKg     float64
}

func loadAndLockLotStockAllocs(ctx context.Context, tx pgx.Tx, lotID string) ([]lotStockAlloc, error) {
	rows, err := tx.Query(ctx, `
		SELECT stock_id::text, SUM(qty_kg)::double precision
		FROM lot_contributions
		WHERE lot_id = $1
		GROUP BY stock_id
		ORDER BY stock_id ASC
	`, lotID)
	if err != nil {
		return nil, err
	}
	var allocs []lotStockAlloc
	for rows.Next() {
		var a lotStockAlloc
		if err := rows.Scan(&a.StockID, &a.QtyKg); err != nil {
			rows.Close()
			return nil, err
		}
		allocs = append(allocs, a)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	// Kunci seluruh stok kontributor dalam urutan deterministik sebelum mengunci row lots.
	for i := range allocs {
		if err := tx.QueryRow(ctx, `
			SELECT qty_kg, reserved_kg, sold_kg
			FROM stocks WHERE id = $1 FOR UPDATE
		`, allocs[i].StockID).Scan(&allocs[i].TotalKg, &allocs[i].ReservedKg, &allocs[i].SoldKg); err != nil {
			return nil, fmt.Errorf("gagal mengunci stok kontributor lot: %w", err)
		}
	}
	return allocs, nil
}

// ReleaseLotStocksTx melepaskan reserved_kg seluruh penyumbang lot saat sewa selesai tanpa penjualan lot aktif.
func ReleaseLotStocksTx(ctx context.Context, tx pgx.Tx, lotID string) (string, error) {
	allocs, err := loadAndLockLotStockAllocs(ctx, tx, lotID)
	if err != nil {
		return "", err
	}

	var commID, lotStatus string
	if err := tx.QueryRow(ctx, `
		SELECT commodity_id::text, status FROM lots WHERE id = $1 FOR UPDATE
	`, lotID).Scan(&commID, &lotStatus); err != nil {
		return "", err
	}

	var hasActiveSale bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM sale_offers WHERE lot_id = $1 AND status IN ('diajukan', 'diterima'))
	`, lotID).Scan(&hasActiveSale); err != nil {
		return "", err
	}

	if lotStatus == "selesai" || hasActiveSale {
		return commID, nil
	}

	for _, a := range allocs {
		nextRes := math.Max(0, a.ReservedKg-a.QtyKg)
		if _, err := tx.Exec(ctx, `
			UPDATE stocks SET reserved_kg = $2, status = $3 WHERE id = $1
		`, a.StockID, nextRes, ComputeStockStatus(a.TotalKg, nextRes, a.SoldKg)); err != nil {
			return "", err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE lots SET status = 'selesai' WHERE id = $1`, lotID); err != nil {
		return "", err
	}
	return commID, nil
}

// AllocateProRata membagi targetTotal secara proporsional sesuai porsi masing-masing kontributor tanpa drift pembulatan.
func AllocateProRata(contribs []float64, targetTotal float64) []float64 {
	out := make([]float64, len(contribs))
	if len(contribs) == 0 || targetTotal <= 0 {
		return out
	}
	var sum float64
	for _, c := range contribs {
		if c > 0 {
			sum += c
		}
	}
	if sum <= 0 {
		return out
	}
	if targetTotal >= sum-1e-6 {
		for i, c := range contribs {
			out[i] = math.Max(0, c)
		}
		return out
	}

	remaining := math.Round(targetTotal*100) / 100
	for i := 0; i < len(contribs); i++ {
		if i == len(contribs)-1 {
			out[i] = math.Min(contribs[i], math.Max(0, math.Round(remaining*100)/100))
			break
		}
		share := math.Round((targetTotal*(contribs[i]/sum))*100) / 100
		if share > contribs[i] {
			share = contribs[i]
		}
		if share > remaining {
			share = remaining
		}
		out[i] = share
		remaining = math.Max(0, math.Round((remaining-share)*100)/100)
	}
	return out
}

// FinalizeLotStocksTx memindahkan reserved_kg ke sold_kg sesuai volume penawaran terjual (penuh atau parsial pro-rata).
func FinalizeLotStocksTx(ctx context.Context, tx pgx.Tx, lotID string, soldQtyKg float64) error {
	cRows, err := tx.Query(ctx, `
		SELECT id::text, stock_id::text, qty_kg::double precision
		FROM lot_contributions
		WHERE lot_id = $1
		ORDER BY created_at ASC, id ASC
	`, lotID)
	if err != nil {
		return err
	}
	type contribRow struct {
		ID      string
		StockID string
		QtyKg   float64
	}
	var rows []contribRow
	var weights []float64
	seenStock := map[string]struct{}{}
	var stockOrder []string
	for cRows.Next() {
		var r contribRow
		if err := cRows.Scan(&r.ID, &r.StockID, &r.QtyKg); err != nil {
			cRows.Close()
			return err
		}
		rows = append(rows, r)
		weights = append(weights, r.QtyKg)
		if _, ok := seenStock[r.StockID]; !ok {
			seenStock[r.StockID] = struct{}{}
			stockOrder = append(stockOrder, r.StockID)
		}
	}
	if err := cRows.Err(); err != nil {
		cRows.Close()
		return err
	}
	cRows.Close()

	// Kunci seluruh stok kontributor dalam urutan deterministik sebelum mengunci row lots.
	stocksMap := make(map[string]*lotStockAlloc, len(stockOrder))
	for _, sid := range stockOrder {
		st := &lotStockAlloc{StockID: sid}
		if err := tx.QueryRow(ctx, `
			SELECT qty_kg, reserved_kg, sold_kg
			FROM stocks WHERE id = $1 FOR UPDATE
		`, sid).Scan(&st.TotalKg, &st.ReservedKg, &st.SoldKg); err != nil {
			return fmt.Errorf("gagal mengunci stok kontributor lot: %w", err)
		}
		stocksMap[sid] = st
	}

	var targetKg, terkumpulKg float64
	var lotStatus string
	if err := tx.QueryRow(ctx, `SELECT target_kg, terkumpul_kg, status FROM lots WHERE id = $1 FOR UPDATE`, lotID).Scan(&targetKg, &terkumpulKg, &lotStatus); err != nil {
		return err
	}
	if lotStatus == "selesai" {
		return nil
	}

	isFullSettlement := soldQtyKg <= 0 || soldQtyKg >= terkumpulKg-1e-6
	var rowDeltas []float64
	if isFullSettlement {
		rowDeltas = weights
	} else {
		rowDeltas = AllocateProRata(weights, soldQtyKg)
	}

	stockSoldDelta := make(map[string]float64, len(stockOrder))
	for i, r := range rows {
		delta := rowDeltas[i]
		if delta <= 0 {
			continue
		}
		stockSoldDelta[r.StockID] += delta
		if !isFullSettlement {
			rem := math.Round((r.QtyKg-delta)*100) / 100
			if rem <= 1e-4 {
				if _, err := tx.Exec(ctx, `DELETE FROM lot_contributions WHERE id = $1`, r.ID); err != nil {
					return err
				}
			} else {
				if _, err := tx.Exec(ctx, `UPDATE lot_contributions SET qty_kg = $2 WHERE id = $1`, r.ID, rem); err != nil {
					return err
				}
			}
		}
	}

	for _, sid := range stockOrder {
		delta := stockSoldDelta[sid]
		if delta <= 0 {
			continue
		}
		a := stocksMap[sid]
		nextRes := math.Max(0, a.ReservedKg-delta)
		nextSold := math.Min(a.TotalKg, a.SoldKg+delta)
		if _, err := tx.Exec(ctx, `
			UPDATE stocks SET reserved_kg = $2, sold_kg = $3, status = $4 WHERE id = $1
		`, sid, nextRes, nextSold, ComputeStockStatus(a.TotalKg, nextRes, nextSold)); err != nil {
			return err
		}
	}

	if isFullSettlement {
		_, err = tx.Exec(ctx, `UPDATE lots SET status = 'selesai' WHERE id = $1`, lotID)
		return err
	}

	nextTerkumpul := math.Max(0, math.Round((terkumpulKg-soldQtyKg)*100)/100)
	if _, err := tx.Exec(ctx, `UPDATE lots SET terkumpul_kg = $2 WHERE id = $1`, lotID, nextTerkumpul); err != nil {
		return err
	}
	_, err = RevertLotStatusTx(ctx, tx, lotID)
	return err
}

// RevertLotStatusTx mengembalikan status lot secara akurat sesuai sewa aktif dan target volume terkumpul.
func RevertLotStatusTx(ctx context.Context, tx pgx.Tx, lotID string) (string, error) {
	var targetKg, terkumpulKg float64
	if err := tx.QueryRow(ctx, `
		SELECT target_kg, terkumpul_kg FROM lots WHERE id = $1 FOR UPDATE
	`, lotID).Scan(&targetKg, &terkumpulKg); err != nil {
		return "", err
	}

	var storedActive bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM rental_requests WHERE lot_id = $1 AND status = 'diterima')
	`, lotID).Scan(&storedActive); err != nil {
		return "", err
	}

	nextStatus := "mengumpulkan"
	if storedActive {
		nextStatus = "disimpan"
	} else if terkumpulKg >= targetKg {
		nextStatus = "siap_ajukan"
	}

	if _, err := tx.Exec(ctx, `UPDATE lots SET status = $2 WHERE id = $1`, lotID, nextStatus); err != nil {
		return "", err
	}
	return nextStatus, nil
}
