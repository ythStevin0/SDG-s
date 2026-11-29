import React, { useEffect, useState } from 'react';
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
  ForecastBreakEvenChart,
  LedgerRow,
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
    eyebrow: 'KOMODITAS PASCAPANEN',
    headline: 'PANEN RAYA',
    plain1: 'Hitungan jujur ',
    bold1: 'tahan gudang SRG',
    plain2: ' atau ',
    bold2: 'jual panen segera',
    ctaLabel: 'Hitung Titik Impas',
    ctaHref: '#kalkulator-impas',
    kode: 'jagung',
  },
  {
    eyebrow: 'KONVERSI KADAR AIR GKP KE GKG',
    headline: 'PADI GABAH',
    plain1: 'Potong susut jemur ',
    bold1: 'kadar air 22% ke 14%',
    plain2: ' sebelum adu dengan ',
    bold2: 'panjar tengkulak',
    ctaLabel: 'Uji Simulasi Gabah',
    ctaHref: '#kalkulator-impas',
    kode: 'gabah',
  },
  {
    eyebrow: 'LOT KOLEKTIF & PEMBELI SIAGA',
    headline: 'LUMBUNG SRG',
    plain1: 'Gabung kode poktan ',
    bold1: 'TANIJAYA 10 ton',
    plain2: ' dan kunci kuota ',
    bold2: 'Janji Beli SPPG',
    ctaLabel: 'Masuk 5 Akun Demo',
    ctaHref: '',
    kode: 'jagung',
  },
] as const;

const CHECKLIST_LABELS: { key: string; label: string }[] = [
  { key: 'atap_tidak_bocor', label: 'Atap gudang tidak bocor' },
  { key: 'ventilasi', label: 'Sirkulasi ventilasi baik' },
  { key: 'lantai_palet_kering', label: 'Lantai berpalet & kering' },
  { key: 'kontrol_hama', label: 'Kontrol hama rutin' },
  { key: 'alat_ukur_ka', label: 'Tersedia alat ukur kadar air' },
  { key: 'keamanan_suhu', label: 'Pemantauan suhu ruang' },
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('sj_dark') === '1');
  const [fieldMode, setFieldMode] = useState<boolean>(() => localStorage.getItem('sj_field') === '1');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [quickDrawerOpen, setQuickDrawerOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
  const [newStockKa, setNewStockKa] = useState('16.5');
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
  const [newWhMinHari, setNewWhMinHari] = useState('14');
  const [newWhIsSrg, setNewWhIsSrg] = useState(false);
  const [newWhWa, setNewWhWa] = useState('6281234567803');

  const [newCommKode, setNewCommKode] = useState('');
  const [newCommNama, setNewCommNama] = useState('');
  const [newCommHarga, setNewCommHarga] = useState('9200');
  const [newCommKa, setNewCommKa] = useState('13');
  const [newCommSusutRumah, setNewCommSusutRumah] = useState('0.025');
  const [newCommFasilitas, setNewCommFasilitas] = useState('ventilasi,lantai_palet_kering,kontrol_hama');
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
    if (!quickDrawerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setQuickDrawerOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quickDrawerOpen]);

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

  async function handleExtractWa(e: React.FormEvent) {
    e.preventDefault();
    if (!waText.trim()) {
      setWaFeedback('Tempel isi pesan WhatsApp tawaran tengkulak terlebih dahulu.');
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
        body: JSON.stringify({ rawText: waText }),
      });
      ext = res.extracted;
    } catch {
      ext = extractWaOfferLocal(waText);
    }
    if (!ext) ext = extractWaOfferLocal(waText);

    const parsedQty = ext.jumlah_kg && ext.jumlah_kg >= 50 ? Math.round(ext.jumlah_kg) : simQty;
    if (ext.jumlah_kg && ext.jumlah_kg >= 50) {
      setSimQty(parsedQty);
    }
    const uncertainNote =
      ext.field_tidak_pasti && ext.field_tidak_pasti.length > 0
        ? ` Periksa ulang: ${ext.field_tidak_pasti.join(', ')}.`
        : '';
    const extraNote = ext.catatan ? ` (${ext.catatan})` : '';

    if (ext.harga_total_borongan && ext.harga_total_borongan > 200000) {
      setSimPanjarMode('borongan');
      setSimBorongan(ext.harga_total_borongan);
      setWaFeedback(
        `Jenis ${ext.jenis || 'panjar'}, tebasan ${formatRp(ext.harga_total_borongan)}${ext.jumlah_kg ? ` untuk ${formatKg(parsedQty)}` : ''}.${uncertainNote}${extraNote}`
      );
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, 'borongan', simPanjar, ext.harga_total_borongan, simRegion);
      return;
    }
    if (ext.harga_per_kg && ext.harga_per_kg > 0) {
      setSimPanjarMode('per_kg');
      setSimPanjar(ext.harga_per_kg);
      setWaFeedback(
        `Jenis ${ext.jenis || 'panjar'}, harga ${formatRp(ext.harga_per_kg)}/kg${ext.jumlah_kg ? ` (${formatKg(parsedQty)})` : ''}.${uncertainNote}${extraNote}`
      );
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, 'per_kg', ext.harga_per_kg, simBorongan, simRegion);
      return;
    }
    if (ext.jumlah_kg && ext.jumlah_kg >= 50) {
      setWaFeedback(`Volume ${formatKg(parsedQty)} terdeteksi, namun harga per kg/borongan belum terbaca.${uncertainNote}`);
      await runSimulation(simKode, parsedQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan, simRegion);
      return;
    }
    setWaFeedback('Tidak ditemukan angka harga pada teks tersebut. Contoh: "Saya ambil jagung 5 ton Rp3.900/kg".');
  }

  function speakId(text: string) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'id-ID';
      window.speechSynthesis.speak(utt);
      setNotice('Membacakan ringkasan suara Bahasa Indonesia.');
    } else {
      setNotice('Peramban ini tidak menyediakan fitur pembaca suara.');
    }
  }

  async function handleDemoLogin(preset: string) {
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
      setQuickDrawerOpen(false);
    } catch {
      const fallbackUser = DEMO_USERS[preset] || DEMO_USERS.petani;
      setStoredToken(`offline-${preset}`);
      setOfflineMode(true);
      setUser(fallbackUser);
      setSelectedAnalysis(null);
      setAiExplain(null);
      setAuthModalOpen(false);
      setQuickDrawerOpen(false);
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
        setAuthError(err?.message || 'Email atau kata sandi tidak cocok (akun demo memakai demo12345).');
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
      setNotice(`Akun ${res.user.nama} (${res.user.role}) berhasil didaftarkan.`);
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
      setNotice(err?.message ? `${err.message} (beralih ke sesi simulasi).` : `Akun simulasi ${payload.nama} aktif.`);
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
        architecture: 'Mode Simulasi Mandiri (Mesin Hitung Lokal Web)',
        counts: {
          users: 5,
          commodities: commodities.length,
          warehouses: warehouses.length,
          demands: demands.length,
        },
      });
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
      setCommodities(comms.commodities || OFFLINE_COMMODITIES);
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
      setDashError(err?.message || 'Gagal memuat data ruang kerja dari server.');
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
        setNotice('Asumsi biaya, wilayah, dan skema bunga berhasil diperbarui dari server.');
        return;
      } catch {
        // Fallback ke kalkulasi lokal.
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
    setNotice('Asumsi biaya dan skema bunga diperbarui pada sesi lokal.');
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
      // Jatuh ke penjelasan template deterministik.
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
      setNotice('Volume stok panen minimal 50 kg.');
      return;
    }
    if (!ka || ka < 8 || ka > 40) {
      setNotice('Kadar air harus berada di rentang 8% sampai 40%.');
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
        setNotice(`Stok ${formatKg(qty)} berhasil disimpan.`);
        setNewStockCatatan('');
        await loadWorkspace(user);
        return;
      } catch (err: any) {
        setNotice(err?.message || 'Gagal menyimpan ke server, ditambahkan ke sesi simulasi.');
      }
    }
    const comm = commodities.find((c) => c.kode === newStockKode) || commodities[0];
    const kode = comm?.kode || newStockKode;
    const nama = comm?.nama || newStockKode;
    setStocks((prev) => [
      {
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
      },
      ...prev,
    ]);
    setNewStockCatatan('');
    setNotice(`Stok ${nama} seberat ${formatKg(qty)} ditambahkan.`);
  }

  async function handleDeleteStock(st: StockItem) {
    if (st.reservedKg > 0 || st.soldKg > 0) {
      setNotice('Stok yang sedang teralokasi atau terjual tidak dapat dihapus.');
      return;
    }
    if (!offlineMode && user) {
      try {
        await apiFetch(`/api/v1/stocks/${st.id}`, { method: 'DELETE' });
        if (selectedAnalysis?.stock.id === st.id) setSelectedAnalysis(null);
        setNotice(`Catatan stok ${st.commodityNama} (${formatKg(st.qtyKg)}) dihapus.`);
        await loadWorkspace(user);
        return;
      } catch (err: any) {
        setNotice(err?.message || 'Gagal menghapus stok.');
        return;
      }
    }
    setStocks((prev) => prev.filter((item) => item.id !== st.id));
    if (selectedAnalysis?.stock.id === st.id) setSelectedAnalysis(null);
    setNotice(`Catatan stok ${st.commodityNama} dihapus dari sesi.`);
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
        // Fallback ke skor lokal saat server tidak terjangkau.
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

  return (
    <div className="min-h-dvh flex flex-col" style={{ backgroundColor: 'var(--sj-bg)', color: 'var(--sj-ink)' }}>
      <a href="#konten-utama" className="skip-link">
        Loncat ke isi utama
      </a>

      {!user ? (
        <>
          <div className="sj-stage-gradient sticky top-0 z-30 w-full">
            <header className="flex h-[68px] items-center justify-between pl-4 sm:pl-7 lg:pl-11">
              <div className="flex items-center gap-6 lg:gap-12">
                <BarnScaleLogo lightOnDark />
                <nav aria-label="Navigasi panggung utama" className="hidden md:flex items-center h-[68px]">
                  <a
                    href="#panggung"
                    className="relative flex h-full items-center px-2 text-[13.5px] font-extrabold"
                    style={{ color: 'var(--sj-gold-text)' }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1 right-1 h-1 rounded-b"
                      style={{ backgroundColor: 'var(--sj-gold)' }}
                    />
                    Beranda
                  </a>
                  <span aria-hidden="true" className="px-3 text-white/70">
                    •
                  </span>
                  <a
                    href="#kalkulator-impas"
                    className="flex h-full items-center px-2 text-[13.5px] font-semibold text-white hover:underline"
                  >
                    Simulasi Impas
                  </a>
                  <span aria-hidden="true" className="px-3 text-white/70">
                    •
                  </span>
                  <a
                    href="#empat-peran"
                    className="flex h-full items-center px-2 text-[13.5px] font-semibold text-white hover:underline"
                  >
                    Panjar &amp; Peran
                  </a>
                </nav>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2.5">
                <button
                  type="button"
                  aria-pressed={darkMode}
                  aria-label={darkMode ? 'Aktifkan Mode Kertas Daun Terang' : 'Aktifkan Mode Rimbun Gelap'}
                  onClick={() => setDarkMode((v) => !v)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
                >
                  <SvgGlyph name={darkMode ? 'sun' : 'moon'} className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="focus-dark inline-flex min-h-[44px] items-center px-1"
                  aria-label="Buka pilihan 5 akun demo siap pakai"
                >
                  <span
                    style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
                    className="tabular-nums inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-black"
                  >
                    <span>5 Demo</span>
                    <SvgGlyph name="arrow-right" className="w-3.5 h-3.5" />
                  </span>
                </button>

                <button
                  type="button"
                  aria-expanded={quickDrawerOpen}
                  aria-controls="laci-navigasi-cepat"
                  aria-label="Buka menu navigasi cepat"
                  onClick={() => setQuickDrawerOpen((v) => !v)}
                  style={{ backgroundColor: 'var(--sj-menu-sq)' }}
                  className="inline-flex h-[68px] w-[62px] sm:w-[68px] flex-col items-center justify-center text-white hover:brightness-110"
                >
                  <SvgGlyph name="menu" className="w-5 h-5" />
                  <span className="text-[10px] font-bold tracking-wide mt-0.5 sm:sr-only">Menu</span>
                </button>
              </div>
            </header>

            {quickDrawerOpen && (
              <nav
                id="laci-navigasi-cepat"
                aria-label="Menu cepat ponsel dan peran"
                style={{ backgroundColor: '#193226' }}
                className="border-y border-white/15 px-5 py-4 text-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="#kalkulator-impas"
                      onClick={() => setQuickDrawerOpen(false)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 px-3.5 text-sm font-bold text-white hover:bg-white/10"
                    >
                      Kalkulator Tahan vs Panjar
                    </a>
                    <a
                      href="#empat-peran"
                      onClick={() => setQuickDrawerOpen(false)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 px-3.5 text-sm font-bold text-white hover:bg-white/10"
                    >
                      Alur 4 Peran Pascapanen
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickDrawerOpen(false);
                        setAuthModalOpen(true);
                      }}
                      style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
                      className="focus-dark inline-flex min-h-[44px] items-center rounded-lg px-4 text-sm font-black"
                    >
                      Pilih 5 Akun Demo / Daftar
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickDrawerOpen(false)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/25 px-3 text-xs font-bold text-white"
                  >
                    <SvgGlyph name="close" className="w-4 h-4" />
                    <span>Tutup (Esc)</span>
                  </button>
                </div>
              </nav>
            )}
          </div>

          <div id="panggung" className="sj-stage-gradient w-full overflow-hidden scroll-mt-[84px]">
            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div className="md:col-span-7 lg:col-span-7 flex flex-col justify-center px-5 py-7 sm:px-8 md:py-10 lg:px-14 lg:py-12">
                <p className="text-xs font-extrabold tracking-[0.08em] text-white">
                  {activeSlide.eyebrow}
                </p>
                <h1 className="mt-2 font-black tracking-tight text-white leading-[0.95] text-[clamp(2.6rem,6.5vw,4.85rem)]">
                  {activeSlide.headline}
                </h1>
                <p className="mt-4 max-w-xl text-[15px] sm:text-base leading-relaxed text-[#EAF4EC]">
                  {activeSlide.plain1}
                  <strong className="font-black text-white">{activeSlide.bold1}</strong>
                  {activeSlide.plain2}
                  <strong className="font-black text-white">{activeSlide.bold2}</strong>.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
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
                    onClick={() => setAuthModalOpen(true)}
                    style={{ color: 'var(--sj-gold-text)' }}
                    className="inline-flex min-h-[46px] items-center rounded-lg px-4 text-sm font-extrabold hover:bg-white/10"
                  >
                    Coba Akun Demo
                  </button>
                </div>
              </div>

              <div className="md:col-span-5 lg:col-span-5 relative min-h-[290px] sm:min-h-[340px] lg:min-h-[430px] pt-3 pl-4 sm:pt-6 sm:pl-3">
                <div
                  style={{ backgroundColor: 'var(--sj-arch-sage)' }}
                  className="h-full w-full rounded-tl-[52px] lg:rounded-tl-[88px] flex items-end justify-center pr-12 sm:pr-14 pt-4 overflow-hidden"
                >
                  <img
                    src="/images/hero_harvest.jpg"
                    alt="Rumpun batang jagung emas dan malai padi gabah siap panen"
                    width={1024}
                    height={1024}
                    fetchPriority="high"
                    className="max-h-[270px] sm:max-h-[320px] lg:max-h-[396px] w-auto object-contain select-none"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Pilih fokus komoditas panggung"
                  className="absolute right-2 sm:right-3.5 top-1/2 -translate-y-1/2 flex flex-col gap-1"
                >
                  {HERO_SLIDES.map((sl, idx) => {
                    const active = idx === heroSlide;
                    return (
                      <button
                        key={sl.headline}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Tampilkan panggung ${sl.headline}`}
                        onClick={() => {
                          setHeroSlide(idx);
                          setSimKode(sl.kode);
                        }}
                        className="focus-dark inline-flex h-11 w-11 items-center justify-center rounded-full"
                      >
                        <span
                          className={`inline-flex items-center justify-center rounded-full transition-all ${
                            active
                              ? 'h-5 w-5 border-2 border-[#193226]'
                              : 'h-2.5 w-2.5 bg-[#193226]/70'
                          }`}
                        >
                          {active && <span className="h-2 w-2 rounded-full bg-[#193226]" />}
                        </span>
                      </button>
                    );
                  })}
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
                  aria-label="Gulir ke kalkulator titik impas"
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10"
                >
                  <SvgGlyph name="arrow-down" className="w-5 h-5" />
                </a>
              </div>

              <div
                style={{ backgroundColor: '#193226' }}
                className="md:col-span-8 lg:col-span-9 flex flex-col sm:flex-row items-stretch"
              >
                <div
                  style={{ backgroundColor: 'var(--sj-gold)' }}
                  className="hidden sm:block w-36 lg:w-48 shrink-0 rounded-tl-[36px] overflow-hidden"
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

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 px-5 py-4 lg:px-8 items-center">
                  <div className="flex items-center gap-3.5">
                    <div
                      style={{ backgroundColor: 'var(--sj-gold)' }}
                      className="sm:hidden w-20 h-16 shrink-0 rounded-tl-[24px] rounded-md overflow-hidden"
                    >
                      <img
                        src="/images/crop_cluster.jpg"
                        alt="Hasil panen padi dan jagung kering"
                        width={1024}
                        height={1024}
                        loading="lazy"
                        className="h-full w-full object-cover object-bottom"
                      />
                    </div>
                    <div>
                      <div className="tabular-nums text-[13.5px] font-extrabold text-[#F3F7F0]">
                        Pendapatan terlindungi: {formatRp(impact.tambahanPendapatanRp)}
                      </div>
                      <p className="mt-0.5 text-xs text-[#C2D6C4]">
                        {impact.petaniTergabung} petani tergabung · {impact.lotKolektifCount} Lot Kolektif Poktan aktif.
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="tabular-nums text-[13.5px] font-extrabold text-[#F3F7F0]">
                      Pasokan terserap: {formatKg(impact.stokTerserapKg)} · Susut dicegah {formatKg(impact.susutDicegahKg)}
                    </div>
                    <p className="mt-0.5 text-xs text-[#C2D6C4]">
                      {impactState === 'loading'
                        ? 'Memuat ringkasan simulasi...'
                        : offlineMode
                          ? 'Mode simulasi mandiri aktif tanpa hambatan.'
                          : 'Terhubung langsung ke Go Modular Monolith & PostgreSQL.'}
                    </p>
                  </div>
                </div>
              </div>

              <div
                style={{ backgroundColor: 'var(--sj-sage-panel)' }}
                className="md:col-span-3 lg:col-span-2 flex items-center justify-between md:justify-center gap-2 px-5 py-3"
              >
                <span className="text-xs font-extrabold text-[#193226] md:sr-only">
                  Alat bantu lapangan:
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      speakId(
                        'Selamat datang di SimpanJual. Hitung titik impas simpan gudang S R G dibanding tawaran panjar tengkulak.'
                      )
                    }
                    aria-label="Bacakan pengantar suara Bahasa Indonesia"
                    className="focus-dark inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#193226] text-[#193226] hover:bg-[#193226]/10"
                  >
                    <SvgGlyph name="speaker" className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-pressed={fieldMode}
                    onClick={() => setFieldMode((v) => !v)}
                    aria-label="Perbesar ukuran huruf Mode Lapangan Aa+"
                    className={`focus-dark inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#193226] text-[#193226] ${
                      fieldMode ? 'bg-white' : 'hover:bg-[#193226]/10'
                    }`}
                  >
                    <SvgGlyph name="text-size" className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    aria-label="Buka jendela akun dan demo"
                    className="focus-dark inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#193226] hover:brightness-95"
                  >
                    <SvgGlyph name="arrow-right" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <main id="konten-utama" className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-8 sm:px-6 lg:py-11 space-y-10">
            {notice && (
              <div
                role="status"
                className="sj-card-alt flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold"
              >
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice(null)} className="sj-btn-outline px-3 py-1 text-xs">
                  Tutup pesan
                </button>
              </div>
            )}

            <section id="kalkulator-impas" aria-labelledby="judul-kalkulator" className="sj-card p-5 sm:p-7 scroll-mt-[84px]">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                <div>
                  <h2 id="judul-kalkulator" className="text-xl font-black">
                    Kalkulator Cepat Tahan Gudang vs Panjar Tengkulak
                  </h2>
                  <p className="mt-1 text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                    Harga acuan pasar kering saat ini:{' '}
                    <strong className="tabular-nums font-extrabold">{formatRp(simResult.latestPrice)}/kg</strong>{' '}
                    (Wilayah: {simRegion})
                  </p>
                </div>
                <StampBadge label="TANPA LOGIN" />
              </div>

              <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="sim-komoditas" className="block text-xs font-extrabold mb-1.5">
                        Komoditas Panen
                      </label>
                      <select
                        id="sim-komoditas"
                        value={simKode}
                        onChange={(e) => setSimKode(e.target.value)}
                        className="sj-input"
                      >
                        {commodities.map((c) => (
                          <option key={c.kode} value={c.kode}>
                            {c.nama} (Ambang KA {c.params.kadar_air_maks_pct}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="sim-region" className="block text-xs font-extrabold mb-1.5">
                        Wilayah Pasar &amp; Tren Harga
                      </label>
                      <select
                        id="sim-region"
                        value={simRegion}
                        onChange={(e) => setSimRegion(e.target.value)}
                        className="sj-input"
                      >
                        <option value="Jawa Tengah">Jawa Tengah (Acuan Regional)</option>
                        {Object.keys(JATENG_COORDS).map((kab) => (
                          <option key={kab} value={kab}>
                            Kab. {kab}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="sim-qty" className="block text-xs font-extrabold mb-1.5">
                        Volume Panen (kg)
                      </label>
                      <input
                        id="sim-qty"
                        type="number"
                        min={100}
                        max={100000}
                        step={100}
                        value={simQty}
                        onChange={(e) => setSimQty(Number(e.target.value))}
                        placeholder="Contoh: 5000"
                        className="sj-input tabular-nums"
                      />
                    </div>

                    <div>
                      <label htmlFor="sim-ka" className="block text-xs font-extrabold mb-1.5">
                        Kadar Air Aktual Saat Panen (%)
                      </label>
                      <input
                        id="sim-ka"
                        type="number"
                        min={10}
                        max={35}
                        step={0.5}
                        value={simKa}
                        onChange={(e) => setSimKa(Number(e.target.value))}
                        placeholder="Contoh: 18"
                        className="sj-input tabular-nums"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-extrabold mb-1.5">Bentuk Tawaran Tengkulak</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={simPanjarMode === 'per_kg'}
                          onClick={() => setSimPanjarMode('per_kg')}
                          className={simPanjarMode === 'per_kg' ? 'sj-btn-primary text-xs px-2' : 'sj-btn-outline text-xs px-2'}
                        >
                          Per Kg
                        </button>
                        <button
                          type="button"
                          aria-pressed={simPanjarMode === 'borongan'}
                          onClick={() => setSimPanjarMode('borongan')}
                          className={simPanjarMode === 'borongan' ? 'sj-btn-primary text-xs px-2' : 'sj-btn-outline text-xs px-2'}
                        >
                          Tebasan Total
                        </button>
                      </div>
                    </div>
                  </div>

                  {simPanjarMode === 'per_kg' ? (
                    <div>
                      <label htmlFor="sim-panjar" className="block text-xs font-extrabold mb-1.5">
                        Harga Tawaran Panjar (Rp/kg)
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
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="sim-borongan" className="block text-xs font-extrabold mb-1.5">
                        Total Uang Tebasan Borongan (Rp)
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
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label htmlFor="sim-srg" className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-semibold">
                      <input
                        id="sim-srg"
                        type="checkbox"
                        checked={simUseSrg}
                        onChange={(e) => setSimUseSrg(e.target.checked)}
                        className="h-5 w-5 rounded accent-[#183D31]"
                      />
                      <span>Gunakan talangan subsidi S-SRG (bunga 6%/thn, plafon 70%)</span>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        void runSimulation(simKode, simQty, simKa, simUseSrg, simPanjarMode, simPanjar, simBorongan)
                      }
                      className="sj-btn-primary"
                    >
                      Hitung Ulang Keputusan
                    </button>
                  </div>

                  <form
                    onSubmit={handleExtractWa}
                    className="pt-4 border-t space-y-2"
                    style={{ borderColor: 'var(--sj-border-subtle)' }}
                  >
                    <label htmlFor="wa-extract" className="block text-xs font-extrabold">
                      Punya pesan WhatsApp dari tengkulak? Tempel untuk membaca angkanya otomatis
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="wa-extract"
                        type="text"
                        value={waText}
                        onChange={(e) => setWaText(e.target.value)}
                        placeholder='Contoh: "Ambil 5 ton Rp3.900/kg / tebas Rp19 jt"'
                        className="sj-input flex-1"
                      />
                      <button type="submit" className="sj-btn-outline shrink-0">
                        Baca Pesan WA
                      </button>
                    </div>
                    {waFeedback && (
                      <p role="status" className="text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                        {waFeedback}
                      </p>
                    )}
                  </form>
                </div>

                <div className="lg:col-span-6 sj-card-alt p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                    <span className="text-xs font-extrabold tracking-wide" style={{ color: 'var(--sj-ink-muted)' }}>
                      REKAP HITUNGAN BERSIH
                    </span>
                    <StampBadge
                      label={
                        simResult.decision.recommendation === 'JUAL'
                          ? 'JUAL SEKARANG'
                          : `${simResult.decision.recommendation.replace('_', ' ')} ${simResult.decision.bestHorizonWeeks} MINGGU`
                      }
                      tone={
                        simResult.decision.recommendation === 'TAHAN'
                          ? 'ok'
                          : simResult.decision.recommendation === 'TAHAN_BERISIKO'
                            ? 'warn'
                            : 'danger'
                      }
                    />
                  </div>

                  <div className="mt-3 divide-y" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                    <LedgerRow
                      label="Hasil jual langsung hari ini"
                      value={formatRp(simResult.decision.pendapatanJualSegera)}
                    />
                    {simResult.decision.perluPengeringan && (
                      <LedgerRow
                        label="Bobot kering siap simpan gudang"
                        value={`${formatKg(simResult.decision.qtySiap)} (-${formatKg(simResult.decision.susutPengeringanKg)})`}
                      />
                    )}
                    <LedgerRow
                      label="Total ongkos jemur, sewa, angkut, & bunga"
                      value={formatRp(simResult.decision.best.totalBiayaSimpan)}
                    />
                    <LedgerRow
                      label="Titik impas harga simpan"
                      value={`${formatRp(simResult.decision.best.titikImpasPerKg)}/kg`}
                      emphasize
                    />
                    <LedgerRow
                      label="Selisih bersih tahan vs jual segera"
                      value={
                        <>
                          <span className="whitespace-nowrap">{formatRp(simResult.decision.best.selisihRp, true)}</span>{' '}
                          <span className="whitespace-nowrap">({simResult.decision.best.selisihPct}%)</span>
                        </>
                      }
                      emphasize
                      tone={simResult.decision.best.selisihRp >= 0 ? 'ok' : 'danger'}
                    />
                    {simResult.panjar && (
                      <>
                        <LedgerRow
                          label="Tunai hari ini: Panjar vs Plafon S-SRG 70%"
                          value={
                            <>
                              <span className="whitespace-nowrap">{formatRp(simResult.panjar.tunaiHariIniPanjarRp)}</span>{' '}
                              <span>vs</span>{' '}
                              <span className="whitespace-nowrap">{formatRp(simResult.panjar.tunaiHariIniSrgRp)}</span>
                            </>
                          }
                        />
                        <LedgerRow
                          label="Selisih hasil akhir diselamatkan dibanding panjar"
                          value={
                            <span className="whitespace-nowrap">
                              {formatRp(simResult.panjar.selisihTerhadapTahanRp, true)}
                            </span>
                          }
                          emphasize
                          tone={simResult.panjar.selisihTerhadapTahanRp >= 0 ? 'ok' : 'danger'}
                        />
                      </>
                    )}
                  </div>

                  <p className="mt-3 text-xs leading-relaxed font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
                    {simResult.decision.summarySentence}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => speakId(simResult.decision.summarySentence)}
                      className="sj-btn-outline"
                    >
                      <SvgGlyph name="speaker" className="w-4 h-4" />
                      <span>Bacakan Hasil</span>
                    </button>
                    <SplitGoldCtaButton
                      label="Lanjut ke Gudang & Pembeli"
                      onClick={() => setAuthModalOpen(true)}
                    />
                  </div>

                  {simResult.forecast && (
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
                  )}
                </div>
              </div>
            </section>

            <section id="empat-peran" aria-labelledby="judul-peran" className="space-y-4 scroll-mt-[84px]">
              <h2 id="judul-peran" className="text-xl font-black">
                Alur Terpadu Empat Peran Pascapanen
              </h2>

              <div
                style={{ backgroundColor: 'var(--sj-frame)', borderColor: 'var(--sj-gold)' }}
                className="rounded-tl-[28px] rounded-tr-lg rounded-br-xl rounded-bl-lg border-[1.5px] p-6 text-white"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="max-w-2xl">
                    <span className="text-xs font-extrabold tracking-wide" style={{ color: 'var(--sj-gold-text)' }}>
                      01 · PELAKU UTAMA LAPANGAN
                    </span>
                    <h3 className="mt-1 text-xl font-black text-white">Petani Padi &amp; Jagung</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#F3F7F0]">
                      Mencatat berat serta kadar air hasil panen, mengadu tawaran panjar tengkulak dengan talangan S-SRG
                      6%, lalu mengajukan sewa gudang atau menawarkan stok ke pembeli siaga tanpa kehilangan hak milik.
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

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    no: 'Peran 02',
                    preset: 'poktan',
                    title: 'Kelompok Tani (Lot Kolektif)',
                    desc: 'Menggabungkan panen kecil 1 sampai 3 ton lewat kode TANIJAYA agar memenuhi syarat minimum 5 sampai 10 ton gudang SRG.',
                    btn: 'Coba Akun Ketua Poktan',
                  },
                  {
                    no: 'Peran 03',
                    preset: 'gudang',
                    title: 'Pengelola Gudang Daerah',
                    desc: 'Menayangkan kapasitas kosong dan 6 ceklis kelayakan fisik gudang, lalu menyetujui sewa secara atomik bebas bentrok kuota.',
                    btn: 'Coba Akun Gudang SRG',
                  },
                  {
                    no: 'Peran 04',
                    preset: 'pembeli',
                    title: 'Pembeli Siaga (Koperasi & SPPG)',
                    desc: 'Menerbitkan kontrak kebutuhan pasokan Janji Beli beserta harga acuan dan batas kadar air agar petani punya pembeli pasti.',
                    btn: 'Coba Akun Pembeli Siaga',
                  },
                ].map((roleCard) => (
                  <article key={roleCard.preset} className="sj-card p-5 flex flex-col justify-between">
                    <div>
                      <span
                        style={{ backgroundColor: 'var(--sj-surface-alt)', borderColor: 'var(--sj-border)' }}
                        className="tabular-nums inline-block rounded border px-2.5 py-1 text-xs font-extrabold"
                      >
                        {roleCard.no}
                      </span>
                      <h3 className="mt-3 text-base font-extrabold">{roleCard.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--sj-ink-muted)' }}>
                        {roleCard.desc}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                      <button
                        type="button"
                        onClick={() => void handleDemoLogin(roleCard.preset)}
                        className="sj-btn-outline w-full"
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
                <p className="text-xs text-[#C2D6C4]">
                  {offlineMode
                    ? 'Berjalan dalam Mode Simulasi Mandiri (Mesin Hitung Web Aktif).'
                    : 'Terhubung ke Go Modular Monolith & PostgreSQL.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                <a href="#panggung" className="min-h-[44px] inline-flex items-center px-2 text-white hover:underline">
                  Panggung Utama
                </a>
                <a
                  href="#kalkulator-impas"
                  className="min-h-[44px] inline-flex items-center px-2 text-white hover:underline"
                >
                  Kalkulator Impas
                </a>
                <button
                  type="button"
                  onClick={() => void handleDemoLogin('admin')}
                  className="min-h-[44px] inline-flex items-center rounded-lg border border-white/25 px-3 text-white hover:bg-white/10"
                >
                  Panel Admin Komoditas
                </button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        <div className="flex min-h-dvh flex-col">
          <header
            style={{ backgroundColor: 'var(--sj-frame)' }}
            className="sticky top-0 z-30 border-b border-white/15 px-4 py-2.5 text-white"
          >
            <div className="mx-auto max-w-[1360px] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <BarnScaleLogo lightOnDark compact />
                <span
                  style={{ backgroundColor: 'var(--sj-menu-sq)', color: 'var(--sj-gold-text)' }}
                  className="hidden sm:inline-block rounded px-2.5 py-1 text-xs font-extrabold"
                >
                  {user.nama} · {user.kabupaten}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={fieldMode}
                  aria-label={fieldMode ? 'Matikan mode teks besar lapangan' : 'Aktifkan mode teks besar lapangan'}
                  onClick={() => setFieldMode((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/25 px-3 text-xs font-bold text-white hover:bg-white/10"
                >
                  <SvgGlyph name="text-size" className="w-4 h-4" />
                  <span className="hidden sm:inline">Aa+</span>
                </button>

                <button
                  type="button"
                  aria-pressed={darkMode}
                  onClick={() => setDarkMode((v) => !v)}
                  aria-label={darkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Rimbun Gelap'}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/25 text-white hover:bg-white/10"
                >
                  <SvgGlyph name={darkMode ? 'sun' : 'moon'} className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetBackendCircuit();
                    void loadWorkspace(user);
                  }}
                  aria-label="Muat ulang data ruang kerja"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/25 text-white hover:bg-white/10"
                >
                  <SvgGlyph name="refresh" className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
                  className="focus-dark inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-black"
                >
                  Ganti Akun
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStoredToken(null);
                    setUser(null);
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 px-3 text-xs font-bold text-white hover:bg-white/10"
                >
                  Keluar
                </button>
              </div>
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-[1360px] flex-1">
            {user.role === 'petani' && (
              <aside
                aria-label="Menu kerja petani desktop"
                style={{ borderColor: 'var(--sj-border-subtle)', backgroundColor: 'var(--sj-surface)' }}
                className={`hidden lg:flex flex-col border-r p-3 transition-all ${
                  sidebarExpanded ? 'w-64' : 'w-20'
                }`}
              >
                <div className="flex items-center justify-between px-2 py-2">
                  {sidebarExpanded && (
                    <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--sj-ink-muted)' }}>
                      Menu Petani
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={sidebarExpanded}
                    aria-label={sidebarExpanded ? 'Ciutkan bilah samping' : 'Bentangkan bilah samping'}
                    onClick={() => setSidebarExpanded((v) => !v)}
                    className="sj-btn-outline px-2.5 py-2"
                  >
                    <SvgGlyph name="collapse" className="w-4 h-4" />
                  </button>
                </div>

                <nav aria-label="Tahapan keputusan petani" className="mt-2 space-y-1.5">
                  {[
                    { id: 'stok' as const, label: 'Stok & Hitung Impas', icon: 'grain' as const },
                    { id: 'gudang' as const, label: 'Gudang & Lot Poktan', icon: 'barn' as const },
                    { id: 'pasar' as const, label: 'Janji Beli & Tawaran', icon: 'handshake' as const },
                  ].map((item) => {
                    const active = petaniTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        aria-label={item.label}
                        title={item.label}
                        onClick={() => setPetaniTab(item.id)}
                        style={{
                          backgroundColor: active ? 'var(--sj-surface-alt)' : 'transparent',
                          borderLeft: active ? '4px solid var(--sj-gold)' : '4px solid transparent',
                        }}
                        className={`flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm ${
                          active ? 'font-black' : 'font-semibold'
                        }`}
                      >
                        <SvgGlyph name={item.icon} className="w-5 h-5 shrink-0" />
                        {sidebarExpanded && <span>{item.label}</span>}
                      </button>
                    );
                  })}
                </nav>
              </aside>
            )}

            <main id="konten-utama" className="flex-1 px-4 py-6 pb-28 sm:px-6 lg:pb-10 space-y-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-2xl font-black">
                    {user.role === 'petani'
                      ? `Ruang Keputusan Pascapanen: ${user.nama}`
                      : user.role === 'gudang'
                        ? `Ruang Pengelola Gudang: ${user.nama}`
                        : user.role === 'pembeli'
                          ? `Ruang Pembeli Siaga: ${user.nama}`
                          : 'Panel Observabilitas & Standar Komoditas'}
                  </h1>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                    Wilayah {user.kabupaten} ·{' '}
                    {offlineMode ? 'Mode Simulasi Mandiri' : 'Terhubung ke API Go Modular Monolith'}
                  </p>
                </div>
                <StampBadge label={user.role.toUpperCase()} tone="ok" />
              </div>

              <section
                aria-label="Ringkasan dampak kolektif daerah"
                className="sj-card-alt px-4 py-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 tabular-nums"
              >
                <div>
                  <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                    Pendapatan Terlindungi
                  </span>
                  <strong className="text-sm font-black">{formatRp(impact.tambahanPendapatanRp)}</strong>
                </div>
                <div>
                  <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                    Stok Terserap
                  </span>
                  <strong className="text-sm font-black">{formatKg(impact.stokTerserapKg)}</strong>
                </div>
                <div>
                  <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                    Susut Dicegah
                  </span>
                  <strong className="text-sm font-black">{formatKg(impact.susutDicegahKg)}</strong>
                </div>
                <div>
                  <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                    Petani Tergabung
                  </span>
                  <strong className="text-sm font-black">{impact.petaniTergabung} orang</strong>
                </div>
                <div>
                  <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                    Lot Kolektif Poktan
                  </span>
                  <strong className="text-sm font-black">{impact.lotKolektifCount} lot</strong>
                </div>
              </section>

              {user.role === 'petani' && (
                <nav
                  aria-label="Menu tahapan petani tablet"
                  className="hidden sm:flex lg:hidden flex-wrap gap-2"
                >
                  {[
                    { id: 'stok' as const, label: '1. Stok & Hitung Impas' },
                    { id: 'gudang' as const, label: '2. Gudang & Lot Poktan' },
                    { id: 'pasar' as const, label: '3. Janji Beli & Tawaran' },
                  ].map((tb) => (
                    <button
                      key={tb.id}
                      type="button"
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
                  className="sj-card-alt flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold"
                >
                  <span>{notice}</span>
                  <button type="button" onClick={() => setNotice(null)} className="sj-btn-outline px-3 py-1 text-xs">
                    Tutup
                  </button>
                </div>
              )}

              {dashState === 'loading' ? (
                <StatePanel
                  kind="loading"
                  title="Memuat data ruang kerja"
                  message="Sedang menyinkronkan catatan stok, kapasitas gudang, dan kuota pembeli siaga."
                />
              ) : dashState === 'error' ? (
                <StatePanel
                  kind="error"
                  title="Gagal terhubung ke server"
                  message={dashError || 'Periksa apakah server Go berjalan di port 8080, atau lanjutkan lewat Mode Simulasi Mandiri.'}
                  actionLabel="Gunakan Mode Simulasi Mandiri"
                  onAction={() => {
                    setOfflineMode(true);
                    void loadWorkspace(user);
                  }}
                />
              ) : user.role === 'petani' ? (
                petaniTab === 'stok' ? (
                  <div className="space-y-6">
                    <section aria-labelledby="judul-tambah-stok" className="sj-card p-5">
                      <h2 id="judul-tambah-stok" className="text-lg font-extrabold">
                        Catat Stok Panen Baru
                      </h2>
                      <form onSubmit={handleAddStock} className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                        <div>
                          <label htmlFor="st-kode" className="block text-xs font-bold mb-1">
                            Komoditas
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
                          <label htmlFor="st-qty" className="block text-xs font-bold mb-1">
                            Berat Panen (kg)
                          </label>
                          <input
                            id="st-qty"
                            type="number"
                            value={newStockQty}
                            onChange={(e) => setNewStockQty(e.target.value)}
                            placeholder="Contoh: 3500"
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="st-ka" className="block text-xs font-bold mb-1">
                            Kadar Air (%)
                          </label>
                          <input
                            id="st-ka"
                            type="number"
                            step="0.5"
                            value={newStockKa}
                            onChange={(e) => setNewStockKa(e.target.value)}
                            placeholder="Contoh: 16.5"
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="st-kot" className="block text-xs font-bold mb-1">
                            Kadar Kotoran (%)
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
                          <label htmlFor="st-kab" className="block text-xs font-bold mb-1">
                            Kabupaten Lokasi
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
                          <label htmlFor="st-cat" className="block text-xs font-bold mb-1">
                            Catatan Mutu / Blok Sawah
                          </label>
                          <input
                            id="st-cat"
                            type="text"
                            value={newStockCatatan}
                            onChange={(e) => setNewStockCatatan(e.target.value)}
                            placeholder="Opsional: Blok sawah atau kondisi"
                            className="sj-input"
                          />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4">
                          <button type="submit" className="sj-btn-primary">
                            Simpan Catatan Stok
                          </button>
                        </div>
                      </form>
                    </section>

                    <section aria-labelledby="judul-daftar-stok" className="space-y-3">
                      <h2 id="judul-daftar-stok" className="text-lg font-extrabold">
                        Daftar Stok &amp; Evaluasi Titik Impas
                      </h2>
                      {visibleStocks.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada stok tercatat"
                          message="Isi formulir Catat Stok Panen Baru di atas agar mesin dapat menghitung rekomendasi tahan atau jual."
                        />
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {visibleStocks.map((st) => (
                            <article key={st.id} className="sj-card p-5 flex flex-col justify-between">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-base font-extrabold">{st.commodityNama}</h3>
                                  <StampBadge label={st.status.toUpperCase()} tone="ok" />
                                </div>
                                <p className="mt-2 tabular-nums text-sm" style={{ color: 'var(--sj-ink-muted)' }}>
                                  Total <strong>{formatKg(st.qtyKg)}</strong> · Bebas{' '}
                                  <strong>{formatKg(st.freeKg)}</strong> · KA <strong>{st.kadarAir}%</strong> ·{' '}
                                  {st.kabupaten}
                                </p>
                                {st.catatan && (
                                  <p className="mt-1 text-xs" style={{ color: 'var(--sj-ink-muted)' }}>
                                    {st.catatan}
                                  </p>
                                )}
                              </div>
                              <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void inspectStock(st)}
                                  className="sj-btn-primary flex-1"
                                >
                                  Lihat Hitungan &amp; Grafik Impas
                                </button>
                                {st.reservedKg <= 0 && st.soldKg <= 0 && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteStock(st)}
                                    className="sj-btn-outline text-xs"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}

                      {selectedAnalysis && (
                        <div className="sj-card-alt p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-base font-black">
                                Rekomendasi {selectedAnalysis.stock.commodityNama}:{' '}
                                {selectedAnalysis.decision.recommendation.replace('_', ' ')} (
                                {selectedAnalysis.decision.bestHorizonWeeks} Minggu)
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                <StampBadge
                                  label={`MUTU: ${(selectedAnalysis.readiness?.status || 'LAYAK').replace('_', ' ')}`}
                                  tone={
                                    selectedAnalysis.readiness?.status === 'BELUM_LAYAK'
                                      ? 'danger'
                                      : selectedAnalysis.readiness?.status === 'PERLU_PERBAIKAN'
                                        ? 'warn'
                                        : 'ok'
                                  }
                                />
                                <label htmlFor="an-region" className="text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                                  Wilayah Acuan:
                                </label>
                                <select
                                  id="an-region"
                                  value={analysisRegion}
                                  onChange={(e) => void inspectStock(selectedAnalysis.stock, e.target.value)}
                                  className="sj-input py-1 px-2 text-xs min-h-[36px] w-auto"
                                >
                                  <option value="Jawa Tengah">Jawa Tengah</option>
                                  {Object.keys(JATENG_COORDS).map((k) => (
                                    <option key={k} value={k}>
                                      Kab. {k}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={explainBusy}
                                onClick={() => void requestAiExplanation()}
                                className="sj-btn-primary text-xs"
                              >
                                {explainBusy ? 'Menyiapkan...' : 'Jelaskan dengan Bahasa Sederhana'}
                              </button>
                              <button
                                type="button"
                                onClick={() => speakId(selectedAnalysis.decision.summarySentence)}
                                className="sj-btn-outline text-xs"
                              >
                                <SvgGlyph name="speaker" className="w-4 h-4" />
                                <span>Bacakan Suara</span>
                              </button>
                            </div>
                          </div>

                          <p className="text-sm font-medium">{selectedAnalysis.decision.summarySentence}</p>

                          <div className="divide-y" style={{ borderColor: 'var(--sj-border-subtle)' }}>
                            <LedgerRow
                              label="Bobot kering siap simpan gudang"
                              value={formatKg(selectedAnalysis.decision.qtySiap)}
                            />
                            {selectedAnalysis.decision.best.biayaPengeringan !== undefined && (
                              <LedgerRow
                                label="Biaya pengeringan kadar air"
                                value={formatRp(selectedAnalysis.decision.best.biayaPengeringan)}
                              />
                            )}
                            {selectedAnalysis.decision.best.biayaSewa !== undefined && (
                              <LedgerRow
                                label={`Sewa gudang (${selectedAnalysis.decision.best.days} hari)`}
                                value={formatRp(selectedAnalysis.decision.best.biayaSewa)}
                              />
                            )}
                            {selectedAnalysis.decision.best.biayaAngkut !== undefined && (
                              <LedgerRow
                                label="Ongkos angkut & penanganan tetap"
                                value={`${formatRp(selectedAnalysis.decision.best.biayaAngkut)} + ${formatRp(selectedAnalysis.decision.best.biayaTetap ?? 0)}`}
                              />
                            )}
                            {selectedAnalysis.decision.best.bungaPinjaman !== undefined && (
                              <LedgerRow
                                label="Bunga talangan S-SRG"
                                value={formatRp(selectedAnalysis.decision.best.bungaPinjaman)}
                              />
                            )}
                            <LedgerRow
                              label="Total biaya simpan"
                              value={formatRp(selectedAnalysis.decision.best.totalBiayaSimpan)}
                            />
                            <LedgerRow
                              label="Titik impas simpan"
                              value={`${formatRp(selectedAnalysis.decision.best.titikImpasPerKg)}/kg`}
                              emphasize
                            />
                            <LedgerRow
                              label="Selisih bersih vs jual sekarang"
                              value={formatRp(selectedAnalysis.decision.best.selisihRp, true)}
                              emphasize
                              tone={selectedAnalysis.decision.best.selisihRp >= 0 ? 'ok' : 'danger'}
                            />
                            {selectedAnalysis.panjar && (
                              <LedgerRow
                                label="Selisih diselamatkan dibanding panjar"
                                value={formatRp(selectedAnalysis.panjar.selisihTerhadapTahanRp, true)}
                                emphasize
                                tone={selectedAnalysis.panjar.selisihTerhadapTahanRp >= 0 ? 'ok' : 'danger'}
                              />
                            )}
                          </div>

                          {selectedAnalysis.readiness && (
                            <div className="sj-card p-3.5 text-xs space-y-1">
                              <strong className="font-extrabold">Pemeriksaan Kesiapan Gudang (F6):</strong>
                              <ul className="list-disc pl-5 space-y-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                                {selectedAnalysis.readiness.reasons.map((r, i) => (
                                  <li key={`rs-${i}`}>{r}</li>
                                ))}
                                {selectedAnalysis.readiness.actions.map((a, i) => (
                                  <li key={`ac-${i}`} className="font-semibold">
                                    Saran: {a}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {aiExplain && (
                            <div className="sj-card p-4 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <strong className="text-sm font-extrabold">Penjelasan Bahasa Petani (F14)</strong>
                                  <StampBadge
                                    label={aiExplain.fallback_used ? 'RINGKASAN ATURAN' : 'ASISTEN LLM TERJAGA'}
                                    tone={aiExplain.fallback_used ? 'neutral' : 'ok'}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => speakId(`${aiExplain.ringkasan} ${aiExplain.alasan.join(' ')}`)}
                                  className="sj-btn-outline px-3 py-1 text-xs min-h-[44px]"
                                >
                                  Bacakan Penjelasan
                                </button>
                              </div>
                              <p className="text-sm font-semibold">{aiExplain.ringkasan}</p>
                              <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: 'var(--sj-ink-muted)' }}>
                                {aiExplain.alasan.map((a, idx) => (
                                  <li key={idx}>{a}</li>
                                ))}
                                {aiExplain.langkah_berikut.map((l, idx) => (
                                  <li key={`step-${idx}`}>{l}</li>
                                ))}
                              </ul>
                              {aiExplain.peringatan && (
                                <p className="text-xs font-bold" style={{ color: 'var(--sj-warn-ink)' }}>
                                  Catatan: {aiExplain.peringatan}
                                </p>
                              )}
                            </div>
                          )}

                          <details className="sj-card p-4">
                            <summary className="text-sm font-extrabold">
                              Ubah Asumsi Biaya, Pengeringan, Susut, &amp; Panjar (F4/F5)
                            </summary>
                            <form onSubmit={applyCustomAssumptions} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                              <div>
                                <label htmlFor="as-sewa" className="block text-xs font-bold mb-1">
                                  Tarif Sewa (Rp/kg/hari)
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
                                  Biaya Tetap (Rp)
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
                                  Biaya Jemur (Rp/kg)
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
                                <label htmlFor="as-susut" className="block text-xs font-bold mb-1">
                                  Susut Gudang/Bln (desimal)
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
                              <div>
                                <label htmlFor="as-bunga" className="block text-xs font-bold mb-1">
                                  Skema Pembiayaan
                                </label>
                                <select
                                  id="as-bunga"
                                  value={customBungaRate}
                                  onChange={(e) => setCustomBungaRate(e.target.value)}
                                  className="sj-input"
                                >
                                  <option value="0.06">Subsidi S-SRG (6% / tahun)</option>
                                  <option value="0.12">Komersial (12% / tahun)</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="as-pmode" className="block text-xs font-bold mb-1">
                                  Mode Panjar Tandingan
                                </label>
                                <select
                                  id="as-pmode"
                                  value={customPanjarMode}
                                  onChange={(e) => setCustomPanjarMode(e.target.value as 'per_kg' | 'borongan')}
                                  className="sj-input"
                                >
                                  <option value="per_kg">Harga per Kg (Rp/kg)</option>
                                  <option value="borongan">Tebasan Borongan Total (Rp)</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="as-pval" className="block text-xs font-bold mb-1">
                                  {customPanjarMode === 'borongan' ? 'Nilai Tebasan (Rp)' : 'Harga Panjar (Rp/kg)'}
                                </label>
                                <input
                                  id="as-pval"
                                  type="number"
                                  value={customPanjarVal}
                                  onChange={(e) => setCustomPanjarVal(e.target.value)}
                                  className="sj-input tabular-nums"
                                />
                              </div>
                              <div className="sm:col-span-2 lg:col-span-4">
                                <button type="submit" className="sj-btn-primary">
                                  Terapkan Asumsi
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
                        label: `Stok Mandiri: ${s.commodityNama} (${formatKg(s.freeKg)} bebas)`,
                        maxKg: s.freeKg,
                      })),
                      ...readyLots.map((l) => ({
                        key: `lot:${l.id}`,
                        kind: 'lot' as const,
                        id: l.id,
                        commodityKode: l.commodityKode,
                        label: `Lot Poktan: ${l.groupNama} - ${l.commodityNama} (${formatKg(l.terkumpulKg)})`,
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
                        {visibleWarehouses.length > 0 && (
                          <WarehouseMapPanel
                            farmerKabupaten={user.kabupaten}
                            warehouses={visibleWarehouses}
                            selectedId={selectedWhId}
                            onSelect={(w) => setSelectedWhId(w.id)}
                          />
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <section aria-labelledby="judul-gudang-skor" className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h2 id="judul-gudang-skor" className="text-lg font-extrabold">
                                Gudang Terdekat &amp; Skor Kelayakan Fisik
                              </h2>
                              <label htmlFor="flt-srg" className="inline-flex min-h-[40px] items-center gap-2 text-xs font-bold">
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
                                  className="h-4 w-4 accent-[#183D31]"
                                />
                                <span>Hanya Gudang SRG Resmi</span>
                              </label>
                            </div>
                            <div className="sj-card-alt p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                              <div className="sm:col-span-3">
                                <label htmlFor="rent-source" className="block text-xs font-bold mb-1">
                                  Sumber Stok / Lot untuk Sewa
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
                                    <option value="">Belum ada stok bebas atau lot siap diajukan</option>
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
                                <label htmlFor="rent-qty" className="block text-xs font-bold mb-1">
                                  Volume Sewa (kg)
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
                                <label htmlFor="rent-hari" className="block text-xs font-bold mb-1">
                                  Lama Simpan (hari)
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
                                className="sj-btn-outline min-h-[44px]"
                              >
                                Hitung Ulang Skor
                              </button>
                            </div>

                            {visibleWarehouses.length === 0 ? (
                              <StatePanel
                                kind="empty"
                                title="Belum ada gudang memenuhi filter di wilayah ini"
                                message="Perluas pencarian (lepas filter SRG) atau gabungkan stok melalui Lot Kolektif Poktan."
                              />
                            ) : (
                              visibleWarehouses.map((w) => {
                                const selected = w.id === selectedWhId;
                                const isEligible = w.score.isEligible;
                                const submitQty = activeSource ? Math.min(activeSource.maxKg, reqQtyNum) : w.minVolumeKg;
                                const submitHari = Math.max(w.minHari, reqHariNum);
                                const bd = w.score.breakdown;
                                return (
                                  <article
                                    key={w.id}
                                    style={selected ? { borderColor: 'var(--sj-gold)', borderWidth: '2px' } : undefined}
                                    className="sj-card p-5 space-y-2"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <h3 className="text-base font-extrabold">{w.nama}</h3>
                                      <StampBadge
                                        label={isEligible ? `SKOR ${w.score.totalScore}/100` : 'TIDAK MEMENUHI'}
                                        tone={isEligible ? 'ok' : 'warn'}
                                      />
                                    </div>
                                    <p className="tabular-nums text-xs font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {w.kabupaten} (~{w.score.distanceKm} km) · Kosong {formatKg(w.tersediaKg)} · Tarif Rp
                                      {w.tarifPerKgHari}/kg/hari · Min {formatKg(w.minVolumeKg)} ({w.minHari} hari)
                                    </p>
                                    {isEligible && bd && (
                                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1 text-[11px] tabular-nums font-bold">
                                        <span className="sj-card-alt px-2 py-1 rounded">Wajib {bd.fasilitasWajib}/30</span>
                                        <span className="sj-card-alt px-2 py-1 rounded">Kondisi {bd.kondisiDanSrg}/30</span>
                                        <span className="sj-card-alt px-2 py-1 rounded">Jarak {bd.jarak}/15</span>
                                        <span className="sj-card-alt px-2 py-1 rounded">Tarif {bd.tarif}/15</span>
                                        <span className="sj-card-alt px-2 py-1 rounded">Ruang {bd.kapasitas}/10</span>
                                      </div>
                                    )}
                                    {!isEligible && w.score.ineligibleReason && (
                                      <p className="text-xs font-bold" style={{ color: 'var(--sj-danger-ink)' }}>
                                        Kendala: {w.score.ineligibleReason}
                                      </p>
                                    )}
                                    <button
                                      type="button"
                                      disabled={!isEligible || !activeSource}
                                      onClick={async () => {
                                        if (!activeSource) {
                                          setNotice('Tambahkan stok panen terlebih dahulu di tab Stok.');
                                          return;
                                        }
                                        if (submitQty < w.minVolumeKg) {
                                          setNotice(`Volume pengajuan (${formatKg(submitQty)}) masih di bawah batas minimum gudang ${formatKg(w.minVolumeKg)}.`);
                                          return;
                                        }
                                        if (submitQty > activeSource.maxKg) {
                                          setNotice(`Volume melebihi ketersediaan sumber (${formatKg(activeSource.maxKg)}).`);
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
                                            setNotice(`Permintaan sewa ke ${w.nama} terkirim secara atomik.`);
                                            await loadWorkspace(user);
                                            return;
                                          } catch (err: any) {
                                            setNotice(err?.message || 'Gagal mengajukan sewa ke server.');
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
                                            estimasiBiaya: Math.round(submitQty * w.tarifPerKgHari * submitHari),
                                            kontakWa: w.kontakWa,
                                            status: 'diajukan',
                                          },
                                          ...prev,
                                        ]);
                                        setNotice(`Permintaan sewa ${formatKg(submitQty)} ke ${w.nama} diajukan.`);
                                      }}
                                      className="sj-btn-primary mt-2 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      {isEligible ? `Ajukan Sewa Gudang (${formatKg(submitQty)})` : 'Tidak Memenuhi Syarat'}
                                    </button>
                                  </article>
                                );
                              })
                            )}
                          </section>

                          <section aria-labelledby="judul-lot-poktan" className="space-y-3">
                            <h2 id="judul-lot-poktan" className="text-lg font-extrabold">
                              Lot Kolektif Kelompok Tani
                            </h2>
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!joinCode.trim()) {
                                  setNotice('Masukkan kode gabung kelompok tani, misalnya TANIJAYA.');
                                  return;
                                }
                                if (!offlineMode) {
                                  try {
                                    await apiFetch('/api/v1/groups/join', {
                                      method: 'POST',
                                      body: JSON.stringify({ kodeGabung: joinCode.trim().toUpperCase() }),
                                    });
                                    setNotice(`Berhasil bergabung ke kode poktan ${joinCode.toUpperCase()}.`);
                                    await loadWorkspace(user);
                                    return;
                                  } catch (err: any) {
                                    setNotice(err?.message || 'Kode poktan diverifikasi pada mode simulasi.');
                                  }
                                }
                                setNotice(`Terhubung ke kelompok tani dengan kode ${joinCode.toUpperCase()}.`);
                              }}
                              className="sj-card p-4 flex flex-col sm:flex-row gap-2 items-end"
                            >
                              <div className="w-full flex-1">
                                <label htmlFor="kode-poktan" className="block text-xs font-bold mb-1">
                                  Kode Gabung Poktan
                                </label>
                                <input
                                  id="kode-poktan"
                                  type="text"
                                  value={joinCode}
                                  onChange={(e) => setJoinCode(e.target.value)}
                                  placeholder="Contoh: TANIJAYA"
                                  className="sj-input"
                                />
                              </div>
                              <button type="submit" className="sj-btn-outline shrink-0 min-h-[44px]">
                                Gabung Poktan
                              </button>
                            </form>

                            <details className="sj-card p-4">
                              <summary className="text-sm font-extrabold">
                                Buat Kelompok Tani (Poktan) atau Buka Lot Kolektif Baru
                              </summary>
                              <div className="mt-3 space-y-4">
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const nama = newGroupName.trim();
                                    if (nama.length < 3) {
                                      setNotice('Nama kelompok tani minimal 3 karakter.');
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
                                        setNotice(`Poktan ${res.group.nama} dibuat (kode gabung ${res.group.kodeGabung}).`);
                                        await loadWorkspace(user);
                                        return;
                                      } catch (err: any) {
                                        setNotice(err?.message || 'Gagal membuat kelompok tani.');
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
                                    setNotice(`Poktan ${nama} aktif dengan kode gabung ${kode}.`);
                                  }}
                                  className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end"
                                >
                                  <div>
                                    <label htmlFor="grp-nama" className="block text-xs font-bold mb-1">
                                      Nama Poktan Baru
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
                                  <button type="submit" className="sj-btn-outline min-h-[44px]">
                                    Buat Poktan
                                  </button>
                                </form>

                                {groups.some((g) => offlineMode || g.isKetua) && (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      const targetKg = Number(newLotTarget);
                                      const ketuaGroup = groups.find((g) => g.id === newLotGroupId) || groups.find((g) => offlineMode || g.isKetua);
                                      if (!ketuaGroup || !targetKg || targetKg < 500) {
                                        setNotice('Pilih poktan dan isi target lot minimal 500 kg.');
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
                                          setNotice(`Lot Kolektif ${comm.nama} (${formatKg(targetKg)}) dibuka.`);
                                          await loadWorkspace(user);
                                          return;
                                        } catch (err: any) {
                                          setNotice(err?.message || 'Gagal membuka Lot Kolektif.');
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
                                      setNotice(`Lot Kolektif ${comm.nama} (${formatKg(targetKg)}) dibuka pada sesi lokal.`);
                                    }}
                                    className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end pt-3 border-t"
                                    style={{ borderColor: 'var(--sj-border-subtle)' }}
                                  >
                                    <div>
                                      <label htmlFor="lot-grp" className="block text-xs font-bold mb-1">
                                        Poktan Pemilik Lot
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
                                        Komoditas Lot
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
                                        Target Volume (kg)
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
                                    <button type="submit" className="sj-btn-primary min-h-[44px]">
                                      Buka Lot Kolektif
                                    </button>
                                  </form>
                                )}
                              </div>
                            </details>

                            {lots.map((lt) => {
                              const matchingStocks = visibleStocks.filter(
                                (s) => s.freeKg > 0 && s.commodityKode === lt.commodityKode
                              );
                              const chosenStock =
                                matchingStocks.find((s) => s.id === lotContribStock[lt.id]) || matchingStocks[0];
                              const rawQty = lotContribQty[lt.id] ?? '1000';
                              const canContribute = lt.status === 'mengumpulkan' || lt.status === 'siap_ajukan';

                              return (
                                <article key={lt.id} className="sj-card p-5 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-base font-extrabold min-w-0 break-words">
                                      {lt.groupNama} · {lt.commodityNama}
                                    </h3>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <StampBadge label={lt.status.toUpperCase()} tone={lt.status === 'siap_ajukan' ? 'ok' : 'neutral'} />
                                      <StampBadge label={`KODE ${lt.kodeGabung}`} />
                                    </div>
                                  </div>
                                  <p className="tabular-nums text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                                    Terkumpul {formatKg(lt.terkumpulKg)} dari target {formatKg(lt.targetKg)} ({lt.progressPct}%)
                                  </p>
                                  {lt.contributions && lt.contributions.length > 0 && (
                                    <ul className="text-xs space-y-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {lt.contributions.map((c) => (
                                        <li key={c.id}>
                                          - {c.userNama}: {formatKg(c.qtyKg)} ({c.sharePct}% porsi)
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {canContribute && matchingStocks.length > 0 ? (
                                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                                      <div>
                                        <label htmlFor={`lot-st-${lt.id}`} className="block text-xs font-bold mb-1">
                                          Stok Sumber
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
                                              {s.commodityNama} ({formatKg(s.freeKg)} bebas)
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div>
                                        <label htmlFor={`lot-qty-${lt.id}`} className="block text-xs font-bold mb-1">
                                          Setoran (kg)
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
                                            setNotice(`Setoran harus > 0 dan maksimal ${formatKg(chosenStock.freeKg)} (stok bebas Anda).`);
                                            return;
                                          }
                                          if (!offlineMode) {
                                            try {
                                              await apiFetch(`/api/v1/lots/${lt.id}/contribute`, {
                                                method: 'POST',
                                                idempotent: true,
                                                body: JSON.stringify({ stockId: chosenStock.id, qtyKg: qty }),
                                              });
                                              setNotice(`Setoran ${formatKg(qty)} berhasil disimpan ke Lot ${lt.groupNama}.`);
                                              await loadWorkspace(user);
                                              return;
                                            } catch (err: any) {
                                              setNotice(err?.message || 'Gagal menyetor stok ke Lot Kolektif.');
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
                                          setNotice(`Setoran ${formatKg(qty)} dari stok ${chosenStock.commodityNama} ditambahkan ke Lot ${lt.groupNama}.`);
                                        }}
                                        className="sj-btn-outline min-h-[44px]"
                                      >
                                        Setor Stok ke Lot
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="text-xs font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                      {canContribute
                                        ? `Belum ada stok bebas ${lt.commodityNama} untuk disetorkan.`
                                        : 'Lot tidak lagi menerima setoran pada status saat ini.'}
                                    </p>
                                  )}
                                </article>
                              );
                            })}
                          </section>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <section aria-labelledby="judul-bursa-janji" className="space-y-3">
                      <h2 id="judul-bursa-janji" className="text-lg font-extrabold">
                        Bursa Janji Beli Pembeli Siaga
                      </h2>
                      {demands.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada kontrak Janji Beli terbuka"
                          message="Pembeli siaga daerah belum menerbitkan kuota baru untuk komoditas ini."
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
                              label: `Stok Mandiri (${formatKg(s.freeKg)} bebas)`,
                              maxKg: s.freeKg,
                            })),
                            ...matchingLots.map((l) => ({
                              key: `lot:${l.id}`,
                              kind: 'lot' as const,
                              id: l.id,
                              label: `Lot Poktan ${l.groupNama} (${formatKg(l.terkumpulKg)})`,
                              maxKg: l.terkumpulKg,
                            })),
                          ];
                          const chosenSource =
                            saleSources.find((src) => src.key === saleSourceByDemand[d.id]) || saleSources[0];

                          return (
                            <article key={d.id} className="sj-card p-5 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="text-base font-extrabold">
                                  {d.commodityNama} · {d.buyerNama}
                                </h3>
                                <StampBadge label={`${formatRp(d.hargaAcuan)}/kg`} tone="ok" />
                              </div>
                              <p className="tabular-nums text-xs font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
                                Sisa kuota {formatKg(d.sisaKuotaKg)} · Dibutuhkan sebelum {d.dibutuhkanPada}
                              </p>
                              {saleSources.length > 0 && (
                                <div>
                                  <label htmlFor={`sale-src-${d.id}`} className="block text-xs font-bold mb-1">
                                    Sumber Penawaran Jual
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
                                    setNotice(
                                      `Belum ada stok bebas atau Lot Poktan siap jual untuk ${d.commodityNama}.`
                                    );
                                    return;
                                  }
                                  const offerKg = Math.min(chosenSource.maxKg, d.sisaKuotaKg);
                                  if (offerKg <= 0) {
                                    setNotice('Kuota pembeli sudah penuh atau volume tidak mencukupi.');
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
                                        `Penawaran jual ${formatKg(offerKg)} berhasil dikirim ke ${d.buyerNama}.`
                                      );
                                      await loadWorkspace(user);
                                      return;
                                    } catch (err: any) {
                                      setNotice(err?.message || 'Gagal mengirim penawaran jual.');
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
                                  setNotice(
                                    `Penawaran jual ${formatKg(offerKg)} diajukan ke ${d.buyerNama}.`
                                  );
                                }}
                                className="sj-btn-primary min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {chosenSource
                                  ? `Ajukan Jual (${formatKg(Math.min(chosenSource.maxKg, d.sisaKuotaKg))})`
                                  : `Belum Ada Stok/Lot ${d.commodityNama}`}
                              </button>
                            </article>
                          );
                        })
                      )}
                    </section>

                    <section aria-labelledby="judul-riwayat-pengajuan" className="space-y-3">
                      <h2 id="judul-riwayat-pengajuan" className="text-lg font-extrabold">
                        Status Pengajuan Sewa &amp; Penjualan
                      </h2>
                      {rentals.length === 0 && sales.length === 0 ? (
                        <StatePanel
                          kind="empty"
                          title="Belum ada pengajuan aktif"
                          message="Pilih gudang di tab Gudang atau ajukan penawaran pada daftar Janji Beli di sebelah kiri."
                        />
                      ) : (
                        <div className="space-y-3">
                          {rentals.map((r) => (
                            <article key={r.id} className="sj-card p-4 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold">
                                  Sewa {r.warehouseNama} ({formatKg(r.qtyKg)} · {r.hari} hari)
                                </span>
                                <StampBadge label={r.status.toUpperCase()} tone={r.status === 'ditolak' || r.status === 'dibatalkan' ? 'warn' : 'ok'} />
                              </div>
                              {r.status === 'ditolak' && r.alasanTolak && (
                                <p className="text-xs font-bold" style={{ color: 'var(--sj-danger-ink)' }}>
                                  Alasan ditolak: {r.alasanTolak}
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
                                      setNotice('Pengajuan sewa dibatalkan dan kapasitas/stok dipulihkan.');
                                    }}
                                    className="sj-btn-outline text-xs"
                                  >
                                    Batalkan Pengajuan
                                  </button>
                                )}
                                {(r.status === 'diterima' || r.status === 'selesai') && r.kontakWa && (
                                  <a
                                    href={`https://wa.me/${r.kontakWa}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="sj-btn-primary text-xs"
                                  >
                                    Hubungi Gudang via WhatsApp
                                  </a>
                                )}
                              </div>
                            </article>
                          ))}
                          {sales.map((s) => (
                            <article key={s.id} className="sj-card p-4 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold">
                                  Jual {s.commodityNama} ({formatKg(s.qtyKg)} @ {formatRp(s.hargaTawar)}/kg)
                                </span>
                                <StampBadge label={s.status.toUpperCase()} tone={s.status === 'ditolak' || s.status === 'dibatalkan' ? 'warn' : 'ok'} />
                              </div>
                              {s.status === 'ditolak' && s.alasanTolak && (
                                <p className="text-xs font-bold" style={{ color: 'var(--sj-danger-ink)' }}>
                                  Alasan ditolak: {s.alasanTolak}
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
                                      setNotice('Penawaran jual dibatalkan dan alokasi stok dilepaskan.');
                                    }}
                                    className="sj-btn-outline text-xs"
                                  >
                                    Batalkan Penawaran
                                  </button>
                                )}
                                {(s.status === 'diterima' || s.status === 'selesai') && s.buyerNoWa && (
                                  <a
                                    href={`https://wa.me/${s.buyerNoWa}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="sj-btn-primary text-xs"
                                  >
                                    Hubungi Pembeli via WhatsApp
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
                  <section aria-labelledby="judul-antrean-sewa" className="space-y-3">
                    <h2 id="judul-antrean-sewa" className="text-lg font-extrabold">
                      Antrean Permintaan Sewa Gudang Masuk
                    </h2>
                    {rentals.length === 0 ? (
                      <StatePanel
                        kind="empty"
                        title="Belum ada pengajuan sewa masuk"
                        message="Saat petani atau kelompok tani mengajukan penitipan gabah atau jagung, daftar persetujuan muncul di sini."
                        actionLabel="Simulasikan Pengajuan Masuk"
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
                            <h3 className="text-base font-extrabold">
                              {r.requesterNama} · {r.warehouseNama}
                            </h3>
                            <p className="tabular-nums text-xs font-semibold mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                              Volume {formatKg(r.qtyKg)} · Durasi {r.hari} hari · Status: {r.status.toUpperCase()}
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
                                    setNotice(`Pengajuan sewa ${r.requesterNama} diterima secara atomik.`);
                                  }}
                                  className="sj-btn-primary"
                                >
                                  Terima Sewa
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !r.id.startsWith('rn-sim-')) {
                                      await apiFetch(`/api/v1/rentals/${r.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'tolak', reason: 'Kapasitas blok sedang dijadwalkan ulang' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineRentalAction(r, 'tolak');
                                    }
                                    setNotice(`Pengajuan sewa ${r.requesterNama} ditolak dan stok petani dilepas.`);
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
                                  setNotice(`Penyimpanan ${r.requesterNama} ditandai selesai.`);
                                }}
                                className="sj-btn-outline"
                              >
                                Tandai Selesai
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </section>

                  <section aria-labelledby="judul-kelola-gudang" className="space-y-4">
                    <h2 id="judul-kelola-gudang" className="text-lg font-extrabold">
                      Kelola Kapasitas &amp; 6 Ceklis Fisik Gudang
                    </h2>
                    <details className="sj-card p-4">
                      <summary className="text-sm font-extrabold">
                        Daftarkan Gudang Baru (Lumbung / SRG)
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
                            setNotice('Nama gudang (>= 3 karakter) dan kapasitas > 0 kg wajib diisi.');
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
                              setNotice(`Gudang ${nama} berhasil didaftarkan.`);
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
                              komoditasDiterima: payload.komoditasDiterima,
                              kontakWa: payload.kontakWa,
                              checklist: payload.checklist,
                              score: { isEligible: true, totalScore: newWhIsSrg ? 92 : 84, distanceKm: 5 },
                            },
                            ...prev,
                          ]);
                          setNewWhNama('');
                          setNotice(`Gudang ${nama} ditambahkan pada sesi lokal.`);
                        }}
                        className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                      >
                        <div className="sm:col-span-2">
                          <label htmlFor="nwh-nama" className="block text-xs font-bold mb-1">
                            Nama Gudang
                          </label>
                          <input
                            id="nwh-nama"
                            type="text"
                            value={newWhNama}
                            onChange={(e) => setNewWhNama(e.target.value)}
                            placeholder="Lumbung Koperasi Cilacap"
                            className="sj-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-kab" className="block text-xs font-bold mb-1">
                            Kabupaten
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
                            min={1000}
                            value={newWhCap}
                            onChange={(e) => setNewWhCap(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="nwh-tarif" className="block text-xs font-bold mb-1">
                            Tarif (Rp/kg/hari)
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
                            Min Volume (kg)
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
                          <label htmlFor="nwh-minh" className="block text-xs font-bold mb-1">
                            Min Durasi (hari)
                          </label>
                          <input
                            id="nwh-minh"
                            type="number"
                            value={newWhMinHari}
                            onChange={(e) => setNewWhMinHari(e.target.value)}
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
                        <label htmlFor="nwh-srg" className="sm:col-span-2 inline-flex min-h-[44px] items-center gap-2 text-xs font-bold">
                          <input
                            id="nwh-srg"
                            type="checkbox"
                            checked={newWhIsSrg}
                            onChange={(e) => setNewWhIsSrg(e.target.checked)}
                            className="h-4 w-4 accent-[#183D31]"
                          />
                          <span>Gudang SRG Resmi (Bappebti / Perbankan S-SRG)</span>
                        </label>
                        <div className="sm:col-span-2">
                          <button type="submit" className="sj-btn-primary">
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
                              <h3 className="text-base font-extrabold">{w.nama}</h3>
                              <StampBadge label={w.isSrg ? 'SRG RESMI' : 'MITRA'} tone="ok" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label htmlFor={`wh-cap-${w.id}`} className="block text-xs font-bold mb-1">
                                  Kapasitas Tersedia (kg)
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
                                  Tarif Sewa (Rp/kg/hari)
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
                                  className="inline-flex min-h-[40px] items-center gap-2 text-xs font-semibold"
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
                                    className="h-4 w-4 accent-[#183D31]"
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
                                    setNotice(`Profil & ceklis ${w.nama} diperbarui di server.`);
                                    await loadWorkspace(user);
                                    return;
                                  } catch {
                                    // Perbarui daftar lokal jika mode simulasi.
                                  }
                                }
                                setWarehouses((prev) =>
                                  prev.map((x) =>
                                    x.id === w.id
                                      ? { ...x, tersediaKg: avail, tarifPerKgHari: tarif, checklist: draft.checklist }
                                      : x
                                  )
                                );
                                setNotice(`Profil & ceklis ${w.nama} diperbarui.`);
                              }}
                              className="sj-btn-primary"
                            >
                              Simpan Profil &amp; Ceklis Gudang
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                </div>
              ) : user.role === 'pembeli' ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section aria-labelledby="judul-buat-janji" className="sj-card p-5">
                    <h2 id="judul-buat-janji" className="text-lg font-extrabold">
                      Terbitkan Kontrak Janji Beli Baru
                    </h2>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const qty = Number(newDemandQty);
                        const prc = Number(newDemandPrice);
                        if (!qty || qty < 500 || !prc || prc < 1000) {
                          setNotice('Isi kuota minimal 500 kg dan harga acuan yang wajar.');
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
                            setNotice('Kontrak Janji Beli berhasil diterbitkan.');
                            await loadWorkspace(user);
                            return;
                          } catch {
                            // Lanjut simpan di daftar lokal sesi.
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
                        setNotice('Kontrak Janji Beli baru ditambahkan.');
                      }}
                      className="mt-3 space-y-3"
                    >
                      <div>
                        <label htmlFor="dm-kode" className="block text-xs font-bold mb-1">
                          Komoditas Dibutuhkan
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
                          <label htmlFor="dm-qty" className="block text-xs font-bold mb-1">
                            Target Kuota Serap (kg)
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
                          <label htmlFor="dm-price" className="block text-xs font-bold mb-1">
                            Harga Acuan Pembelian (Rp/kg)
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
                          <label htmlFor="dm-date" className="block text-xs font-bold mb-1">
                            Dibutuhkan Sebelum Tanggal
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
                          <label htmlFor="dm-kab" className="block text-xs font-bold mb-1">
                            Kabupaten Penyerahan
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
                          <label htmlFor="dm-ka" className="block text-xs font-bold mb-1">
                            Batas Kadar Air Maks (%)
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
                          <label htmlFor="dm-cat" className="block text-xs font-bold mb-1">
                            Syarat Mutu Khusus
                          </label>
                          <input
                            id="dm-cat"
                            type="text"
                            value={newDemandCatatan}
                            onChange={(e) => setNewDemandCatatan(e.target.value)}
                            placeholder="Bersih bebas jamur, standar RMU"
                            className="sj-input"
                          />
                        </div>
                      </div>
                      <button type="submit" className="sj-btn-primary w-full">
                        Terbitkan Janji Beli
                      </button>
                    </form>
                  </section>

                  <section aria-labelledby="judul-penawaran-petani" className="space-y-3">
                    <h2 id="judul-penawaran-petani" className="text-lg font-extrabold">
                      Penawaran Masuk dari Petani &amp; Poktan
                    </h2>
                    {sales.length === 0 ? (
                      <StatePanel
                        kind="empty"
                        title="Belum ada penawaran masuk"
                        message="Penawaran pasokan petani pada kontrak Janji Beli Anda akan tampil di panel ini."
                        actionLabel="Simulasikan Penawaran Petani"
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
                            <h3 className="text-base font-extrabold">
                              {s.sellerNama} · {s.commodityNama}
                            </h3>
                            <p className="tabular-nums text-xs font-semibold mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                              {formatKg(s.qtyKg)} @ {formatRp(s.hargaTawar)}/kg · Status: {s.status.toUpperCase()}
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
                                    setNotice(`Penawaran dari ${s.sellerNama} diterima.`);
                                  }}
                                  className="sj-btn-primary"
                                >
                                  Terima Penawaran
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!offlineMode && !s.id.startsWith('sl-sim-')) {
                                      await apiFetch(`/api/v1/sales/${s.id}/respond`, {
                                        method: 'POST',
                                        body: JSON.stringify({ action: 'tolak', reason: 'Jadwal kirim tidak sesuai' }),
                                      });
                                      await loadWorkspace(user);
                                    } else {
                                      applyOfflineSaleAction(s, 'tolak');
                                    }
                                    setNotice(`Penawaran dari ${s.sellerNama} ditolak.`);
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
                                  setNotice(`Transaksi dengan ${s.sellerNama} ditandai selesai.`);
                                }}
                                className="sj-btn-primary"
                              >
                                Tandai Selesai
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </section>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section aria-labelledby="judul-admin-komoditas" className="sj-card p-5 space-y-4">
                    <h2 id="judul-admin-komoditas" className="text-lg font-extrabold">
                      Tambah Komoditas Baru Tanpa Ubah Skema Tabel
                    </h2>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newCommKode.trim() || !newCommNama.trim()) {
                          setNotice('Isi kode singkat dan nama lengkap komoditas.');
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
                            setNotice(`Komoditas ${nama} berhasil didaftarkan.`);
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
                        setNotice(`Komoditas ${nama} ditambahkan ke katalog aktif.`);
                      }}
                      className="space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="adm-kode" className="block text-xs font-bold mb-1">
                            Kode Komoditas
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
                          <label htmlFor="adm-nama" className="block text-xs font-bold mb-1">
                            Nama Komoditas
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
                          <label htmlFor="adm-harga" className="block text-xs font-bold mb-1">
                            Harga Awal Acuan (Rp/kg)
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
                          <label htmlFor="adm-ka" className="block text-xs font-bold mb-1">
                            Batas Kadar Air Simpan (%)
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
                        <div>
                          <label htmlFor="adm-srumah" className="block text-xs font-bold mb-1">
                            Susut Simpan Rumah/Bln
                          </label>
                          <input
                            id="adm-srumah"
                            type="number"
                            step="0.001"
                            value={newCommSusutRumah}
                            onChange={(e) => setNewCommSusutRumah(e.target.value)}
                            className="sj-input tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-fas" className="block text-xs font-bold mb-1">
                            Fasilitas Wajib (pisah koma)
                          </label>
                          <input
                            id="adm-fas"
                            type="text"
                            value={newCommFasilitas}
                            onChange={(e) => setNewCommFasilitas(e.target.value)}
                            className="sj-input"
                          />
                        </div>
                      </div>
                      <button type="submit" className="sj-btn-primary">
                        Daftarkan Komoditas
                      </button>
                    </form>
                  </section>

                  <section aria-labelledby="judul-katalog-aktif" className="space-y-3">
                    <h2 id="judul-katalog-aktif" className="text-lg font-extrabold">
                      Standar Mutu Komoditas Aktif ({commodities.length})
                    </h2>
                    {healthInfo && (
                      <div className="sj-card-alt p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <StampBadge
                              label={healthInfo.status === 'ready' ? 'LIVE API READY' : 'MODE OFFLINE'}
                              tone={healthInfo.status === 'ready' ? 'ok' : 'warn'}
                            />
                            <span className="text-xs font-extrabold break-words">
                              {healthInfo.architecture}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadWorkspace(user)}
                            className="sj-btn-outline px-3 py-1 text-xs min-h-[44px]"
                          >
                            Muat Ulang
                          </button>
                        </div>

                        {healthInfo.counts && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                            {[
                              ['Pengguna', healthInfo.counts.users],
                              ['Komoditas', healthInfo.counts.commodities],
                              ['Gudang', healthInfo.counts.warehouses],
                              ['Janji Beli', healthInfo.counts.demands],
                            ].map(([label, val]) => (
                              <div
                                key={String(label)}
                                className="rounded-lg border px-3 py-2"
                                style={{ backgroundColor: 'var(--sj-surface)', borderColor: 'var(--sj-border-subtle)' }}
                              >
                                <span className="block text-[11px] font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
                                  {label}
                                </span>
                                <strong className="text-sm font-black">{val ?? '-'}</strong>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] font-semibold tabular-nums" style={{ color: 'var(--sj-ink-muted)' }}>
                          {typeof healthInfo.uptimeSec === 'number' && (
                            <span>
                              Uptime:{' '}
                              {healthInfo.uptimeSec >= 3600
                                ? `${Math.floor(healthInfo.uptimeSec / 3600)}j ${Math.floor((healthInfo.uptimeSec % 3600) / 60)}m`
                                : healthInfo.uptimeSec >= 60
                                  ? `${Math.floor(healthInfo.uptimeSec / 60)}m ${healthInfo.uptimeSec % 60}dtk`
                                  : `${healthInfo.uptimeSec}dtk`}
                            </span>
                          )}
                          {typeof healthInfo.cacheActiveEntries === 'number' && (
                            <span>Cache TTL: {healthInfo.cacheActiveEntries} kunci</span>
                          )}
                          {healthInfo.pool && (
                            <span>
                              Pool DB: {healthInfo.pool.acquiredConns ?? 0}/{healthInfo.pool.totalConns ?? 0} aktif,{' '}
                              {healthInfo.pool.idleConns ?? 0} idle (maks {healthInfo.pool.maxConns ?? 0})
                            </span>
                          )}
                        </div>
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
                        <article key={c.id} className="sj-card p-4 space-y-3">
                          <h3 className="text-sm font-extrabold">
                            {c.nama} ({c.kode})
                          </h3>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div>
                              <label htmlFor={`cm-ka-${c.id}`} className="block text-[11px] font-bold mb-1">
                                Maks KA (%)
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
                              <label htmlFor={`cm-kot-${c.id}`} className="block text-[11px] font-bold mb-1">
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
                              <label htmlFor={`cm-rsk-${c.id}`} className="block text-[11px] font-bold mb-1">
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
                              <label htmlFor={`cm-dr-${c.id}`} className="block text-[11px] font-bold mb-1">
                                Biaya Jemur (Rp/kg)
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
                              <label htmlFor={`cm-su-${c.id}`} className="block text-[11px] font-bold mb-1">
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
                              <label htmlFor={`cm-sr-${c.id}`} className="block text-[11px] font-bold mb-1">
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
                              <label htmlFor={`cm-tm-${c.id}`} className="block text-[11px] font-bold mb-1">
                                Tarif Murah (Rp)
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
                              <label htmlFor={`cm-tx-${c.id}`} className="block text-[11px] font-bold mb-1">
                                Tarif Mahal (Rp)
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
                                  setNotice(`Parameter JSONB ${c.nama} disimpan dan cache di-invalidate.`);
                                  await loadWorkspace(user);
                                  return;
                                } catch (err: any) {
                                  setNotice(err?.message || 'Gagal memperbarui komoditas di server.');
                                  return;
                                }
                              }
                              setCommodities((prev) =>
                                prev.map((x) => (x.id === c.id ? { ...x, params: nextParams } : x))
                              );
                              setNotice(`Parameter ${c.nama} diperbarui pada katalog sesi.`);
                            }}
                            className="sj-btn-outline text-xs"
                          >
                            Simpan Parameter
                          </button>
                        </article>
                      );
                    })}
                  </section>
                </div>
              )}
            </main>
          </div>

          {user.role === 'petani' && (
            <nav
              aria-label="Navigasi bawah petani ponsel"
              style={{ backgroundColor: 'var(--sj-frame)' }}
              className="fixed bottom-0 inset-x-0 z-30 flex sm:hidden items-center justify-around border-t border-white/15 pb-[env(safe-area-inset-bottom)]"
            >
              {[
                { id: 'stok' as const, label: 'Stok & Impas', icon: 'grain' as const },
                { id: 'gudang' as const, label: 'Gudang & Lot', icon: 'barn' as const },
                { id: 'pasar' as const, label: 'Janji Beli', icon: 'handshake' as const },
              ].map((item) => {
                const active = petaniTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setPetaniTab(item.id)}
                    style={{ color: active ? 'var(--sj-gold-text)' : '#C2D6C4' }}
                    className="flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11.5px] font-extrabold"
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
            className="hidden sm:block border-t border-white/15 px-6 py-4 text-xs text-[#C2D6C4]"
          >
            <div className="mx-auto max-w-[1360px] flex items-center justify-between">
              <span>SimpanJual · Ruang Kerja Lintas Peran Pascapanen</span>
              <span>{offlineMode ? 'Mode Simulasi Mandiri' : 'Go Modular Monolith + PostgreSQL'}</span>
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
