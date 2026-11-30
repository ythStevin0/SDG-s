const envApiBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
const API_BASE =
  envApiBase !== undefined && envApiBase !== ''
    ? envApiBase
    : typeof window !== 'undefined' &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ? ''
      : 'http://localhost:8080';

export interface UserProfile {
  id: string;
  email: string;
  role: 'petani' | 'gudang' | 'pembeli' | 'admin';
  nama: string;
  kabupaten: string;
  namaOrg?: string;
  isDemo?: boolean;
}

export interface CommodityParams {
  kadar_air_maks_pct: number;
  kadar_kotoran_maks_pct?: number;
  kotoran_maks_pct?: number;
  rusak_maks_pct: number;
  susut_per_bulan: number;
  susut_rumah_per_bulan?: number;
  biaya_pengeringan_per_kg: number;
  tarif_sewa_murah: number;
  tarif_sewa_mahal: number;
  fasilitas_wajib: string[];
}

export interface Commodity {
  id: string;
  kode: string;
  nama: string;
  satuan: string;
  params: CommodityParams;
}

export interface HorizonEval {
  horizonWeeks: number;
  days: number;
  qtyEff: number;
  biayaSewa?: number;
  biayaAngkut?: number;
  biayaTetap?: number;
  biayaPengeringan?: number;
  bungaPinjaman?: number;
  totalBiayaSimpan: number;
  pendapatanTahan: number;
  selisihRp: number;
  selisihPct: number;
  selisihLowRp: number;
  titikImpasPerKg: number;
}

export interface DecisionResult {
  recommendation: string;
  bestHorizonWeeks: number;
  pendapatanJualSegera: number;
  pinjamanAwal: number;
  qtySiap: number;
  perluPengeringan: boolean;
  susutPengeringanKg: number;
  best: HorizonEval;
  allHorizons: HorizonEval[];
  summarySentence: string;
}

export interface PanjarResult {
  hargaPanjarPerKg: number;
  pendapatanPanjarRp: number;
  pendapatanTahanRp: number;
  selisihTerhadapTahanRp: number;
  diskonTerhadapPasarPct: number;
  tunaiHariIniPanjarRp: number;
  tunaiHariIniSrgRp: number;
}

export interface AIExplanation {
  ringkasan: string;
  alasan: string[];
  langkah_berikut: string[];
  peringatan: string | null;
  fallback_used: boolean;
}

export interface PriceSeriesPoint {
  tanggal: string;
  hargaPerKg: number;
}

export interface SimResponse {
  latestPrice: number;
  region?: string;
  series?: PriceSeriesPoint[];
  decision: DecisionResult;
  panjar?: PanjarResult | null;
  forecast?: {
    selectedModel: string;
    mapePct: number;
    dataPointsCount?: number;
    lastDate?: string;
    lowConfidence?: boolean;
    predictions: { horizonWeeks: number; pricePoint: number; priceLow: number; priceHigh: number }[];
  };
  readiness?: {
    status: string;
    reasons: string[];
    actions: string[];
  };
  offlineMode?: boolean;
}

export function getStoredToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('simpanjual_jwt');
}

export function setStoredToken(tok: string | null) {
  if (typeof localStorage === 'undefined') return;
  if (tok) localStorage.setItem('simpanjual_jwt', tok);
  else localStorage.removeItem('simpanjual_jwt');
}

export function formatRp(n: number, plus = false): string {
  const r = Math.round(n);
  if (r < 0) return `-Rp${Math.abs(r).toLocaleString('id-ID')}`;
  return `${plus && r > 0 ? '+' : ''}Rp${r.toLocaleString('id-ID')}`;
}

export function formatKg(n: number): string {
  if (Number.isInteger(n)) return `${n.toLocaleString('id-ID')} kg`;
  return `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg`;
}

export function generateSeasonalSeries(basePrice: number, amp: number, weeks = 64): number[] {
  return Array.from({ length: weeks }, (_, i) => {
    const phase = (2 * Math.PI * (i % 26)) / 26;
    const seasonal = Math.sin(phase - Math.PI / 3) * amp;
    const noise = Math.cos(i * 1.7) * (amp * 0.14);
    const trend = i * 4.5;
    return Math.round((basePrice + seasonal + noise + trend) / 50) * 50;
  });
}

const offlinePriceSeries: Record<string, number[]> = {
  jagung: generateSeasonalSeries(4950, 550, 64),
  gabah: generateSeasonalSeries(6400, 650, 64),
};

export function registerOfflineCommoditySeries(kode: string, basePrice = 9200) {
  const k = kode.trim().toLowerCase();
  offlinePriceSeries[k] = generateSeasonalSeries(basePrice, basePrice * 0.08, 64);
}

function predictWma4(series: number[], horizon: number): number[] {
  const recent = series.slice(Math.max(0, series.length - 4));
  const allWeights = [0.1, 0.2, 0.3, 0.4];
  const weights = allWeights.slice(4 - recent.length);
  let wSum = 0;
  let weighted = 0;
  for (let i = 0; i < recent.length; i++) {
    wSum += weights[i];
    weighted += recent[i] * weights[i];
  }
  const level = weighted / wSum;
  return Array.from({ length: horizon }, () => level);
}

function fitAndPredictHoltDamped(series: number[], horizon: number, phi: number): number[] {
  if (series.length < 3) return predictWma4(series, horizon);
  const alphas = [0.2, 0.5, 0.8];
  const betas = [0.1, 0.3, 0.5];
  let bestErr = Number.POSITIVE_INFINITY;
  let bestLevel = series[series.length - 1];
  let bestTrend = 0;

  for (const alpha of alphas) {
    for (const beta of betas) {
      let level = series[0];
      let trend = series[1] - series[0];
      let sqErr = 0;
      for (let i = 1; i < series.length; i++) {
        const forecast1 = level + phi * trend;
        const err = series[i] - forecast1;
        sqErr += err * err;
        const nextLevel = alpha * series[i] + (1 - alpha) * (level + phi * trend);
        const nextTrend = beta * (nextLevel - level) + (1 - beta) * phi * trend;
        level = nextLevel;
        trend = nextTrend;
      }
      if (sqErr < bestErr) {
        bestErr = sqErr;
        bestLevel = level;
        bestTrend = trend;
      }
    }
  }

  const out: number[] = [];
  let phiSum = 0;
  for (let h = 1; h <= horizon; h++) {
    phiSum += Math.pow(phi, h);
    out.push(Math.max(0, bestLevel + phiSum * bestTrend));
  }
  return out;
}

function predictSeasonalMa(series: number[], horizon: number, period: number): number[] {
  if (series.length < period + 4) return predictWma4(series, horizon);
  const meanAll = series.reduce((a, b) => a + b, 0) / series.length;
  const recentLevel = series.slice(-4).reduce((a, b) => a + b, 0) / 4;
  const currentIdx = series.length - 1;
  const currentPhase = currentIdx % period;
  const phaseSums = Array<number>(period).fill(0);
  const phaseCounts = Array<number>(period).fill(0);

  for (let i = 0; i < series.length; i++) {
    const p = i % period;
    phaseSums[p] += series[i] / meanAll;
    phaseCounts[p]++;
  }
  const phaseIndex = phaseSums.map((s, p) => (phaseCounts[p] > 0 ? s / phaseCounts[p] : 1));
  const currentFactor = phaseIndex[currentPhase] === 0 ? 1 : phaseIndex[currentPhase];
  const deseasonalized = recentLevel / currentFactor;

  return Array.from({ length: horizon }, (_, i) => {
    const targetPhase = (currentIdx + i + 1) % period;
    const factor = phaseIndex[targetPhase] === 0 ? 1 : phaseIndex[targetPhase];
    return Math.max(0, deseasonalized * factor);
  });
}

function runForecastModel(model: string, series: number[], horizon: number): number[] {
  if (model === 'WMA-4') return predictWma4(series, horizon);
  if (model === 'Holt-Damped') return fitAndPredictHoltDamped(series, horizon, 0.9);
  return predictSeasonalMa(series, horizon, 26);
}

export function generatePriceForecast(values: number[]) {
  const candidates = values.length >= 52 ? ['WMA-4', 'Holt-Damped', 'Seasonal-MA'] : ['WMA-4', 'Holt-Damped'];
  const horizons = [4, 8, 12];
  const minTrain = Math.min(20, Math.max(6, Math.floor(values.length / 2)));
  const maxOrigin = values.length - 12;

  let selectedModel = candidates[0];
  let bestMape = Number.POSITIVE_INFINITY;
  const bestRmse: Record<number, number> = { 4: 0, 8: 0, 12: 0 };

  if (maxOrigin > minTrain) {
    for (const model of candidates) {
      let totalAbsPct = 0;
      let countErr = 0;
      const sqErrs: Record<number, number[]> = { 4: [], 8: [], 12: [] };
      for (let origin = minTrain; origin <= maxOrigin; origin++) {
        const train = values.slice(0, origin);
        const preds = runForecastModel(model, train, 12);
        for (const h of horizons) {
          const actual = values[origin + h - 1];
          const pred = preds[h - 1];
          if (actual > 0) {
            totalAbsPct += Math.abs(actual - pred) / actual;
            countErr++;
          }
          const diff = actual - pred;
          sqErrs[h].push(diff * diff);
        }
      }
      const mape = countErr > 0 ? (totalAbsPct / countErr) * 100 : 15;
      if (mape < bestMape) {
        bestMape = mape;
        selectedModel = model;
        for (const h of horizons) {
          const arr = sqErrs[h];
          const sumSq = arr.reduce((a, b) => a + b, 0);
          bestRmse[h] = Math.sqrt(sumSq / Math.max(1, arr.length));
        }
      }
    }
  } else {
    bestMape = 12;
    const latest = values[values.length - 1];
    bestRmse[4] = latest * 0.06;
    bestRmse[8] = latest * 0.09;
    bestRmse[12] = latest * 0.12;
  }

  const finalPreds = runForecastModel(selectedModel, values, 12);
  const z80 = 1.28;
  const predictions = horizons.map((h) => {
    const point = Math.round(finalPreds[h - 1]);
    const margin = z80 * bestRmse[h];
    return {
      horizonWeeks: h,
      pricePoint: point,
      priceLow: Math.max(0, Math.round(point - margin)),
      priceHigh: Math.round(point + margin),
    };
  });

  return {
    latestPrice: values[values.length - 1],
    selectedModel,
    mapePct: Math.round(bestMape * 10) / 10,
    dataPointsCount: values.length,
    lowConfidence: values.length < 26,
    predictions,
  };
}

export function extractWaOfferLocal(rawText: string): {
  jenis: 'panjar' | 'pembelian';
  harga_per_kg: number | null;
  harga_total_borongan: number | null;
  jumlah_kg: number | null;
  field_tidak_pasti: string[];
  catatan: string;
} {
  let perKg: number | null = null;
  let borongan: number | null = null;
  const priceMatch = rawText.match(/(?:Rp\.?\s*)?([\d.,]+)\s*(rb|ribu|jt|juta)?/i);
  if (priceMatch) {
    const raw = Number(priceMatch[1].replace(/\./g, '').replace(',', '.'));
    const unit = (priceMatch[2] || '').toLowerCase();
    const mult = unit === 'jt' || unit === 'juta' ? 1000000 : unit === 'rb' || unit === 'ribu' ? 1000 : 1;
    const parsed = Math.round(raw * mult);
    if (parsed > 200000) borongan = parsed;
    else if (parsed >= 500 && parsed <= 200000) perKg = parsed;
  }

  let jumlahKg: number | null = null;
  const qtyMatch = rawText.match(/([\d.,]+)\s*(ton|kuintal|kwintal|karung|kg)\b/i);
  if (qtyMatch) {
    const qRaw = Number(qtyMatch[1].replace(/\./g, '').replace(',', '.'));
    const qUnit = qtyMatch[2].toLowerCase();
    const qMult =
      qUnit === 'ton' ? 1000 : qUnit === 'kuintal' || qUnit === 'kwintal' ? 100 : qUnit === 'karung' ? 50 : 1;
    if (qRaw > 0) jumlahKg = Math.round(qRaw * qMult);
  }

  const uncertain: string[] = [];
  if (perKg === null && borongan === null) uncertain.push('harga');
  if (jumlahKg === null) uncertain.push('jumlah_kg');
  const jenis = /panjar|ijon|tebas/i.test(rawText) ? 'panjar' : 'pembelian';
  return {
    jenis,
    harga_per_kg: perKg,
    harga_total_borongan: borongan,
    jumlah_kg: jumlahKg,
    field_tidak_pasti: uncertain,
    catatan: jumlahKg ? `Volume terdeteksi ${formatKg(jumlahKg)} dari pesan.` : 'Pembacaan lokal dari teks WhatsApp.',
  };
}

export function localSimulate(params: {
  commodityKode: string;
  commodity?: Commodity;
  region?: string;
  qtyKg: number;
  kadarAirAktual: number;
  kotoranPct?: number;
  rusakPct?: number;
  useSrgLoan: boolean;
  hargaPanjarPerKg: number;
  panjarMode?: 'per_kg' | 'borongan';
  totalBoronganRp?: number;
  tarifSewaPerKgHari?: number;
  biayaAngkutPerKg?: number;
  biayaTetap?: number;
  biayaPengeringanPerKg?: number;
  susutPerBulan?: number;
  bungaTahunan?: number;
}): SimResponse {
  const cp = params.commodity?.params;
  const ambang = cp?.kadar_air_maks_pct ?? (params.commodityKode === 'gabah' ? 14 : 15);
  const maxKotoran = cp?.kotoran_maks_pct ?? cp?.kadar_kotoran_maks_pct ?? 3;
  const maxRusak = cp?.rusak_maks_pct ?? 5;
  const susutPerBulan =
    params.susutPerBulan !== undefined && params.susutPerBulan >= 0
      ? params.susutPerBulan
      : cp?.susut_per_bulan ?? 0.005;
  const biayaKeringRate =
    params.biayaPengeringanPerKg !== undefined && params.biayaPengeringanPerKg >= 0
      ? params.biayaPengeringanPerKg
      : cp?.biaya_pengeringan_per_kg ?? 150;
  const values = offlinePriceSeries[params.commodityKode] ?? generateSeasonalSeries(5500, 500, 64);
  const baseDate = new Date('2025-09-01T00:00:00Z');
  const series: PriceSeriesPoint[] = values.map((hargaPerKg, idx) => {
    const dt = new Date(baseDate.getTime() + idx * 7 * 86400000);
    return { tanggal: dt.toISOString().slice(0, 10), hargaPerKg };
  });
  const { latestPrice, selectedModel, mapePct, dataPointsCount, lowConfidence, predictions } =
    generatePriceForecast(values);

  const qtyKg = Math.max(100, params.qtyKg || 5000);
  const ka = Math.max(10, Math.min(35, params.kadarAirAktual || ambang));
  const perluPengeringan = ka > ambang;
  const qtySiapRaw = perluPengeringan ? qtyKg * ((100 - ka) / (100 - ambang)) : qtyKg;
  const qtySiap = Math.round(qtySiapRaw * 100) / 100;
  const susutPengeringanKg = Math.round((qtyKg - qtySiapRaw) * 100) / 100;
  const biayaPengeringan = perluPengeringan ? Math.round(qtyKg * biayaKeringRate) : 0;

  const sewaRate = params.tarifSewaPerKgHari && params.tarifSewaPerKgHari > 0 ? params.tarifSewaPerKgHari : 2.5;
  const angkutRate = params.biayaAngkutPerKg !== undefined && params.biayaAngkutPerKg >= 0 ? params.biayaAngkutPerKg : 20;
  const fixedCost = params.biayaTetap !== undefined && params.biayaTetap >= 0 ? Math.round(params.biayaTetap) : 100000;
  const bungaRate = params.bungaTahunan !== undefined && params.bungaTahunan >= 0 ? params.bungaTahunan : 0.06;

  const jRaw = qtyKg * latestPrice;
  const pinjamanAwal = params.useSrgLoan ? Math.round(0.7 * qtySiapRaw * latestPrice) : 0;

  const allHorizons: HorizonEval[] = predictions.map((pred) => {
    const days = pred.horizonWeeks * 7;
    const sCum = 1 - Math.pow(1 - susutPerBulan, days / 30);
    const qEffRaw = qtySiapRaw * (1 - sCum);
    const sewa = Math.round(qtySiapRaw * sewaRate * days);
    const angkut = Math.round(qtySiapRaw * angkutRate);
    const bunga = Math.round(pinjamanAwal * bungaRate * (days / 365));
    const totalCost = biayaPengeringan + sewa + angkut + fixedCost + bunga;
    const holdRev = qEffRaw * pred.pricePoint - totalCost;
    const gain = holdRev - jRaw;
    const lowGain = qEffRaw * pred.priceLow - totalCost - jRaw;
    const breakEven = Math.ceil((jRaw + totalCost) / qEffRaw);

    return {
      horizonWeeks: pred.horizonWeeks,
      days,
      qtyEff: Math.round(qEffRaw * 100) / 100,
      biayaSewa: sewa,
      biayaAngkut: angkut,
      biayaTetap: fixedCost,
      biayaPengeringan,
      bungaPinjaman: bunga,
      totalBiayaSimpan: Math.round(totalCost),
      pendapatanTahan: Math.round(holdRev),
      selisihRp: Math.round(gain),
      selisihPct: Math.round((gain / jRaw) * 10000) / 100,
      selisihLowRp: Math.round(lowGain),
      titikImpasPerKg: breakEven,
    };
  });

  const best = allHorizons.reduce((acc, cur) => (cur.selisihRp > acc.selisihRp ? cur : acc), allHorizons[0]);
  let recommendation = 'JUAL';
  if (best.selisihRp > 0 && best.selisihLowRp > 0) recommendation = 'TAHAN';
  else if (best.selisihRp > 0) recommendation = 'TAHAN_BERISIKO';

  const summarySentence =
    recommendation === 'JUAL'
      ? `Menahan stok belum menutup biaya simpan. Jual sekarang lebih aman kecuali harga naik di atas ${formatRp(best.titikImpasPerKg)}/kg.`
      : `Menahan ${best.horizonWeeks} minggu layak bila harga jual mencapai minimal ${formatRp(best.titikImpasPerKg)}/kg.`;

  const isBorongan = params.panjarMode === 'borongan';
  const pendapatanPanjarRp = isBorongan
    ? Math.round(params.totalBoronganRp && params.totalBoronganRp > 0 ? params.totalBoronganRp : 19000000)
    : Math.round((params.hargaPanjarPerKg > 0 ? params.hargaPanjarPerKg : 3800) * qtyKg);
  const panjarPrice = isBorongan
    ? Math.round(pendapatanPanjarRp / qtyKg)
    : params.hargaPanjarPerKg > 0
      ? params.hargaPanjarPerKg
      : 3800;
  const selisihTerhadapTahanRp = best.pendapatanTahan - pendapatanPanjarRp;

  const kot = params.kotoranPct ?? 2;
  const rsk = params.rusakPct ?? 2.5;
  const reasons: string[] = [];
  const actions: string[] = [];
  if (ka > ambang) {
    reasons.push(`Kadar air ${ka}% melebihi ambang simpan ${ambang}%`);
    actions.push(`Jemur/keringkan hingga kadar air maksimal ${ambang}%`);
  }
  if (kot > maxKotoran) {
    reasons.push(`Kotoran ${kot}% melebihi batas ${maxKotoran}%`);
    actions.push(`Bersihkan/ayak kotoran hingga <= ${maxKotoran}%`);
  }
  if (rsk > maxRusak) {
    reasons.push(`Butir rusak ${rsk}% melebihi batas ${maxRusak}%`);
    actions.push(`Sortir butir rusak hingga <= ${maxRusak}%`);
  }
  const readinessStatus =
    reasons.length === 0 ? 'LAYAK' : ka > ambang + 4 || rsk > maxRusak + 4 ? 'BELUM_LAYAK' : 'PERLU_PERBAIKAN';

  return {
    latestPrice,
    region: params.region || 'Jawa Tengah',
    series,
    decision: {
      recommendation,
      bestHorizonWeeks: best.horizonWeeks,
      pendapatanJualSegera: Math.round(jRaw),
      pinjamanAwal,
      qtySiap,
      perluPengeringan,
      susutPengeringanKg,
      best,
      allHorizons,
      summarySentence,
    },
    panjar: {
      hargaPanjarPerKg: panjarPrice,
      pendapatanPanjarRp,
      pendapatanTahanRp: best.pendapatanTahan,
      selisihTerhadapTahanRp,
      diskonTerhadapPasarPct: Math.round(((latestPrice - panjarPrice) / latestPrice) * 1000) / 10,
      tunaiHariIniPanjarRp: pendapatanPanjarRp,
      tunaiHariIniSrgRp: pinjamanAwal,
    },
    forecast: {
      selectedModel,
      mapePct,
      dataPointsCount,
      lastDate: series[series.length - 1]?.tanggal,
      lowConfidence,
      predictions,
    },
    readiness: {
      status: readinessStatus,
      reasons: reasons.length > 0 ? reasons : ['Seluruh indikator mutu memenuhi standar simpan gudang'],
      actions: actions.length > 0 ? actions : ['Stok siap diajukan ke gudang SRG atau Lot Kolektif Poktan'],
    },
    offlineMode: true,
  };
}

export function localExplainAI(decision: DecisionResult): AIExplanation {
  const beStr = `${formatRp(decision.best.titikImpasPerKg)}/kg`;
  const biayaStr = formatRp(decision.best.totalBiayaSimpan);
  const absSelisihStr = formatRp(Math.abs(decision.best.selisihRp));

  const ringkasan =
    decision.recommendation === 'JUAL'
      ? `Sebaiknya jual sekarang karena perkiraan kenaikan harga belum menutup biaya simpan (${biayaStr}).`
      : `Disarankan menahan selama ${decision.bestHorizonWeeks} minggu dengan perkiraan tambahan hasil ${absSelisihStr} jika harga minimal ${beStr}.`;

  const langkah_berikut =
    decision.recommendation === 'JUAL'
      ? ['Buka daftar kebutuhan pembeli di tab Janji Beli.', 'Bandingkan harga tawar dengan harga pasar hari ini.']
      : ['Periksa kesiapan kadar air stok Anda.', 'Cari gudang terdekat atau gabung Lot Kolektif poktan.'];

  const peringatan =
    decision.recommendation === 'TAHAN_BERISIKO'
      ? 'Prediksi masih memiliki risiko turun di batas bawah. Pantau harga mingguan secara berkala.'
      : null;

  return {
    ringkasan,
    alasan: [
      `Titik impas harga jual setelah simpan adalah ${beStr}.`,
      `Total biaya simpan, angkut, susut, dan bunga tercatat sebesar ${biayaStr}.`,
    ],
    langkah_berikut,
    peringatan,
    fallback_used: true,
  };
}

let backendMarkedDownUntil = 0;

export function resetBackendCircuit() {
  backendMarkedDownUntil = 0;
}

export async function apiFetch<T = Record<string, any>>(
  path: string,
  options: RequestInit & { idempotent?: boolean } = {}
): Promise<T> {
  if (Date.now() < backendMarkedDownUntil) {
    throw new Error('Server Go lokal sedang tidak aktif (Mode Simulasi Mandiri)');
  }

  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  const tok = getStoredToken();
  if (tok && !tok.startsWith('offline-')) {
    headers.set('Authorization', `Bearer ${tok}`);
  }
  if (options.idempotent) {
    headers.set('Idempotency-Key', `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Permintaan gagal (${res.status})`);
    }
    backendMarkedDownUntil = 0;
    return data as T;
  } catch (err) {
    if (err instanceof TypeError || (err instanceof DOMException && err.name === 'AbortError')) {
      backendMarkedDownUntil = Date.now() + 15000;
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
