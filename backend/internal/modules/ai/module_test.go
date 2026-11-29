package ai

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/platform/cache"
	"simpanjual/backend/internal/platform/config"
	"simpanjual/backend/internal/platform/middleware"
)

func TestDerefStr(t *testing.T) {
	if got := derefStr(nil); got != "" {
		t.Fatalf("expected empty string for nil, got %q", got)
	}
	v := "  demo-id  "
	if got := derefStr(&v); got != "demo-id" {
		t.Fatalf("expected trimmed demo-id, got %q", got)
	}
}

func TestAIRoutesAuthFallbackAndValidation(t *testing.T) {
	cfg := config.Config{
		JWTSecret:        "test-secret-32-chars-minimum-1234",
		MaxBodyBytes:     1 << 20,
		AIEnabled:        false,
		AIRateLimitPerHour: 20,
	}
	m := NewModule(nil, cache.NewTTLCache(), cfg)
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	rrUnauth := httptest.NewRecorder()
	mux.ServeHTTP(rrUnauth, httptest.NewRequest(http.MethodPost, "/api/v1/ai/explain", strings.NewReader(`{}`)))
	if rrUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauthenticated /ai/explain, got %d", rrUnauth.Code)
	}

	tok, _ := middleware.CreateJWT(cfg.JWTSecret, middleware.SessionUser{
		UserID: "00000000-0000-0000-0000-000000000001", Email: "petani@demo.id", Role: "petani", Nama: "Slamet", Kabupaten: "Banyumas",
	})

	reqExplain := httptest.NewRequest(http.MethodPost, "/api/v1/ai/explain", strings.NewReader(`{
		"komoditas":"Jagung Pipil","rekomendasi":"TAHAN","horizonMinggu":4,"selisihRp":1250000,"titikImpasPerKg":5200,"hargaSekarangPerKg":4900,"totalBiayaSimpan":650000
	}`))
	reqExplain.Header.Set("Authorization", "Bearer "+tok)
	rrExplain := httptest.NewRecorder()
	mux.ServeHTTP(rrExplain, reqExplain)
	if rrExplain.Code != http.StatusOK || !strings.Contains(rrExplain.Body.String(), `"explanation"`) {
		t.Fatalf("expected 200 template fallback explanation, got %d (%s)", rrExplain.Code, rrExplain.Body.String())
	}

	reqEmptyExtract := httptest.NewRequest(http.MethodPost, "/api/v1/ai/extract", strings.NewReader(`{"rawText":"   "}`))
	reqEmptyExtract.Header.Set("Authorization", "Bearer "+tok)
	rrEmptyExtract := httptest.NewRecorder()
	mux.ServeHTTP(rrEmptyExtract, reqEmptyExtract)
	if rrEmptyExtract.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on empty rawText, got %d (%s)", rrEmptyExtract.Code, rrEmptyExtract.Body.String())
	}

	reqExtract := httptest.NewRequest(http.MethodPost, "/api/v1/ai/extract", strings.NewReader(`{"rawText":"Butuh jagung 5 ton harga Rp4.200/kg WA 081234567890"}`))
	reqExtract.Header.Set("Authorization", "Bearer "+tok)
	rrExtract := httptest.NewRecorder()
	mux.ServeHTTP(rrExtract, reqExtract)
	if rrExtract.Code != http.StatusOK || !strings.Contains(rrExtract.Body.String(), "4200") {
		t.Fatalf("expected 200 regex fallback extract containing 4200, got %d (%s)", rrExtract.Code, rrExtract.Body.String())
	}
}

