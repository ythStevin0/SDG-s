import { Commodity, CommodityParams, localSimulate, SimResponse, UserProfile } from './api';

export interface StockItem {
  id: string;
  ownerId?: string;
  commodityKode: string;
  commodityNama: string;
  qtyKg: number;
  reservedKg: number;
  soldKg: number;
  freeKg: number;
  kadarAir: number;
  kotoranPct?: number;
  rusakPct?: number;
  tglPanen: string;
  kabupaten: string;
  status: string;
  catatan?: string;
}

export interface WarehouseItem {
  id: string;
  nama: string;
  kabupaten: string;
  lat: number;
  lng: number;
  kapasitasKg: number;
  tersediaKg: number;
  tarifPerKgHari: number;
  minVolumeKg: number;
  minHari: number;
  isSrg: boolean;
  komoditasDiterima: string[];
  checklist: Record<string, boolean>;
  kontakWa?: string;
  score: {
    isEligible: boolean;
    totalScore: number;
    distanceKm: number;
    ineligibleReason?: string;
    breakdown?: {
      fasilitasWajib: number;
      kondisiDanSrg: number;
      jarak: number;
      tarif: number;
      kapasitas: number;
    };
  };
}

export interface LotContributionItem {
  id: string;
  userNama: string;
  stockId?: string;
  qtyKg: number;
  sharePct: number;
}

export interface LotItem {
  id: string;
  groupId: string;
  groupNama: string;
  kodeGabung: string;
  isKetua?: boolean;
  commodityKode: string;
  commodityNama: string;
  targetKg: number;
  terkumpulKg: number;
  progressPct: number;
  status: string;
  warehouseNama?: string;
  contributions?: LotContributionItem[];
}

export interface DemandItem {
  id: string;
  buyerNama: string;
  buyerOrg?: string;
  commodityKode: string;
  commodityNama: string;
  qtyKg: number;
  terpenuhiKg: number;
  sisaKuotaKg: number;
  progressPct: number;
  hargaAcuan: number;
  dibutuhkanPada: string;
  kabupaten: string;
  kadarAirMaksPct?: number;
  catatanMutu?: string;
}

export interface RentalItem {
  id: string;
  stockId?: string;
  lotId?: string;
  warehouseId?: string;
  requesterNama: string;
  warehouseNama: string;
  qtyKg: number;
  hari: number;
  estimasiBiaya?: number;
  kontakWa?: string;
  status: string;
  alasanTolak?: string;
}

export interface SaleItem {
  id: string;
  stockId?: string;
  lotId?: string;
  demandId?: string;
  commodityKode?: string;
  sellerNama: string;
  buyerNama?: string;
  buyerNoWa?: string;
  commodityNama: string;
  qtyKg: number;
  hargaTawar: number;
  status: string;
  alasanTolak?: string;
}

export const JATENG_COORDS: Record<string, [number, number]> = {
  Banyumas: [-7.4502, 109.1623],
  Cilacap: [-7.7188, 109.0154],
  Purbalingga: [-7.3881, 109.3639],
  Banjarnegara: [-7.3987, 109.6967],
  Kebumen: [-7.6691, 109.6531],
  Brebes: [-6.8706, 109.0442],
  Tegal: [-6.9932, 109.1376],
  Pemalang: [-6.8894, 109.3806],
  Demak: [-6.8909, 110.6396],
};

export const DEMO_USERS: Record<string, UserProfile> = {
  petani: {
    id: 'u-petani',
    email: 'petani@demo.id',
    role: 'petani',
    nama: 'Pak Slamet',
    kabupaten: 'Banyumas',
    isDemo: true,
  },
  poktan: {
    id: 'u-poktan',
    email: 'poktan@demo.id',
    role: 'petani',
    nama: 'Bu Rini (Ketua Poktan)',
    kabupaten: 'Banyumas',
    namaOrg: 'Poktan Tani Jaya',
    isDemo: true,
  },
  gudang: {
    id: 'u-gudang',
    email: 'gudang@demo.id',
    role: 'gudang',
    nama: 'Pak Joko (Pengelola SRG)',
    kabupaten: 'Banyumas',
    namaOrg: 'Gudang SRG Banyumas',
    isDemo: true,
  },
  pembeli: {
    id: 'u-pembeli',
    email: 'pembeli@demo.id',
    role: 'pembeli',
    nama: 'Koperasi & SPPG Mitra Banyumas',
    kabupaten: 'Banyumas',
    namaOrg: 'Koperasi Pangan Banyumas',
    isDemo: true,
  },
  admin: {
    id: 'u-admin',
    email: 'admin@demo.id',
    role: 'admin',
    nama: 'Admin SimpanJual',
    kabupaten: 'Banyumas',
    isDemo: true,
  },
};

export const OFFLINE_COMMODITIES: Commodity[] = [
  {
    id: 'c-jagung',
    kode: 'jagung',
    nama: 'Jagung Pipil',
    satuan: 'kg',
    params: {
      kadar_air_maks_pct: 15,
      kotoran_maks_pct: 3,
      rusak_maks_pct: 5,
      susut_per_bulan: 0.005,
      susut_rumah_per_bulan: 0.03,
      biaya_pengeringan_per_kg: 150,
      tarif_sewa_murah: 1,
      tarif_sewa_mahal: 8,
      fasilitas_wajib: ['ventilasi', 'lantai_palet_kering', 'kontrol_hama'],
    },
  },
  {
    id: 'c-gabah',
    kode: 'gabah',
    nama: 'Gabah Kering Giling (GKG)',
    satuan: 'kg',
    params: {
      kadar_air_maks_pct: 14,
      kotoran_maks_pct: 3,
      rusak_maks_pct: 5,
      susut_per_bulan: 0.005,
      susut_rumah_per_bulan: 0.025,
      biaya_pengeringan_per_kg: 150,
      tarif_sewa_murah: 1,
      tarif_sewa_mahal: 8,
      fasilitas_wajib: ['ventilasi', 'lantai_palet_kering', 'kontrol_hama'],
    },
  },
];

export const INITIAL_OFFLINE_STOCKS: StockItem[] = [
  {
    id: 'st-1',
    ownerId: 'u-petani',
    commodityKode: 'jagung',
    commodityNama: 'Jagung Pipil',
    qtyKg: 5000,
    reservedKg: 0,
    soldKg: 0,
    freeKg: 5000,
    kadarAir: 14.5,
    tglPanen: '2026-11-20',
    kabupaten: 'Banyumas',
    status: 'tersedia',
    catatan: 'Panen blok sawah Sokaraja, jagung pipil kuning',
  },
  {
    id: 'st-2',
    ownerId: 'u-petani',
    commodityKode: 'gabah',
    commodityNama: 'Gabah Kering Giling (GKG)',
    qtyKg: 4000,
    reservedKg: 0,
    soldKg: 0,
    freeKg: 4000,
    kadarAir: 21.5,
    tglPanen: '2026-11-22',
    kabupaten: 'Banyumas',
    status: 'tersedia',
    catatan: 'Gabah panen basah, perlu dijemur ke standar 14%',
  },
  {
    id: 'st-3',
    ownerId: 'u-poktan',
    commodityKode: 'jagung',
    commodityNama: 'Jagung Pipil',
    qtyKg: 6000,
    reservedKg: 6000,
    soldKg: 0,
    freeKg: 0,
    kadarAir: 14.0,
    tglPanen: '2026-11-18',
    kabupaten: 'Banyumas',
    status: 'teralokasi_penuh',
    catatan: 'Stok himpunan anggota Poktan Tani Jaya',
  },
];

export const INITIAL_OFFLINE_WAREHOUSES: WarehouseItem[] = [
  {
    id: 'wh-1',
    nama: 'Gudang SRG Banyumas (Data Ilustrasi)',
    kabupaten: 'Banyumas',
    lat: -7.4314,
    lng: 109.2478,
    kapasitasKg: 100000,
    tersediaKg: 82000,
    tarifPerKgHari: 2.5,
    minVolumeKg: 5000,
    minHari: 30,
    isSrg: true,
    komoditasDiterima: ['jagung', 'gabah'],
    kontakWa: '6281234567803',
    checklist: {
      atap_tidak_bocor: true,
      ventilasi: true,
      lantai_palet_kering: true,
      kontrol_hama: true,
      alat_ukur_ka: true,
      keamanan_suhu: true,
    },
    score: { isEligible: true, totalScore: 95, distanceKm: 11.4 },
  },
  {
    id: 'wh-2',
    nama: 'Gudang Koperasi Tani Makmur Cilacap (Data Ilustrasi)',
    kabupaten: 'Cilacap',
    lat: -7.7188,
    lng: 109.0154,
    kapasitasKg: 60000,
    tersediaKg: 45000,
    tarifPerKgHari: 3.0,
    minVolumeKg: 2000,
    minHari: 14,
    isSrg: false,
    komoditasDiterima: ['jagung', 'gabah'],
    kontakWa: '6281234567803',
    checklist: {
      atap_tidak_bocor: true,
      ventilasi: true,
      lantai_palet_kering: true,
      kontrol_hama: true,
      alat_ukur_ka: false,
      keamanan_suhu: false,
    },
    score: { isEligible: true, totalScore: 81, distanceKm: 38.2 },
  },
  {
    id: 'wh-3',
    nama: 'Penggilingan & Lumbung Purbalingga (Data Ilustrasi)',
    kabupaten: 'Purbalingga',
    lat: -7.3881,
    lng: 109.3639,
    kapasitasKg: 40000,
    tersediaKg: 28000,
    tarifPerKgHari: 3.5,
    minVolumeKg: 1000,
    minHari: 14,
    isSrg: false,
    komoditasDiterima: ['gabah'],
    kontakWa: '6281234567803',
    checklist: {
      atap_tidak_bocor: true,
      ventilasi: true,
      lantai_palet_kering: true,
      kontrol_hama: false,
      alat_ukur_ka: true,
      keamanan_suhu: false,
    },
    score: {
      isEligible: false,
      totalScore: 0,
      distanceKm: 24.8,
      ineligibleReason: 'Tidak menerima komoditas jagung',
    },
  },
  {
    id: 'wh-4',
    nama: 'Gudang Agribisnis Brebes (Data Ilustrasi)',
    kabupaten: 'Brebes',
    lat: -6.8706,
    lng: 109.0442,
    kapasitasKg: 80000,
    tersediaKg: 60000,
    tarifPerKgHari: 4.0,
    minVolumeKg: 3000,
    minHari: 30,
    isSrg: true,
    komoditasDiterima: ['jagung', 'gabah'],
    kontakWa: '6281234567803',
    checklist: {
      atap_tidak_bocor: true,
      ventilasi: true,
      lantai_palet_kering: true,
      kontrol_hama: true,
      alat_ukur_ka: false,
      keamanan_suhu: false,
    },
    score: { isEligible: true, totalScore: 79, distanceKm: 85.9 },
  },
];

export const INITIAL_OFFLINE_LOTS: LotItem[] = [
  {
    id: 'lot-1',
    groupId: 'grp-1',
    groupNama: 'Poktan Tani Jaya Banyumas',
    kodeGabung: 'TANIJAYA',
    isKetua: true,
    commodityKode: 'jagung',
    commodityNama: 'Jagung Pipil',
    targetKg: 10000,
    terkumpulKg: 6000,
    progressPct: 60,
    status: 'mengumpulkan',
    warehouseNama: 'Gudang SRG Banyumas (Data Ilustrasi)',
    contributions: [
      { id: 'lc-1', userNama: 'Bu Rini (Ketua Poktan)', stockId: 'st-3', qtyKg: 6000, sharePct: 100 },
    ],
  },
];

export const INITIAL_OFFLINE_DEMANDS: DemandItem[] = [
  {
    id: 'dem-1',
    buyerNama: 'Koperasi & SPPG Mitra Banyumas',
    buyerOrg: 'Koperasi Pangan Banyumas',
    commodityKode: 'jagung',
    commodityNama: 'Jagung Pipil',
    qtyKg: 15000,
    terpenuhiKg: 3000,
    sisaKuotaKg: 12000,
    progressPct: 20,
    hargaAcuan: 5850,
    dibutuhkanPada: '2027-01-15',
    kabupaten: 'Banyumas',
    catatanMutu: 'Jagung pipil kering bersih bebas jamur (KA <= 15%)',
  },
  {
    id: 'dem-2',
    buyerNama: 'Koperasi & SPPG Mitra Banyumas',
    buyerOrg: 'Koperasi Pangan Banyumas',
    commodityKode: 'gabah',
    commodityNama: 'Gabah Kering Giling (GKG)',
    qtyKg: 20000,
    terpenuhiKg: 5000,
    sisaKuotaKg: 15000,
    progressPct: 25,
    hargaAcuan: 7200,
    dibutuhkanPada: '2027-01-20',
    kabupaten: 'Banyumas',
    catatanMutu: 'Gabah Kering Giling standar RMU/SPPG (KA <= 14%)',
  },
  {
    id: 'dem-3',
    buyerNama: 'Koperasi & SPPG Mitra Banyumas',
    buyerOrg: 'Koperasi Pangan Banyumas',
    commodityKode: 'jagung',
    commodityNama: 'Jagung Pipil',
    qtyKg: 8000,
    terpenuhiKg: 0,
    sisaKuotaKg: 8000,
    progressPct: 0,
    hargaAcuan: 5650,
    dibutuhkanPada: '2026-12-28',
    kabupaten: 'Cilacap',
    catatanMutu: 'Pasokan pakan ternak koperasi',
  },
  {
    id: 'dem-4',
    buyerNama: 'Koperasi & SPPG Mitra Banyumas',
    buyerOrg: 'Koperasi Pangan Banyumas',
    commodityKode: 'gabah',
    commodityNama: 'Gabah Kering Giling (GKG)',
    qtyKg: 12000,
    terpenuhiKg: 2000,
    sisaKuotaKg: 10000,
    progressPct: 16.7,
    hargaAcuan: 7050,
    dibutuhkanPada: '2027-01-10',
    kabupaten: 'Purbalingga',
    catatanMutu: 'Kebutuhan beras dapur SPPG regional',
  },
];

export function computeStockStatus(qty: number, reserved: number, sold: number): string {
  if (sold >= qty) return 'terjual';
  if (qty - reserved - sold <= 0) return 'teralokasi_penuh';
  if (reserved > 0 || sold > 0) return 'teralokasi_sebagian';
  return 'tersedia';
}

export function scoreWarehouseOffline(
  wh: WarehouseItem,
  commodityCode: string,
  params: CommodityParams,
  qtyDibutuhkan: number,
  farmerKab: string
): WarehouseItem['score'] {
  const [fLat, fLng] = JATENG_COORDS[farmerKab] || [-7.4502, 109.1623];
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(wh.lat - fLat);
  const dLng = toRad(wh.lng - fLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(fLat)) * Math.cos(toRad(wh.lat)) * Math.sin(dLng / 2) ** 2;
  const distanceKm = Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * 1.3 * 10) / 10;

  if (!wh.komoditasDiterima.some((c) => c.toLowerCase() === commodityCode.toLowerCase())) {
    return {
      isEligible: false,
      totalScore: 0,
      distanceKm,
      ineligibleReason: `Tidak menerima komoditas ${commodityCode}`,
    };
  }
  if (wh.tersediaKg < qtyDibutuhkan) {
    return {
      isEligible: false,
      totalScore: 0,
      distanceKm,
      ineligibleReason: `Kapasitas tersedia (${Math.round(wh.tersediaKg).toLocaleString('id-ID')} kg) kurang dari kebutuhan`,
    };
  }

  const round1 = (v: number) => Math.round(v * 10) / 10;
  const jsRound = (v: number) => Math.floor(v + 0.5);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  const req = params.fasilitas_wajib || [];
  const reqMet = req.filter((k) => Boolean(wh.checklist[k])).length;
  const fasilitasWajib = req.length > 0 ? (reqMet / req.length) * 30 : 30;
  const allChecks = Object.values(wh.checklist);
  const trueChecks = allChecks.filter(Boolean).length;
  const checklistRatio = allChecks.length > 0 ? trueChecks / allChecks.length : 1;
  const kondisiDanSrg = checklistRatio * 25 + (wh.isSrg ? 5 : 0);
  const jarak = 15 * clamp((150 - distanceKm) / 140, 0, 1);

  const murah = params.tarif_sewa_murah > 0 ? params.tarif_sewa_murah : 1;
  const mahal = Math.max(murah + 0.1, params.tarif_sewa_mahal > 0 ? params.tarif_sewa_mahal : 8);
  const tarif = 15 * clamp((mahal - wh.tarifPerKgHari) / (mahal - murah), 0, 1);

  const ratioCap = qtyDibutuhkan > 0 ? wh.tersediaKg / qtyDibutuhkan : 1.5;
  const kapasitas = ratioCap >= 1.5 ? 10 : 6 + 8 * clamp(ratioCap - 1.0, 0, 0.5);

  const breakdown = {
    fasilitasWajib: round1(fasilitasWajib),
    kondisiDanSrg: round1(kondisiDanSrg),
    jarak: round1(jarak),
    tarif: round1(tarif),
    kapasitas: round1(kapasitas),
  };
  const rawTotal =
    breakdown.fasilitasWajib +
    breakdown.kondisiDanSrg +
    breakdown.jarak +
    breakdown.tarif +
    breakdown.kapasitas;

  return {
    isEligible: true,
    totalScore: clamp(jsRound(rawTotal), 0, 100),
    distanceKm,
    breakdown,
  };
}

export function buildOfflineStockAnalysis(stock: StockItem, commodity?: Commodity): SimResponse & { stock: StockItem } {
  const sim = localSimulate({
    commodityKode: stock.commodityKode,
    commodity,
    region: stock.kabupaten,
    qtyKg: stock.qtyKg,
    kadarAirAktual: stock.kadarAir,
    kotoranPct: stock.kotoranPct,
    rusakPct: stock.rusakPct,
    useSrgLoan: true,
    hargaPanjarPerKg: stock.commodityKode === 'gabah' ? 5100 : 3800,
  });
  return { ...sim, stock };
}
