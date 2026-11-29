import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractWaOfferLocal,
  generatePriceForecast,
  generateSeasonalSeries,
  localSimulate,
} from '../src/api';
import {
  computeStockStatus,
  INITIAL_OFFLINE_WAREHOUSES,
  OFFLINE_COMMODITIES,
  scoreWarehouseOffline,
} from '../src/offlineData';

test('localSimulate computes drying, SRG loan, 3 horizons, and custom cost overrides', () => {
  const jagung = OFFLINE_COMMODITIES[0];
  const sim = localSimulate({
    commodityKode: 'jagung',
    commodity: jagung,
    region: 'Banyumas',
    qtyKg: 5000,
    kadarAirAktual: 18,
    kotoranPct: 2,
    rusakPct: 3,
    useSrgLoan: true,
    hargaPanjarPerKg: 3800,
    tarifSewaPerKgHari: 2.5,
    biayaAngkutPerKg: 20,
    biayaTetap: 100000,
  });

  assert.equal(sim.offlineMode, true);
  assert.equal(sim.readiness?.status, 'PERLU_PERBAIKAN');
  assert.equal(sim.decision.allHorizons.length, 3);
  assert.equal(sim.forecast?.predictions.length, 3);
  assert.equal(sim.forecast?.lowConfidence, false);
  // 5000 * (100 - 18) / (100 - 15) = 4823.53 kg
  assert.ok(Math.abs(sim.decision.qtySiap - 4823.53) < 0.05);
  assert.ok(Math.abs(sim.decision.susutPengeringanKg - 176.47) < 0.05);
  assert.equal(sim.decision.best.biayaPengeringan, 750000);
  assert.ok(sim.decision.pinjamanAwal > 0);
  assert.ok(sim.decision.best.titikImpasPerKg > sim.latestPrice);

  const customSim = localSimulate({
    commodityKode: 'jagung',
    commodity: jagung,
    qtyKg: 5000,
    kadarAirAktual: 18,
    useSrgLoan: false,
    hargaPanjarPerKg: 3800,
    biayaTetap: 350000,
    biayaPengeringanPerKg: 200,
    susutPerBulan: 0.02,
  });
  assert.equal(customSim.decision.pinjamanAwal, 0);
  assert.equal(customSim.decision.best.biayaPengeringan, 1000000);
  assert.ok(customSim.decision.best.totalBiayaSimpan > sim.decision.best.totalBiayaSimpan);
});

test('localSimulate readiness classification covers LAYAK, PERLU_PERBAIKAN, and BELUM_LAYAK', () => {
  const jagung = OFFLINE_COMMODITIES[0];
  const ready = localSimulate({
    commodityKode: 'jagung',
    commodity: jagung,
    qtyKg: 3000,
    kadarAirAktual: 14,
    kotoranPct: 2,
    rusakPct: 2,
    useSrgLoan: true,
    hargaPanjarPerKg: 3800,
  });
  assert.equal(ready.readiness?.status, 'LAYAK');

  const severe = localSimulate({
    commodityKode: 'jagung',
    commodity: jagung,
    qtyKg: 3000,
    kadarAirAktual: 14,
    kotoranPct: 4.5,
    rusakPct: 9.5,
    useSrgLoan: false,
    hargaPanjarPerKg: 3800,
  });
  assert.equal(severe.readiness?.status, 'BELUM_LAYAK');
  assert.ok((severe.readiness?.reasons.length ?? 0) >= 2);
});

test('generatePriceForecast supports seasonal confidence and short-series lowConfidence flag', () => {
  const full = generatePriceForecast(generateSeasonalSeries(5200, 480, 64));
  assert.equal(full.predictions.length, 3);
  assert.equal(full.lowConfidence, false);
  assert.ok(['WMA-4', 'Holt-Damped', 'Seasonal-MA'].includes(full.selectedModel));
  assert.ok(full.predictions.every((p) => p.priceLow <= p.pricePoint && p.pricePoint <= p.priceHigh));

  const shortSeries = generatePriceForecast(generateSeasonalSeries(5200, 480, 20));
  assert.equal(shortSeries.predictions.length, 3);
  assert.equal(shortSeries.lowConfidence, true);
});

test('scoreWarehouseOffline validates eligibility, SRG bonus, and 5-part breakdown consistency', () => {
  const jagung = OFFLINE_COMMODITIES[0];
  const srgWh = INITIAL_OFFLINE_WAREHOUSES[0];
  const scoreSrg = scoreWarehouseOffline(srgWh, 'jagung', jagung.params, 5000, 'Banyumas');

  assert.equal(scoreSrg.isEligible, true);
  assert.ok(scoreSrg.breakdown);
  const sum =
    scoreSrg.breakdown.fasilitasWajib +
    scoreSrg.breakdown.kondisiDanSrg +
    scoreSrg.breakdown.jarak +
    scoreSrg.breakdown.tarif +
    scoreSrg.breakdown.kapasitas;
  assert.equal(scoreSrg.totalScore, Math.min(100, Math.max(0, Math.floor(sum + 0.5))));

  const gabahOnlyWh = INITIAL_OFFLINE_WAREHOUSES[2];
  const wrongComm = scoreWarehouseOffline(gabahOnlyWh, 'jagung', jagung.params, 5000, 'Purbalingga');
  assert.equal(wrongComm.isEligible, false);
  assert.equal(wrongComm.totalScore, 0);

  const oversized = scoreWarehouseOffline(srgWh, 'jagung', jagung.params, srgWh.tersediaKg + 1000, 'Banyumas');
  assert.equal(oversized.isEligible, false);
});

test('computeStockStatus tracks allocation transitions consistently', () => {
  assert.equal(computeStockStatus(5000, 0, 5000), 'terjual');
  assert.equal(computeStockStatus(5000, 0, 0), 'tersedia');
  assert.equal(computeStockStatus(5000, 5000, 0), 'teralokasi_penuh');
  assert.equal(computeStockStatus(5000, 2000, 1000), 'teralokasi_sebagian');
});

test('extractWaOfferLocal parses per-kg, borongan, and volume units from WhatsApp text', () => {
  const perKg = extractWaOfferLocal('Siap panjar Rp 3.800/kg untuk 5 ton jagung kering besok');
  assert.equal(perKg.jenis, 'panjar');
  assert.equal(perKg.harga_per_kg, 3800);
  assert.equal(perKg.harga_total_borongan, null);
  assert.equal(perKg.jumlah_kg, 5000);

  const borongan = extractWaOfferLocal('Ambil semua 25 jt borongan, perkiraan 6 ton langsung angkut');
  assert.equal(borongan.jenis, 'pembelian');
  assert.equal(borongan.harga_per_kg, null);
  assert.equal(borongan.harga_total_borongan, 25000000);
  assert.equal(borongan.jumlah_kg, 6000);
});
