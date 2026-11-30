package auth

import (
	"crypto/tls"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpanjual/backend/internal/platform/config"
)

func TestCookiePolicyHTTPAndHTTPS(t *testing.T) {
	if sec, same := cookiePolicy(nil); sec || same != http.SameSiteLaxMode {
		t.Fatalf("expected HTTP nil request cookie policy=(false, Lax), got (%v, %v)", sec, same)
	}

	httpReq := httptest.NewRequest(http.MethodGet, "http://localhost:8080/api/v1/auth/me", nil)
	if sec, same := cookiePolicy(httpReq); sec || same != http.SameSiteLaxMode {
		t.Fatalf("expected HTTP cookie policy=(false, Lax), got (%v, %v)", sec, same)
	}

	proxyTLSReq := httptest.NewRequest(http.MethodGet, "http://api.example.com/api/v1/auth/me", nil)
	proxyTLSReq.Header.Set("X-Forwarded-Proto", "https")
	if sec, same := cookiePolicy(proxyTLSReq); !sec || same != http.SameSiteNoneMode {
		t.Fatalf("expected X-Forwarded-Proto=https cookie policy=(true, None), got (%v, %v)", sec, same)
	}

	directTLSReq := httptest.NewRequest(http.MethodGet, "https://api.example.com/api/v1/auth/me", nil)
	directTLSReq.TLS = &tls.ConnectionState{}
	if sec, same := cookiePolicy(directTLSReq); !sec || same != http.SameSiteNoneMode {
		t.Fatalf("expected direct TLS cookie policy=(true, None), got (%v, %v)", sec, same)
	}
}

func TestAuthRoutesValidationAndRBAC(t *testing.T) {
	m := NewModule(nil, config.Config{
		JWTSecret:    "test-secret-32-chars-minimum-1234",
		MaxBodyBytes: 1 << 20,
	})
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	rr := httptest.NewRecorder()
	mux.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil))
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauthenticated /auth/me, got %d (%s)", rr.Code, rr.Body.String())
	}

	reqBad := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", strings.NewReader("{bad-json"))
	rrBad := httptest.NewRecorder()
	mux.ServeHTTP(rrBad, reqBad)
	if rrBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on malformed JSON register, got %d (%s)", rrBad.Code, rrBad.Body.String())
	}

	reqAdminDemo := httptest.NewRequest(http.MethodPost, "/api/v1/auth/demo", strings.NewReader(`{"preset":"admin"}`))
	rrAdminDemo := httptest.NewRecorder()
	mux.ServeHTTP(rrAdminDemo, reqAdminDemo)
	if rrAdminDemo.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for admin demo preset, got %d (%s)", rrAdminDemo.Code, rrAdminDemo.Body.String())
	}

	reqAdminEmailDemo := httptest.NewRequest(http.MethodPost, "/api/v1/auth/demo", strings.NewReader(`{"email":"admin@demo.id"}`))
	rrAdminEmailDemo := httptest.NewRecorder()
	mux.ServeHTTP(rrAdminEmailDemo, reqAdminEmailDemo)
	if rrAdminEmailDemo.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for admin demo email, got %d (%s)", rrAdminEmailDemo.Code, rrAdminEmailDemo.Body.String())
	}
}

