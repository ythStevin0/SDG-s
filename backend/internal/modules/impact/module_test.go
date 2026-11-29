package impact

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"simpanjual/backend/internal/platform/cache"
)

func TestLivenessHealthz(t *testing.T) {
	m := NewModule(nil, cache.NewTTLCache())
	mux := http.NewServeMux()
	m.RegisterRoutes(mux)

	rr := httptest.NewRecorder()
	mux.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 on /healthz, got %d", rr.Code)
	}
	var payload struct {
		Status    string `json:"status"`
		UptimeSec int    `json:"uptimeSec"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid JSON response: %v", err)
	}
	if payload.Status != "alive" || payload.UptimeSec < 0 {
		t.Fatalf("unexpected healthz payload: %+v", payload)
	}
}

