package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"github.com/jackc/pgx/v5/pgxpool"
	"simpanjual/backend/internal/modules/catalog"
	"simpanjual/backend/internal/modules/warehouse"
	"simpanjual/backend/internal/platform/cache"
	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/db"
	"simpanjual/backend/internal/platform/migrate"
	"simpanjual/backend/internal/seed"
)

func main() {
	cfg := config.Load()
	ctx := context.Background()

	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error koneksi database: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	migDir := "migrations"
	if _, err := os.Stat(migDir); err != nil {
		migDir = filepath.Join("backend", "migrations")
	}

	cmd := "setup"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}

	switch cmd {
	case "up":
		applied, err := migrate.Up(ctx, pool, migDir)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Migrasi up gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Migrasi up selesai (%d baru diterapkan: %v)\n", len(applied), applied)
	case "down":
		rev, err := migrate.Down(ctx, pool, migDir)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Migrasi down gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Migrasi down selesai (%v)\n", rev)
	case "seed":
		if err := seed.Seed(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "Seed database gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("Seed idempoten database SimpanJual berhasil.")
	case "reset":
		_, _ = migrate.Down(ctx, pool, migDir)
		// Pastikan bersih bila sebelumnya tabel dibuat tanpa schema_migrations
		if b, err := os.ReadFile(filepath.Join(migDir, "001_init.down.sql")); err == nil {
			_, _ = pool.Exec(ctx, string(b))
		}
		_, _ = pool.Exec(ctx, `DELETE FROM schema_migrations`)
		if _, err := migrate.Up(ctx, pool, migDir); err != nil {
			fmt.Fprintf(os.Stderr, "Migrasi ulang gagal: %v\n", err)
			os.Exit(1)
		}
		if err := seed.Seed(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "Seed ulang gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("Reset + migrasi + seed idempoten selesai.")
	case "verify":
		if err := runVerify(ctx, pool, cfg); err != nil {
			fmt.Fprintf(os.Stderr, "Verifikasi DB gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("Verifikasi seed & siklus transaksi atomik PostgreSQL SimpanJual PASSED!")
	default: // setup
		if _, err := migrate.Up(ctx, pool, migDir); err != nil {
			fmt.Fprintf(os.Stderr, "Migrasi gagal: %v\n", err)
			os.Exit(1)
		}
		if err := seed.Seed(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "Seed gagal: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("Setup database (migrasi + seed idempoten) selesai.")
	}
}

func runVerify(ctx context.Context, pool *pgxpool.Pool, cfg config.Config) error {
	var usersCnt, commCnt, priceCnt, whCnt, demCnt int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&usersCnt); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM commodities`).Scan(&commCnt); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM price_points`).Scan(&priceCnt); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM warehouses`).Scan(&whCnt); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM buyer_demands`).Scan(&demCnt); err != nil {
		return err
	}

	fmt.Printf("Counts: users=%d commodities=%d pricePoints=%d warehouses=%d buyerDemands=%d\n",
		usersCnt, commCnt, priceCnt, whCnt, demCnt)
	if usersCnt < 5 || commCnt < 2 || priceCnt < 128 || whCnt < 4 || demCnt < 4 {
		return fmt.Errorf("jumlah data seed tidak lengkap")
	}

	var petaniID, gudangOwnerID, commID, stockID, whID string
	var initialAvail float64
	if err := pool.QueryRow(ctx, `SELECT id::text FROM users WHERE email = 'petani@demo.id'`).Scan(&petaniID); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT id::text FROM users WHERE email = 'gudang@demo.id'`).Scan(&gudangOwnerID); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `SELECT id::text FROM commodities WHERE kode = 'jagung' LIMIT 1`).Scan(&commID); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, `
		SELECT id::text, tersedia_kg FROM warehouses
		WHERE owner_id = $1 AND 'jagung' = ANY(komoditas_diterima) AND tersedia_kg >= 5000
		ORDER BY tersedia_kg DESC LIMIT 1
	`, gudangOwnerID).Scan(&whID, &initialAvail); err != nil {
		return fmt.Errorf("gudang jagung berkapasitas >= 5000 kg tidak ditemukan: %w", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO stocks (owner_id, commodity_id, qty_kg, reserved_kg, sold_kg, kadar_air, kotoran_pct, rusak_pct, tgl_panen, kabupaten, lat, lng, status, catatan)
		VALUES ($1, $2, 5000, 0, 0, 17.5, 2.0, 2.5, CURRENT_DATE, 'Banyumas', -7.4502, 109.1623, 'tersedia', 'dbtool ephemeral verify')
		RETURNING id::text
	`, petaniID, commID).Scan(&stockID); err != nil {
		return err
	}
	defer func() {
		_, _ = pool.Exec(ctx, `DELETE FROM stocks WHERE id = $1`, stockID)
	}()

	catMod := catalog.NewModule(pool, cache.NewTTLCache(), cfg)
	whMod := warehouse.NewModule(pool, catMod, cfg)
	res, err := whMod.SubmitRentalTx(ctx, petaniID, &stockID, nil, whID, 5000, 30)
	if err != nil {
		return err
	}
	reqID, _ := res["id"].(string)
	defer func() {
		_, _ = pool.Exec(ctx, `DELETE FROM impact_events WHERE ref_id::text = $1`, reqID)
		_, _ = pool.Exec(ctx, `DELETE FROM rental_requests WHERE id = $1`, reqID)
	}()

	if _, err := whMod.RespondRentalTx(ctx, gudangOwnerID, reqID, "terima", nil); err != nil {
		return err
	}
	var afterAccept float64
	if err := pool.QueryRow(ctx, `SELECT tersedia_kg FROM warehouses WHERE id = $1`, whID).Scan(&afterAccept); err != nil {
		return err
	}
	if afterAccept != initialAvail-5000 {
		return fmt.Errorf("kapasitas gudang tidak berkurang tepat: got %.0f want %.0f", afterAccept, initialAvail-5000)
	}

	if _, err := whMod.RespondRentalTx(ctx, gudangOwnerID, reqID, "selesai", nil); err != nil {
		return err
	}
	var afterFinish float64
	if err := pool.QueryRow(ctx, `SELECT tersedia_kg FROM warehouses WHERE id = $1`, whID).Scan(&afterFinish); err != nil {
		return err
	}
	if afterFinish != initialAvail {
		return fmt.Errorf("kapasitas gudang tidak pulih tepat: got %.0f want %.0f", afterFinish, initialAvail)
	}
	return nil
}
