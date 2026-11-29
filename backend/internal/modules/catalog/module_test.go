package catalog

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/modules/engine"
	"simpanjual/backend/internal/platform/cache"
	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/middleware"
)

func TestValidateCommodityParams(t *testing.T) {
	filled, err := validateCommodityParams(engine.CommodityParams{}, true)
	if err != nil {
		t.Fatalf("expected empty params with fillDefaults=true to succeed, got %v", err)
	}
	if filled.KadarAirMaksPct <= 0 || len(filled.FasilitasWajib) == 0 {
		t.Fatalf("expected defaults to populate KadarAirMaksPct and FasilitasWajib, got %+v", filled)
	}

	if _, err := validateCommodityParams(engine.CommodityParams{
		KadarAirMaksPct:  0,
		TarifSewaMurah:   2,
		TarifSewaMahal:   6,
		SusutPerBulan:    0.01,
		SusutRumahPerBulan: 0.03,
	}, false); err == nil {
		t.Fatalf("expected error for KadarAirMaksPct=0 when fillDefaults=false")
	}

	if _, err := validateCommodityParams(engine.CommodityParams{
		KadarAirMaksPct: 14,
		TarifSewaMurah:  6,
		TarifSewaMahal:  4,
	}, false); err == nil {
		t.Fatalf("expected error when TarifSewaMahal <= TarifSewaMurah")
	}
}

func TestCatalogRoutesAndRBAC(t *testing.T) {
	cfg := config.Config{
		JWTSecret:    "test-secret-32-chars-minimum-1234",
		MaxBodyBytes: 1 << 20,
	}
	m := NewModule(nil, cache.NewTTLCache(), cfg)
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	rrRegions := httptest.NewRecorder()
	mux.ServeHTTP(rrRegions, httptest.NewRequest(http.MethodGet, "/api/v1/regions", nil))
	if rrRegions.Code != http.StatusOK {
		t.Fatalf("expected 200 on GET /api/v1/regions, got %d", rrRegions.Code)
	}
	var payload struct {
		Regions []engine.RegionCoord `json:"regions"`
	}
	if err := json.Unmarshal(rrRegions.Body.Bytes(), &payload); err != nil || len(payload.Regions) == 0 {
		t.Fatalf("expected non-empty regions JSON, err=%v body=%s", err, rrRegions.Body.String())
	}

	rrNoAuth := httptest.NewRecorder()
	mux.ServeHTTP(rrNoAuth, httptest.NewRequest(http.MethodPost, "/api/v1/admin/commodities", strings.NewReader(`{}`)))
	if rrNoAuth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauthenticated admin route, got %d", rrNoAuth.Code)
	}

	petaniTok, err := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID:    "00000000-0000-0000-0000-000000000001",
		Email:     "petani@demo.id",
		Role:      "petani",
		Nama:      "Slamet",
		Kabupaten: "Banyumas",
	})
	if err != nil {
		t.Fatalf("CreateJWT failed: %v", err)
	}
	reqPetani := httptest.NewRequest(http.MethodPost, "/api/v1/admin/commodities", strings.NewReader(`{"kode":"kedelai","nama":"Kedelai"}`))
	reqPetani.Header.Set("Authorization", "Bearer "+petaniTok)
	rrPetani := httptest.NewRecorder()
	mux.ServeHTTP(rrPetani, reqPetani)
	if rrPetani.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for petani on admin endpoint, got %d (%s)", rrPetani.Code, rrPetani.Body.String())
	}

	adminTok, err := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID:    "00000000-0000-0000-0000-000000000099",
		Email:     "admin@demo.id",
		Role:      "admin",
		Nama:      "Admin",
		Kabupaten: "Semarang",
	})
	if err != nil {
		t.Fatalf("CreateJWT admin failed: %v", err)
	}
	reqInvalid := httptest.NewRequest(http.MethodPost, "/api/v1/admin/commodities", strings.NewReader(`{
		"kode": "kedelai",
		"nama": "Kedelai",
		"params": {"kadar_air_maks_pct": 14, "tarif_sewa_murah": 5, "tarif_sewa_mahal": 3}
	}`))
	reqInvalid.Header.Set("Authorization", "Bearer "+adminTok)
	rrInvalid := httptest.NewRecorder()
	mux.ServeHTTP(rrInvalid, reqInvalid)
	if rrInvalid.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid commodity bounds, got %d (%s)", rrInvalid.Code, rrInvalid.Body.String())
	}
}

