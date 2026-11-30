import React, { useEffect, useRef, useState } from 'react';
import {
  AIExplanation,
  apiFetch,
  Commodity,
  extractWaOfferLocal,
  formatKg,
  formatRp,
  getStoredToken,
  localExplainAI,
  localSimulate,
  PriceSeriesPoint,
  registerOfflineCommoditySeries,
  resetBackendCircuit,
  setStoredToken,
  SimResponse,
  UserProfile,
} from './api';
import {
  BarnScaleLogo,
  DecisionVerdictPanel,
  ForecastBreakEvenChart,
  formatSetaraKarung,
  formatTerbacaRupiah,
  QuickAuthModal,
  SplitGoldCtaButton,
  StampBadge,
  StatePanel,
  SvgGlyph,
  WarehouseMapPanel,
} from './components';
import {
  buildOfflineStockAnalysis,
  computeStockStatus,
  DemandItem,
  DEMO_USERS,
  INITIAL_OFFLINE_DEMANDS,
  INITIAL_OFFLINE_LOTS,
  INITIAL_OFFLINE_STOCKS,
  INITIAL_OFFLINE_WAREHOUSES,
  JATENG_COORDS,
  LotItem,
  OFFLINE_COMMODITIES,
  RentalItem,
  SaleItem,
  scoreWarehouseOffline,
  StockItem,
  WarehouseItem,
} from './offlineData';

const HERO_SLIDES = [
  {
    tabLabel: '1. Panen Raya',
    eyebrow: 'BANTUAN HITUNG PETANI DESA',
    headline: 'PANEN RAYA',
    plain1: 'Jangan buru-buru lepas panen murah. Hitung dulu apakah ',
    bold1: 'simpan di gudang desa',
    plain2: ' lebih untung daripada ',
    bold2: 'terima uang panjar tengkulak',
    ctaLabel: 'Mulai Hitung Panen Saya',
    ctaHref: '#kalkulator-impas',
    kode: 'jagung',
  },
  {
    tabLabel: '2. Padi Gabah',
    eyebrow: 'HITUNG POTONGAN JEMUR GABAH BASAH',
    headline: 'PADI GABAH',
    plain1: 'Gabah baru dipanen masih lembap? Hitung otomatis ',
    bold1: 'susut jemur dari basah ke kering',
    plain2: ' sebelum dibandingkan dengan ',
    bold2: 'harga tebasan tengkulak',
    ctaLabel: 'Coba Hitung Padi Gabah',
    ctaHref: '#kalkulator-impas',
    kode: 'gabah',
  },
  {
    tabLabel: '3. Patungan Poktan',
    eyebrow: 'GABUNG KELOMPOK TANI & KOPERASI',
    headline: 'LUMBUNG DESA',
    plain1: 'Panen kecil 1 sampai 3 ton tetap bisa masuk gudang lewat ',
    bold1: 'patungan Kelompok Tani',
    plain2: ' dan langsung ditawarkan ke ',
    bold2: 'pembeli pasti koperasi',
    ctaLabel: 'Coba 5 Akun Contoh',
    ctaHref: '',
    kode: 'jagung',
  },
] as const;

const CHECKLIST_LABELS: { key: string; label: string }[] = [
  { key: 'atap_tidak_bocor', label: 'Atap gudang rapat tidak bocor' },
  { key: 'ventilasi', label: 'Lubang angin & ventilasi lancar' },
  { key: 'lantai_palet_kering', label: 'Alas kayu (palet) kering tidak lembap' },
  { key: 'kontrol_hama', label: 'Bebas tikus, kutu, & jamur' },
  { key: 'alat_ukur_ka', label: 'Punya alat cek kekeringan gabah/jagung' },
  { key: 'keamanan_suhu', label: 'Suhu gudang terjaga rutin' },
];

const QTY_PRESETS = [
  { kg: 1000, label: '1 Ton', sub: '~10 karung' },
  { kg: 3000, label: '3 Ton', sub: '~30 karung' },
  { kg: 5000, label: '5 Ton', sub: '~50 karung' },
  { kg: 10000, label: '10 Ton', sub: '~100 karung' },
];

const KA_PRESETS = [
  { ka: 22, label: 'Baru Panen Basah', sub: 'Sekitar 22% air' },
  { ka: 18, label: 'Setengah Jemur', sub: 'Sekitar 18% air' },
  { ka: 14, label: 'Kering Siap Gudang', sub: 'Sekitar 14% air' },
];

function formatHumanStatus(raw: string): string {
  const s = (raw || '').toLowerCase();
  if (s === 'tersedia') return 'Siap Dipakai';
  if (s === 'teralokasi' || s === 'sebagian_teralokasi') return 'Sedang Diajukan';
  if (s === 'terjual') return 'Sudah Terjual';
  if (s === 'mengumpulkan') return 'Sedang Patungan';
  if (s === 'siap_ajukan') return 'Siap Masuk Gudang';
  if (s === 'diajukan' || s === 'diajukan_sewa' || s === 'diajukan_jual') return 'Menunggu Persetujuan';
  if (s === 'diterima' || s === 'disimpan') return 'Sudah Disetujui';
  if (s === 'ditolak') return 'Ditolak';
  if (s === 'dibatalkan') return 'Dibatalkan';
  if (s === 'selesai') return 'Transaksi Selesai';
  return raw.replace(/_/g, ' ');
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('sj_dark') === '1');
  const [fieldMode, setFieldMode] = useState<boolean>(() => localStorage.getItem('sj_field') === '1');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [activeNav, setActiveNav] = useState<'panggung' | 'kalkulator-impas' | 'empat-peran'>('panggung');
  const [landingMenuOpen, setLandingMenuOpen] = useState(false);
  const landingMenuRef = useRef<HTMLDetailsElement>(null);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!landingMenuOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (
        landingMenuRef.current &&
        !landingMenuRef.current.contains(event.target as Node)
      ) {
        landingMenuRef.current.open = false;
        setLandingMenuOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !landingMenuRef.current) return;
      landingMenuRef.current.open = false;
      setLandingMenuOpen(false);
      landingMenuRef.current.querySelector('summary')?.focus();
    }

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [landingMenuOpen]);

  const [heroSlide, setHeroSlide] = useState(0);
  const [impactState, setImpactState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [impact, setImpact] = useState({
    tambahanPendapatanRp: 4250000,
    stokTerserapKg: 10000,
    susutDicegahKg: 240,
    petaniTergabung: 2,
    lotKolektifCount: 1,
  });

  const [simKode, setSimKode] = useState('jagung');
  const [simRegion, setSimRegion] = useState('Jawa Tengah');
  const [simQty, setSimQty] = useState(5000);
  const [simKa, setSimKa] = useState(18);
  const [simUseSrg, setSimUseSrg] = useState(true);
  const [simPanjarMode, setSimPanjarMode] = useState<'per_kg' | 'borongan'>('per_kg');
  const [simPanjar, setSimPanjar] = useState(3800);
  const [simBorongan, setSimBorongan] = useState(19000000);
  const [waText, setWaText] = useState('');
  const [waFeedback, setWaFeedback] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<SimResponse>(() =>
    localSimulate({
      commodityKode: 'jagung',
      region: 'Jawa Tengah',
      qtyKg: 5000,
      kadarAirAktual: 18,
      useSrgLoan: true,
      hargaPanjarPerKg: 3800,
    })
  );

  const [petaniTab, setPetaniTab] = useState<'stok' | 'gudang' | 'pasar'>('stok');
  const [dashState, setDashState] = useState<'loading' | 'ready' | 'error'>('ready');
  const [dashError, setDashError] = useState<string | null>(null);

  const [stocks, setStocks] = useState<StockItem[]>(INITIAL_OFFLINE_STOCKS);
  const [selectedAnalysis, setSelectedAnalysis] = useState<(SimResponse & { stock: StockItem }) | null>(null);
  const [analysisRegion, setAnalysisRegion] = useState('Jawa Tengah');
  const [aiExplain, setAiExplain] = useState<AIExplanation | null>(null);
  const [explainBusy, setExplainBusy] = useState(false);

  const [customRentRate, setCustomRentRate] = useState('2.5');
  const [customTransportRate, setCustomTransportRate] = useState('20');
  const [customFixedCost, setCustomFixedCost] = useState('100000');
  const [customDryCost, setCustomDryCost] = useState('');
  const [customShrinkMonth, setCustomShrinkMonth] = useState('');
  const [customBungaRate, setCustomBungaRate] = useState('0.06');
  const [customPanjarMode, setCustomPanjarMode] = useState<'per_kg' | 'borongan'>('per_kg');
  const [customPanjarVal, setCustomPanjarVal] = useState('3800');

  const [warehouses, setWarehouses] = useState<WarehouseItem[]>(INITIAL_OFFLINE_WAREHOUSES);
  const [onlySrg, setOnlySrg] = useState(false);
  const [selectedWhId, setSelectedWhId] = useState<string>(INITIAL_OFFLINE_WAREHOUSES[0].id);
  const [groups, setGroups] = useState<{ id: string; nama: string; kodeGabung: string; isKetua: boolean; kabupaten: string }[]>([
    { id: 'grp-1', nama: 'Poktan Tani Jaya Banyumas', kodeGabung: 'TANIJAYA', isKetua: true, kabupaten: 'Banyumas' },
  ]);
  const [lots, setLots] = useState<LotItem[]>(INITIAL_OFFLINE_LOTS);
  const [demands, setDemands] = useState<DemandItem[]>(INITIAL_OFFLINE_DEMANDS);
  const [rentals, setRentals] = useState<RentalItem[]>([]);
  const [sales, setSales] = useState<SaleItem[]>([]);
  const [commodities, setCommodities] = useState<Commodity[]>(OFFLINE_COMMODITIES);
  const [healthInfo, setHealthInfo] = useState<Record<string, any> | null>(null);

  const [newStockKode, setNewStockKode] = useState('jagung');
  const [newStockQty, setNewStockQty] = useState('3500');
  const [newStockKa, setNewStockKa] = useState('18');
  const [newStockKotoran, setNewStockKotoran] = useState('2');
  const [newStockRusak, setNewStockRusak] = useState('2.5');
  const [newStockTgl, setNewStockTgl] = useState('2026-11-27');
  const [newStockKab, setNewStockKab] = useState('Banyumas');
  const [newStockCatatan, setNewStockCatatan] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupKab, setNewGroupKab] = useState('Banyumas');
  const [newLotGroupId, setNewLotGroupId] = useState('grp-1');
  const [newLotKode, setNewLotKode] = useState('jagung');
  const [newLotTarget, setNewLotTarget] = useState('10000');

  const [newDemandKode, setNewDemandKode] = useState('jagung');
  const [newDemandQty, setNewDemandQty] = useState('8000');
  const [newDemandPrice, setNewDemandPrice] = useState('5900');
  const [newDemandDate, setNewDemandDate] = useState('2027-02-01');
  const [newDemandKab, setNewDemandKab] = useState('Banyumas');
  const [newDemandMaxKa, setNewDemandMaxKa] = useState('15');
  const [newDemandCatatan, setNewDemandCatatan] = useState('');

  const [newWhNama, setNewWhNama] = useState('');
  const [newWhKab, setNewWhKab] = useState('Banyumas');
  const [newWhCap, setNewWhCap] = useState('50000');
  const [newWhTarif, setNewWhTarif] = useState('2.5');
  const [newWhMinVol, setNewWhMinVol] = useState('2000');
  const [newWhMinHari] = useState('14');
  const [newWhIsSrg, setNewWhIsSrg] = useState(false);
  const [newWhWa, setNewWhWa] = useState('6281234567803');

  const [newCommKode, setNewCommKode] = useState('');
  const [newCommNama, setNewCommNama] = useState('');
  const [newCommHarga, setNewCommHarga] = useState('9200');
  const [newCommKa, setNewCommKa] = useState('13');
  const [newCommSusutRumah] = useState('0.025');
  const [newCommFasilitas] = useState('ventilasi,lantai_palet_kering,kontrol_hama');
  const [editingWh, setEditingWh] = useState<Record<string, { tersediaKg: string; tarifPerKgHari: string; checklist: Record<string, boolean> }>>({});
  const [editingComm, setEditingComm] = useState<
    Record<
      string,
      {
        ka: string;
        kotoran: string;
        rusak: string;
        susut: string;
        susutRumah: string;
        kering: string;
        tarifMurah: string;
        tarifMahal: string;
      }
    >
  >({});
  const [rentalSourceKey, setRentalSourceKey] = useState('');
  const [rentalQtyInput, setRentalQtyInput] = useState('5000');
  const [rentalHariInput, setRentalHariInput] = useState('30');
  const [lotContribStock, setLotContribStock] = useState<Record<string, string>>({});
  const [lotContribQty, setLotContribQty] = useState<Record<string, string>>({});
  const [saleSourceByDemand, setSaleSourceByDemand] = useState<Record<string, string>>({});
  const [lotAllocations, setLotAllocations] = useState<Record<string, { stockId: string; qtyKg: number }[]>>({
    'lot-1': [{ stockId: 'st-3', qtyKg: 6000 }],
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('sj_dark', darkMode ? '1' : '0');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('field-mode', fieldMode);
    localStorage.setItem('sj_field', fieldMode ? '1' : '0');
  }, [fieldMode]);

  useEffect(() => {
    if (user) return;

    const sectionIds = ['panggung', 'kalkulator-impas', 'empat-peran'] as const;
    const activationOffset = 140;

    function syncActiveNav() {
      let current: (typeof sectionIds)[number] = 'panggung';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top - activationOffset <= 0) {
          current = id;
        }
      }
      setActiveNav((prev) => (prev === current ? prev : current));
    }

    function scrollToHash() {
      const hash = window.location.hash.replace('#', '');
      if (!hash) return;
      const el = document.getElementById(hash);
      if (!el) return;
      const root = document.documentElement;
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      el.scrollIntoView({ block: 'start' });
      root.style.scrollBehavior = previousBehavior;
    }

    const timer = window.setTimeout(() => {
      scrollToHash();
      syncActiveNav();
    }, 0);

    window.addEventListener('scroll', syncActiveNav, { passive: true });
    window.addEventListener('resize', syncActiveNav);
    window.addEventListener('hashchange', scrollToHash);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', syncActiveNav);
      window.removeEventListener('resize', syncActiveNav);
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, [user]);

  useEffect(() => {
    setImpactState('loading');
    Promise.all([
      apiFetch<{
        tambahanPendapatanRp: number;
        stokTerserapKg: number;
        susutDicegahKg: number;
        petaniTergabung: number;
        lotKolektifCount: number;
      }>('/api/v1/impact'),
      apiFetch<{ commodities: Commodity[] }>('/api/v1/commodities').catch(() => ({ commodities: OFFLINE_COMMODITIES })),
    ])
      .then(([d, comms]) => {
        setImpact({
          tambahanPendapatanRp: d.tambahanPendapatanRp ?? 4250000,
          stokTerserapKg: d.stokTerserapKg ?? 10000,
          susutDicegahKg: d.susutDicegahKg ?? 240,
          petaniTergabung: d.petaniTergabung ?? 2,
          lotKolektifCount: d.lotKolektifCount ?? 1,
        });
        if (comms.commodities?.length) {
          setCommodities(comms.commodities);
        }
        setOfflineMode(false);
        setImpactState('ready');
      })
      .catch(() => {
        setOfflineMode(true);
        setImpactState('ready');
      });

    const tok = getStoredToken();
    if (tok) {
      if (tok.startsWith('offline-')) {
        const key = tok.replace('offline-', '');
        if (DEMO_USERS[key]) setUser(DEMO_USERS[key]);
      } else {
        apiFetch<{ user: UserProfile }>('/api/v1/auth/me')
          .then((res) => setUser(res.user))
          .catch(() => setStoredToken(null));
      }
    }
  }, []);

  useEffect(() => {
    void runSimulation(simKode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
  }, [simKode, simRegion, simUseSrg, simPanjarMode, commodities]);

  useEffect(() => {
    if (user) void loadWorkspace(user);
  }, [user]);

  async function runSimulation(
    kode = simKode,
    qty = simQty,
    ka = simKa,
    useSrg = simUseSrg,
    panjarMode = simPanjarMode,
    panjarPerKg = simPanjar,
    boronganTotal = simBorongan,
    region = simRegion
  ) {
    try {
      const [simRes, priceRes] = await Promise.all([
        apiFetch<SimResponse>('/api/v1/simulator', {
          method: 'POST',
          body: JSON.stringify({
            commodityKode: kode,
            region,
            qtyKg: qty,
            kadarAirAktual: ka,
            tarifSewaPerKgHari: 2.5,
            biayaAngkutPerKg: 20,
            biayaTetap: 100000,
            rasioPinjaman: useSrg ? 0.7 : 0,
            bungaTahunan: 0.06,
            hargaPanjarPerKg: panjarMode === 'per_kg' ? panjarPerKg : null,
            totalBoronganRp: panjarMode === 'borongan' ? boronganTotal : null,
          }),
        }),
        apiFetch<{ series?: PriceSeriesPoint[] }>(
          `/api/v1/prices?commodity=${encodeURIComponent(kode)}&region=${encodeURIComponent(region)}`
        ).catch(() => ({ series: undefined })),
      ]);
      setSimResult({ ...simRes, region, series: priceRes.series });
      setOfflineMode(false);
    } catch {
      setOfflineMode(true);
      setSimResult(
        localSimulate({
          commodityKode: kode,
          commodity: commodities.find((c) => c.kode === kode),
          region,
          qtyKg: qty,
          kadarAirAktual: ka,
          useSrgLoan: useSrg,
          panjarMode,
          hargaPanjarPerKg: panjarPerKg,
          totalBoronganRp: boronganTotal,
        })
      );
    }
  }

  function resetSimulatorDefaults() {
    setSimKode('jagung');
    setSimRegion('Jawa Tengah');
    setSimQty(5000);
    setSimKa(18);
    setSimUseSrg(true);
    setSimPanjarMode('per_kg');
    setSimPanjar(3800);
    setSimBorongan(19000000);
    setWaText('');
    setWaFeedback(null);
    void runSimulation('jagung', 5000, 18, true, 'per_kg', 3800, 19000000, 'Jawa Tengah');
  }

  async function processWaMessageText(rawInput: string) {
    if (!rawInput.trim()) {
      setWaFeedback('Tempel isi pesan WhatsApp dari tengkulak terlebih dahulu, atau ketuk tombol Contoh Pesan WA.');
      return;
    }
    let ext: {
      jenis?: string;
      harga_per_kg?: number | null;
      harga_total_borongan?: number | null;
      jumlah_kg?: number | null;
      field_tidak_pasti?: string[];
      catatan?: string;
    } | null = null;
    try {
      const res = await apiFetch<{ extracted: typeof ext }>('/api/v1/ai/extract', {
        method: 'POST',
        body: JSON.stringify({ rawText: rawInput }),
      });
      ext = res.extracted;
    } catch {
      ext = extractWaOfferLocal(rawInput);
    }
    if (!ext) ext = extractWaOfferLocal(rawInput);

    const parsedQty = ext.jumlah_kg && ext.jumlah_kg >= 50 ? Math.round(ext.jumlah_kg) : simQty;
    if (ext.jumlah_kg && ext.jumlah_kg >= 50) {
      setSimQty(parsedQty);
    }
    const uncertainNote =
      ext.field_tidak_pasti && ext.field_tidak_pasti.length > 0
        ? ` Mohon cek ulang bagian: ${ext.field_tidak_pasti.join(', ')}.`
        : '';

    if (ext.harga_total_borongan && ext.harga_total_borongan > 200000) {
      setSimPanjarMode('borongan');
      setSimBorongan(ext.harga_total_borongan);
      setWaFeedback(
        `Terbaca tebasan borongan ${formatRp(ext.harga_total_borongan)}${ext.jumlah_kg ? ` untuk ${formatKg(parsedQty)}` : ''}. Hitungan sudah diperbarui otomatis.${uncertainNote}`
      );
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, 'borongan', simPanjar, ext.harga_total_borongan, simRegion);
      return;
    }
    if (ext.harga_per_kg && ext.harga_per_kg > 0) {
      setSimPanjarMode('per_kg');
      setSimPanjar(ext.harga_per_kg);
      setWaFeedback(
        `Terbaca tawaran ${formatRp(ext.harga_per_kg)}/kg${ext.jumlah_kg ? ` untuk ${formatKg(parsedQty)}` : ''}. Hitungan sudah diperbarui otomatis.${uncertainNote}`
      );
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, 'per_kg', ext.harga_per_kg, simBorongan, simRegion);
      return;
    }
    if (ext.jumlah_kg && ext.jumlah_kg >= 50) {
      setWaFeedback(`Berat ${formatKg(parsedQty)} terbaca, silakan cek kotak harga tawar di atas.${uncertainNote}`);
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
      return;
    }
    setWaFeedback('Belum ketemu angka harga di pesan itu. Contoh kalimat: "Saya ambil jagung 5 ton Rp3.900/kg".');
  }

  async function handleExtractWa(e: React.FormEvent) {
    e.preventDefault();
    await processWaMessageText(waText);
  }

  function speakId(text: string) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'id-ID';
      window.speechSynthesis.speak(utt);
      setNotice('Membacakan hasil dengan suara Bahasa Indonesia.');
    } else {
      setNotice('Perangkat ini belum mendukung fitur pembaca suara.');
    }
  }

  async function handleDemoLogin(preset: string) {
    if (preset === 'admin') {
      setAuthError('Akun admin wajib masuk menggunakan email dan kata sandi.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ preset }),
      });
      setStoredToken(res.token);
      setOfflineMode(false);
      setUser(res.user);
      setSelectedAnalysis(null);
      setAiExplain(null);
      setAuthModalOpen(false);
    } catch {
      const fallbackUser = DEMO_USERS[preset] || DEMO_USERS.petani;
      setStoredToken(`offline-${preset}`);
      setOfflineMode(true);
      setUser(fallbackUser);
      setSelectedAnalysis(null);
      setAiExplain(null);
      setAuthModalOpen(false);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleManualLogin(email: string, password: string) {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(res.token);
      setOfflineMode(false);
      setUser(res.user);
      setAuthModalOpen(false);
    } catch (err: any) {
      const matchedEntry = Object.entries(DEMO_USERS).find(
        ([, u]) => u.email.toLowerCase() === email.toLowerCase()
      );
      if (matchedEntry && password === 'demo12345') {
        setStoredToken(`offline-${matchedEntry[0]}`);
        setOfflineMode(true);
        setUser(matchedEntry[1]);
        setAuthModalOpen(false);
      } else {
        setAuthError(err?.message || 'Email atau kata sandi belum cocok (sandi akun contoh: demo12345).');
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(payload: {
    nama: string;
    email: string;
    password: string;
    role: 'petani' | 'gudang' | 'pembeli';
    kabupaten: string;
  }) {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStoredToken(res.token);
      setOfflineMode(false);
      setUser(res.user);
      setAuthModalOpen(false);
      setNotice(`Selamat datang, ${res.user.nama}. Akun Anda sudah siap digunakan.`);
    } catch (err: any) {
      const offlineUser: UserProfile = {
        id: `offline-${Date.now()}`,
        email: payload.email,
        role: payload.role,
        nama: payload.nama,
        kabupaten: payload.kabupaten,
      };
      setStoredToken(`offline-${payload.role}`);
      setOfflineMode(true);
      setUser(offlineUser);
      setAuthModalOpen(false);
      setNotice(err?.message ? `${err.message} (masuk dalam mode tanpa sinyal).` : `Akun ${payload.nama} siap digunakan.`);
    } finally {
      setAuthBusy(false);
    }
  }

  async function loadWorkspace(u: UserProfile) {
    setDashState('loading');
    setDashError(null);
    if (offlineMode || (getStoredToken() || '').startsWith('offline-')) {
      setHealthInfo({
        status: 'offline_standalone',
        architecture: 'Mode Tanpa Sinyal (Hitungan Lokal Perangkat)',
        counts: {
          users: 5,
          commodities: commodities.length,
          warehouses: warehouses.length,
          demands: demands.length,
        },
      });
      const localUserStocks = stocks.filter((s) => !s.ownerId || s.ownerId === u.id);
      if (u.role === 'petani' && localUserStocks.length > 0 && !selectedAnalysis) {
        const first = localUserStocks[0];
        const comm = commodities.find((c) => c.kode === first.commodityKode);
        setSelectedAnalysis(buildOfflineStockAnalysis(first, comm));
      }
      setDashState('ready');
      return;
    }

    try {
      const [comms, impRes] = await Promise.all([
        apiFetch<{ commodities: Commodity[] }>('/api/v1/commodities'),
        apiFetch<{
          tambahanPendapatanRp: number;
          stokTerserapKg: number;
          susutDicegahKg: number;
          petaniTergabung: number;
          lotKolektifCount: number;
        }>('/api/v1/impact').catch(() => null),
      ]);
      const loadedComms = comms.commodities || OFFLINE_COMMODITIES;
      setCommodities(loadedComms);
      if (impRes) setImpact(impRes);

      if (u.role === 'petani') {
        const [st, wh, grp, lt, dm, rn, sl] = await Promise.all([
          apiFetch<{ stocks: StockItem[] }>('/api/v1/stocks'),
          apiFetch<{ warehouses: WarehouseItem[] }>(
            `/api/v1/warehouses?commodity=jagung&kabupaten=${encodeURIComponent(u.kabupaten)}&qtyKg=5000${onlySrg ? '&onlySrg=true' : ''}`
          ),
          apiFetch<{ groups: { id: string; nama: string; kodeGabung: string; isKetua: boolean; kabupaten: string }[] }>('/api/v1/groups'),
          apiFetch<{ lots: LotItem[] }>('/api/v1/lots'),
          apiFetch<{ demands: DemandItem[] }>('/api/v1/demands'),
          apiFetch<{ rentals: RentalItem[] }>('/api/v1/rentals'),
          apiFetch<{ sales: SaleItem[] }>('/api/v1/sales'),
        ]);
        const stockList = st.stocks || [];
        setStocks(stockList);
        let whList = wh.warehouses || [];
        const firstFree = stockList.find((s) => s.freeKg > 0);
        if (firstFree) {
          const defQty = Math.max(100, Math.round(firstFree.freeKg));
          setRentalQtyInput(String(defQty));
          if (firstFree.commodityKode !== 'jagung' || defQty !== 5000) {
            const alignedWh = await apiFetch<{ warehouses: WarehouseItem[] }>(
              `/api/v1/warehouses?commodity=${encodeURIComponent(firstFree.commodityKode)}&kabupaten=${encodeURIComponent(u.kabupaten)}&qtyKg=${defQty}${onlySrg ? '&onlySrg=true' : ''}`
            ).catch(() => null);
            if (alignedWh?.warehouses) whList = alignedWh.warehouses;
          }
        }
        setWarehouses(whList);
        if (whList.length > 0) setSelectedWhId(whList[0].id);
        const grpList = grp.groups || [];
        setGroups(grpList);
        const ownedGroup = grpList.find((g) => g.isKetua) || grpList[0];
        if (ownedGroup) setNewLotGroupId(ownedGroup.id);
        setLots(lt.lots || []);
        setDemands(dm.demands || []);
        setRentals(rn.rentals || []);
        setSales(sl.sales || []);
        if (stockList.length > 0) {
          const firstSt = stockList[0];
          const comm = loadedComms.find((c) => c.kode === firstSt.commodityKode);
          apiFetch<SimResponse & { stock: StockItem }>(
            `/api/v1/stocks/${firstSt.id}/analysis?region=${encodeURIComponent(firstSt.kabupaten || 'Jawa Tengah')}`
          )
            .then((res) => setSelectedAnalysis(res))
            .catch(() => setSelectedAnalysis(buildOfflineStockAnalysis(firstSt, comm)));
        }
      } else if (u.role === 'gudang') {
        const [wh, rn] = await Promise.all([
          apiFetch<{ warehouses: WarehouseItem[] }>('/api/v1/warehouses?mine=true'),
          apiFetch<{ rentals: RentalItem[] }>('/api/v1/rentals'),
        ]);
        setWarehouses(wh.warehouses || []);
        setRentals(rn.rentals || []);
      } else if (u.role === 'pembeli') {
        const [dm, sl] = await Promise.all([
          apiFetch<{ demands: DemandItem[] }>('/api/v1/demands?mine=true'),
          apiFetch<{ sales: SaleItem[] }>('/api/v1/sales'),
        ]);
        setDemands(dm.demands || []);
        setSales(sl.sales || []);
      } else if (u.role === 'admin') {
        const h = await apiFetch('/api/v1/health');
        setHealthInfo(h);
      }
      setDashState('ready');
    } catch (err: any) {
      setDashError(err?.message || 'Koneksi server sedang terputus. Anda tetap bisa memakai Mode Tanpa Sinyal.');
      setDashState('error');
    }
  }

  async function inspectStock(st: StockItem, targetRegion?: string) {
    setAiExplain(null);
    const region = targetRegion || st.kabupaten || 'Jawa Tengah';
    setAnalysisRegion(region);
    const comm = commodities.find((c) => c.kode === st.commodityKode);
    if (comm) {
      setCustomDryCost(String(comm.params.biaya_pengeringan_per_kg));
      setCustomShrinkMonth(String(comm.params.susut_per_bulan));
    }
    if (offlineMode) {
      setSelectedAnalysis(buildOfflineStockAnalysis({ ...st, kabupaten: region }, comm));
      return;
    }
    try {
      const res = await apiFetch<SimResponse & { stock: StockItem }>(
        `/api/v1/stocks/${st.id}/analysis?region=${encodeURIComponent(region)}`
      );
      setSelectedAnalysis(res);
    } catch {
      setSelectedAnalysis(buildOfflineStockAnalysis({ ...st, kabupaten: region }, comm));
    }
  }

  async function applyCustomAssumptions(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAnalysis) return;
    const st = selectedAnalysis.stock;
    const comm = commodities.find((c) => c.kode === st.commodityKode);
    const sewa = Number(customRentRate) || 2.5;
    const angkut = Number(customTransportRate) >= 0 ? Number(customTransportRate) : 20;
    const fixedCost = Number(customFixedCost) >= 0 ? Number(customFixedCost) : 100000;
    const dryRate = customDryCost !== '' && Number(customDryCost) >= 0 ? Number(customDryCost) : undefined;
    const shrinkRate = customShrinkMonth !== '' && Number(customShrinkMonth) >= 0 ? Number(customShrinkMonth) : undefined;
    const bunga = Number(customBungaRate) || 0.06;
    const panjarNum = Number(customPanjarVal) || (customPanjarMode === 'borongan' ? 19000000 : 3800);
    const region = analysisRegion || st.kabupaten || 'Jawa Tengah';

    if (!offlineMode) {
      try {
        const [res, priceRes] = await Promise.all([
          apiFetch<SimResponse>(`/api/v1/stocks/${st.id}/decide`, {
            method: 'POST',
            idempotent: true,
            body: JSON.stringify({
              region,
              tarifSewaPerKgHari: sewa,
              biayaAngkutPerKg: angkut,
              biayaTetap: fixedCost,
              biayaPengeringanPerKg: dryRate,
              susutPerBulan: shrinkRate,
              bungaTahunan: bunga,
              panjarMode: customPanjarMode,
              hargaPanjarPerKg: customPanjarMode === 'per_kg' ? panjarNum : null,
              totalBoronganRp: customPanjarMode === 'borongan' ? panjarNum : null,
            }),
          }),
          apiFetch<{ series?: PriceSeriesPoint[] }>(
            `/api/v1/prices?commodity=${encodeURIComponent(st.commodityKode)}&region=${encodeURIComponent(region)}`
          ).catch(() => ({ series: selectedAnalysis.series })),
        ]);
        setSelectedAnalysis({ ...res, series: priceRes.series ?? selectedAnalysis.series, stock: st });
        setAiExplain(null);
        setNotice('Hitungan ongkos simpan dan bunga pinjaman berhasil diperbarui.');
        return;
      } catch {
        // Lanjut hitung dengan mesin lokal bila server sedang sibuk.
      }
    }
    const localRes = localSimulate({
      commodityKode: st.commodityKode,
      commodity: comm,
      region,
      qtyKg: st.qtyKg,
      kadarAirAktual: st.kadarAir,
      kotoranPct: st.kotoranPct,
      rusakPct: st.rusakPct,
      useSrgLoan: bunga > 0,
      panjarMode: customPanjarMode,
      hargaPanjarPerKg: customPanjarMode === 'per_kg' ? panjarNum : 3800,
      totalBoronganRp: customPanjarMode === 'borongan' ? panjarNum : 19000000,
      tarifSewaPerKgHari: sewa,
      biayaAngkutPerKg: angkut,
      biayaTetap: fixedCost,
      biayaPengeringanPerKg: dryRate,
      susutPerBulan: shrinkRate,
      bungaTahunan: bunga,
    });
    setSelectedAnalysis({ ...localRes, stock: st });
    setAiExplain(null);
    setNotice('Hitungan ongkos simpan berhasil diperbarui.');
  }

  async function requestAiExplanation() {
    if (!selectedAnalysis) return;
    setExplainBusy(true);
    try {
      if (!offlineMode) {
        const res = await apiFetch<{ explanation: AIExplanation }>('/api/v1/ai/explain', {
          method: 'POST',
          body: JSON.stringify({
            komoditas: selectedAnalysis.stock.commodityNama,
            rekomendasi: selectedAnalysis.decision.recommendation,
            horizonMinggu: selectedAnalysis.decision.bestHorizonWeeks,
            selisihRp: selectedAnalysis.decision.best.selisihRp,
            selisihPct: selectedAnalysis.decision.best.selisihPct,
            titikImpasPerKg: selectedAnalysis.decision.best.titikImpasPerKg,
            hargaSekarangPerKg: selectedAnalysis.latestPrice,
            totalBiayaSimpan: selectedAnalysis.decision.best.totalBiayaSimpan,
            mapePct: selectedAnalysis.forecast?.mapePct ?? 4.8,
          }),
        });
        setAiExplain(res.explanation);
        return;
      }
    } catch {
      // Gunakan ringkasan bahasa sederhana bawaan jika jaringan lambat.
    } finally {
      setExplainBusy(false);
    }
    setAiExplain(localExplainAI(selectedAnalysis.decision));
  }

  async function handleAddStock(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number(newStockQty);
    const ka = Number(newStockKa);
    const kotoran = Number(newStockKotoran) >= 0 ? Number(newStockKotoran) : 2;
    const rusak = Number(newStockRusak) >= 0 ? Number(newStockRusak) : 2.5;
    const tglPanen = newStockTgl || '2026-11-27';
    const kab = newStockKab || user?.kabupaten || 'Banyumas';
    const catatan = newStockCatatan.trim() || undefined;
    if (!qty || qty < 50) {
      setNotice('Berat panen minimal 50 kg (setengah karung).');
      return;
    }
    if (!ka || ka < 8 || ka > 40) {
      setNotice('Kadar air diisi antara 8% sampai 40%.');
      return;
    }
    if (!offlineMode && user) {
      try {
        const comm = commodities.find((c) => c.kode === newStockKode) || commodities[0];
        await apiFetch('/api/v1/stocks', {
          method: 'POST',
          idempotent: true,
          body: JSON.stringify({
            commodityId: comm.id,
            commodityKode: newStockKode,
            qtyKg: qty,
            kadarAir: ka,
            kotoranPct: kotoran,
            rusakPct: rusak,
            tglPanen,
            kabupaten: kab,
            catatan,
          }),
        });
        setNotice(`Panen ${formatKg(qty)} berhasil dicatat. Lihat rekomendasinya di bawah.`);
        setNewStockCatatan('');
        await loadWorkspace(user);
        return;
      } catch (err: any) {
        setNotice(err?.message || 'Disimpan pada catatan perangkat.');
      }
    }
    const comm = commodities.find((c) => c.kode === newStockKode) || commodities[0];
    const kode = comm?.kode || newStockKode;
    const nama = comm?.nama || newStockKode;
    const created: StockItem = {
      id: `st-${Date.now()}`,
      ownerId: user?.id,
      commodityKode: kode,
      commodityNama: nama,
      qtyKg: qty,
      reservedKg: 0,
      soldKg: 0,
      freeKg: qty,
      kadarAir: ka,
      kotoranPct: kotoran,
      rusakPct: rusak,
      tglPanen,
      kabupaten: kab,
      status: 'tersedia',
      catatan,
    };
    setStocks((prev) => [created, ...prev]);
    setSelectedAnalysis(buildOfflineStockAnalysis(created, comm));
    setNewStockCatatan('');
    setNotice(`Panen ${nama} seberat ${formatKg(qty)} berhasil dicatat dan langsung dihitung.`);
  }

  async function handleDeleteStock(st: StockItem) {
    if (st.reservedKg > 0 || st.soldKg > 0) {
      setNotice('Panen yang sedang dititipkan ke gudang atau ditawarkan tidak bisa dihapus.');
      return;
    }
    if (!offlineMode && user) {
      try {
        await apiFetch(`/api/v1/stocks/${st.id}`, { method: 'DELETE' });
        if (selectedAnalysis?.stock.id === st.id) setSelectedAnalysis(null);
        setNotice(`Catatan ${st.commodityNama} (${formatKg(st.qtyKg)}) sudah dihapus.`);
        await loadWorkspace(user);
        return;
      } catch (err: any) {
        setNotice(err?.message || 'Gagal menghapus catatan stok.');
        return;
      }
    }
    setStocks((prev) => prev.filter((item) => item.id !== st.id));
    if (selectedAnalysis?.stock.id === st.id) setSelectedAnalysis(null);
    setNotice(`Catatan ${st.commodityNama} sudah dihapus.`);
  }

  const visibleStocks = offlineMode && user ? stocks.filter((s) => !s.ownerId || s.ownerId === user.id) : stocks;

  function canActAsKetua(lt: LotItem): boolean {
    return offlineMode ? user?.id === 'u-poktan' : Boolean(lt.isKetua);
  }

  function updateOfflineStockAlloc(stockId: string, reservedDelta: number, soldDelta = 0) {
    setStocks((prev) =>
      prev.map((s) => {
        if (s.id !== stockId) return s;
        const reservedKg = Math.max(0, Math.min(s.qtyKg, s.reservedKg + reservedDelta));
        const soldKg = Math.max(0, Math.min(s.qtyKg, s.soldKg + soldDelta));
        const freeKg = Math.max(0, s.qtyKg - reservedKg - soldKg);
        return {
          ...s,
          reservedKg,
          soldKg,
          freeKg,
          status: computeStockStatus(s.qtyKg, reservedKg, soldKg),
        };
      })
    );
  }

  function revertOfflineLotStatus(lotId: string) {
    const hasStored = rentals.some((r) => r.lotId === lotId && r.status === 'diterima');
    setLots((prev) =>
      prev.map((l) => {
        if (l.id !== lotId) return l;
        const nextStatus = hasStored
          ? 'disimpan'
          : l.terkumpulKg >= l.targetKg
            ? 'siap_ajukan'
            : 'mengumpulkan';
        return { ...l, status: nextStatus };
      })
    );
  }

  async function refreshWarehousesForSelection(commodityKode: string, qty: number, nextOnlySrg = onlySrg) {
    if (!user) return;
    if (!offlineMode) {
      try {
        const res = await apiFetch<{ warehouses: WarehouseItem[] }>(
          `/api/v1/warehouses?commodity=${encodeURIComponent(commodityKode)}&kabupaten=${encodeURIComponent(user.kabupaten)}&qtyKg=${Math.max(0, Math.round(qty))}${nextOnlySrg ? '&onlySrg=true' : ''}`
        );
        setWarehouses(res.warehouses || []);
        return;
      } catch {
        // Hitung ulang skor lokal jika server lambat.
      }
    }
    const comm = commodities.find((c) => c.kode === commodityKode) || commodities[0];
    if (!comm) return;
    setWarehouses((prev) => {
      const scored = prev.map((w) => ({
        ...w,
        score: scoreWarehouseOffline(w, comm.kode, comm.params, qty, user.kabupaten),
      }));
      scored.sort((a, b) => {
        if (a.score.isEligible !== b.score.isEligible) {
          return a.score.isEligible ? -1 : 1;
        }
        return b.score.totalScore - a.score.totalScore;
      });
      return scored;
    });
  }

  function applyOfflineRentalAction(r: RentalItem, action: 'terima' | 'tolak' | 'selesai' | 'batal') {
    const nextStatus =
      action === 'terima'
        ? 'diterima'
        : action === 'tolak'
          ? 'ditolak'
          : action === 'selesai'
            ? 'selesai'
            : 'dibatalkan';
    setRentals((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: nextStatus } : x)));

    if (action === 'terima') {
      if (r.warehouseId) {
        setWarehouses((prev) =>
          prev.map((w) =>
            w.id === r.warehouseId ? { ...w, tersediaKg: Math.max(0, w.tersediaKg - r.qtyKg) } : w
          )
        );
      }
      if (r.lotId) {
        setLots((prev) => prev.map((l) => (l.id === r.lotId ? { ...l, status: 'disimpan' } : l)));
      }
      return;
    }

    if (action === 'tolak' || action === 'batal') {
      if (action === 'batal' && r.status === 'diterima' && r.warehouseId) {
        setWarehouses((prev) =>
          prev.map((w) =>
            w.id === r.warehouseId
              ? { ...w, tersediaKg: Math.min(w.kapasitasKg, w.tersediaKg + r.qtyKg) }
              : w
          )
        );
      }
      if (r.stockId) updateOfflineStockAlloc(r.stockId, -r.qtyKg, 0);
      if (r.lotId) revertOfflineLotStatus(r.lotId);
      return;
    }

    if (action === 'selesai' && r.status === 'diterima') {
      if (r.warehouseId) {
        setWarehouses((prev) =>
          prev.map((w) =>
            w.id === r.warehouseId
              ? { ...w, tersediaKg: Math.min(w.kapasitasKg, w.tersediaKg + r.qtyKg) }
              : w
          )
        );
      }
      let commKode: string | undefined;
      if (r.stockId) {
        commKode = stocks.find((s) => s.id === r.stockId)?.commodityKode;
        updateOfflineStockAlloc(r.stockId, -r.qtyKg, 0);
      } else if (r.lotId) {
        const lt = lots.find((l) => l.id === r.lotId);
        commKode = lt?.commodityKode;
        const activeSale = sales.some(
          (s) => s.lotId === r.lotId && (s.status === 'diajukan' || s.status === 'diterima')
        );
        if (lt && lt.status !== 'selesai' && !activeSale) {
          for (const alloc of lotAllocations[r.lotId] || []) {
            updateOfflineStockAlloc(alloc.stockId, -alloc.qtyKg, 0);
          }
          setLots((prev) => prev.map((l) => (l.id === r.lotId ? { ...l, status: 'selesai' } : l)));
        }
      }
      const comm = commodities.find((c) => c.kode === commKode);
      const susutDiff = Math.max(
        0,
        (comm?.params.susut_rumah_per_bulan ?? 0.025) - (comm?.params.susut_per_bulan ?? 0.005)
      );
      const savedKg = Math.round(r.qtyKg * susutDiff * (r.hari / 30));
      setImpact((prev) => ({ ...prev, susutDicegahKg: prev.susutDicegahKg + savedKg }));
    }
  }

  function applyOfflineSaleAction(s: SaleItem, action: 'terima' | 'tolak' | 'selesai' | 'batal') {
    const nextStatus =
      action === 'terima'
        ? 'diterima'
        : action === 'tolak'
          ? 'ditolak'
          : action === 'selesai'
            ? 'selesai'
            : 'dibatalkan';
    setSales((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: nextStatus } : x)));

    if (action === 'terima') {
      if (s.demandId) {
        setDemands((prev) =>
          prev.map((d) => {
            if (d.id !== s.demandId) return d;
            const terpenuhiKg = Math.min(d.qtyKg, d.terpenuhiKg + s.qtyKg);
            const sisaKuotaKg = Math.max(0, d.qtyKg - terpenuhiKg);
            const progressPct = d.qtyKg > 0 ? Math.round((terpenuhiKg / d.qtyKg) * 1000) / 10 : 0;
            return { ...d, terpenuhiKg, sisaKuotaKg, progressPct };
          })
        );
      }
      return;
    }

    if (action === 'tolak' || action === 'batal') {
      if (action === 'batal' && s.status === 'diterima' && s.demandId) {
        setDemands((prev) =>
          prev.map((d) => {
            if (d.id !== s.demandId) return d;
            const terpenuhiKg = Math.max(0, d.terpenuhiKg - s.qtyKg);
            const sisaKuotaKg = Math.max(0, d.qtyKg - terpenuhiKg);
            const progressPct = d.qtyKg > 0 ? Math.round((terpenuhiKg / d.qtyKg) * 1000) / 10 : 0;
            return { ...d, terpenuhiKg, sisaKuotaKg, progressPct };
          })
        );
      }
      if (s.stockId) updateOfflineStockAlloc(s.stockId, -s.qtyKg, 0);
      if (s.lotId) revertOfflineLotStatus(s.lotId);
      return;
    }

    if (action === 'selesai' && s.status === 'diterima') {
      if (s.stockId) {
        updateOfflineStockAlloc(s.stockId, -s.qtyKg, s.qtyKg);
      } else if (s.lotId) {
        const lt = lots.find((l) => l.id === s.lotId);
        if (lt && lt.status !== 'selesai') {
          for (const alloc of lotAllocations[s.lotId] || []) {
            updateOfflineStockAlloc(alloc.stockId, -alloc.qtyKg, alloc.qtyKg);
          }
          setLots((prev) => prev.map((l) => (l.id === s.lotId ? { ...l, status: 'selesai' } : l)));
        }
      }
      const gainRp = Math.round(s.qtyKg * s.hargaTawar * 0.12);
      setImpact((prev) => ({
        ...prev,
        stokTerserapKg: prev.stokTerserapKg + s.qtyKg,
        tambahanPendapatanRp: prev.tambahanPendapatanRp + gainRp,
      }));
    }
  }

  const activeSlide = HERO_SLIDES[heroSlide];
  const activeSimComm = commodities.find((c) => c.kode === simKode) || commodities[0];
  const simAmbangKa = activeSimComm?.params.kadar_air_maks_pct ?? (simKode === 'gabah' ? 14 : 15);

  return (
    <div className="min-h-dvh flex flex-col" style={{ backgroundColor: 'var(--sj-bg)', color: 'var(--sj-ink)' }}>
      <a href="#konten-utama" className="skip-link">
        Loncat langsung ke isi utama
      </a>

      {!user ? (
        <>
          <div className="sj-stage-gradient sticky top-0 z-30 w-full border-b border-white/15">
            <header className="flex h-[70px] items-center justify-between px-3 sm:px-7 lg:px-11">
              <div className="flex min-w-0 items-center">
                <BarnScaleLogo lightOnDark />
              </div>

              <div className="flex items-center gap-1 sm:gap-2.5">
                <button
                  type="button"
                  aria-pressed={fieldMode}
                  aria-label={fieldMode ? 'Kembalikan ukuran huruf normal' : 'Besarkan huruf agar mudah dibaca'}
                  onClick={() => setFieldMode((value) => !value)}
                  className={`hidden min-h-[46px] items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold sm:inline-flex ${
                    fieldMode
                      ? 'bg-white text-[#193226] border-white'
                      : 'border-white/35 text-white hover:bg-white/10'
                  }`}
                >
                  <SvgGlyph name="text-size" className="w-4 h-4" />
                  <span className="hidden sm:inline">Huruf Besar</span>
                </button>

                <button
                  type="button"
                  aria-pressed={darkMode}
                  aria-label={darkMode ? 'Ganti ke Layar Terang' : 'Ganti ke Layar Gelap'}
                  onClick={() => setDarkMode((v) => !v)}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-white/35 px-2 sm:px-3 text-xs font-extrabold text-white hover:bg-white/10"
                >
                  <SvgGlyph name={darkMode ? 'sun' : 'moon'} className="w-4 h-4" />
                  <span className="hidden md:inline">{darkMode ? 'Terang' : 'Gelap'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="focus-dark inline-flex min-h-[46px] items-center px-1"
                  aria-label="Buka akun contoh"
                >
                  <span
                    style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 sm:px-4 text-xs sm:text-sm font-black"
                  >
                    <span>Coba Akun</span>
                    <SvgGlyph name="arrow-right" className="hidden h-4 w-4 sm:block" />
                  </span>
                </button>

                <details
                  ref={landingMenuRef}
                  onToggle={(event) => setLandingMenuOpen(event.currentTarget.open)}
                  className="relative"
                >
                  <summary
                    aria-label="Menu navigasi"
                    className="flex h-[46px] w-[54px] cursor-pointer select-none flex-col items-center justify-center gap-px rounded-xl bg-[#284D38] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5AF42]"
                  >
                    <SvgGlyph name="menu" className="h-5 w-5" />
                    <span className="text-[10px] font-bold leading-none">Menu</span>
                  </summary>
                  <nav
                    aria-label="Navigasi halaman depan"
                    className="sj-menu-popover absolute right-0 top-full z-40 mt-2 w-[min(19rem,calc(100vw-1.5rem))] p-2"
                  >
                    <a
                      href="#panggung"
                      aria-current={activeNav === 'panggung' ? 'location' : undefined}
                      onClick={(event) => {
                        setActiveNav('panggung');
                        event.currentTarget.closest('details')?.removeAttribute('open');
                      }}
                      className="sj-menu-item"
                    >
                      Halaman Depan
                    </a>
                    <a
                      href="#kalkulator-impas"
                      aria-current={activeNav === 'kalkulator-impas' ? 'location' : undefined}
                      onClick={(event) => {
                        setActiveNav('kalkulator-impas');
                        event.currentTarget.closest('details')?.removeAttribute('open');
                      }}
                      className="sj-menu-item"
                    >
                      Hitung Panen
                    </a>
                    <a
                      href="#empat-peran"
                      aria-current={activeNav === 'empat-peran' ? 'location' : undefined}
                      onClick={(event) => {
                        setActiveNav('empat-peran');
                        event.currentTarget.closest('details')?.removeAttribute('open');
                      }}
                      className="sj-menu-item"
                    >
                      Pilih Peran Contoh
                    </a>
                  </nav>
                </details>
              </div>
            </header>
          </div>

          <div id="panggung" className="sj-stage-gradient w-full overflow-hidden scroll-mt-[84px]">
            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div className="md:col-span-7 lg:col-span-7 flex flex-col justify-center px-5 py-7 sm:px-8 md:py-10 lg:px-14 lg:py-12">
                <p className="text-xs font-extrabold tracking-[0.08em] text-[#F4C95D]">
                  {activeSlide.eyebrow}
                </p>
                <h1 className="mt-2 font-black tracking-tight text-white leading-[0.96] text-[clamp(2.5rem,6.2vw,4.7rem)]">
                  {activeSlide.headline}
                </h1>
                <p className="mt-4 max-w-xl text-base sm:text-[17px] leading-relaxed text-[#EAF4EC]">
                  {activeSlide.plain1}
                  <strong className="font-black text-white">{activeSlide.bold1}</strong>
                  {activeSlide.plain2}
                  <strong className="font-black text-white">{activeSlide.bold2}</strong>.
                </p>

                <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Pilih topik panen">
                  {HERO_SLIDES.map((sl, idx) => {
                    const active = idx === heroSlide;
                    return (
                      <button
                        key={sl.tabLabel}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setHeroSlide(idx);
                          setSimKode(sl.kode);
                        }}
                        className={`min-h-[42px] rounded-xl px-3.5 py-1.5 text-xs font-extrabold border transition-colors ${
                          active
                            ? 'bg-white text-[#193226] border-white'
                            : 'bg-black/20 text-white border-white/30 hover:bg-white/10'
                        }`}
                      >
                        {sl.tabLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {activeSlide.ctaHref ? (
                    <SplitGoldCtaButton
                      label={activeSlide.ctaLabel}
                      href={activeSlide.ctaHref}
                      onClick={() => {
                        setSimKode(activeSlide.kode);
                        void runSimulation(activeSlide.kode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan);
                      }}
                    />
                  ) : (
                    <SplitGoldCtaButton
                      label={activeSlide.ctaLabel}
                      onClick={() => setAuthModalOpen(true)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      speakId(
                        'Selamat datang di SimpanJual. Gulir sedikit ke bawah untuk memilih jagung atau gabah, lalu lihat apakah panen Bapak Ibu lebih untung disimpan di gudang atau dijual hari ini.'
                      )
                    }
                    className="inline-flex min-h-[50px] items-center gap-2 rounded-xl border border-white/40 bg-black/15 px-4 text-sm font-extrabold text-white hover:bg-white/10"
                  >
                    <SvgGlyph name="speaker" className="w-4 h-4" />
                    <span>Dengarkan Cara Pakai</span>
                  </button>
                </div>
              </div>

              <div className="md:col-span-5 lg:col-span-5 relative min-h-[270px] sm:min-h-[330px] lg:min-h-[420px] pt-3 pl-4 sm:pt-6 sm:pl-3">
                <div
                  style={{ backgroundColor: 'var(--sj-arch-sage)' }}
                  className="h-full w-full rounded-tl-[52px] lg:rounded-tl-[88px] flex items-end justify-center px-6 pt-4 overflow-hidden"
                >
                  <img
                    src="/images/hero_harvest.png"
                    alt="Rumpun batang jagung emas dan malai padi gabah siap panen"
                    width={1024}
                    height={1024}
                    fetchPriority="high"
                    className="max-h-[255px] sm:max-h-[310px] lg:max-h-[390px] w-auto object-contain select-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div
                style={{ backgroundColor: 'var(--sj-stage-left)' }}
                className="hidden md:flex md:col-span-1 items-center justify-center min-h-[104px]"
              >
                <a
                  href="#kalkulator-impas"
                  aria-label="Turun ke alat hitung panen"
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/25 text-white hover:bg-white/10"
                >
                  <SvgGlyph name="arrow-down" className="w-5 h-5" />
                </a>
              </div>

              <div
                style={{ backgroundColor: '#193226' }}
                className="md:col-span-7 lg:col-span-8 flex flex-col sm:flex-row items-stretch"
              >
                <div
                  style={{ backgroundColor: 'var(--sj-gold)' }}
                  className="hidden sm:block w-36 lg:w-44 shrink-0 rounded-tl-[36px] overflow-hidden"
                >
                  <img
                    src="/images/crop_cluster.jpg"
                    alt="Ikatan malai padi kering dan tongkol jagung pipil"
                    width={1024}
                    height={1024}
                    loading="lazy"
                    className="h-full w-full object-cover object-bottom"
                  />
                </div>

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 px-5 py-4 lg:px-7 items-center">
                  <div>
                    <div className="tabular-nums text-sm font-extrabold text-[#F3F7F0]">
                      Hasil petani diselamatkan: {formatRp(impact.tambahanPendapatanRp)}
                    </div>
                    <p className="mt-0.5 text-xs text-[#C2D6C4]">
                      Dari {impact.petaniTergabung} petani &amp; {impact.lotKolektifCount} kelompok patungan aktif (data simulasi daerah).
                    </p>
                  </div>

                  <div>
                    <div className="tabular-nums text-sm font-extrabold text-[#F3F7F0]">
                      Panen terserap: {formatKg(impact.stokTerserapKg)} · Susut dicegah {formatKg(impact.susutDicegahKg)}
                    </div>
                    <p className="mt-0.5 text-xs text-[#C2D6C4]">
                      {impactState === 'loading'
                        ? 'Sedang menyiapkan data...'
                        : offlineMode
                          ? 'Tetap berjalan lancar tanpa sinyal internet.'
                          : 'Tersambung ke gudang & koperasi daerah.'}
                    </p>
                  </div>
                </div>
              </div>

              <div
                style={{ backgroundColor: 'var(--sj-sage-panel)' }}
                className="md:col-span-4 lg:col-span-3 flex flex-wrap items-center justify-between md:justify-center gap-2 px-4 py-3"
              >
                <button
                  type="button"
                  aria-pressed={fieldMode}
                  onClick={() => setFieldMode((v) => !v)}
                  className={`focus-dark inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#193226] px-3.5 text-xs font-black text-[#193226] ${
                    fieldMode ? 'bg-white' : 'hover:bg-[#193226]/10'
                  }`}
                >
                  <SvgGlyph name="text-size" className="w-4 h-4" />
                  <span>{fieldMode ? 'Huruf Besar Aktif' : 'Perbesar Huruf'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="focus-dark inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-black text-[#193226] hover:brightness-95"
                >
                  <span>Masuk 1 Klik</span>
                  <SvgGlyph name="arrow-right" className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <main id="konten-utama" className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-7 sm:px-6 lg:py-10 space-y-9">
            {notice && (
              <div
                role="status"
                className="sj-straw-box flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-sm font-extrabold"
              >
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice(null)} className="sj-btn-outline px-3 py-1.5 text-xs min-h-[42px]">
                  Tutup
                </button>
              </div>
            )}

            <section aria-label="Tiga langkah mudah menggunakan SimpanJual" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {[
                {
                  no: '1',
                  title: 'Ketuk Hasil Panen & Beratnya',
                  desc: 'Tinggal ketuk tombol Jagung atau Gabah serta perkiraan berat ton/karung, tanpa perlu ketik rumit.',
                  href: '#kalkulator-impas',
                },
                {
                  no: '2',
                  title: 'Baca atau Dengarkan Saran',
                  desc: 'Langsung terlihat jelas lebih untung jual sekarang atau simpan di gudang, bisa dibacakan lewat suara.',
                  href: '#kalkulator-impas',
                },
                {
                  no: '3',
                  title: 'Titip Gudang atau Jual Koperasi',
                  desc: 'Coba masuk 1 klik sebagai Pak Slamet untuk memesan gudang desa atau menjual langsung ke koperasi.',
                  href: '#empat-peran',
                },
              ].map((step) => (
                <a
                  key={step.no}
                  href={step.href}
                  className="sj-card p-4 sm:p-5 flex items-start gap-3.5 hover:border-[#193226] transition-colors no-underline"
                >
                  <span className="sj-step-pill mt-0.5">{step.no}</span>
                  <div>
                    <strong className="text-[15px] font-black block" style={{ color: 'var(--sj-ink)' }}>
                      {step.title}
                    </strong>
                    <p className="mt-1 text-xs sm:text-[13.5px] leading-relaxed font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                      {step.desc}
                    </p>
                  </div>
                </a>
              ))}
            </section>

            <section id="kalkulator-impas" aria-labelledby="judul-kalkulator" className="sj-card p-5 sm:p-7 scroll-mt-[84px]">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                <div>
                  <h2 id="judul-kalkulator" className="text-xl sm:text-2xl font-black">
                    Alat Hitung Mudah: Simpan di Gudang atau Terima Panjar?
                  </h2>
                  <p className="mt-1 text-sm sm:text-[15px]" style={{ color: 'var(--sj-ink-muted)' }}>
                    Harga pasar kering wajar hari ini:{' '}
                    <strong className="tabular-nums font-black" style={{ color: 'var(--sj-ink)' }}>
                      {formatRp(simResult.latestPrice)}/kg
                    </strong>{' '}
                    di wilayah {simRegion} (langsung bisa dipakai tanpa daftar akun).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetSimulatorDefaults}
                  className="sj-btn-outline text-xs px-3.5 py-2"
                >
                  <SvgGlyph name="refresh" className="w-4 h-4" />
                  <span>Ulangi Angka Awal</span>
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                <div className="lg:col-span-6 space-y-5">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="sj-step-pill">1</span>
                      <span className="text-sm sm:text-[15px] font-extrabold">Apa hasil panen Bapak / Ibu?</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {commodities.map((c) => {
                        const active = simKode === c.kode;
                        return (
                          <button
                            key={c.kode}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSimKode(c.kode)}
                            className={`${active ? 'sj-chip-active' : 'sj-chip'} flex-col items-start text-left py-3 px-4`}
                          >
                            <span className="flex items-center gap-2 text-[15px] font-black">
                              <SvgGlyph name="grain" className="w-4 h-4 shrink-0" />
                              <span>{c.nama}</span>
                            </span>
                            <span className="text-xs opacity-90 font-semibold">
                              Syarat kering gudang maks {c.params.kadar_air_maks_pct}% air
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-1">
                      <label htmlFor="sim-region" className="block text-xs font-extrabold mb-1" style={{ color: 'var(--sj-ink-muted)' }}>
                        Lokasi Pasar / Kabupaten
                      </label>
                      <select
                        id="sim-region"
                        value={simRegion}
                        onChange={(e) => setSimRegion(e.target.value)}
                        className="sj-input"
                      >
                        <option value="Jawa Tengah">Jawa Tengah (Rata-rata Provinsi)</option>
                        {Object.keys(JATENG_COORDS).map((kab) => (
                          <option key={kab} value={kab}>
                            Kabupaten {kab}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                    <div className="flex items-center gap-2">
                      <span className="sj-step-pill">2</span>
                      <label htmlFor="sim-qty" className="text-sm sm:text-[15px] font-extrabold">
                        Berapa berat panennya? (Bisa ketuk tombol cepat)
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {QTY_PRESETS.map((p) => {
                        const active = simQty === p.kg;
                        return (
                          <button
                            key={p.kg}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSimQty(p.kg);
                              void runSimulation(simKode, p.kg, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
                            }}
                            className={`${active ? 'sj-chip-active' : 'sj-chip'} flex-col py-2`}
                          >
                            <span className="text-sm font-black">{p.label}</span>
                            <span className="text-[11px] opacity-85">{p.sub}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-xs font-extrabold" style={{ color: 'var(--sj-ink-muted)' }}>
                      Terbaca: <span className="tabular-nums">{formatKg(simQty)}</span> = {formatSetaraKarung(simQty)}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                    <div className="flex items-center gap-2">
                      <span className="sj-step-pill">3</span>
                      <label htmlFor="sim-ka" className="text-sm sm:text-[15px] font-extrabold">
                        Bagaimana kondisi kekeringan panen sekarang?
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {KA_PRESETS.map((kp) => {
                        const active = Math.abs(simKa - kp.ka) < 0.6;
                        return (
                          <button
                            key={kp.ka}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSimKa(kp.ka);
                              void runSimulation(simKode, simQty, kp.ka, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
                            }}
                            className={`${active ? 'sj-chip-active' : 'sj-chip'} flex-col py-2.5 text-center`}
                          >
                            <span className="text-xs font-black">{kp.label}</span>
                            <span className="text-[11px] opacity-85">{kp.sub}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-xs font-bold" style={{ color: simKa > simAmbangKa ? 'var(--sj-warn-ink)' : 'var(--sj-ok-ink)' }}>
                      {simKa > simAmbangKa
                        ? `Kadar air ${simKa}% perlu dijemur dulu (ongkos jemur sudah dihitung otomatis).`
                        : `Kadar air ${simKa}% sudah kering dan siap langsung masuk gudang.`}
                    </p>
                  </div>

                  <details className="sj-card-alt p-3.5">
                    <summary className="flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold cursor-pointer">
                      <span>Atur Tawaran Tengkulak, Angka Manual &amp; Pesan WA (Opsional)</span>
                      <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                    </summary>

                    <div className="mt-3 space-y-3 pt-2 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                      <div>
                        <span className="block text-xs font-extrabold mb-1" style={{ color: 'var(--sj-ink-muted)' }}>
                          Sesuaikan Berat Panen Manual (kg)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Kurangi berat 500 kilogram"
                            onClick={() => {
                              const next = Math.max(100, simQty - 500);
                              setSimQty(next);
                              void runSimulation(simKode, next, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
                            }}
                            className="sj-btn-outline px-3 shrink-0"
                          >
                            <SvgGlyph name="minus" className="w-4 h-4" />
                            <span>500 kg</span>
                          </button>
                          <input
                            id="sim-qty"
                            type="number"
                            min={100}
                            max={100000}
                            step={100}
                            value={simQty}
                            onChange={(e) => setSimQty(Math.max(0, Number(e.target.value)))}
                            onBlur={() => void runSimulation(simKode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion)}
                            placeholder="Contoh: 5000"
                            className="sj-input tabular-nums text-center"
                          />
                          <button
                            type="button"
                            aria-label="Tambah berat 500 kilogram"
                            onClick={() => {
                              const next = Math.min(100000, simQty + 500);
                              setSimQty(next);
                              void runSimulation(simKode, next, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
                            }}
                            className="sj-btn-outline px-3 shrink-0"
                          >
                            <SvgGlyph name="plus" className="w-4 h-4" />
                            <span>500 kg</span>
                          </button>
                        </div>
                      </div>

                      <div className="w-40">
                        <label htmlFor="sim-ka" className="block text-xs font-extrabold mb-1" style={{ color: 'var(--sj-ink-muted)' }}>
                          Kadar Air Manual (%)
                        </label>
                        <input
                          id="sim-ka"
                          type="number"
                          min={10}
                          max={35}
                          step={0.5}
                          value={simKa}
                          onChange={(e) => setSimKa(Number(e.target.value))}
                          onBlur={() => void runSimulation(simKode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion)}
                          className="sj-input tabular-nums"
                        />
                      </div>

                      <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                        <span className="block text-xs sm:text-sm font-extrabold">
                          Tawaran Harga Tengkulak
                        </span>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={simPanjarMode === 'per_kg'}
                        onClick={() => setSimPanjarMode('per_kg')}
                        className={simPanjarMode === 'per_kg' ? 'sj-chip-active' : 'sj-chip'}
                      >
                        Ditawar per Kg
                      </button>
                      <button
                        type="button"
                        aria-pressed={simPanjarMode === 'borongan'}
                        onClick={() => setSimPanjarMode('borongan')}
                        className={simPanjarMode === 'borongan' ? 'sj-chip-active' : 'sj-chip'}
                      >
                        Ditebas Borongan Total
                      </button>
                    </div>

                    {simPanjarMode === 'per_kg' ? (
                      <div>
                        <label htmlFor="sim-panjar" className="block text-xs font-extrabold mb-1" style={{ color: 'var(--sj-ink-muted)' }}>
                          Harga Tawar per Kilogram (Rp/kg)
                        </label>
                        <input
                          id="sim-panjar"
                          type="number"
                          min={500}
                          max={30000}
                          step={50}
                          value={simPanjar}
                          onChange={(e) => setSimPanjar(Number(e.target.value))}
                          placeholder="Contoh: 3800"
                          className="sj-input tabular-nums"
                        />
                        <p className="mt-1 text-xs font-extrabold" style={{ color: 'var(--sj-ink-muted)' }}>
                          Total uang diterima jika dilepas semua:{' '}
                          <span className="tabular-nums">{formatRp(simPanjar * simQty)}</span> ({formatTerbacaRupiah(simPanjar * simQty)})
                        </p>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="sim-borongan" className="block text-xs font-extrabold mb-1" style={{ color: 'var(--sj-ink-muted)' }}>
                          Total Uang Tebasan Sekaligus (Rp)
                        </label>
                        <input
                          id="sim-borongan"
                          type="number"
                          min={100000}
                          max={2000000000}
                          step={500000}
                          value={simBorongan}
                          onChange={(e) => setSimBorongan(Number(e.target.value))}
                          placeholder="Contoh: 19000000"
                          className="sj-input tabular-nums"
                        />
                        <p className="mt-1 text-xs font-extrabold" style={{ color: 'var(--sj-ink-muted)' }}>
                          Terbaca: <strong>{formatTerbacaRupiah(simBorongan)}</strong> (setara{' '}
                          <span className="tabular-nums">{formatRp(simQty > 0 ? simBorongan / simQty : 0)}/kg</span>)
                        </p>
                      </div>
                    )}
                      </div>

                      <label htmlFor="sim-srg" className="sj-card p-3 flex items-start gap-3 text-xs sm:text-sm font-bold">
                        <input
                          id="sim-srg"
                          type="checkbox"
                          checked={simUseSrg}
                          onChange={(e) => setSimUseSrg(e.target.checked)}
                          className="mt-0.5 h-5 w-5 rounded accent-[#183D31] shrink-0"
                        />
                        <span>
                          Ambil uang muka resi gudang 70% hari ini (bunga ringan 6%/tahun)
                        </span>
                      </label>

                      <form onSubmit={handleExtractWa} className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="wa-extract" className="text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                            Tempel pesan WhatsApp tengkulak (opsional):
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const sample = 'Pak Slamet, jagung 5 ton saya tebas borongan Rp18.500.000 tunai hari ini';
                              setWaText(sample);
                              void processWaMessageText(sample);
                            }}
                            className="sj-btn-outline text-xs px-3 py-1.5 min-h-[36px]"
                          >
                            Isi Contoh Pesan WA
                          </button>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            id="wa-extract"
                            type="text"
                            value={waText}
                            onChange={(e) => setWaText(e.target.value)}
                            placeholder='Contoh: "Saya ambil jagung 5 ton Rp3.900/kg"'
                            className="sj-input flex-1"
                          />
                          <button type="submit" className="sj-btn-outline shrink-0">
                            Baca Pesan WA
                          </button>
                        </div>
                        {waFeedback && (
                          <p role="status" className="text-xs font-extrabold" style={{ color: 'var(--sj-ink)' }}>
                            {waFeedback}
                          </p>
                        )}
                      </form>
                    </div>
                  </details>

                  <button
                    type="button"
                    onClick={() =>
                      void runSimulation(simKode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion)
                    }
                    className="sj-btn-primary w-full"
                  >
                    Hitung &amp; Perbarui Kesimpulan Sekarang
                  </button>
                </div>

                <div className="lg:col-span-6">
                  <DecisionVerdictPanel
                    decision={simResult.decision}
                    panjar={simResult.panjar}
                    onSpeak={speakId}
                    primaryActionLabel="Lanjut Pilih Gudang & Pembeli"
                    onPrimaryAction={() => setAuthModalOpen(true)}
                  />

                  {simResult.forecast && (
                    <details className="sj-card-alt p-3.5 mt-4">
                      <summary className="flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold cursor-pointer">
                        <span>Lihat Grafik Perkiraan Harga (4-12 Minggu)</span>
                        <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                      </summary>
                      <div className="mt-3">
                        <ForecastBreakEvenChart
                          latestPrice={simResult.latestPrice}
                          breakEvenPerKg={simResult.decision.best.titikImpasPerKg}
                          predictions={simResult.forecast.predictions}
                          series={simResult.series}
                          selectedModel={simResult.forecast.selectedModel}
                          mapePct={simResult.forecast.mapePct}
                          dataPointsCount={simResult.forecast.dataPointsCount ?? simResult.series?.length}
                          lowConfidence={simResult.forecast.lowConfidence}
                          region={simResult.region || simRegion}
                        />
                      </div>
                    </details>
                  )}
                </div>
              </div>
            </section>

            <section id="empat-peran" aria-labelledby="judul-peran" className="space-y-4 scroll-mt-[84px]">
              <div>
                <h2 id="judul-peran" className="text-xl sm:text-2xl font-black">
                  Langsung Coba Sesuai Peran Anda (1 Klik Tanpa Daftar)
                </h2>
                <p className="text-sm mt-1" style={{ color: 'var(--sj-ink-muted)' }}>
                  Ketuk salah satu tombol di bawah untuk melihat ruang kerja nyata setiap pelaku di desa:
                </p>
              </div>

              <div
                style={{ backgroundColor: 'var(--sj-frame)', borderColor: 'var(--sj-gold)' }}
                className="rounded-tl-[28px] rounded-tr-lg rounded-br-xl rounded-bl-lg border-[1.5px] p-6 text-white"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="max-w-2xl">
                    <span className="text-xs font-extrabold tracking-wide" style={{ color: 'var(--sj-gold-text)' }}>
                      PERAN UTAMA · PETANI DESA
                    </span>
                    <h3 className="mt-1 text-xl font-black text-white">Pak Slamet · Petani Padi &amp; Jagung</h3>
                    <p className="mt-1.5 text-sm sm:text-[15px] leading-relaxed text-[#F3F7F0]">
                      Catat hasil panen dengan cepat, dengarkan saran tahan atau jual dengan suara Bahasa Indonesia, pesan
                      ruang gudang desa, atau tawarkan panen langsung ke koperasi pembeli.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <SplitGoldCtaButton
                      label="Masuk sebagai Pak Slamet"
                      onClick={() => void handleDemoLogin('petani')}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    badge: 'Patungan Kelompok Tani',
                    preset: 'poktan',
                    title: 'Bu Rini · Ketua Poktan',
                    desc: 'Kumpulkan panen warga 1 sampai 3 ton dengan kode TANIJAYA supaya cukup masuk gudang besar 10 ton.',
                    btn: 'Coba Akun Ketua Poktan',
                  },
                  {
                    badge: 'Penjaga Gudang Desa',
                    preset: 'gudang',
                    title: 'Pak Joko · Gudang SRG',
                    desc: 'Periksa pengajuan titip simpan dari petani, setujui ruang kosong, dan catat kelayakan fisik gudang.',
                    btn: 'Coba Akun Gudang SRG',
                  },
                  {
                    badge: 'Pembeli Harga Wajar',
                    preset: 'pembeli',
                    title: 'Koperasi & Dapur SPPG',
                    desc: 'Umumkan kebutuhan beli gabah atau jagung beserta harga acuan jelas agar petani punya pasar pasti.',
                    btn: 'Coba Akun Pembeli Siaga',
                  },
                ].map((roleCard) => (
                  <article key={roleCard.preset} className="sj-card p-5 flex flex-col justify-between">
                    <div>
                      <span
                        style={{ backgroundColor: 'var(--sj-surface-alt)', borderColor: 'var(--sj-border)' }}
                        className="inline-block rounded-md border px-2.5 py-1 text-xs font-extrabold"
                      >
                        {roleCard.badge}
                      </span>
                      <h3 className="mt-3 text-base sm:text-lg font-black">{roleCard.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                        {roleCard.desc}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                      <button
                        type="button"
                        onClick={() => void handleDemoLogin(roleCard.preset)}
                        className="sj-btn-primary w-full"
                      >
                        <span>{roleCard.btn}</span>
                        <SvgGlyph name="arrow-right" className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </main>

          <footer
            style={{ backgroundColor: 'var(--sj-frame)' }}
            className="mt-6 border-t border-white/15 px-4 py-6 text-[#F3F7F0]"
          >
            <div className="mx-auto max-w-[1180px] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <BarnScaleLogo lightOnDark compact />
                <p className="text-xs sm:text-sm text-[#C2D6C4]">
                  {offlineMode
                    ? 'Mode Tanpa Sinyal Aktif: semua hitungan tetap berjalan di perangkat ini.'
                    : 'Tersambung ke server SimpanJual & database wilayah.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold">
                <a href="#panggung" className="min-h-[44px] inline-flex items-center px-2 text-white hover:underline">
                  Ke Atas
                </a>
                <a
                  href="#kalkulator-impas"
                  className="min-h-[44px] inline-flex items-center px-2 text-white hover:underline"
                >
                  Alat Hitung
                </a>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="min-h-[44px] inline-flex items-center rounded-xl border border-white/30 px-3.5 text-white hover:bg-white/10"
                >
                  Masuk Pengurus Dinas
                </button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        <div className="flex min-h-dvh flex-col">
          <header
            style={{ backgroundColor: 'var(--sj-frame)' }}
            className="sticky top-0 z-30 border-b border-white/15 px-4 sm:px-5 py-2.5 text-white"
          >
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <BarnScaleLogo lightOnDark compact />
                <span
                  style={{ backgroundColor: 'var(--sj-menu-sq)', color: 'var(--sj-gold-text)' }}
                  className="rounded-lg px-3 py-1 text-xs font-extrabold"
                >
                  {user.nama} ({user.kabupaten})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={fieldMode}
                  aria-label={fieldMode ? 'Kembalikan ukuran huruf normal' : 'Besarkan huruf agar mudah dibaca'}
                  onClick={() => setFieldMode((v) => !v)}
                  className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold ${
                    fieldMode
                      ? 'bg-white text-[#193226] border-white'
                      : 'border-white/30 text-white hover:bg-white/10'
                  }`}
                >
                  <SvgGlyph name="text-size" className="w-4 h-4" />
                  <span>Huruf Besar</span>
                </button>

                <button
                  type="button"
                  aria-pressed={darkMode}
                  onClick={() => setDarkMode((v) => !v)}
                  aria-label={darkMode ? 'Beralih ke Layar Terang' : 'Beralih ke Layar Gelap'}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/30 text-white hover:bg-white/10"
                >
                  <SvgGlyph name={darkMode ? 'sun' : 'moon'} className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetBackendCircuit();
                    void loadWorkspace(user);
                  }}
                  aria-label="Segarkan data terbaru"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/30 text-white hover:bg-white/10"
                >
                  <SvgGlyph name="refresh" className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
                  className="focus-dark inline-flex min-h-[46px] items-center rounded-xl px-3.5 text-xs font-black"
                >
                  Ganti Peran
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStoredToken(null);
                    setUser(null);
                  }}
                  className="inline-flex min-h-[46px] items-center rounded-xl border border-white/30 px-3 text-xs font-extrabold text-white hover:bg-white/10"
                >
                  Ke Halaman Depan
                </button>
              </div>
            </div>
          </header>

          <div className="flex w-full flex-1">
            {user.role === 'petani' && (
              <aside
                aria-label="Tahapan kerja petani di komputer"
                style={{ borderColor: 'var(--sj-border-subtle)', backgroundColor: 'var(--sj-surface)' }}
                className={`hidden lg:flex shrink-0 flex-col border-r transition-all ${
                  sidebarExpanded ? 'w-64 p-3' : 'w-[64px] p-2 items-center'
                }`}
              >
                <div
                  className={
                    sidebarExpanded
                      ? 'flex items-center justify-between px-1.5 py-1.5'
                      : 'flex w-full items-center justify-center py-1'
                  }
                >
                  {sidebarExpanded && (
                    <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--sj-ink-muted)' }}>
                      Urutan Langkah Petani
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={sidebarExpanded}
                    aria-label={sidebarExpanded ? 'Kecilkan menu samping' : 'Lebarkan menu samping'}
                    onClick={() => setSidebarExpanded((v) => !v)}
                    className="sj-btn-outline h-11 w-11 p-0"
                  >
                    <SvgGlyph name="collapse" className="w-4 h-4" />
                  </button>
                </div>

                <nav aria-label="Tiga langkah keputusan petani" className="mt-2 w-full space-y-1.5">
                  {[
                    { id: 'stok' as const, no: '1', label: 'Catat & Hitung Panen', icon: 'grain' as const },
                    { id: 'gudang' as const, no: '2', label: 'Cari Gudang / Patungan', icon: 'barn' as const },
                    { id: 'pasar' as const, no: '3', label: 'Jual ke Koperasi', icon: 'handshake' as const },
                  ].map((item) => {
                    const active = petaniTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        aria-label={`${item.no}. ${item.label}`}
                        title={`${item.no}. ${item.label}`}
                        onClick={() => setPetaniTab(item.id)}
                        style={{
                          backgroundColor: active ? 'var(--sj-primary)' : 'transparent',
                          color: active ? 'var(--sj-on-primary)' : 'var(--sj-ink)',
                        }}
                        className={`flex min-h-[48px] w-full items-center rounded-xl text-sm ${
                          sidebarExpanded ? 'gap-3 px-3 text-left' : 'justify-center px-0'
                        } ${active ? 'font-black' : 'font-bold hover:bg-black/5'}`}
                      >
                        <SvgGlyph name={item.icon} className="w-5 h-5 shrink-0" />
                        {sidebarExpanded && (
                          <span>
                            {item.no}. {item.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {sidebarExpanded && (
                  <div className="mt-auto sj-straw-box p-3.5 text-xs space-y-1">
                    <strong className="block font-black">Petunjuk Singkat:</strong>
                    <p className="leading-relaxed font-semibold">
                      Mulai dari <strong>Langkah 1</strong> untuk melihat apakah panen sebaiknya disimpan. Jika panen kurang dari 5 ton, gabungkan di <strong>Langkah 2</strong> dengan kode <strong>TANIJAYA</strong>.
                    </p>
                  </div>
                )}
              </aside>
            )}

            <main id="konten-utama" className="flex-1 px-4 py-5 pb-28 sm:px-5 lg:px-6 lg:pb-10 space-y-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black">
                    {user.role === 'petani'
                      ? `Buku Panen & Keputusan: ${user.nama}`
                      : user.role === 'gudang'
                        ? `Ruang Kerja Gudang: ${user.nama}`
                        : user.role === 'pembeli'
                          ? `Ruang Pembeli Koperasi: ${user.nama}`
                          : 'Pengaturan Standar Komoditas & Pantauan Sistem'}
                  </h1>
                  <p className="text-sm mt-0.5 font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                    Wilayah {user.kabupaten} ·{' '}
                    {offlineMode
                      ? 'Mode Tanpa Sinyal (Hitungan Lokal Aktif)'
                      : 'Tersambung ke Server Gudang & Koperasi'}
                  </p>
                </div>
                <StampBadge
                  label={
                    user.role === 'petani'
                      ? 'PERAN PETANI'
                      : user.role === 'gudang'
                        ? 'PENGELOLA GUDANG'
                        : user.role === 'pembeli'
                          ? 'PEMBELI SIAGA'
                          : 'PENGURUS DINAS'
                  }
                  tone="ok"
                />
              </div>

              {user.role === 'petani' && (
                <nav
                  aria-label="Pilih langkah kerja petani"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:hidden"
                >
                  {[
                    { id: 'stok' as const, label: '1. Catat & Hitung Panen' },
                    { id: 'gudang' as const, label: '2. Cari Gudang / Patungan' },
                    { id: 'pasar' as const, label: '3. Jual ke Koperasi' },
                  ].map((tb) => (
                    <button
                      key={tb.id}
                      type="button"
                      aria-pressed={petaniTab === tb.id}
                      onClick={() => setPetaniTab(tb.id)}
                      className={petaniTab === tb.id ? 'sj-btn-primary' : 'sj-btn-outline'}
                    >
                      {tb.label}
                    </button>
                  ))}
                </nav>
              )}

              {notice && (
                <div
                  role="status"
                  className="sj-straw-box flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-sm font-extrabold"
                >
                  <span>{notice}</span>
                  <button type="button" onClick={() => setNotice(null)} className="sj-btn-outline px-3 py-1.5 text-xs min-h-[42px]">
                    Tutup
                  </button>
                </div>
              )}

              {dashState === 'loading' ? (
                <StatePanel
                  kind="loading"
                  title="Sedang menyiapkan buku panen Anda"
                  message="Mengambil catatan hasil panen, daftar gudang terdekat, dan pembeli koperasi."
                />
              ) : dashState === 'error' ? (
                <StatePanel
                  kind="error"
                  title="Sinyal server sedang belum tersambung"
                  message={dashError || 'Jangan khawatir, ketuk tombol di bawah untuk lanjut menghitung tanpa sinyal internet.'}
                  actionLabel="Lanjut Pakai Mode Tanpa Sinyal"
                  onAction={() => {
                    setOfflineMode(true);
                    void loadWorkspace(user);
                  }}
                />
              ) : user.role === 'petani' ? (
                petaniTab === 'stok' ? (
                  <div className="space-y-6">
                    <section aria-labelledby="judul-daftar-stok" className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 id="judul-daftar-stok" className="text-lg sm:text-xl font-black">
                            Panen Tercatat Milik Bapak / Ibu
                          </h2>
                          <p className="text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                            Ketuk tombol <strong>Lihat Saran Simpan / Jual</strong> pada salah satu kartu panen di bawah:
                          </p>
                        </div>
                      </div>

                      {visibleStocks.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada panen yang dicatat"
                          message="Silakan catat panen baru pada kotak di bawah untuk melihat hitungan untung simpan di gudang."
                        />
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {visibleStocks.map((st) => {
                            const isSelected = selectedAnalysis?.stock.id === st.id;
                            return (
                              <article
                                key={st.id}
                                style={isSelected ? { borderColor: 'var(--sj-gold)', borderWidth: '2.5px' } : undefined}
                                className="sj-card p-5 flex flex-col justify-between"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <h3 className="text-base sm:text-lg font-black">{st.commodityNama}</h3>
                                    <StampBadge
                                      label={formatHumanStatus(st.status)}
                                      tone={st.freeKg > 0 ? 'ok' : 'neutral'}
                                    />
                                  </div>
                                  <p className="mt-2 tabular-nums text-sm font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                    Berat total <strong>{formatKg(st.qtyKg)}</strong> ({formatSetaraKarung(st.qtyKg)})
                                  </p>
                                  <p className="mt-1 tabular-nums text-sm font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                    Siap dipakai: <strong>{formatKg(st.freeKg)}</strong> · Kekeringan air:{' '}
                                    <strong>{st.kadarAir}%</strong> · {st.kabupaten}
                                  </p>
                                  {st.catatan && (
                                    <p className="mt-1 text-xs font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                                      Catatan: {st.catatan}
                                    </p>
                                  )}
                                </div>
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void inspectStock(st)}
                                    className="sj-btn-primary flex-1"
                                  >
                                    {isSelected ? 'Sedang Ditampilkan di Bawah' : 'Lihat Saran Simpan / Jual'}
                                  </button>
                                  {st.reservedKg <= 0 && st.soldKg <= 0 && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteStock(st)}
                                      className="sj-btn-outline text-xs px-3.5"
                                    >
                                      Hapus
                                    </button>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}

                      {selectedAnalysis && (
                        <div className="sj-card-alt p-5 sm:p-6 space-y-5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--sj-ink-muted)' }}>
                                Hasil Hitungan Panen Terpilih
                              </span>
                              <h3 className="text-lg sm:text-xl font-black">
                                {selectedAnalysis.stock.commodityNama} · {formatKg(selectedAnalysis.stock.qtyKg)}
                              </h3>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <StampBadge
                                label={
                                  selectedAnalysis.readiness?.status === 'BELUM_LAYAK'
                                    ? 'PERLU BERSIHKAN & JEMUR'
                                    : selectedAnalysis.readiness?.status === 'PERLU_PERBAIKAN'
                                      ? 'PERLU DIJEMUR DULU'
                                      : 'MUTU SIAP MASUK GUDANG'
                                }
                                tone={
                                  selectedAnalysis.readiness?.status === 'BELUM_LAYAK'
                                    ? 'danger'
                                    : selectedAnalysis.readiness?.status === 'PERLU_PERBAIKAN'
                                      ? 'warn'
                                      : 'ok'
                                }
                              />
                              <select
                                id="an-region"
                                aria-label="Pilih wilayah pasar pembanding"
                                value={analysisRegion}
                                onChange={(e) => void inspectStock(selectedAnalysis.stock, e.target.value)}
                                className="sj-input py-2 px-3 text-sm min-h-[44px] w-auto"
                              >
                                <option value="Jawa Tengah">Pasar Jawa Tengah</option>
                                {Object.keys(JATENG_COORDS).map((k) => (
                                  <option key={k} value={k}>
                                    Pasar {k}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <DecisionVerdictPanel
                            decision={selectedAnalysis.decision}
                            panjar={selectedAnalysis.panjar}
                            onSpeak={speakId}
                            secondaryAction={
                              <button
                                type="button"
                                disabled={explainBusy}
                                onClick={() => void requestAiExplanation()}
                                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/40 bg-white/10 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-white/20"
                              >
                                {explainBusy ? 'Menyusun kalimat sederhana...' : 'Jelaskan dengan Bahasa Lebih Sederhana'}
                              </button>
                            }
                          />

                          {aiExplain && (
                            <div className="sj-straw-box p-4 sm:p-5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <strong className="text-base font-black">Penjelasan Penyuluh Bahasa Sehari-hari</strong>
                                <button
                                  type="button"
                                  onClick={() => speakId(`${aiExplain.ringkasan} ${aiExplain.alasan.join(' ')}`)}
                                  className="sj-btn-outline px-3.5 py-1.5 text-xs min-h-[44px]"
                                >
                                  <SvgGlyph name="speaker" className="w-4 h-4" />
                                  <span>Bacakan Penjelasan Ini</span>
                                </button>
                              </div>
                              <p className="text-sm sm:text-[15px] font-bold leading-relaxed">{aiExplain.ringkasan}</p>
                              <ul className="list-disc pl-5 text-sm space-y-1 font-medium">
                                {aiExplain.alasan.map((a, idx) => (
                                  <li key={idx}>{a}</li>
                                ))}
                                {aiExplain.langkah_berikut.map((l, idx) => (
                                  <li key={`step-${idx}`} className="font-bold">
                                    Langkah selanjutnya: {l}
                                  </li>
                                ))}
                              </ul>
                              {aiExplain.peringatan && (
                                <p className="text-xs font-extrabold">Perhatian: {aiExplain.peringatan}</p>
                              )}
                            </div>
                          )}

                          {selectedAnalysis.readiness && (
                            <div className="sj-card p-4 text-sm space-y-1.5">
                              <strong className="font-extrabold block">Saran Kesiapan Sebelum Masuk Gudang:</strong>
                              <ul className="list-disc pl-5 space-y-1" style={{ color: 'var(--sj-ink-muted)' }}>
                                {selectedAnalysis.readiness.reasons.map((r, i) => (
                                  <li key={`rs-${i}`}>{r}</li>
                                ))}
                                {selectedAnalysis.readiness.actions.map((a, i) => (
                                  <li key={`ac-${i}`} className="font-bold" style={{ color: 'var(--sj-ink)' }}>
                                    Yang perlu dilakukan: {a}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              onClick={() => setPetaniTab('gudang')}
                              className="sj-btn-primary"
                            >
                              <span>Lanjut Langkah 2: Cari Gudang / Patungan Poktan</span>
                              <SvgGlyph name="arrow-right" className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPetaniTab('pasar')}
                              className="sj-btn-outline"
                            >
                              <span>Atau Langsung Tawarkan ke Koperasi Pembeli</span>
                            </button>
                          </div>

                          <details className="sj-card p-4">
                            <summary className="flex items-center justify-between gap-2 text-sm font-extrabold">
                              <span>Ingin ubah ongkos sewa gudang, ongkos angkut, atau bunga pinjaman? Ketuk di sini</span>
                              <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                            </summary>
                            <form onSubmit={applyCustomAssumptions} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                              <div>
                                <label htmlFor="as-sewa" className="block text-xs font-bold mb-1">
                                  Sewa Gudang (Rp/kg/hari)
                                </label>
                                <input
                                  id="as-sewa"
                                  type="number"
                                  step="0.5"
                                  value={customRentRate}
                                  onChange={(e) => setCustomRentRate(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="as-angkut" className="block text-xs font-bold mb-1">
                                  Ongkos Angkut (Rp/kg)
                                </label>
                                <input
                                  id="as-angkut"
                                  type="number"
                                  step="5"
                                  value={customTransportRate}
                                  onChange={(e) => setCustomTransportRate(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="as-tetap" className="block text-xs font-bold mb-1">
                                  Biaya Timbang &amp; Kuli (Rp)
                                </label>
                                <input
                                  id="as-tetap"
                                  type="number"
                                  step="10000"
                                  value={customFixedCost}
                                  onChange={(e) => setCustomFixedCost(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="as-jemur" className="block text-xs font-bold mb-1">
                                  Ongkos Jemur (Rp/kg)
                                </label>
                                <input
                                  id="as-jemur"
                                  type="number"
                                  step="10"
                                  value={customDryCost}
                                  onChange={(e) => setCustomDryCost(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="as-bunga" className="block text-xs font-bold mb-1">
                                  Pilihan Bunga Pinjaman
                                </label>
                                <select
                                  id="as-bunga"
                                  value={customBungaRate}
                                  onChange={(e) => setCustomBungaRate(e.target.value)}
                                  className="sj-input"
                                >
                                  <option value="0.06">Subsidi Resi Gudang (6% / tahun)</option>
                                  <option value="0.12">Pinjaman Umum (12% / tahun)</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="as-pmode" className="block text-xs font-bold mb-1">
                                  Cara Tawar Tengkulak
                                </label>
                                <select
                                  id="as-pmode"
                                  value={customPanjarMode}
                                  onChange={(e) => setCustomPanjarMode(e.target.value as 'per_kg' | 'borongan')}
                                  className="sj-input"
                                >
                                  <option value="per_kg">Ditawar per Kg (Rp/kg)</option>
                                  <option value="borongan">Ditebas Borongan Total (Rp)</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="as-pval" className="block text-xs font-bold mb-1">
                                  {customPanjarMode === 'borongan' ? 'Total Tebasan (Rp)' : 'Harga Tawar (Rp/kg)'}
                                </label>
                                <input
                                  id="as-pval"
                                  type="number"
                                  value={customPanjarVal}
                                  onChange={(e) => setCustomPanjarVal(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="as-susut" className="block text-xs font-bold mb-1">
                                  Susut Gudang Bulanan (contoh 0.005)
                                </label>
                                <input
                                  id="as-susut"
                                  type="number"
                                  step="0.001"
                                  value={customShrinkMonth}
                                  onChange={(e) => setCustomShrinkMonth(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div className="sm:col-span-2 lg:col-span-4">
                                <button type="submit" className="sj-btn-primary">
                                  Hitung Ulang dengan Angka di Atas
                                </button>
                              </div>
                            </form>
                          </details>

                          {selectedAnalysis.forecast && (
                            <ForecastBreakEvenChart
                              latestPrice={selectedAnalysis.latestPrice}
                              breakEvenPerKg={selectedAnalysis.decision.best.titikImpasPerKg}
                              predictions={selectedAnalysis.forecast.predictions}
                              series={selectedAnalysis.series}
                              selectedModel={selectedAnalysis.forecast.selectedModel}
                              mapePct={selectedAnalysis.forecast.mapePct}
                              dataPointsCount={selectedAnalysis.forecast.dataPointsCount ?? selectedAnalysis.series?.length}
                              lowConfidence={selectedAnalysis.forecast.lowConfidence}
                              region={selectedAnalysis.region || analysisRegion}
                            />
                          )}
                        </div>
                      )}
                    </section>

                    <section aria-labelledby="judul-tambah-stok" className="sj-card p-5 sm:p-6">
                      <h2 id="judul-tambah-stok" className="text-lg sm:text-xl font-black">
                        Catat Hasil Panen Baru (Cukup 3 Isian Utama)
                      </h2>
                      <p className="text-sm mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                        Pilih jenis tanaman, perkiraan berat, dan kondisi basah/keringnya:
                      </p>
                      <form onSubmit={handleAddStock} className="mt-4 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div>
                            <label htmlFor="st-kode" className="block text-sm font-extrabold mb-1.5">
                              1. Jenis Hasil Panen
                            </label>
                            <select
                              id="st-kode"
                              value={newStockKode}
                              onChange={(e) => setNewStockKode(e.target.value)}
                              className="sj-input"
                            >
                              {commodities.map((c) => (
                                <option key={c.kode} value={c.kode}>
                                  {c.nama}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="st-qty" className="block text-sm font-extrabold mb-1.5">
                              2. Berat Panen (kg)
                            </label>
                            <input
                              id="st-qty"
                              type="number"
                              value={newStockQty}
                              onChange={(e) => setNewStockQty(e.target.value)}
                              placeholder="Contoh: 3500"
                              className="sj-input tabular-nums"
                            />
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {[1000, 3500, 5000].map((val) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => setNewStockQty(String(val))}
                                  className="sj-btn-outline text-xs px-2.5 py-1 min-h-[36px]"
                                >
                                  {val / 1000} Ton
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label htmlFor="st-ka" className="block text-sm font-extrabold mb-1.5">
                              3. Kadar Air (%)
                            </label>
                            <input
                              id="st-ka"
                              type="number"
                              step="0.5"
                              value={newStockKa}
                              onChange={(e) => setNewStockKa(e.target.value)}
                              placeholder="Contoh: 18"
                              className="sj-input tabular-nums"
                            />
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {[
                                ['Basah 22%', '22'],
                                ['Setengah 18%', '18'],
                                ['Kering 14%', '14'],
                              ].map(([lbl, val]) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => setNewStockKa(val)}
                                  className="sj-btn-outline text-xs px-2.5 py-1 min-h-[36px]"
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <details className="sj-card-alt p-3.5">
                          <summary className="flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
                            <span>Rincian tambahan opsional (lokasi kabupaten, tanggal panen, catatan sawah)</span>
                            <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                          </summary>
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                            <div>
                              <label htmlFor="st-kab" className="block text-xs font-bold mb-1">
                                Kabupaten
                              </label>
                              <select
                                id="st-kab"
                                value={newStockKab}
                                onChange={(e) => setNewStockKab(e.target.value)}
                                className="sj-input"
                              >
                                {Object.keys(JATENG_COORDS).map((k) => (
                                  <option key={k} value={k}>
                                    {k}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="st-tgl" className="block text-xs font-bold mb-1">
                                Tanggal Panen
                              </label>
                              <input
                                id="st-tgl"
                                type="date"
                                value={newStockTgl}
                                onChange={(e) => setNewStockTgl(e.target.value)}
                                className="sj-input tabular-nums"
                              />
                            </div>
                            <div>
                              <label htmlFor="st-kot" className="block text-xs font-bold mb-1">
                                Kotoran (%)
                              </label>
                              <input
                                id="st-kot"
                                type="number"
                                step="0.5"
                                min={0}
                                max={20}
                                value={newStockKotoran}
                                onChange={(e) => setNewStockKotoran(e.target.value)}
                                className="sj-input tabular-nums"
                              />
                            </div>
                            <div>
                              <label htmlFor="st-rsk" className="block text-xs font-bold mb-1">
                                Butir Rusak (%)
                              </label>
                              <input
                                id="st-rsk"
                                type="number"
                                step="0.5"
                                min={0}
                                max={25}
                                value={newStockRusak}
                                onChange={(e) => setNewStockRusak(e.target.value)}
                                className="sj-input tabular-nums"
                              />
                            </div>
                            <div>
                              <label htmlFor="st-cat" className="block text-xs font-bold mb-1">
                                Catatan Sawah
                              </label>
                              <input
                                id="st-cat"
                                type="text"
                                value={newStockCatatan}
                                onChange={(e) => setNewStockCatatan(e.target.value)}
                                placeholder="Misal: sawah blok barat"
                                className="sj-input"
                              />
                            </div>
                          </div>
                        </details>

                        <button type="submit" className="sj-btn-primary">
                          Simpan &amp; Hitung Panen Ini
                        </button>
                      </form>
                    </section>
                  </div>
                ) : petaniTab === 'gudang' ? (
                  (() => {
                    const freeStocks = visibleStocks.filter((s) => s.freeKg > 0);
                    const readyLots = lots.filter(
                      (l) =>
                        canActAsKetua(l) &&
                        l.terkumpulKg > 0 &&
                        (l.status === 'siap_ajukan' || l.status === 'mengumpulkan')
                    );
                    const sourceOptions = [
                      ...freeStocks.map((s) => ({
                        key: `stock:${s.id}`,
                        kind: 'stock' as const,
                        id: s.id,
                        commodityKode: s.commodityKode,
                        label: `Panen Pribadi: ${s.commodityNama} (${formatKg(s.freeKg)} siap titip)`,
                        maxKg: s.freeKg,
                      })),
                      ...readyLots.map((l) => ({
                        key: `lot:${l.id}`,
                        kind: 'lot' as const,
                        id: l.id,
                        commodityKode: l.commodityKode,
                        label: `Patungan Poktan: ${l.groupNama} (${formatKg(l.terkumpulKg)})`,
                        maxKg: l.terkumpulKg,
                      })),
                    ];
                    const activeSource =
                      sourceOptions.find((o) => o.key === rentalSourceKey) || sourceOptions[0] || null;
                    const reqQtyNum = Math.max(
                      1,
                      Number(rentalQtyInput) || (activeSource ? activeSource.maxKg : 5000)
                    );
                    const reqHariNum = Math.max(1, Number(rentalHariInput) || 30);
                    const visibleWarehouses = onlySrg ? warehouses.filter((w) => w.isSrg) : warehouses;

                    return (
                      <div className="space-y-6">
                        <div className="sj-straw-box p-4 text-sm font-semibold">
                          <strong>Panduan Mudah:</strong> Pilih gudang terdekat di sebelah kiri untuk menitipkan panen sendiri. Jika panen Anda kurang dari batas minimal gudang (misalnya kurang dari 5 ton), gabungkan dulu bersama tetangga di kotak <strong>Patungan Kelompok Tani</strong> sebelah kanan memakai kode <strong>TANIJAYA</strong>.
                        </div>

                        {visibleWarehouses.length > 0 && (
                          <WarehouseMapPanel
                            farmerKabupaten={user.kabupaten}
                            warehouses={visibleWarehouses}
                            selectedId={selectedWhId}
                            onSelect={(w) => setSelectedWhId(w.id)}
                          />
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <section aria-labelledby="judul-gudang-skor" className="space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h2 id="judul-gudang-skor" className="text-lg sm:text-xl font-black">
                                Pilih Gudang Simpan Terdekat
                              </h2>
                              <label htmlFor="flt-srg" className="inline-flex min-h-[44px] items-center gap-2 text-xs font-extrabold">
                                <input
                                  id="flt-srg"
                                  type="checkbox"
                                  checked={onlySrg}
                                  onChange={(e) => {
                                    const next = e.target.checked;
                                    setOnlySrg(next);
                                    if (activeSource) {
                                      void refreshWarehousesForSelection(activeSource.commodityKode, reqQtyNum, next);
                                    }
                                  }}
                                  className="h-5 w-5 accent-[#183D31]"
                                />
                                <span>Tampilkan Gudang Resmi SRG Saja</span>
                              </label>
                            </div>

                            <div className="sj-card-alt p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                              <div className="sm:col-span-3">
                                <label htmlFor="rent-source" className="block text-xs font-extrabold mb-1">
                                  Panen yang Ingin Dititipkan
                                </label>
                                <select
                                  id="rent-source"
                                  value={activeSource?.key || ''}
                                  onChange={(e) => {
                                    const nextKey = e.target.value;
                                    setRentalSourceKey(nextKey);
                                    const found = sourceOptions.find((o) => o.key === nextKey);
                                    if (found) {
                                      const nextQty = Math.round(found.maxKg);
                                      setRentalQtyInput(String(nextQty));
                                      void refreshWarehousesForSelection(found.commodityKode, nextQty);
                                    }
                                  }}
                                  className="sj-input"
                                >
                                  {sourceOptions.length === 0 ? (
                                    <option value="">Belum ada panen bebas (catat dulu di Langkah 1)</option>
                                  ) : (
                                    sourceOptions.map((o) => (
                                      <option key={o.key} value={o.key}>
                                        {o.label}
                                      </option>
                                    ))
                                  )}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="rent-qty" className="block text-xs font-extrabold mb-1">
                                  Berat Titip (kg)
                                </label>
                                <input
                                  id="rent-qty"
                                  type="number"
                                  min={100}
                                  value={rentalQtyInput}
                                  onChange={(e) => {
                                    setRentalQtyInput(e.target.value);
                                    const q = Number(e.target.value);
                                    if (activeSource && q > 0) {
                                      void refreshWarehousesForSelection(activeSource.commodityKode, q);
                                    }
                                  }}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor="rent-hari" className="block text-xs font-extrabold mb-1">
                                  Rencana Lama Simpan (hari)
                                </label>
                                <input
                                  id="rent-hari"
                                  type="number"
                                  min={1}
                                  value={rentalHariInput}
                                  onChange={(e) => setRentalHariInput(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (activeSource) {
                                    void refreshWarehousesForSelection(activeSource.commodityKode, reqQtyNum);
                                  }
                                }}
                                className="sj-btn-outline"
                              >
                                Cek Kecocokan
                              </button>
                            </div>

                            {visibleWarehouses.length === 0 ? (
                              <StatePanel
                                kind="empty"
                                title="Belum ada gudang yang cocok dengan saringan ini"
                                message="Matikan centang Gudang Resmi SRG di atas untuk melihat gudang koperasi terdekat."
                              />
                            ) : (
                              visibleWarehouses.map((w) => {
                                const selected = w.id === selectedWhId;
                                const isEligible = w.score.isEligible;
                                const submitQty = activeSource ? Math.min(activeSource.maxKg, reqQtyNum) : w.minVolumeKg;
                                const submitHari = Math.max(w.minHari, reqHariNum);
                                const estimasiSewaRp = Math.round(submitQty * w.tarifPerKgHari * submitHari);
                                return (
                                  <article
                                    key={w.id}
                                    style={selected ? { borderColor: 'var(--sj-gold)', borderWidth: '2.5px' } : undefined}
                                    className="sj-card p-5 space-y-2.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <h3 className="text-base sm:text-lg font-black">{w.nama}</h3>
                                      <StampBadge
                                        label={isEligible ? `COCOK · NILAI ${w.score.totalScore}/100` : 'BELUM CUKUP SYARAT'}
                                        tone={isEligible ? 'ok' : 'warn'}
                                      />
                                    </div>
                                    <p className="tabular-nums text-sm font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {w.kabupaten} (jarak ~{w.score.distanceKm} km) · Ruang kosong{' '}
                                      <strong>{formatKg(w.tersediaKg)}</strong>
                                    </p>
                                    <p className="tabular-nums text-xs sm:text-sm font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                      Sewa Rp{w.tarifPerKgHari}/kg/hari (perkiraan {formatRp(estimasiSewaRp)} untuk {submitHari} hari) · Minimal titip {formatKg(w.minVolumeKg)}
                                    </p>

                                    {!isEligible && w.score.ineligibleReason && (
                                      <p className="text-xs sm:text-sm font-extrabold" style={{ color: 'var(--sj-danger-ink)' }}>
                                        Alasan belum cocok: {w.score.ineligibleReason}
                                      </p>
                                    )}

                                    <button
                                      type="button"
                                      disabled={!isEligible || !activeSource}
                                      onClick={async () => {
                                        if (!activeSource) {
                                          setNotice('Silakan catat panen terlebih dahulu di Langkah 1.');
                                          return;
                                        }
                                        if (submitQty < w.minVolumeKg) {
                                          setNotice(`Berat titip (${formatKg(submitQty)}) kurang dari batas minimal gudang ${formatKg(w.minVolumeKg)}. Yuk gabungkan di kotak Patungan Kelompok Tani.`);
                                          return;
                                        }
                                        if (submitQty > activeSource.maxKg) {
                                          setNotice(`Berat melebihi panen yang tersedia (${formatKg(activeSource.maxKg)}).`);
                                          return;
                                        }
                                        if (!offlineMode) {
                                          try {
                                            await apiFetch('/api/v1/rentals', {
                                              method: 'POST',
                                              idempotent: true,
                                              body: JSON.stringify({
                                                ...(activeSource.kind === 'stock'
                                                  ? { stockId: activeSource.id }
                                                  : { lotId: activeSource.id }),
                                                warehouseId: w.id,
                                                qtyKg: submitQty,
                                                hari: submitHari,
                                              }),
                                            });
                                            setNotice(`Pemesanan ruang di ${w.nama} sudah terkirim. Lihat statusnya di Langkah 3.`);
                                            await loadWorkspace(user);
                                            return;
                                          } catch (err: any) {
                                            setNotice(err?.message || 'Gagal mengirim pemesanan gudang.');
                                            return;
                                          }
                                        }
                                        if (activeSource.kind === 'stock') {
                                          updateOfflineStockAlloc(activeSource.id, submitQty, 0);
                                        } else {
                                          setLots((prev) =>
                                            prev.map((l) =>
                                              l.id === activeSource.id
                                                ? { ...l, status: 'diajukan_sewa', warehouseNama: w.nama }
                                                : l
                                            )
                                          );
                                        }
                                        setRentals((prev) => [
                                          {
                                            id: `rn-${Date.now()}`,
                                            ...(activeSource.kind === 'stock'
                                              ? { stockId: activeSource.id }
                                              : { lotId: activeSource.id }),
                                            warehouseId: w.id,
                                            requesterNama: user.nama,
                                            warehouseNama: w.nama,
                                            qtyKg: submitQty,
                                            hari: submitHari,
                                            estimasiBiaya: estimasiSewaRp,
                                            kontakWa: w.kontakWa,
                                            status: 'diajukan',
                                          },
                                          ...prev,
                                        ]);
                                        setNotice(`Pemesanan titip ${formatKg(submitQty)} ke ${w.nama} berhasil dikirim.`);
                                      }}
                                      className="sj-btn-primary w-full"
                                    >
                                      {isEligible
                                        ? `Pesan Ruang Gudang Ini (${formatKg(submitQty)})`
                                        : 'Belum Memenuhi Syarat Gudang Ini'}
                                    </button>
                                  </article>
                                );
                              })
                            )}
                          </section>

                          <section aria-labelledby="judul-lot-poktan" className="space-y-3.5">
                            <h2 id="judul-lot-poktan" className="text-lg sm:text-xl font-black">
                              Patungan Kelompok Tani (Bila Panen Kecil)
                            </h2>

                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const cleaned = joinCode.trim().toUpperCase();
                                if (!cleaned) {
                                  setNotice('Ketuk tombol Isi Kode TANIJAYA terlebih dahulu atau ketik kode kelompok Anda.');
                                  return;
                                }
                                if (!offlineMode) {
                                  try {
                                    await apiFetch('/api/v1/groups/join', {
                                      method: 'POST',
                                      body: JSON.stringify({ kodeGabung: cleaned }),
                                    });
                                    setNotice(`Anda berhasil tergabung ke Kelompok Tani dengan kode ${cleaned}.`);
                                    await loadWorkspace(user);
                                    return;
                                  } catch (err: any) {
                                    setNotice(err?.message || `Tergabung ke kode kelompok ${cleaned}.`);
                                  }
                                }
                                setNotice(`Tergabung ke Kelompok Tani dengan kode ${cleaned}.`);
                              }}
                              className="sj-card p-4 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label htmlFor="kode-poktan" className="text-sm font-extrabold">
                                  Masukkan Kode Kelompok Tani Desa
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setJoinCode('TANIJAYA')}
                                  className="sj-btn-outline text-xs px-3 py-1.5 min-h-[38px]"
                                >
                                  Isi Kode Contoh: TANIJAYA
                                </button>
                              </div>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  id="kode-poktan"
                                  type="text"
                                  value={joinCode}
                                  onChange={(e) => setJoinCode(e.target.value)}
                                  placeholder="Contoh: TANIJAYA"
                                  className="sj-input flex-1"
                                />
                                <button type="submit" className="sj-btn-primary shrink-0">
                                  Gabung Kelompok
                                </button>
                              </div>
                            </form>

                            {lots.map((lt) => {
                              const matchingStocks = visibleStocks.filter(
                                (s) => s.freeKg > 0 && s.commodityKode === lt.commodityKode
                              );
                              const chosenStock =
                                matchingStocks.find((s) => s.id === lotContribStock[lt.id]) || matchingStocks[0];
                              const rawQty = lotContribQty[lt.id] ?? '1000';
                              const canContribute = lt.status === 'mengumpulkan' || lt.status === 'siap_ajukan';

                              return (
                                <article key={lt.id} className="sj-card p-5 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-base font-black">
                                      {lt.groupNama} · {lt.commodityNama}
                                    </h3>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <StampBadge
                                        label={formatHumanStatus(lt.status)}
                                        tone={lt.status === 'siap_ajukan' ? 'ok' : 'neutral'}
                                      />
                                      <StampBadge label={`KODE ${lt.kodeGabung}`} />
                                    </div>
                                  </div>

                                  <div>
                                    <div className="flex justify-between text-xs font-extrabold tabular-nums mb-1">
                                      <span>Terkumpul {formatKg(lt.terkumpulKg)}</span>
                                      <span>Target {formatKg(lt.targetKg)} ({lt.progressPct}%)</span>
                                    </div>
                                    <div className="h-3 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--sj-surface-alt)' }}>
                                      <div
                                        style={{
                                          width: `${Math.min(100, lt.progressPct)}%`,
                                          backgroundColor: 'var(--sj-primary)',
                                        }}
                                        className="h-full rounded-full transition-all"
                                      />
                                    </div>
                                  </div>

                                  {lt.contributions && lt.contributions.length > 0 && (
                                    <ul className="text-xs sm:text-sm space-y-0.5 font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {lt.contributions.map((c) => (
                                        <li key={c.id}>
                                          • {c.userNama}: <strong>{formatKg(c.qtyKg)}</strong> ({c.sharePct}% bagian)
                                        </li>
                                      ))}
                                    </ul>
                                  )}

                                  {canContribute && matchingStocks.length > 0 ? (
                                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                                      <div>
                                        <label htmlFor={`lot-st-${lt.id}`} className="block text-xs font-bold mb-1">
                                          Ambil dari Panen
                                        </label>
                                        <select
                                          id={`lot-st-${lt.id}`}
                                          value={chosenStock?.id || ''}
                                          onChange={(e) =>
                                            setLotContribStock((prev) => ({ ...prev, [lt.id]: e.target.value }))
                                          }
                                          className="sj-input"
                                        >
                                          {matchingStocks.map((s) => (
                                            <option key={s.id} value={s.id}>
                                              {s.commodityNama} ({formatKg(s.freeKg)})
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div>
                                        <label htmlFor={`lot-qty-${lt.id}`} className="block text-xs font-bold mb-1">
                                          Berat Ikut Patungan (kg)
                                        </label>
                                        <input
                                          id={`lot-qty-${lt.id}`}
                                          type="number"
                                          min={100}
                                          max={chosenStock?.freeKg || lt.targetKg}
                                          value={rawQty}
                                          onChange={(e) =>
                                            setLotContribQty((prev) => ({ ...prev, [lt.id]: e.target.value }))
                                          }
                                          className="sj-input tabular-nums"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (!chosenStock) return;
                                          const qty = Number(rawQty);
                                          if (!qty || qty <= 0 || qty > chosenStock.freeKg) {
                                            setNotice(`Berat patungan maksimal ${formatKg(chosenStock.freeKg)} sesuai sisa panen Anda.`);
                                            return;
                                          }
                                          if (!offlineMode) {
                                            try {
                                              await apiFetch(`/api/v1/lots/${lt.id}/contribute`, {
                                                method: 'POST',
                                                idempotent: true,
                                                body: JSON.stringify({ stockId: chosenStock.id, qtyKg: qty }),
                                              });
                                              setNotice(`Berhasil ikut patungan ${formatKg(qty)} di ${lt.groupNama}.`);
                                              await loadWorkspace(user);
                                              return;
                                            } catch (err: any) {
                                              setNotice(err?.message || 'Gagal menambah setoran patungan.');
                                              return;
                                            }
                                          }
                                          updateOfflineStockAlloc(chosenStock.id, qty, 0);
                                          setLotAllocations((prev) => ({
                                            ...prev,
                                            [lt.id]: [...(prev[lt.id] || []), { stockId: chosenStock.id, qtyKg: qty }],
                                          }));
                                          setLots((prev) =>
                                            prev.map((item) => {
                                              if (item.id !== lt.id) return item;
                                              const nextKg = item.terkumpulKg + qty;
                                              const nextContribs = [
                                                ...(item.contributions || []),
                                                {
                                                  id: `lc-${Date.now()}`,
                                                  userNama: user.nama,
                                                  stockId: chosenStock.id,
                                                  qtyKg: qty,
                                                  sharePct: 0,
                                                },
                                              ].map((c) => ({
                                                ...c,
                                                sharePct: nextKg > 0 ? Math.round((c.qtyKg / nextKg) * 1000) / 10 : 0,
                                              }));
                                              return {
                                                ...item,
                                                terkumpulKg: nextKg,
                                                progressPct: Math.min(100, Math.round((nextKg / item.targetKg) * 100)),
                                                status: nextKg >= item.targetKg ? 'siap_ajukan' : item.status,
                                                contributions: nextContribs,
                                              };
                                            })
                                          );
                                          setNotice(`Berhasil ikut patungan ${formatKg(qty)} ke ${lt.groupNama}.`);
                                        }}
                                        className="sj-btn-primary"
                                      >
                                        Ikut Patungan
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="text-xs font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {canContribute
                                        ? `Belum ada sisa panen ${lt.commodityNama} yang bebas untuk disetorkan.`
                                        : 'Kelompok ini sudah penuh atau sedang diproses ke gudang.'}
                                    </p>
                                  )}
                                </article>
                              );
                            })}

                            <details className="sj-card p-4">
                              <summary className="flex items-center justify-between gap-2 text-sm font-extrabold">
                                <span>Pengurus Kelompok Tani: Buat Kelompok atau Buka Patungan Baru</span>
                                <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                              </summary>
                              <div className="mt-4 space-y-4">
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const nama = newGroupName.trim();
                                    if (nama.length < 3) {
                                      setNotice('Mohon isi nama kelompok tani minimal 3 huruf.');
                                      return;
                                    }
                                    if (!offlineMode) {
                                      try {
                                        const res = await apiFetch<{
                                          group: {
                                            id: string;
                                            nama: string;
                                            kodeGabung: string;
                                            isKetua: boolean;
                                            kabupaten: string;
                                          };
                                        }>('/api/v1/groups', {
                                          method: 'POST',
                                          idempotent: true,
                                          body: JSON.stringify({ nama, kabupaten: newGroupKab }),
                                        });
                                        setNewGroupName('');
                                        setNotice(`Kelompok ${res.group.nama} dibuat dengan kode gabung ${res.group.kodeGabung}.`);
                                        await loadWorkspace(user);
                                        return;
                                      } catch (err: any) {
                                        setNotice(err?.message || 'Gagal membuat kelompok baru.');
                                        return;
                                      }
                                    }
                                    const grpId = `grp-${Date.now()}`;
                                    const kode = nama.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'POKTAN01';
                                    setGroups((prev) => [
                                      { id: grpId, nama, kodeGabung: kode, isKetua: true, kabupaten: newGroupKab },
                                      ...prev,
                                    ]);
                                    setNewLotGroupId(grpId);
                                    setNewGroupName('');
                                    setNotice(`Kelompok ${nama} siap dipakai dengan kode gabung ${kode}.`);
                                  }}
                                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
                                >
                                  <div>
                                    <label htmlFor="grp-nama" className="block text-xs font-bold mb-1">
                                      Nama Kelompok Tani
                                    </label>
                                    <input
                                      id="grp-nama"
                                      type="text"
                                      value={newGroupName}
                                      onChange={(e) => setNewGroupName(e.target.value)}
                                      placeholder="Poktan Maju Makmur"
                                      className="sj-input"
                                    />
                                  </div>
                                  <div>
                                    <label htmlFor="grp-kab" className="block text-xs font-bold mb-1">
                                      Kabupaten
                                    </label>
                                    <select
                                      id="grp-kab"
                                      value={newGroupKab}
                                      onChange={(e) => setNewGroupKab(e.target.value)}
                                      className="sj-input"
                                    >
                                      {Object.keys(JATENG_COORDS).map((k) => (
                                        <option key={k} value={k}>
                                          {k}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <button type="submit" className="sj-btn-outline">
                                    Buat Kelompok
                                  </button>
                                </form>

                                {groups.some((g) => offlineMode || g.isKetua) && (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      const targetKg = Number(newLotTarget);
                                      const ketuaGroup = groups.find((g) => g.id === newLotGroupId) || groups.find((g) => offlineMode || g.isKetua);
                                      if (!ketuaGroup || !targetKg || targetKg < 500) {
                                        setNotice('Pilih kelompok dan isi target patungan minimal 500 kg.');
                                        return;
                                      }
                                      const comm = commodities.find((c) => c.kode === newLotKode) || commodities[0];
                                      if (!offlineMode) {
                                        try {
                                          await apiFetch('/api/v1/lots', {
                                            method: 'POST',
                                            idempotent: true,
                                            body: JSON.stringify({
                                              groupId: ketuaGroup.id,
                                              commodityId: comm.id,
                                              commodityKode: comm.kode,
                                              targetKg,
                                            }),
                                          });
                                          setNotice(`Kloter patungan ${comm.nama} (${formatKg(targetKg)}) dibuka.`);
                                          await loadWorkspace(user);
                                          return;
                                        } catch (err: any) {
                                          setNotice(err?.message || 'Gagal membuka kloter patungan.');
                                          return;
                                        }
                                      }
                                      setLots((prev) => [
                                        {
                                          id: `lot-${Date.now()}`,
                                          groupId: ketuaGroup.id,
                                          groupNama: ketuaGroup.nama,
                                          kodeGabung: ketuaGroup.kodeGabung,
                                          isKetua: true,
                                          commodityKode: comm.kode,
                                          commodityNama: comm.nama,
                                          targetKg,
                                          terkumpulKg: 0,
                                          progressPct: 0,
                                          status: 'mengumpulkan',
                                          contributions: [],
                                        },
                                        ...prev,
                                      ]);
                                      setNotice(`Kloter patungan ${comm.nama} (${formatKg(targetKg)}) dibuka.`);
                                    }}
                                    className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end pt-3 border-t"
                                    style={{ borderColor: 'var(--sj-border-subtle)' }}
                                  >
                                    <div>
                                      <label htmlFor="lot-grp" className="block text-xs font-bold mb-1">
                                        Kelompok Tani
                                      </label>
                                      <select
                                        id="lot-grp"
                                        value={newLotGroupId}
                                        onChange={(e) => setNewLotGroupId(e.target.value)}
                                        className="sj-input"
                                      >
                                        {groups
                                          .filter((g) => offlineMode || g.isKetua)
                                          .map((g) => (
                                            <option key={g.id} value={g.id}>
                                              {g.nama} ({g.kodeGabung})
                                            </option>
                                          ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label htmlFor="lot-kom" className="block text-xs font-bold mb-1">
                                        Komoditas
                                      </label>
                                      <select
                                        id="lot-kom"
                                        value={newLotKode}
                                        onChange={(e) => setNewLotKode(e.target.value)}
                                        className="sj-input"
                                      >
                                        {commodities.map((c) => (
                                          <option key={c.kode} value={c.kode}>
                                            {c.nama}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label htmlFor="lot-tgt" className="block text-xs font-bold mb-1">
                                        Target Gabungan (kg)
                                      </label>
                                      <input
                                        id="lot-tgt"
                                        type="number"
                                        min={500}
                                        step={500}
                                        value={newLotTarget}
                                        onChange={(e) => setNewLotTarget(e.target.value)}
                                        className="sj-input tabular-nums"
                                      />
                                    </div>
                                    <button type="submit" className="sj-btn-primary">
                                      Buka Patungan
                                    </button>
                                  </form>
                                )}
                              </div>
                            </details>
                          </section>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <section aria-labelledby="judul-bursa-janji" className="space-y-3.5">
                      <div>
                        <h2 id="judul-bursa-janji" className="text-lg sm:text-xl font-black">
                          Daftar Pembeli Koperasi &amp; Dapur SPPG
                        </h2>
                        <p className="text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                          Pilih pembeli di bawah untuk menjual panen dengan harga transparan tanpa potongan tengkulak:
                        </p>
                      </div>
                      {demands.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada permintaan beli baru"
                          message="Koperasi dan pembeli daerah belum membuka kuota baru saat ini."
                        />
                      ) : (
                        demands.map((d) => {
                          const matchingStocks = visibleStocks.filter(
                            (s) => s.commodityKode === d.commodityKode && s.freeKg > 0
                          );
                          const matchingLots = lots.filter(
                            (l) =>
                              canActAsKetua(l) &&
                              l.commodityKode === d.commodityKode &&
                              l.terkumpulKg > 0 &&
                              (l.status === 'siap_ajukan' || l.status === 'mengumpulkan' || l.status === 'disimpan')
                          );
                          const saleSources = [
                            ...matchingStocks.map((s) => ({
                              key: `stock:${s.id}`,
                              kind: 'stock' as const,
                              id: s.id,
                              label: `Panen Pribadi (${formatKg(s.freeKg)} siap jual)`,
                              maxKg: s.freeKg,
                            })),
                            ...matchingLots.map((l) => ({
                              key: `lot:${l.id}`,
                              kind: 'lot' as const,
                              id: l.id,
                              label: `Patungan ${l.groupNama} (${formatKg(l.terkumpulKg)})`,
                              maxKg: l.terkumpulKg,
                            })),
                          ];
                          const chosenSource =
                            saleSources.find((src) => src.key === saleSourceByDemand[d.id]) || saleSources[0];

                          return (
                            <article key={d.id} className="sj-card p-5 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="text-base sm:text-lg font-black">{d.buyerNama}</h3>
                                  <p className="text-sm font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                                    Mencari: <strong>{d.commodityNama}</strong>
                                  </p>
                                </div>
                                <StampBadge label={`BELI ${formatRp(d.hargaAcuan)}/kg`} tone="ok" />
                              </div>
                              <p className="tabular-nums text-xs sm:text-sm font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                Masih butuh <strong>{formatKg(d.sisaKuotaKg)}</strong> · Batas antar sebelum {d.dibutuhkanPada}
                              </p>
                              {saleSources.length > 0 && (
                                <div>
                                  <label htmlFor={`sale-src-${d.id}`} className="block text-xs font-extrabold mb-1">
                                    Ambil dari Panen Mana?
                                  </label>
                                  <select
                                    id={`sale-src-${d.id}`}
                                    value={chosenSource?.key || ''}
                                    onChange={(e) =>
                                      setSaleSourceByDemand((prev) => ({ ...prev, [d.id]: e.target.value }))
                                    }
                                    className="sj-input"
                                  >
                                    {saleSources.map((src) => (
                                      <option key={src.key} value={src.key}>
                                        {src.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <button
                                type="button"
                                disabled={!chosenSource || d.sisaKuotaKg <= 0}
                                onClick={async () => {
                                  if (!chosenSource) {
                                    setNotice(`Belum ada panen ${d.commodityNama} yang siap dijual.`);
                                    return;
                                  }
                                  const offerKg = Math.min(chosenSource.maxKg, d.sisaKuotaKg);
                                  if (offerKg <= 0) {
                                    setNotice('Kuota pembeli ini sudah terpenuhi.');
                                    return;
                                  }
                                  if (!offlineMode) {
                                    try {
                                      await apiFetch('/api/v1/sales', {
                                        method: 'POST',
                                        idempotent: true,
                                        body: JSON.stringify({
                                          ...(chosenSource.kind === 'stock'
                                            ? { stockId: chosenSource.id }
                                            : { lotId: chosenSource.id }),
                                          demandId: d.id,
                                          qtyKg: offerKg,
                                          hargaTawar: d.hargaAcuan,
                                        }),
                                      });
                                      setNotice(
                                        `Tawaran jual ${formatKg(offerKg)} ke ${d.buyerNama} berhasil dikirim.`
                                      );
                                      await loadWorkspace(user);
                                      return;
                                    } catch (err: any) {
                                      setNotice(err?.message || 'Gagal mengirim tawaran jual.');
                                      return;
                                    }
                                  }
                                  if (chosenSource.kind === 'stock') {
                                    updateOfflineStockAlloc(chosenSource.id, offerKg, 0);
                                  } else {
                                    setLots((prev) =>
                                      prev.map((l) =>
                                        l.id === chosenSource.id ? { ...l, status: 'diajukan_jual' } : l
                                      )
                                    );
                                  }
                                  setSales((prev) => [
                                    {
                                      id: `sl-${Date.now()}`,
                                      ...(chosenSource.kind === 'stock'
                                        ? { stockId: chosenSource.id }
                                        : { lotId: chosenSource.id }),
                                      demandId: d.id,
                                      commodityKode: d.commodityKode,
                                      sellerNama: user.nama,
                                      buyerNama: d.buyerNama,
                                      buyerNoWa: '6281234567804',
                                      commodityNama: d.commodityNama,
                                      qtyKg: offerKg,
                                      hargaTawar: d.hargaAcuan,
                                      status: 'diajukan',
                                    },
                                    ...prev,
                                  ]);
                                  setNotice(`Tawaran jual ${formatKg(offerKg)} sudah dikirim ke ${d.buyerNama}.`);
                                }}
                                className="sj-btn-primary w-full"
                              >
                                {chosenSource
                                  ? `Jual ke Pembeli Ini (${formatKg(Math.min(chosenSource.maxKg, d.sisaKuotaKg))})`
                                  : `Belum Ada Panen ${d.commodityNama} yang Bebas`}
                              </button>
                            </article>
                          );
                        })
                      )}
                    </section>

                    <section aria-labelledby="judul-riwayat-pengajuan" className="space-y-3.5">
                      <div>
                        <h2 id="judul-riwayat-pengajuan" className="text-lg sm:text-xl font-black">
                          Status Titipan Gudang &amp; Penjualan Anda
                        </h2>
                        <p className="text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                          Pantau apakah pengajuan Anda sedang diperiksa atau sudah disetujui:
                        </p>
                      </div>
                      {rentals.length === 0 && sales.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada kiriman pengajuan"
                          message="Pesan ruang gudang di Langkah 2 atau jual panen di daftar pembeli sebelah kiri."
                        />
                      ) : (
                        <div className="space-y-3">
                          {rentals.map((r) => (
                            <article key={r.id} className="sj-card p-4 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-extrabold">
                                  Titip Gudang: {r.warehouseNama} ({formatKg(r.qtyKg)} · {r.hari} hari)
                                </span>
                                <StampBadge
                                  label={formatHumanStatus(r.status)}
                                  tone={r.status === 'ditolak' || r.status === 'dibatalkan' ? 'warn' : 'ok'}
                                />
                              </div>
                              {r.status === 'ditolak' && r.alasanTolak && (
                                <p className="text-xs font-extrabold" style={{ color: 'var(--sj-danger-ink)' }}>
                                  Catatan gudang: {r.alasanTolak}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-2">
                                {(r.status === 'diajukan' || r.status === 'diterima') && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!offlineMode) {
                                        await apiFetch(`/api/v1/rentals/${r.id}/respond`, {
                                          method: 'POST',
                                          body: JSON.stringify({ action: 'batal' }),
                                        });
                                        await loadWorkspace(user);
                                      } else {
                                        applyOfflineRentalAction(r, 'batal');
                                      }
                                      setNotice('Pemesanan gudang dibatalkan dan panen kembali bebas.');
                                    }}
                                    className="sj-btn-outline text-xs"
                                  >
                                    Batalkan Titipan
                                  </button>
                                )}
                                {(r.status === 'diterima' || r.status === 'selesai') && r.kontakWa && (
                                  <a
                                    href={`https://wa.me/${r.kontakWa}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="sj-btn-primary text-xs"
                                  >
                                    Chat WhatsApp Pengelola Gudang
                                  </a>
                                )}
                              </div>
                            </article>
                          ))}
                          {sales.map((s) => (
                            <article key={s.id} className="sj-card p-4 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-extrabold">
                                  Jual {s.commodityNama} ({formatKg(s.qtyKg)} · {formatRp(s.hargaTawar)}/kg)
                                </span>
                                <StampBadge
                                  label={formatHumanStatus(s.status)}
                                  tone={s.status === 'ditolak' || s.status === 'dibatalkan' ? 'warn' : 'ok'}
                                />
                              </div>
                              {s.status === 'ditolak' && s.alasanTolak && (
                                <p className="text-xs font-extrabold" style={{ color: 'var(--sj-danger-ink)' }}>
                                  Catatan pembeli: {s.alasanTolak}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-2">
                                {(s.status === 'diajukan' || s.status === 'diterima') && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!offlineMode) {
                                        await apiFetch(`/api/v1/sales/${s.id}/respond`, {
                                          method: 'POST',
                                          body: JSON.stringify({ action: 'batal' }),
                                        });
                                        await loadWorkspace(user);
                                      } else {
                                        applyOfflineSaleAction(s, 'batal');
                                      }
                                      setNotice('Tawaran jual dibatalkan dan panen kembali bebas.');
                                    }}
                                    className="sj-btn-outline text-xs"
                                  >
                                    Batalkan Penjualan
                                  </button>
                                )}
                                {(s.status === 'diterima' || s.status === 'selesai') && s.buyerNoWa && (
                                  <a
                                    href={`https://wa.me/${s.buyerNoWa}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="sj-btn-primary text-xs"
                                  >
                                    Chat WhatsApp Pembeli
                                  </a>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )
              ) : user.role === 'gudang' ? (
                <div className="space-y-8">
                  <section aria-labelledby="judul-antrean-sewa" className="space-y-3.5">
                    <div>
                      <h2 id="judul-antrean-sewa" className="text-lg sm:text-xl font-black">
                        Permintaan Titip Simpan dari Petani &amp; Poktan
                      </h2>
                      <p className="text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                        Saat tombol <strong>Terima Titipan</strong> diketuk, sisa ruang gudang otomatis dikurangi agar tidak penuh berlebih:
                      </p>
                    </div>
                    {rentals.length === 0 ? (
                      <StatePanel
                        kind="empty"
                        title="Belum ada permintaan titip masuk"
                        message="Ketuk tombol contoh di bawah bila ingin mencoba alur persetujuan gudang sekarang."
                        actionLabel="Buat Contoh Pengajuan Petani"
                        onAction={() =>
                          setRentals([
                            {
                              id: `rn-sim-${Date.now()}`,
                              requesterNama: 'Pak Slamet (Banyumas)',
                              warehouseNama: 'Gudang SRG Banyumas',
                              qtyKg: 5000,
                              hari: 30,
                              status: 'diajukan',
                            },
                          ])
                        }
                      />
                    ) : (
                      rentals.map((r) => (
                        <article key={r.id} className="sj-card p-5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base sm:text-lg font-black">
                              {r.requesterNama} · {r.warehouseNama}
                            </h3>
                            <p className="tabular-nums text-sm font-semibold mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                              Berat <strong>{formatKg(r.qtyKg)}</strong> · Lama simpan <strong>{r.hari} hari</strong> · Status:{' '}
                              <strong>{formatHumanStatus(r.status)}</strong>
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {r.status === 'diajukan' && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !r.id.startsWith('rn-sim-')) {
                                      await apiFetch(`/api/v1/rentals/${r.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'terima' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineRentalAction(r, 'terima');
                                    }
                                    setNotice(`Titipan panen dari ${r.requesterNama} diterima dan ruang gudang sudah dikunci.`);
                                  }}
                                  className="sj-btn-primary"
                                >
                                  Terima Titipan
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !r.id.startsWith('rn-sim-')) {
                                      await apiFetch(`/api/v1/rentals/${r.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'tolak', reason: 'Ruang simpan sedang dibersihkan' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineRentalAction(r, 'tolak');
                                    }
                                    setNotice(`Pengajuan ${r.requesterNama} ditolak.`);
                                  }}
                                  className="sj-btn-outline"
                                >
                                  Tolak
                                </button>
                              </>
                            )}
                            {r.status === 'diterima' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!offlineMode && !r.id.startsWith('rn-sim-')) {
                                    await apiFetch(`/api/v1/rentals/${r.id}/respond`, {
                                      method: 'POST',
                                      body: JSON.stringify({ action: 'selesai' }),
                                    });
                                    await loadWorkspace(user);
                                  } else {
                                    applyOfflineRentalAction(r, 'selesai');
                                  }
                                  setNotice(`Penyimpanan ${r.requesterNama} selesai dan ruang gudang kembali kosong.`);
                                }}
                                className="sj-btn-primary"
                              >
                                Tandai Barang Keluar / Selesai
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </section>

                  <section aria-labelledby="judul-kelola-gudang" className="space-y-4">
                    <h2 id="judul-kelola-gudang" className="text-lg sm:text-xl font-black">
                      Atur Ruang Kosong &amp; Kondisi Fisik Gudang Saya
                    </h2>

                    <details className="sj-card p-4">
                      <summary className="flex items-center justify-between gap-2 text-sm font-extrabold">
                        <span>Tambah / Daftarkan Gudang Baru</span>
                        <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                      </summary>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const nama = newWhNama.trim();
                          const cap = Number(newWhCap);
                          const tarif = Number(newWhTarif) >= 0 ? Number(newWhTarif) : 2.5;
                          const minVol = Number(newWhMinVol) >= 0 ? Number(newWhMinVol) : 2000;
                          const minHari = Number(newWhMinHari) > 0 ? Number(newWhMinHari) : 14;
                          if (nama.length < 3 || !cap || cap <= 0) {
                            setNotice('Mohon isi nama gudang dan kapasitas totalnya terlebih dahulu.');
                            return;
                          }
                          const payload = {
                            nama,
                            kabupaten: newWhKab,
                            kapasitasKg: cap,
                            tersediaKg: cap,
                            tarifPerKgHari: tarif,
                            minVolumeKg: minVol,
                            minHari,
                            isSrg: newWhIsSrg,
                            kontakWa: newWhWa.trim() || undefined,
                            komoditasDiterima: commodities.map((c) => c.kode),
                            checklist: {
                              atap_tidak_bocor: true,
                              ventilasi: true,
                              lantai_palet_kering: true,
                              kontrol_hama: true,
                              alat_ukur_ka: newWhIsSrg,
                              keamanan_suhu: newWhIsSrg,
                            },
                          };
                          if (!offlineMode) {
                            try {
                              await apiFetch('/api/v1/warehouses', {
                                method: 'POST',
                                idempotent: true,
                                body: JSON.stringify(payload),
                              });
                              setNewWhNama('');
                              setNotice(`Gudang ${nama} berhasil ditambahkan.`);
                              await loadWorkspace(user);
                              return;
                            } catch (err: any) {
                              setNotice(err?.message || 'Gagal mendaftarkan gudang baru.');
                              return;
                            }
                          }
                          const coords = JATENG_COORDS[newWhKab] || [-7.4502, 109.1623];
                          setWarehouses((prev) => [
                            {
                              id: `wh-${Date.now()}`,
                              nama,
                              kabupaten: newWhKab,
                              lat: coords[0],
                              lng: coords[1],
                              kapasitasKg: cap,
                              tersediaKg: cap,
                              tarifPerKgHari: tarif,
                              minVolumeKg: minVol,
                              minHari,
                              isSrg: newWhIsSrg,
                              komoditasDiterima: commodities.map((c) => c.kode),
                              checklist: payload.checklist,
                              kontakWa: payload.kontakWa,
                              score: { isEligible: true, totalScore: 88, distanceKm: 6 },
                            },
                            ...prev,
                          ]);
                          setNewWhNama('');
                          setNotice(`Gudang ${nama} siap menerima titipan petani.`);
                        }}
                        className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                      >
                        <div>
                          <label htmlFor="nwh-nama" className="block text-xs font-bold mb-1">
                            Nama Gudang / Lumbung
                          </label>
                          <input
                            id="nwh-nama"
                            type="text"
                            value={newWhNama}
                            onChange={(e) => setNewWhNama(e.target.value)}
                            placeholder="Contoh: Lumbung Koperasi Cilacap"
                            className="sj-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-kab" className="block text-xs font-bold mb-1">
                            Kabupaten Lokasi
                          </label>
                          <select
                            id="nwh-kab"
                            value={newWhKab}
                            onChange={(e) => setNewWhKab(e.target.value)}
                            className="sj-input"
                          >
                            {Object.keys(JATENG_COORDS).map((k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="nwh-cap" className="block text-xs font-bold mb-1">
                            Kapasitas Total (kg)
                          </label>
                          <input
                            id="nwh-cap"
                            type="number"
                            value={newWhCap}
                            onChange={(e) => setNewWhCap(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-tarif" className="block text-xs font-bold mb-1">
                            Tarif Sewa (Rp/kg/hari)
                          </label>
                          <input
                            id="nwh-tarif"
                            type="number"
                            step="0.5"
                            value={newWhTarif}
                            onChange={(e) => setNewWhTarif(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-minv" className="block text-xs font-bold mb-1">
                            Minimal Titip (kg)
                          </label>
                          <input
                            id="nwh-minv"
                            type="number"
                            value={newWhMinVol}
                            onChange={(e) => setNewWhMinVol(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-wa" className="block text-xs font-bold mb-1">
                            Nomor WhatsApp Pengelola
                          </label>
                          <input
                            id="nwh-wa"
                            type="text"
                            value={newWhWa}
                            onChange={(e) => setNewWhWa(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <label htmlFor="nwh-srg" className="sm:col-span-2 inline-flex min-h-[46px] items-center gap-2 text-sm font-bold">
                          <input
                            id="nwh-srg"
                            type="checkbox"
                            checked={newWhIsSrg}
                            onChange={(e) => setNewWhIsSrg(e.target.checked)}
                            className="h-5 w-5 accent-[#183D31]"
                          />
                          <span>Gudang Resmi Sistem Resi Gudang (SRG)</span>
                        </label>
                        <div>
                          <button type="submit" className="sj-btn-primary w-full">
                            Simpan Gudang Baru
                          </button>
                        </div>
                      </form>
                    </details>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {warehouses.map((w) => {
                        const draft = editingWh[w.id] ?? {
                          tersediaKg: String(w.tersediaKg),
                          tarifPerKgHari: String(w.tarifPerKgHari),
                          checklist: { ...w.checklist },
                        };
                        return (
                          <article key={w.id} className="sj-card p-5 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-base sm:text-lg font-black">{w.nama}</h3>
                              <StampBadge label={w.isSrg ? 'RESMI SRG' : 'GUDANG MITRA'} tone="ok" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label htmlFor={`wh-cap-${w.id}`} className="block text-xs font-bold mb-1">
                                  Ruang Kosong Saat Ini (kg)
                                </label>
                                <input
                                  id={`wh-cap-${w.id}`}
                                  type="number"
                                  value={draft.tersediaKg}
                                  onChange={(e) =>
                                    setEditingWh((prev) => ({
                                      ...prev,
                                      [w.id]: { ...draft, tersediaKg: e.target.value },
                                    }))
                                  }
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div>
                                <label htmlFor={`wh-tarif-${w.id}`} className="block text-xs font-bold mb-1">
                                  Ongkos Sewa (Rp/kg/hari)
                                </label>
                                <input
                                  id={`wh-tarif-${w.id}`}
                                  type="number"
                                  step="0.5"
                                  value={draft.tarifPerKgHari}
                                  onChange={(e) =>
                                    setEditingWh((prev) => ({
                                      ...prev,
                                      [w.id]: { ...draft, tarifPerKgHari: e.target.value },
                                    }))
                                  }
                                  className="sj-input tabular-nums"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                              {CHECKLIST_LABELS.map((item) => (
                                <label
                                  key={item.key}
                                  htmlFor={`wh-chk-${w.id}-${item.key}`}
                                  className="inline-flex min-h-[42px] items-center gap-2 text-xs sm:text-sm font-semibold"
                                >
                                  <input
                                    id={`wh-chk-${w.id}-${item.key}`}
                                    type="checkbox"
                                    checked={Boolean(draft.checklist[item.key])}
                                    onChange={(e) =>
                                      setEditingWh((prev) => ({
                                        ...prev,
                                        [w.id]: {
                                          ...draft,
                                          checklist: { ...draft.checklist, [item.key]: e.target.checked },
                                        },
                                      }))
                                    }
                                    className="h-5 w-5 accent-[#183D31]"
                                  />
                                  <span>{item.label}</span>
                                </label>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const avail = Number(draft.tersediaKg) || w.tersediaKg;
                                const tarif = Number(draft.tarifPerKgHari) || w.tarifPerKgHari;
                                if (!offlineMode) {
                                  try {
                                    await apiFetch(`/api/v1/warehouses/${w.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify({
                                        tersediaKg: avail,
                                        tarifPerKgHari: tarif,
                                        checklist: draft.checklist,
                                      }),
                                    });
                                    setNotice(`Data gudang ${w.nama} berhasil diperbarui.`);
                                    await loadWorkspace(user);
                                    return;
                                  } catch {
                                    // Simpan ke daftar lokal jika sinyal lambat.
                                  }
                                }
                                setWarehouses((prev) =>
                                  prev.map((x) =>
                                    x.id === w.id
                                      ? { ...x, tersediaKg: avail, tarifPerKgHari: tarif, checklist: draft.checklist }
                                      : x
                                  )
                                );
                                setNotice(`Data gudang ${w.nama} berhasil disimpan.`);
                              }}
                              className="sj-btn-primary"
                            >
                              Simpan Perubahan Gudang
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                </div>
              ) : user.role === 'pembeli' ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section aria-labelledby="judul-penawaran-petani" className="space-y-3.5">
                    <div>
                      <h2 id="judul-penawaran-petani" className="text-lg sm:text-xl font-black">
                        Tawaran Masuk dari Petani &amp; Kelompok Tani
                      </h2>
                      <p className="text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                        Periksa dan setujui kiriman gabah atau jagung dari petani:
                      </p>
                    </div>
                    {sales.length === 0 ? (
                      <StatePanel
                        kind="empty"
                        title="Belum ada tawaran masuk"
                        message="Ketuk tombol contoh di bawah jika ingin mencoba menerima tawaran panen petani."
                        actionLabel="Buat Contoh Tawaran Petani"
                        onAction={() =>
                          setSales([
                            {
                              id: `sl-sim-${Date.now()}`,
                              sellerNama: 'Poktan Tani Jaya',
                              commodityNama: 'Jagung Pipil',
                              qtyKg: 5000,
                              hargaTawar: 5850,
                              status: 'diajukan',
                            },
                          ])
                        }
                      />
                    ) : (
                      sales.map((s) => (
                        <article key={s.id} className="sj-card p-5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base sm:text-lg font-black">
                              {s.sellerNama} · {s.commodityNama}
                            </h3>
                            <p className="tabular-nums text-sm font-semibold mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                              <strong>{formatKg(s.qtyKg)}</strong> dengan harga <strong>{formatRp(s.hargaTawar)}/kg</strong> ·{' '}
                              {formatHumanStatus(s.status)}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {s.status === 'diajukan' && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !s.id.startsWith('sl-sim-')) {
                                      await apiFetch(`/api/v1/sales/${s.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'terima' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineSaleAction(s, 'terima');
                                    }
                                    setNotice(`Tawaran panen dari ${s.sellerNama} disetujui.`);
                                  }}
                                  className="sj-btn-primary"
                                >
                                  Setujui Pembelian
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !s.id.startsWith('sl-sim-')) {
                                      await apiFetch(`/api/v1/sales/${s.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'tolak', reason: 'Jadwal antar belum sesuai' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineSaleAction(s, 'tolak');
                                    }
                                    setNotice(`Tawaran dari ${s.sellerNama} ditolak.`);
                                  }}
                                  className="sj-btn-outline"
                                >
                                  Tolak
                                </button>
                              </>
                            )}
                            {s.status === 'diterima' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!offlineMode && !s.id.startsWith('sl-sim-')) {
                                    await apiFetch(`/api/v1/sales/${s.id}/respond`, {
                                      method: 'POST',
                                      body: JSON.stringify({ action: 'selesai' }),
                                    });
                                    await loadWorkspace(user);
                                  } else {
                                    applyOfflineSaleAction(s, 'selesai');
                                  }
                                  setNotice(`Pembelian dari ${s.sellerNama} selesai dicatat.`);
                                }}
                                className="sj-btn-primary"
                              >
                                Tandai Barang Diterima &amp; Lunas
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </section>

                  <section aria-labelledby="judul-buat-janji" className="sj-card p-5 sm:p-6">
                    <h2 id="judul-buat-janji" className="text-lg sm:text-xl font-black">
                      Umumkan Kebutuhan Beli Baru (Janji Beli)
                    </h2>
                    <p className="text-sm mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                      Umumkan berapa ton gabah atau jagung yang dicari koperasi Anda beserta harga belinya:
                    </p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const qty = Number(newDemandQty);
                        const prc = Number(newDemandPrice);
                        if (!qty || qty < 500 || !prc || prc < 1000) {
                          setNotice('Mohon isi kebutuhan minimal 500 kg dan harga beli per kg yang wajar.');
                          return;
                        }
                        const maxKa = newDemandMaxKa ? Number(newDemandMaxKa) : undefined;
                        const targetDate = newDemandDate || '2027-02-01';
                        const kab = newDemandKab || user.kabupaten;
                        const catMutu = newDemandCatatan.trim() || undefined;
                        if (!offlineMode) {
                          try {
                            const comm = commodities.find((c) => c.kode === newDemandKode) || commodities[0];
                            await apiFetch('/api/v1/demands', {
                              method: 'POST',
                              idempotent: true,
                              body: JSON.stringify({
                                commodityId: comm.id,
                                commodityKode: newDemandKode,
                                qtyKg: qty,
                                hargaAcuan: prc,
                                dibutuhkanPada: targetDate,
                                kabupaten: kab,
                                ...(maxKa ? { kadarAirMaksPct: maxKa } : {}),
                                ...(catMutu ? { catatan: catMutu } : {}),
                              }),
                            });
                            setNewDemandCatatan('');
                            setNotice('Pengumuman Janji Beli berhasil ditayangkan untuk petani.');
                            await loadWorkspace(user);
                            return;
                          } catch {
                            // Simpan di daftar perangkat bila server sedang lambat.
                          }
                        }
                        setDemands((prev) => [
                          {
                            id: `dem-${Date.now()}`,
                            buyerNama: user.nama,
                            commodityKode: newDemandKode,
                            commodityNama:
                              commodities.find((c) => c.kode === newDemandKode)?.nama || newDemandKode,
                            qtyKg: qty,
                            terpenuhiKg: 0,
                            sisaKuotaKg: qty,
                            progressPct: 0,
                            hargaAcuan: prc,
                            dibutuhkanPada: targetDate,
                            kabupaten: kab,
                            kadarAirMaksPct: maxKa,
                            catatanMutu: catMutu,
                          },
                          ...prev,
                        ]);
                        setNewDemandCatatan('');
                        setNotice('Pengumuman Janji Beli baru berhasil ditambahkan.');
                      }}
                      className="mt-4 space-y-3.5"
                    >
                      <div>
                        <label htmlFor="dm-kode" className="block text-sm font-extrabold mb-1">
                          Hasil Panen yang Dicari
                        </label>
                        <select
                          id="dm-kode"
                          value={newDemandKode}
                          onChange={(e) => setNewDemandKode(e.target.value)}
                          className="sj-input"
                        >
                          {commodities.map((c) => (
                            <option key={c.kode} value={c.kode}>
                              {c.nama}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="dm-qty" className="block text-sm font-extrabold mb-1">
                            Jumlah yang Dibutuhkan (kg)
                          </label>
                          <input
                            id="dm-qty"
                            type="number"
                            value={newDemandQty}
                            onChange={(e) => setNewDemandQty(e.target.value)}
                            placeholder="Contoh: 8000"
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="dm-price" className="block text-sm font-extrabold mb-1">
                            Harga Beli Ditawarkan (Rp/kg)
                          </label>
                          <input
                            id="dm-price"
                            type="number"
                            value={newDemandPrice}
                            onChange={(e) => setNewDemandPrice(e.target.value)}
                            placeholder="Contoh: 5900"
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="dm-date" className="block text-sm font-extrabold mb-1">
                            Batas Tanggal Pengiriman
                          </label>
                          <input
                            id="dm-date"
                            type="date"
                            value={newDemandDate}
                            onChange={(e) => setNewDemandDate(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="dm-kab" className="block text-sm font-extrabold mb-1">
                            Kabupaten Tujuan Antar
                          </label>
                          <select
                            id="dm-kab"
                            value={newDemandKab}
                            onChange={(e) => setNewDemandKab(e.target.value)}
                            className="sj-input"
                          >
                            {Object.keys(JATENG_COORDS).map((k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="dm-ka" className="block text-sm font-extrabold mb-1">
                            Batas Kadar Air Maksimal (%)
                          </label>
                          <input
                            id="dm-ka"
                            type="number"
                            step="0.5"
                            value={newDemandMaxKa}
                            onChange={(e) => setNewDemandMaxKa(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="dm-cat" className="block text-sm font-extrabold mb-1">
                            Catatan Mutu Barang
                          </label>
                          <input
                            id="dm-cat"
                            type="text"
                            value={newDemandCatatan}
                            onChange={(e) => setNewDemandCatatan(e.target.value)}
                            placeholder="Bersih kering tidak berjamur"
                            className="sj-input"
                          />
                        </div>
                      </div>
                      <button type="submit" className="sj-btn-primary w-full">
                        Tayangkan Pengumuman Janji Beli
                      </button>
                    </form>
                  </section>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section aria-labelledby="judul-katalog-aktif" className="space-y-4">
                    <h2 id="judul-katalog-aktif" className="text-lg sm:text-xl font-black">
                      Pantauan Sistem &amp; Standar Mutu Komoditas ({commodities.length})
                    </h2>

                    {healthInfo && (
                      <div className="sj-card-alt p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <StampBadge
                              label={healthInfo.status === 'ready' ? 'SERVER AKTIF' : 'MODE TANPA SINYAL'}
                              tone={healthInfo.status === 'ready' ? 'ok' : 'warn'}
                            />
                            <span className="text-xs sm:text-sm font-extrabold break-words">
                              {healthInfo.architecture}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadWorkspace(user)}
                            className="sj-btn-outline px-3 py-1.5 text-xs"
                          >
                            Periksa Ulang
                          </button>
                        </div>

                        {healthInfo.counts && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                            {[
                              ['Pengguna', healthInfo.counts.users],
                              ['Komoditas', healthInfo.counts.commodities],
                              ['Gudang', healthInfo.counts.warehouses],
                              ['Janji Beli', healthInfo.counts.demands],
                            ].map(([label, val]) => (
                              <div
                                key={String(label)}
                                className="rounded-xl border px-3 py-2.5"
                                style={{ backgroundColor: 'var(--sj-surface)', borderColor: 'var(--sj-border-subtle)' }}
                              >
                                <span className="block text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                                  {label}
                                </span>
                                <strong className="text-base font-black">{val ?? '-'}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {commodities.map((c) => {
                      const draft = editingComm[c.id] ?? {
                        ka: String(c.params.kadar_air_maks_pct),
                        kotoran: String(c.params.kotoran_maks_pct ?? c.params.kadar_kotoran_maks_pct ?? 3),
                        rusak: String(c.params.rusak_maks_pct ?? 5),
                        susut: String(c.params.susut_per_bulan),
                        susutRumah: String(c.params.susut_rumah_per_bulan ?? 0.025),
                        kering: String(c.params.biaya_pengeringan_per_kg),
                        tarifMurah: String(c.params.tarif_sewa_murah ?? 1),
                        tarifMahal: String(c.params.tarif_sewa_mahal ?? 8),
                      };
                      return (
                        <article key={c.id} className="sj-card p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-base font-black">
                              {c.nama} ({c.kode})
                            </h3>
                            <StampBadge label={`MAKS AIR ${draft.ka}%`} tone="neutral" />
                          </div>

                          <details>
                            <summary className="flex items-center justify-between gap-2 text-sm font-extrabold py-1">
                              <span>Ubah aturan batas kadar air, ongkos jemur, &amp; susut bulanan</span>
                              <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
                            </summary>
                            <div className="mt-3 space-y-3">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                <div>
                                  <label htmlFor={`cm-ka-${c.id}`} className="block text-xs font-bold mb-1">
                                    Maks Air (%)
                                  </label>
                                  <input
                                    id={`cm-ka-${c.id}`}
                                    type="number"
                                    step="0.5"
                                    value={draft.ka}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, ka: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-kot-${c.id}`} className="block text-xs font-bold mb-1">
                                    Maks Kotoran (%)
                                  </label>
                                  <input
                                    id={`cm-kot-${c.id}`}
                                    type="number"
                                    step="0.5"
                                    value={draft.kotoran}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, kotoran: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-rsk-${c.id}`} className="block text-xs font-bold mb-1">
                                    Maks Rusak (%)
                                  </label>
                                  <input
                                    id={`cm-rsk-${c.id}`}
                                    type="number"
                                    step="0.5"
                                    value={draft.rusak}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, rusak: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-dr-${c.id}`} className="block text-xs font-bold mb-1">
                                    Ongkos Jemur (Rp/kg)
                                  </label>
                                  <input
                                    id={`cm-dr-${c.id}`}
                                    type="number"
                                    step="10"
                                    value={draft.kering}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, kering: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-su-${c.id}`} className="block text-xs font-bold mb-1">
                                    Susut Gudang/Bln
                                  </label>
                                  <input
                                    id={`cm-su-${c.id}`}
                                    type="number"
                                    step="0.001"
                                    value={draft.susut}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, susut: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-sr-${c.id}`} className="block text-xs font-bold mb-1">
                                    Susut Rumah/Bln
                                  </label>
                                  <input
                                    id={`cm-sr-${c.id}`}
                                    type="number"
                                    step="0.001"
                                    value={draft.susutRumah}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, susutRumah: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-tm-${c.id}`} className="block text-xs font-bold mb-1">
                                    Batas Sewa Murah (Rp)
                                  </label>
                                  <input
                                    id={`cm-tm-${c.id}`}
                                    type="number"
                                    step="0.5"
                                    value={draft.tarifMurah}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, tarifMurah: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`cm-tx-${c.id}`} className="block text-xs font-bold mb-1">
                                    Batas Sewa Mahal (Rp)
                                  </label>
                                  <input
                                    id={`cm-tx-${c.id}`}
                                    type="number"
                                    step="0.5"
                                    value={draft.tarifMahal}
                                    onChange={(e) =>
                                      setEditingComm((prev) => ({ ...prev, [c.id]: { ...draft, tarifMahal: e.target.value } }))
                                    }
                                    className="sj-input tabular-nums"
                                  />
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextParams = {
                                    ...c.params,
                                    kadar_air_maks_pct: Number(draft.ka) || c.params.kadar_air_maks_pct,
                                    kotoran_maks_pct: Number(draft.kotoran) >= 0 ? Number(draft.kotoran) : 3,
                                    rusak_maks_pct: Number(draft.rusak) >= 0 ? Number(draft.rusak) : 5,
                                    susut_per_bulan: Number(draft.susut) >= 0 ? Number(draft.susut) : c.params.susut_per_bulan,
                                    susut_rumah_per_bulan:
                                      Number(draft.susutRumah) >= 0 ? Number(draft.susutRumah) : c.params.susut_rumah_per_bulan ?? 0.025,
                                    biaya_pengeringan_per_kg:
                                      Number(draft.kering) >= 0 ? Number(draft.kering) : c.params.biaya_pengeringan_per_kg,
                                    tarif_sewa_murah: Number(draft.tarifMurah) >= 0 ? Number(draft.tarifMurah) : 1,
                                    tarif_sewa_mahal: Number(draft.tarifMahal) > 0 ? Number(draft.tarifMahal) : 8,
                                  };
                                  if (!offlineMode) {
                                    try {
                                      await apiFetch(`/api/v1/admin/commodities/${c.id}`, {
                                        method: 'PUT',
                                        body: JSON.stringify({ nama: c.nama, params: nextParams }),
                                      });
                                      setNotice(`Aturan standar ${c.nama} berhasil disimpan.`);
                                      await loadWorkspace(user);
                                      return;
                                    } catch (err: any) {
                                      setNotice(err?.message || 'Gagal memperbarui standar komoditas.');
                                      return;
                                    }
                                  }
                                  setCommodities((prev) =>
                                    prev.map((x) => (x.id === c.id ? { ...x, params: nextParams } : x))
                                  );
                                  setNotice(`Aturan standar ${c.nama} berhasil diperbarui.`);
                                }}
                                className="sj-btn-primary"
                              >
                                Simpan Aturan Komoditas
                              </button>
                            </div>
                          </details>
                        </article>
                      );
                    })}
                  </section>

                  <section aria-labelledby="judul-admin-komoditas" className="sj-card p-5 sm:p-6 space-y-4 h-fit">
                    <div>
                      <h2 id="judul-admin-komoditas" className="text-lg sm:text-xl font-black">
                        Daftarkan Jenis Komoditas Pangan Baru
                      </h2>
                      <p className="text-sm mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                        Tambahkan komoditas daerah lain (seperti kedelai atau kacang hijau) langsung ke daftar aplikasi:
                      </p>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newCommKode.trim() || !newCommNama.trim()) {
                          setNotice('Mohon isi kode singkat dan nama komoditas baru.');
                          return;
                        }
                        const kode = newCommKode.trim().toLowerCase();
                        const nama = newCommNama.trim();
                        const hargaAwalKg = Number(newCommHarga) > 0 ? Number(newCommHarga) : 9200;
                        const kaMaks = Number(newCommKa) > 0 ? Number(newCommKa) : 13;
                        const susutRumah = Number(newCommSusutRumah) >= 0 ? Number(newCommSusutRumah) : 0.025;
                        const fasilitasWajib = newCommFasilitas
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const paramsPayload = {
                          ...OFFLINE_COMMODITIES[0].params,
                          kadar_air_maks_pct: kaMaks,
                          susut_rumah_per_bulan: susutRumah,
                          fasilitas_wajib:
                            fasilitasWajib.length > 0
                              ? fasilitasWajib
                              : ['ventilasi', 'lantai_palet_kering', 'kontrol_hama'],
                        };
                        if (!offlineMode) {
                          try {
                            await apiFetch('/api/v1/admin/commodities', {
                              method: 'POST',
                              idempotent: true,
                              body: JSON.stringify({
                                kode,
                                nama,
                                satuan: 'kg',
                                hargaAwalKg,
                                params: paramsPayload,
                              }),
                            });
                            setNotice(`Komoditas ${nama} berhasil ditambahkan dan langsung siap dipilih petani.`);
                            setNewCommKode('');
                            setNewCommNama('');
                            await loadWorkspace(user);
                            return;
                          } catch (err: any) {
                            setNotice(err?.message || 'Gagal mendaftarkan komoditas.');
                            return;
                          }
                        }
                        registerOfflineCommoditySeries(kode, hargaAwalKg);
                        setCommodities((prev) => [
                          ...prev,
                          {
                            id: `c-${kode}`,
                            kode,
                            nama,
                            satuan: 'kg',
                            params: paramsPayload,
                          },
                        ]);
                        setNewCommKode('');
                        setNewCommNama('');
                        setNotice(`Komoditas ${nama} berhasil ditambahkan ke daftar pilihan.`);
                      }}
                      className="space-y-3.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="adm-kode" className="block text-sm font-extrabold mb-1">
                            Kode Singkat
                          </label>
                          <input
                            id="adm-kode"
                            type="text"
                            value={newCommKode}
                            onChange={(e) => setNewCommKode(e.target.value)}
                            placeholder="Contoh: kedelai"
                            className="sj-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-nama" className="block text-sm font-extrabold mb-1">
                            Nama Lengkap Komoditas
                          </label>
                          <input
                            id="adm-nama"
                            type="text"
                            value={newCommNama}
                            onChange={(e) => setNewCommNama(e.target.value)}
                            placeholder="Contoh: Kedelai Lokal Kering"
                            className="sj-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-harga" className="block text-sm font-extrabold mb-1">
                            Harga Pasar Saat Ini (Rp/kg)
                          </label>
                          <input
                            id="adm-harga"
                            type="number"
                            step="100"
                            value={newCommHarga}
                            onChange={(e) => setNewCommHarga(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-ka" className="block text-sm font-extrabold mb-1">
                            Batas Kadar Air Gudang (%)
                          </label>
                          <input
                            id="adm-ka"
                            type="number"
                            step="0.5"
                            value={newCommKa}
                            onChange={(e) => setNewCommKa(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                      </div>
                      <button type="submit" className="sj-btn-primary w-full">
                        Tambahkan Komoditas Baru
                      </button>
                    </form>
                  </section>
                </div>
              )}
            </main>
          </div>

          {user.role === 'petani' && (
            <nav
              aria-label="Menu langkah bawah petani di ponsel"
              style={{ backgroundColor: 'var(--sj-frame)' }}
              className="fixed bottom-0 inset-x-0 z-30 flex sm:hidden items-center justify-around border-t border-white/20 pb-[env(safe-area-inset-bottom)]"
            >
              {[
                { id: 'stok' as const, label: '1. Panen', icon: 'grain' as const },
                { id: 'gudang' as const, label: '2. Gudang', icon: 'barn' as const },
                { id: 'pasar' as const, label: '3. Jual', icon: 'handshake' as const },
              ].map((item) => {
                const active = petaniTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setPetaniTab(item.id)}
                    style={{ color: active ? 'var(--sj-gold-text)' : '#C2D6C4' }}
                    className="flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 text-xs font-extrabold"
                  >
                    <SvgGlyph name={item.icon} className="w-5 h-5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <footer
            style={{ backgroundColor: 'var(--sj-frame)' }}
            className="hidden sm:block border-t border-white/15 px-5 py-4 text-xs font-semibold text-[#C2D6C4]"
          >
            <div className="w-full flex items-center justify-between">
              <span>SimpanJual · Buku Hitung Pascapanen &amp; Gudang Desa</span>
              <span>{offlineMode ? 'Mode Tanpa Sinyal Aktif' : 'Tersambung ke Server Wilayah'}</span>
            </div>
          </footer>
        </div>
      )}

      <QuickAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onDemoSelect={(preset) => void handleDemoLogin(preset)}
        onManualLogin={(em, pw) => void handleManualLogin(em, pw)}
        onRegister={(payload) => void handleRegister(payload)}
        busy={authBusy}
        authError={authError}
      />
    </div>
  );
}
