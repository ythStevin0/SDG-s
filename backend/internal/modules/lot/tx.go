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

// FinalizeLotStocksTx memindahkan reserved_kg ke sold_kg untuk seluruh kontributor lot saat penjualan lot selesai.
func FinalizeLotStocksTx(ctx context.Context, tx pgx.Tx, lotID string) error {
	allocs, err := loadAndLockLotStockAllocs(ctx, tx, lotID)
	if err != nil {
		return err
	}

	var lotStatus string
	if err := tx.QueryRow(ctx, `SELECT status FROM lots WHERE id = $1 FOR UPDATE`, lotID).Scan(&lotStatus); err != nil {
		return err
	}
	if lotStatus == "selesai" {
		return nil
	}

	for _, a := range allocs {
		nextRes := math.Max(0, a.ReservedKg-a.QtyKg)
		nextSold := math.Min(a.TotalKg, a.SoldKg+a.QtyKg)
		if _, err := tx.Exec(ctx, `
			UPDATE stocks SET reserved_kg = $2, sold_kg = $3, status = $4 WHERE id = $1
		`, a.StockID, nextRes, nextSold, ComputeStockStatus(a.TotalKg, nextRes, nextSold)); err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE lots SET status = 'selesai' WHERE id = $1`, lotID)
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
