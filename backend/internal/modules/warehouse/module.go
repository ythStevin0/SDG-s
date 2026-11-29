package warehouse

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"simpanjual/backend/internal/modules/catalog"
	"simpanjual/backend/internal/modules/engine"
	"simpanjual/backend/internal/modules/lot"
	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/httpx"
	"simpanjual/backend/internal/platform/middleware"
)

type Module struct {
	pool    *pgxpool.Pool
	catalog *catalog.Module
	cfg     config.Config
}

func NewModule(pool *pgxpool.Pool, cat *catalog.Module, cfg config.Config) *Module {
	return &Module{pool: pool, catalog: cat, cfg: cfg}
}

func (m *Module) RegisterRoutes(mux *http.ServeMux) {
	requireAuth := middleware.RequireAuth(m.cfg.JWTSecret)
	requireGudang := middleware.RequireAuth(m.cfg.JWTSecret, "gudang", "admin")
	requirePetani := middleware.RequireAuth(m.cfg.JWTSecret, "petani", "admin")

	mux.HandleFunc("GET /api/v1/warehouses", m.handleListWarehouses)
	mux.HandleFunc("POST /api/v1/warehouses", requireGudang(middleware.Idempotent(m.pool, m.handleCreateWarehouse)))
	mux.HandleFunc("PUT /api/v1/warehouses/{id}", requireGudang(m.handleUpdateWarehouse))

	mux.HandleFunc("GET /api/v1/rentals", requireAuth(m.handleListRentals))
	mux.HandleFunc("POST /api/v1/rentals", requirePetani(middleware.Idempotent(m.pool, m.handleSubmitRental)))
	mux.HandleFunc("POST /api/v1/rentals/{id}/respond", requireAuth(m.handleRespondRental))
}

type ScoredWarehouseDTO struct {
	ID                string                      `json:"id"`
	OwnerID           string                      `json:"ownerId"`
	Nama              string                      `json:"nama"`
	Kabupaten         string                      `json:"kabupaten"`
	Lat               float64                     `json:"lat"`
	Lng               float64                     `json:"lng"`
	KapasitasKg       float64                     `json:"kapasitasKg"`
	TersediaKg        float64                     `json:"tersediaKg"`
	TarifPerKgHari    float64                     `json:"tarifPerKgHari"`
	MinVolumeKg       float64                     `json:"minVolumeKg"`
	MinHari           int                         `json:"minHari"`
	IsSrg             bool                        `json:"isSrg"`
	KomoditasDiterima []string                    `json:"komoditasDiterima"`
	Checklist         engine.WarehouseChecklist   `json:"checklist"`
	KontakWa          *string                     `json:"kontakWa,omitempty"`
	IsDemo            bool                        `json:"isDemo"`
	Score             engine.WarehouseScoreResult `json:"score"`
	EstimasiSewa30Hr  int                         `json:"estimasiSewa30Hr"`
}

type RentalRequestDTO struct {
	ID            string    `json:"id"`
	RequesterID   string    `json:"requesterId"`
	RequesterNama string    `json:"requesterNama"`
	StockID       *string   `json:"stockId"`
	LotID         *string   `json:"lotId"`
	WarehouseID   string    `json:"warehouseId"`
	WarehouseNama string    `json:"warehouseNama"`
	Kabupaten     string    `json:"kabupaten"`
	KontakWa      *string   `json:"kontakWa,omitempty"`
	QtyKg         float64   `json:"qtyKg"`
	Hari          int       `json:"hari"`
	EstimasiBiaya int       `json:"estimasiBiaya"`
	Status        string    `json:"status"`
	AlasanTolak   *string   `json:"alasanTolak"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

func supportsCommodityCode(accepted []string, target string) bool {
	for _, c := range accepted {
		if strings.EqualFold(strings.TrimSpace(c), strings.TrimSpace(target)) {
			return true
		}
	}
	return false
}

func (m *Module) handleListWarehouses(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	commodityKode := strings.TrimSpace(q.Get("commodity"))
	if commodityKode == "" {
		commodityKode = "jagung"
	}
	farmerKab := strings.TrimSpace(q.Get("kabupaten"))
	if farmerKab == "" {
		if u, ok := middleware.UserFromContext(r.Context()); ok && u.Kabupaten != "" {
			farmerKab = u.Kabupaten
		} else {
			farmerKab = "Banyumas"
		}
	}
	qtyNeeded := 5000.0
	if v, err := strconv.ParseFloat(q.Get("qtyKg"), 64); err == nil && v > 0 {
		qtyNeeded = v
	}
	onlySrg := strings.EqualFold(q.Get("onlySrg"), "true")
	ownerOnly := strings.EqualFold(q.Get("mine"), "true")

	// Ambil parameter komoditas untuk skor kelayakan gudang anti-NaN
	commodities, _ := m.catalog.ListCommodities(r.Context())
	params := engine.CommodityParams{
		KadarAirMaksPct: 15,
		TarifSewaMurah:  1,
		TarifSewaMahal:  8,
		FasilitasWajib:  []string{"ventilasi", "lantai_palet_kering", "kontrol_hama"},
	}
	for _, c := range commodities {
		if c.Kode == commodityKode {
			params = c.Params
			break
		}
	}

	var args []any
	where := "WHERE 1=1"
	if onlySrg {
		where += " AND is_srg = TRUE"
	}
	if ownerOnly {
		if u, ok := middleware.UserFromContext(r.Context()); ok {
			args = append(args, u.UserID)
			where += fmt.Sprintf(" AND owner_id = $%d", len(args))
		}
	}

	rows, err := m.pool.Query(r.Context(), `
		SELECT id::text, owner_id::text, nama, kabupaten, lat, lng,
		       kapasitas_kg, tersedia_kg, tarif_per_kg_hari, min_volume_kg, min_hari,
		       is_srg, komoditas_diterima, checklist, kontak_wa, is_demo
		FROM warehouses
	`+where+` ORDER BY is_srg DESC, tersedia_kg DESC`, args...)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar gudang")
		return
	}
	defer rows.Close()

	out := []ScoredWarehouseDTO{}
	for rows.Next() {
		var item ScoredWarehouseDTO
		var rawChecklist []byte
		var rawKontak *string
		if err := rows.Scan(
			&item.ID, &item.OwnerID, &item.Nama, &item.Kabupaten, &item.Lat, &item.Lng,
			&item.KapasitasKg, &item.TersediaKg, &item.TarifPerKgHari, &item.MinVolumeKg, &item.MinHari,
			&item.IsSrg, &item.KomoditasDiterima, &rawChecklist, &rawKontak, &item.IsDemo,
		); err != nil {
			httpx.Error(w, r, http.StatusInternalServerError, "SCAN_ERROR", "Gagal membaca gudang")
			return
		}
		_ = json.Unmarshal(rawChecklist, &item.Checklist)
		item.KontakWa = lot.MaskPhone(rawKontak, item.IsDemo, false)

		ent := engine.WarehouseEntity{
			ID:                item.ID,
			Nama:              item.Nama,
			Kabupaten:         item.Kabupaten,
			Lat:               item.Lat,
			Lng:               item.Lng,
			KapasitasKg:       item.KapasitasKg,
			TersediaKg:        item.TersediaKg,
			TarifPerKgHari:    item.TarifPerKgHari,
			MinVolumeKg:       item.MinVolumeKg,
			MinHari:           item.MinHari,
			IsSrg:             item.IsSrg,
			KomoditasDiterima: item.KomoditasDiterima,
			Checklist:         item.Checklist,
		}
		item.Score = engine.ScoreWarehouse(ent, commodityKode, params, qtyNeeded, farmerKab, nil, nil)
		item.EstimasiSewa30Hr = int(math.Round(qtyNeeded * item.TarifPerKgHari * 30.0))
		out = append(out, item)
	}

	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Score.IsEligible != out[j].Score.IsEligible {
			return out[i].Score.IsEligible
		}
		return out[i].Score.TotalScore > out[j].Score.TotalScore
	})

	httpx.JSON(w, http.StatusOK, map[string]any{"warehouses": out})
}

func (m *Module) handleCreateWarehouse(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Nama              string                    `json:"nama"`
		Kabupaten         string                    `json:"kabupaten"`
		Lat               *float64                  `json:"lat"`
		Lng               *float64                  `json:"lng"`
		KapasitasKg       float64                   `json:"kapasitasKg"`
		TersediaKg        float64                   `json:"tersediaKg"`
		TarifPerKgHari    float64                   `json:"tarifPerKgHari"`
		MinVolumeKg       float64                   `json:"minVolumeKg"`
		MinHari           int                       `json:"minHari"`
		IsSrg             bool                      `json:"isSrg"`
		KomoditasDiterima []string                  `json:"komoditasDiterima"`
		Checklist         engine.WarehouseChecklist `json:"checklist"`
		KontakWa          *string                   `json:"kontakWa"`
	}
	if err := httpx.DecodeJSON(w, r, m.cfg.MaxBodyBytes, &body); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}
	if strings.TrimSpace(body.Nama) == "" || body.KapasitasKg <= 0 {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Nama gudang dan kapasitas > 0 wajib diisi")
		return
	}
	if body.TersediaKg < 0 || body.TersediaKg > body.KapasitasKg {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Kapasitas tersedia harus di antara 0 dan kapasitas total gudang")
		return
	}
	if body.TarifPerKgHari < 0 || body.MinVolumeKg < 0 || body.MinHari < 0 {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Tarif, volume minimum, dan durasi minimum tidak boleh negatif")
		return
	}
	kab := strings.TrimSpace(body.Kabupaten)
	if kab == "" {
		kab = u.Kabupaten
	}
	lat, lng := engine.ResolveCoordinates(kab, body.Lat, body.Lng)
	if len(body.KomoditasDiterima) == 0 {
		body.KomoditasDiterima = []string{"jagung", "gabah"}
	}
	if body.MinHari <= 0 {
		body.MinHari = 14
	}
	checkBytes, _ := json.Marshal(body.Checklist)

	var whID string
	err := m.pool.QueryRow(r.Context(), `
		INSERT INTO warehouses (owner_id, nama, kabupaten, lat, lng, kapasitas_kg, tersedia_kg, tarif_per_kg_hari, min_volume_kg, min_hari, is_srg, komoditas_diterima, checklist, kontak_wa, is_demo)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, FALSE)
		RETURNING id::text
	`, u.UserID, strings.TrimSpace(body.Nama), kab, lat, lng, body.KapasitasKg, body.TersediaKg, body.TarifPerKgHari, body.MinVolumeKg, body.MinHari, body.IsSrg, body.KomoditasDiterima, string(checkBytes), body.KontakWa).Scan(&whID)
	if err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "DB_ERROR", err.Error())
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"ok": true, "warehouseId": whID})
}

func (m *Module) handleUpdateWarehouse(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	id := r.PathValue("id")
	if !httpx.IsUUID(id) {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "ID gudang tidak valid")
		return
	}

	var body struct {
		KapasitasKg       *float64                   `json:"kapasitasKg"`
		TersediaKg        *float64                   `json:"tersediaKg"`
		TarifPerKgHari    *float64                   `json:"tarifPerKgHari"`
		MinVolumeKg       *float64                   `json:"minVolumeKg"`
		MinHari           *int                       `json:"minHari"`
		KomoditasDiterima []string                   `json:"komoditasDiterima"`
		Checklist         *engine.WarehouseChecklist `json:"checklist"`
	}
	if err := httpx.DecodeJSON(w, r, m.cfg.MaxBodyBytes, &body); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}

	var ownerID string
	var curCap, curAvail float64
	if err := m.pool.QueryRow(r.Context(), `
		SELECT owner_id::text, kapasitas_kg, tersedia_kg
		FROM warehouses WHERE id = $1
	`, id).Scan(&ownerID, &curCap, &curAvail); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Gudang tidak ditemukan")
			return
		}
		httpx.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Gagal memeriksa data gudang")
		return
	}
	if u.Role != "admin" && ownerID != u.UserID {
		httpx.Error(w, r, http.StatusForbidden, "FORBIDDEN", "Gudang bukan milik Anda")
		return
	}

	nextCap := curCap
	if body.KapasitasKg != nil {
		if *body.KapasitasKg <= 0 {
			httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Kapasitas total gudang harus > 0 kg")
			return
		}
		nextCap = *body.KapasitasKg
	}
	nextAvail := curAvail
	if body.TersediaKg != nil {
		if *body.TersediaKg < 0 {
			httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Kapasitas tersedia tidak boleh negatif")
			return
		}
		nextAvail = *body.TersediaKg
	}
	if nextAvail > nextCap {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Kapasitas tersedia tidak boleh melebihi kapasitas total gudang")
		return
	}
	if body.TarifPerKgHari != nil && *body.TarifPerKgHari < 0 {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Tarif sewa tidak boleh negatif")
		return
	}
	if body.MinVolumeKg != nil && *body.MinVolumeKg < 0 {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Volume minimum tidak boleh negatif")
		return
	}
	if body.MinHari != nil && *body.MinHari <= 0 {
		httpx.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Durasi minimum harus >= 1 hari")
		return
	}

	var checkJSON *string
	if body.Checklist != nil {
		b, _ := json.Marshal(body.Checklist)
		s := string(b)
		checkJSON = &s
	}

	_, err := m.pool.Exec(r.Context(), `
		UPDATE warehouses
		SET kapasitas_kg = COALESCE($2, kapasitas_kg),
		    tersedia_kg = COALESCE($3, tersedia_kg),
		    tarif_per_kg_hari = COALESCE($4, tarif_per_kg_hari),
		    min_volume_kg = COALESCE($5, min_volume_kg),
		    min_hari = COALESCE($6, min_hari),
		    komoditas_diterima = CASE WHEN $7::text[] IS NOT NULL AND array_length($7::text[], 1) > 0 THEN $7::text[] ELSE komoditas_diterima END,
		    checklist = COALESCE($8::jsonb, checklist)
		WHERE id = $1
	`, id, body.KapasitasKg, body.TersediaKg, body.TarifPerKgHari, body.MinVolumeKg, body.MinHari, body.KomoditasDiterima, checkJSON)
	if err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "DB_ERROR", "Gagal memperbarui profil gudang")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// handleListRentals menyertakan hak baca bagi anggota penyumbang Lot Kolektif (PRD Bagian 9.4) dengan Eager JOIN.
func (m *Module) handleListRentals(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())

	rows, err := m.pool.Query(r.Context(), `
		SELECT rr.id::text, rr.requester_id::text, u.nama,
		       rr.stock_id::text, rr.lot_id::text,
		       rr.warehouse_id::text, wh.nama, wh.kabupaten, wh.kontak_wa, wh.is_demo,
		       rr.qty_kg, rr.hari, rr.estimasi_biaya, rr.status, rr.alasan_tolak, rr.created_at, rr.updated_at
		FROM rental_requests rr
		INNER JOIN warehouses wh ON wh.id = rr.warehouse_id
		INNER JOIN users u ON u.id = rr.requester_id
		WHERE $1 = 'admin'
		   OR rr.requester_id = $2
		   OR wh.owner_id = $2
		   OR (rr.lot_id IS NOT NULL AND EXISTS (
		        SELECT 1 FROM lot_contributions lc WHERE lc.lot_id = rr.lot_id AND lc.user_id = $2
		      ))
		ORDER BY rr.created_at DESC
	`, u.Role, u.UserID)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Gagal memuat riwayat pengajuan sewa")
		return
	}
	defer rows.Close()

	out := []RentalRequestDTO{}
	for rows.Next() {
		var item RentalRequestDTO
		var rawWa *string
		var isDemo bool
		if err := rows.Scan(
			&item.ID, &item.RequesterID, &item.RequesterNama,
			&item.StockID, &item.LotID,
			&item.WarehouseID, &item.WarehouseNama, &item.Kabupaten, &rawWa, &isDemo,
			&item.QtyKg, &item.Hari, &item.EstimasiBiaya, &item.Status, &item.AlasanTolak, &item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			httpx.Error(w, r, http.StatusInternalServerError, "SCAN_ERROR", "Gagal membaca pengajuan sewa")
			return
		}
		approved := item.Status == "diterima" || item.Status == "selesai"
		item.KontakWa = lot.MaskPhone(rawWa, isDemo, approved)
		out = append(out, item)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"rentals": out})
}

func (m *Module) handleSubmitRental(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		StockID     *string `json:"stockId"`
		LotID       *string `json:"lotId"`
		WarehouseID string  `json:"warehouseId"`
		QtyKg       float64 `json:"qtyKg"`
		Hari        int     `json:"hari"`
	}
	if err := httpx.DecodeJSON(w, r, m.cfg.MaxBodyBytes, &body); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}

	created, err := m.SubmitRentalTx(r.Context(), u.UserID, body.StockID, body.LotID, body.WarehouseID, body.QtyKg, body.Hari)
	if err != nil {
		status, code := httpx.ClassifyDomainError(err)
		httpx.Error(w, r, status, code, err.Error())
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"rental": created})
}

func (m *Module) SubmitRentalTx(ctx context.Context, userID string, stockID, lotID *string, warehouseID string, qtyKg float64, hari int) (map[string]any, error) {
	hasStock := stockID != nil && strings.TrimSpace(*stockID) != ""
	hasLot := lotID != nil && strings.TrimSpace(*lotID) != ""
	if hasStock == hasLot {
		return nil, errors.New("Pilih tepat satu sumber: stok mandiri atau lot kolektif")
	}
	if qtyKg <= 0 || hari <= 0 {
		return nil, errors.New("Jumlah dan lama simpan harus lebih besar dari nol")
	}

	tx, err := m.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Consistent lock ordering: lock stocks/lots -> warehouses
	var sourceCommID string
	if hasStock {
		var ownerID string
		var totalKg, reservedKg, soldKg float64
		err := tx.QueryRow(ctx, `
			SELECT owner_id::text, commodity_id::text, qty_kg, reserved_kg, sold_kg
			FROM stocks WHERE id = $1 FOR UPDATE
		`, *stockID).Scan(&ownerID, &sourceCommID, &totalKg, &reservedKg, &soldKg)
		if err != nil {
			return nil, errors.New("Stok tidak ditemukan")
		}
		if ownerID != userID {
			return nil, errors.New("FORBIDDEN: Bukan pemilik stok")
		}
		freeKg := totalKg - reservedKg - soldKg
		if freeKg < qtyKg {
			return nil, fmt.Errorf("Stok bebas tidak mencukupi (tersisa %.0f kg)", freeKg)
		}
		newRes := reservedKg + qtyKg
		_, err = tx.Exec(ctx, `UPDATE stocks SET reserved_kg = $2, status = $3 WHERE id = $1`,
			*stockID, newRes, lot.ComputeStockStatus(totalKg, newRes, soldKg))
		if err != nil {
			return nil, err
		}
	} else {
		var groupID, lotStatus string
		var terkumpulKg float64
		err := tx.QueryRow(ctx, `
			SELECT group_id::text, commodity_id::text, terkumpul_kg, status FROM lots WHERE id = $1 FOR UPDATE
		`, *lotID).Scan(&groupID, &sourceCommID, &terkumpulKg, &lotStatus)
		if err != nil {
			return nil, errors.New("Lot tidak ditemukan")
		}
		var ketuaID string
		_ = tx.QueryRow(ctx, `SELECT ketua_id::text FROM farmer_groups WHERE id = $1`, groupID).Scan(&ketuaID)
		if ketuaID != userID {
			return nil, errors.New("FORBIDDEN: Hanya ketua kelompok tani yang dapat mengajukan sewa lot")
		}
		if lotStatus != "siap_ajukan" && lotStatus != "mengumpulkan" {
			return nil, errors.New("Status lot belum/tidak siap diajukan")
		}
		if terkumpulKg <= 0 {
			return nil, errors.New("Lot belum memiliki kontribusi stok untuk diajukan")
		}
		if qtyKg > terkumpulKg {
			return nil, fmt.Errorf("Jumlah sewa melebihi volume lot terkumpul (%.0f kg)", terkumpulKg)
		}
		_, err = tx.Exec(ctx, `UPDATE lots SET status = 'diajukan_sewa', warehouse_id = $2 WHERE id = $1`, *lotID, warehouseID)
		if err != nil {
			return nil, err
		}
	}

	var sourceCommKode string
	if err := tx.QueryRow(ctx, `SELECT kode FROM commodities WHERE id = $1`, sourceCommID).Scan(&sourceCommKode); err != nil {
		return nil, errors.New("Komoditas sumber tidak ditemukan")
	}

	var tersediaKg, minVolKg, tarif float64
	var minHari int
	var komoditasDiterima []string
	err = tx.QueryRow(ctx, `
		SELECT tersedia_kg, min_volume_kg, min_hari, tarif_per_kg_hari, komoditas_diterima
		FROM warehouses WHERE id = $1 FOR UPDATE
	`, warehouseID).Scan(&tersediaKg, &minVolKg, &minHari, &tarif, &komoditasDiterima)
	if err != nil {
		return nil, errors.New("Gudang tidak ditemukan")
	}
	if !supportsCommodityCode(komoditasDiterima, sourceCommKode) {
		return nil, fmt.Errorf("Gudang ini tidak menerima komoditas %s", sourceCommKode)
	}
	if tersediaKg < qtyKg {
		return nil, fmt.Errorf("Kapasitas gudang tidak cukup (tersisa %.0f kg)", tersediaKg)
	}
	if qtyKg < minVolKg {
		return nil, fmt.Errorf("Volume di bawah batas minimum gudang (%.0f kg)", minVolKg)
	}
	if hari < minHari {
		return nil, fmt.Errorf("Lama simpan di bawah batas minimum gudang (%d hari)", minHari)
	}

	estimasi := int(math.Round(qtyKg * tarif * float64(hari)))
	var reqID string
	err = tx.QueryRow(ctx, `
		INSERT INTO rental_requests (requester_id, stock_id, lot_id, warehouse_id, qty_kg, hari, estimasi_biaya, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'diajukan')
		RETURNING id::text
	`, userID, stockID, lotID, warehouseID, qtyKg, hari, estimasi).Scan(&reqID)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return map[string]any{
		"id":            reqID,
		"warehouseId":   warehouseID,
		"qtyKg":         qtyKg,
		"hari":          hari,
		"estimasiBiaya": estimasi,
		"status":        "diajukan",
	}, nil
}

func (m *Module) handleRespondRental(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	reqID := r.PathValue("id")

	var body struct {
		Action string  `json:"action"` // terima | tolak | selesai | batal
		Reason *string `json:"reason"`
	}
	if err := httpx.DecodeJSON(w, r, m.cfg.MaxBodyBytes, &body); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}

	res, err := m.RespondRentalTx(r.Context(), u.UserID, reqID, strings.ToLower(strings.TrimSpace(body.Action)), body.Reason)
	if err != nil {
		status, code := httpx.ClassifyDomainError(err)
		httpx.Error(w, r, status, code, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (m *Module) RespondRentalTx(ctx context.Context, actorID, requestID, action string, reason *string) (map[string]any, error) {
	tx, err := m.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var requesterID, warehouseID, curStatus string
	var stockID, lotID *string
	var qtyKg float64
	var hari int
	err = tx.QueryRow(ctx, `
		SELECT requester_id::text, stock_id::text, lot_id::text, warehouse_id::text, qty_kg, hari, status
		FROM rental_requests WHERE id = $1 FOR UPDATE
	`, requestID).Scan(&requesterID, &stockID, &lotID, &warehouseID, &qtyKg, &hari, &curStatus)
	if err != nil {
		return nil, errors.New("Pengajuan sewa tidak ditemukan")
	}

	if action == "batal" {
		if requesterID != actorID {
			return nil, errors.New("FORBIDDEN: Hanya pengaju yang dapat membatalkan")
		}
		if curStatus != "diajukan" && curStatus != "diterima" {
			return nil, errors.New("Pengajuan tidak dapat dibatalkan pada status ini")
		}
	} else {
		var whOwnerID string
		if err := tx.QueryRow(ctx, `SELECT owner_id::text FROM warehouses WHERE id = $1`, warehouseID).Scan(&whOwnerID); err != nil {
			return nil, errors.New("Gudang tidak ditemukan")
		}
		if whOwnerID != actorID {
			return nil, errors.New("FORBIDDEN: Hanya pemilik gudang yang dapat memproses permintaan ini")
		}
		switch {
		case action == "terima" && curStatus == "diajukan":
		case action == "tolak" && curStatus == "diajukan":
		case action == "selesai" && curStatus == "diterima":
		default:
			return nil, fmt.Errorf("Transisi status tidak valid dari %s ke %s", curStatus, action)
		}
	}

	// Urutan penguncian konsisten: rental_requests -> stocks -> lots -> warehouses
	var commID string
	releaseStock := func() error {
		if stockID == nil {
			return nil
		}
		var tKg, rKg, sKg float64
		if err := tx.QueryRow(ctx, `
			SELECT qty_kg, reserved_kg, sold_kg, commodity_id::text
			FROM stocks WHERE id = $1 FOR UPDATE
		`, *stockID).Scan(&tKg, &rKg, &sKg, &commID); err != nil {
			return nil
		}
		nextRes := math.Max(0, rKg-qtyKg)
		_, err := tx.Exec(ctx, `UPDATE stocks SET reserved_kg = $2, status = $3 WHERE id = $1`,
			*stockID, nextRes, lot.ComputeStockStatus(tKg, nextRes, sKg))
		return err
	}

	if action == "batal" {
		if err := releaseStock(); err != nil {
			return nil, err
		}
		_, err = tx.Exec(ctx, `UPDATE rental_requests SET status = 'dibatalkan', alasan_tolak = $2, updated_at = NOW() WHERE id = $1`, requestID, reason)
		if err != nil {
			return nil, err
		}
		if lotID != nil {
			if _, err := lot.RevertLotStatusTx(ctx, tx, *lotID); err != nil {
				return nil, err
			}
		}
		if curStatus == "diterima" {
			var kapasitasKg, tersediaKg float64
			if err := tx.QueryRow(ctx, `SELECT kapasitas_kg, tersedia_kg FROM warehouses WHERE id = $1 FOR UPDATE`, warehouseID).Scan(&kapasitasKg, &tersediaKg); err != nil {
				return nil, errors.New("Gudang tidak ditemukan")
			}
			_, _ = tx.Exec(ctx, `UPDATE warehouses SET tersedia_kg = $2 WHERE id = $1`,
				warehouseID, math.Min(kapasitasKg, tersediaKg+qtyKg))
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true, "status": "dibatalkan"}, nil
	}

	switch {
	case action == "terima":
		if lotID != nil {
			_, _ = tx.Exec(ctx, `UPDATE lots SET status = 'disimpan' WHERE id = $1`, *lotID)
		}
		var kapasitasKg, tersediaKg float64
		if err := tx.QueryRow(ctx, `SELECT kapasitas_kg, tersedia_kg FROM warehouses WHERE id = $1 FOR UPDATE`, warehouseID).Scan(&kapasitasKg, &tersediaKg); err != nil {
			return nil, errors.New("Gudang tidak ditemukan")
		}
		if tersediaKg < qtyKg {
			return nil, fmt.Errorf("Kapasitas gudang tersisa %.0f kg, tidak mencukupi", tersediaKg)
		}
		_, err = tx.Exec(ctx, `UPDATE warehouses SET tersedia_kg = $2 WHERE id = $1`, warehouseID, tersediaKg-qtyKg)
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec(ctx, `UPDATE rental_requests SET status = 'diterima', updated_at = NOW() WHERE id = $1`, requestID)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true, "status": "diterima"}, nil

	case action == "tolak":
		if err := releaseStock(); err != nil {
			return nil, err
		}
		_, err = tx.Exec(ctx, `UPDATE rental_requests SET status = 'ditolak', alasan_tolak = $2, updated_at = NOW() WHERE id = $1`, requestID, reason)
		if err != nil {
			return nil, err
		}
		if lotID != nil {
			if _, err := lot.RevertLotStatusTx(ctx, tx, *lotID); err != nil {
				return nil, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true, "status": "ditolak"}, nil

	case action == "selesai":
		if err := releaseStock(); err != nil {
			return nil, err
		}
		if lotID != nil {
			commID, err = lot.ReleaseLotStocksTx(ctx, tx, *lotID)
			if err != nil {
				return nil, err
			}
		}
		var kapasitasKg, tersediaKg float64
		if err := tx.QueryRow(ctx, `SELECT kapasitas_kg, tersedia_kg FROM warehouses WHERE id = $1 FOR UPDATE`, warehouseID).Scan(&kapasitasKg, &tersediaKg); err != nil {
			return nil, errors.New("Gudang tidak ditemukan")
		}
		_, _ = tx.Exec(ctx, `UPDATE warehouses SET tersedia_kg = $2 WHERE id = $1`,
			warehouseID, math.Min(kapasitasKg, tersediaKg+qtyKg))

		susutDiff := 0.02
		if commID != "" {
			_ = tx.QueryRow(ctx, `
				SELECT GREATEST(0,
					COALESCE((params->>'susut_rumah_per_bulan')::double precision, 0.025) -
					COALESCE((params->>'susut_per_bulan')::double precision, 0.005)
				)
				FROM commodities WHERE id = $1
			`, commID).Scan(&susutDiff)
		}
		susutDicegah := math.Round(qtyKg * susutDiff * (float64(hari) / 30.0))
		metaBytes, _ := json.Marshal(map[string]any{"warehouseId": warehouseID, "qtyKg": qtyKg, "hari": hari})
		_, _ = tx.Exec(ctx, `
			INSERT INTO impact_events (jenis, user_id, ref_id, nilai, meta)
			VALUES ('susut_dicegah', $1, $2, $3, $4::jsonb)
		`, requesterID, requestID, susutDicegah, string(metaBytes))

		_, err = tx.Exec(ctx, `UPDATE rental_requests SET status = 'selesai', updated_at = NOW() WHERE id = $1`, requestID)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true, "status": "selesai"}, nil
	}
	return nil, errors.New("Aksi pengajuan sewa tidak dikenali")
}
