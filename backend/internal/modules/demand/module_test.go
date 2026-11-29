package demand

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/middleware"
)

func TestDemandRoutesValidationAndRBAC(t *testing.T) {
	cfg := config.Config{
		JWTSecret:    "test-secret-32-chars-minimum-1234",
		MaxBodyBytes: 1 << 20,
	}
	m := NewModule(nil, cfg)
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	petaniTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000001", Email: "petani@demo.id", Role: "petani", Nama: "Slamet", Kabupaten: "Banyumas",
	})
	pembeliTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000003", Email: "pembeli@demo.id", Role: "pembeli", Nama: "PT Pakan", Kabupaten: "Semarang",
	})

	reqPetaniDemand := httptest.NewRequest(http.MethodPost, "/api/v1/demands", strings.NewReader(`{"commodityKode":"jagung","qtyKg":5000,"hargaAcuan":5000}`))
	reqPetaniDemand.Header.Set("Authorization", "Bearer "+petaniTok)
	rrPetaniDemand := httptest.NewRecorder()
	mux.ServeHTTP(rrPetaniDemand, reqPetaniDemand)
	if rrPetaniDemand.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for petani creating buyer demand, got %d", rrPetaniDemand.Code)
	}

	reqBadDemand := httptest.NewRequest(http.MethodPost, "/api/v1/demands", strings.NewReader(`{"commodityKode":"jagung","qtyKg":-500,"hargaAcuan":5000}`))
	reqBadDemand.Header.Set("Authorization", "Bearer "+pembeliTok)
	rrBadDemand := httptest.NewRecorder()
	mux.ServeHTTP(rrBadDemand, reqBadDemand)
	if rrBadDemand.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on negative demand qtyKg, got %d (%s)", rrBadDemand.Code, rrBadDemand.Body.String())
	}

	reqPembeliSale := httptest.NewRequest(http.MethodPost, "/api/v1/sales", strings.NewReader(`{}`))
	reqPembeliSale.Header.Set("Authorization", "Bearer "+pembeliTok)
	rrPembeliSale := httptest.NewRecorder()
	mux.ServeHTTP(rrPembeliSale, reqPembeliSale)
	if rrPembeliSale.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for pembeli submitting sale offer, got %d", rrPembeliSale.Code)
	}

	reqDualSource := httptest.NewRequest(http.MethodPost, "/api/v1/sales", strings.NewReader(`{
		"stockId":"00000000-0000-0000-0000-000000000011",
		"lotId":"00000000-0000-0000-0000-000000000012",
		"demandId":"00000000-0000-0000-0000-000000000013",
		"qtyKg":1000,"hargaTawar":5000
	}`))
	reqDualSource.Header.Set("Authorization", "Bearer "+petaniTok)
	rrDualSource := httptest.NewRecorder()
	mux.ServeHTTP(rrDualSource, reqDualSource)
	if rrDualSource.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when both stockId and lotId supplied, got %d (%s)", rrDualSource.Code, rrDualSource.Body.String())
	}

	reqZeroQty := httptest.NewRequest(http.MethodPost, "/api/v1/sales", strings.NewReader(`{
		"stockId":"00000000-0000-0000-0000-000000000011",
		"demandId":"00000000-0000-0000-0000-000000000013",
		"qtyKg":0,"hargaTawar":5000
	}`))
	reqZeroQty.Header.Set("Authorization", "Bearer "+petaniTok)
	rrZeroQty := httptest.NewRecorder()
	mux.ServeHTTP(rrZeroQty, reqZeroQty)
	if rrZeroQty.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on zero qtyKg sale offer, got %d (%s)", rrZeroQty.Code, rrZeroQty.Body.String())
	}
}

