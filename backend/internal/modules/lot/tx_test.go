package lot

import (
	"math"
	"testing"
)

func TestAllocateProRata(t *testing.T) {
	full := AllocateProRata([]float64{4000, 2000}, 6000)
	if len(full) != 2 || full[0] != 4000 || full[1] != 2000 {
		t.Fatalf("expected full allocation [4000 2000], got %v", full)
	}

	partial := AllocateProRata([]float64{4000, 2000}, 4500)
	if len(partial) != 2 || partial[0] != 3000 || partial[1] != 1500 {
		t.Fatalf("expected proportional partial [3000 1500], got %v", partial)
	}

	uneven := AllocateProRata([]float64{4000, 2000}, 4000)
	sum := math.Round((uneven[0]+uneven[1])*100) / 100
	if sum != 4000 {
		t.Fatalf("expected exact conserved total 4000, got %.2f (%v)", sum, uneven)
	}
}

func TestComputeStockStatus(t *testing.T) {
	if got := ComputeStockStatus(5000, 0, 0); got != "tersedia" {
		t.Fatalf("expected tersedia, got %s", got)
	}
	if got := ComputeStockStatus(5000, 2000, 0); got != "teralokasi_sebagian" {
		t.Fatalf("expected teralokasi_sebagian, got %s", got)
	}
	if got := ComputeStockStatus(5000, 5000, 0); got != "teralokasi_penuh" {
		t.Fatalf("expected teralokasi_penuh, got %s", got)
	}
	if got := ComputeStockStatus(5000, 0, 5000); got != "terjual" {
		t.Fatalf("expected terjual, got %s", got)
	}
}

func TestMaskPhone(t *testing.T) {
	num := "6281234567890"
	if got := MaskPhone(&num, false, false); got == nil || *got != "62812****90" {
		t.Fatalf("expected masked phone 62812****90, got %v", got)
	}
	if got := MaskPhone(&num, true, false); got == nil || *got != num {
		t.Fatalf("expected unmasked demo phone, got %v", got)
	}
	if got := MaskPhone(&num, false, true); got == nil || *got != num {
		t.Fatalf("expected unmasked approved phone, got %v", got)
	}
	if got := MaskPhone(nil, false, false); got != nil {
		t.Fatalf("expected nil for nil phone, got %v", *got)
	}
}

