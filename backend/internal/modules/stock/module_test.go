package stock

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/middleware"
)

func TestStockRoutesValidationAndRBAC(t *testing.T) {
	cfg := config.Config{
		JWTSecret:    "test-secret-32-chars-minimum-1234",
		MaxBodyBytes: 1 << 20,
	}
	m := NewModule(nil, nil, cfg)
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	rrUnauth := httptest.NewRecorder()
	mux.ServeHTTP(rrUnauth, httptest.NewRequest(http.MethodGet, "/api/v1/stocks", nil))
	if rrUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated GET /stocks, got %d", rrUnauth.Code)
	}

	pembeliTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000003", Email: "pembeli@demo.id", Role: "pembeli", Nama: "PT Pakan", Kabupaten: "Semarang",
	})
	reqPembeli := httptest.NewRequest(http.MethodGet, "/api/v1/stocks", nil)
	reqPembeli.Header.Set("Authorization", "Bearer "+pembeliTok)
	rrPembeli := httptest.NewRecorder()
	mux.ServeHTTP(rrPembeli, reqPembeli)
	if rrPembeli.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for pembeli accessing GET /stocks, got %d", rrPembeli.Code)
	}

	petaniTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000001", Email: "petani@demo.id", Role: "petani", Nama: "Slamet", Kabupaten: "Banyumas",
	})
	reqInvalidQty := httptest.NewRequest(http.MethodPost, "/api/v1/stocks", strings.NewReader(`{"commodityKode":"jagung","qtyKg":0,"kadarAir":18}`))
	reqInvalidQty.Header.Set("Authorization", "Bearer "+petaniTok)
	rrInvalidQty := httptest.NewRecorder()
	mux.ServeHTTP(rrInvalidQty, reqInvalidQty)
	if rrInvalidQty.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for qtyKg=0, got %d (%s)", rrInvalidQty.Code, rrInvalidQty.Body.String())
	}

	reqInvalidKa := httptest.NewRequest(http.MethodPost, "/api/v1/stocks", strings.NewReader(`{"commodityKode":"jagung","qtyKg":1000,"kadarAir":105}`))
	reqInvalidKa.Header.Set("Authorization", "Bearer "+petaniTok)
	rrInvalidKa := httptest.NewRecorder()
	mux.ServeHTTP(rrInvalidKa, reqInvalidKa)
	if rrInvalidKa.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for kadarAir=105, got %d (%s)", rrInvalidKa.Code, rrInvalidKa.Body.String())
	}
}

