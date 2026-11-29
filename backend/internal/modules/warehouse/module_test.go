package warehouse

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/middleware"
)

func TestSupportsCommodityCode(t *testing.T) {
	accepted := []string{" Jagung ", "Gabah"}
	if !supportsCommodityCode(accepted, "jagung") {
		t.Fatalf("expected case-insensitive trimmed match for jagung")
	}
	if !supportsCommodityCode(accepted, " GABAH ") {
		t.Fatalf("expected case-insensitive trimmed match for GABAH")
	}
	if supportsCommodityCode(accepted, "kedelai") {
		t.Fatalf("did not expect kedelai to match")
	}
}

func TestWarehouseRoutesValidationAndRBAC(t *testing.T) {
	cfg := config.Config{
		JWTSecret:    "test-secret-32-chars-minimum-1234",
		MaxBodyBytes: 1 << 20,
	}
	m := NewModule(nil, nil, cfg)
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	petaniTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000001", Email: "petani@demo.id", Role: "petani", Nama: "Slamet", Kabupaten: "Banyumas",
	})
	gudangTok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000002", Email: "gudang@demo.id", Role: "gudang", Nama: "UD Berkah", Kabupaten: "Banyumas",
	})

	reqForbidden := httptest.NewRequest(http.MethodPost, "/api/v1/warehouses", strings.NewReader(`{}`))
	reqForbidden.Header.Set("Authorization", "Bearer "+petaniTok)
	rrForbidden := httptest.NewRecorder()
	mux.ServeHTTP(rrForbidden, reqForbidden)
	if rrForbidden.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for petani creating warehouse, got %d", rrForbidden.Code)
	}

	reqBadCap := httptest.NewRequest(http.MethodPost, "/api/v1/warehouses", strings.NewReader(`{
		"nama":"Gudang Uji","kapasitasKg":10000,"tersediaKg":15000,"tarifPerKgHari":2.5
	}`))
	reqBadCap.Header.Set("Authorization", "Bearer "+gudangTok)
	rrBadCap := httptest.NewRecorder()
	mux.ServeHTTP(rrBadCap, reqBadCap)
	if rrBadCap.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when tersediaKg > kapasitasKg, got %d (%s)", rrBadCap.Code, rrBadCap.Body.String())
	}

	reqNegTarif := httptest.NewRequest(http.MethodPost, "/api/v1/warehouses", strings.NewReader(`{
		"nama":"Gudang Uji","kapasitasKg":10000,"tersediaKg":5000,"tarifPerKgHari":-1
	}`))
	reqNegTarif.Header.Set("Authorization", "Bearer "+gudangTok)
	rrNegTarif := httptest.NewRecorder()
	mux.ServeHTTP(rrNegTarif, reqNegTarif)
	if rrNegTarif.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when tarifPerKgHari < 0, got %d (%s)", rrNegTarif.Code, rrNegTarif.Body.String())
	}

	reqBadUUID := httptest.NewRequest(http.MethodPut, "/api/v1/warehouses/not-a-uuid", strings.NewReader(`{}`))
	reqBadUUID.Header.Set("Authorization", "Bearer "+gudangTok)
	rrBadUUID := httptest.NewRecorder()
	mux.ServeHTTP(rrBadUUID, reqBadUUID)
	if rrBadUUID.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on non-UUID warehouse update, got %d (%s)", rrBadUUID.Code, rrBadUUID.Body.String())
	}

	reqRentalRole := httptest.NewRequest(http.MethodPost, "/api/v1/rentals", strings.NewReader(`{}`))
	reqRentalRole.Header.Set("Authorization", "Bearer "+gudangTok)
	rrRentalRole := httptest.NewRecorder()
	mux.ServeHTTP(rrRentalRole, reqRentalRole)
	if rrRentalRole.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for gudang submitting rental, got %d", rrRentalRole.Code)
	}
}

