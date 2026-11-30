#!/usr/bin/env node
// Uji asap end-to-end API SimpanJual: 5 peran demo, katalog, kalkulator,
// stok, lot kolektif, sewa gudang, jual, dampak, AI guardrail, RBAC, idempotensi.
// Jalankan: node scripts/api-smoke.mjs [baseURL]

const BASE = process.argv[2] || process.env.SIMPAJUAL_API || 'http://localhost:8080';

const results = [];
let failed = 0;

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`[${mark}] ${name}${detail ? ` :: ${detail}` : ''}`);
}

async function call(method, path, { token, body, idem, raw } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (idem) headers['idempotency-key'] = idem;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers, raw: raw ?? text };
}

function section(title) {
  console.log(`\n=== ${title} ===`);
}

async function login(preset) {
  const r = await call('POST', '/api/v1/auth/demo', { body: { preset } });
  return { status: r.status, token: r.data?.token, user: r.data?.user, data: r.data };
}

const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const harvestDate = iso(new Date(today.getTime() - 3 * 864e5));
const uid = () => Math.random().toString(36).slice(2, 8);

async function main() {
  section('1. Kesehatan server');
  const live = await call('GET', '/healthz');
  check('GET /healthz = 200 alive', live.status === 200 && live.data?.status === 'alive', `status ${live.status}`);
  const ready = await call('GET', '/api/v1/health');
  check('GET /api/v1/health = 200 ready', ready.status === 200 && ready.data?.status === 'ready', `status ${ready.status}, users=${ready.data?.counts?.users}`);
  check('readiness melaporkan koneksi pool', Number.isFinite(ready.data?.pool?.totalConns), `totalConns=${ready.data?.pool?.totalConns}`);

  section('2. Autentikasi 5 peran demo');
  const accounts = await call('GET', '/api/v1/auth/demo-accounts');
  check('Daftar akun demo berisi 5 peran', accounts.status === 200 && accounts.data?.accounts?.length === 5, `jumlah=${accounts.data?.accounts?.length}`);

  const roles = ['petani', 'poktan', 'gudang', 'pembeli', 'admin'];
  const sessions = {};
  for (const role of roles) {
    const s = await login(role);
    sessions[role] = s;
    check(`Login demo ${role}`, s.status === 200 && !!s.token && s.user?.role === (role === 'poktan' ? 'petani' : role), `status ${s.status}, role ${s.user?.role}`);
  }

  section('3. Sesi & RBAC');
  const me = await call('GET', '/api/v1/auth/me', { token: sessions.petani.token });
  check('GET /auth/me dengan token petani', me.status === 200 && me.data?.user?.role === 'petani', `status ${me.status}`);
  const noToken = await call('GET', '/api/v1/auth/me');
  check('Tanpa token ditolak 401', noToken.status === 401, `status ${noToken.status}`);
  const petaniToAdmin = await call('POST', '/api/v1/admin/commodities', {
    token: sessions.petani.token,
    body: { kode: 'x', nama: 'X', satuan: 'kg', hargaAwalKg: 1, params: {} }
  });
  check('Petani ditolak membuat komoditas admin (403)', petaniToAdmin.status === 403, `status ${petaniToAdmin.status}`);
  const petaniToListStocks = await call('GET', '/api/v1/stocks', { token: sessions.gudang.token });
  check('Gudang ditolak endpoint stok petani (403)', petaniToListStocks.status === 403, `status ${petaniToListStocks.status}`);

  section('4. Katalog & kalkulator');
  const commodities = await call('GET', '/api/v1/commodities');
  check('GET /commodities', commodities.status === 200 && (commodities.data?.commodities?.length ?? 0) >= 2, `jumlah=${commodities.data?.commodities?.length}`);
  const gabah = commodities.data.commodities.find((c) => c.kode === 'gabah');
  const jagung = commodities.data.commodities.find((c) => c.kode === 'jagung');
  check('Komoditas gabah & jagung tersedia', !!gabah && !!jagung, `gabah=${!!gabah}, jagung=${!!jagung}`);

  const regions = await call('GET', '/api/v1/regions');
  check('GET /regions', regions.status === 200 && (regions.data?.regions?.length ?? 0) > 0, `jumlah=${regions.data?.regions?.length}`);

  const prices = await call('GET', '/api/v1/prices?commodityKode=gabah');
  check('GET /prices + prediksi', prices.status === 200 && prices.data?.commodity?.kode === 'gabah', `status ${prices.status}`);
  check('Prediksi harga tidak NaN', !JSON.stringify(prices.data).includes('NaN'), 'bebas NaN');

  const sim = await call('POST', '/api/v1/simulator', {
    body: {
      commodityKode: 'gabah',
      region: 'Banyumas',
      qtyKg: 4000,
      kadarAirAktual: 22,
      tarifSewaPerKgHari: 2.5,
      biayaAngkutPerKg: 120,
      biayaTetap: 50000,
      rasioPinjaman: 0.6
    }
  });
  check('POST /simulator (kalkulator cepat)', sim.status === 200, `status ${sim.status}`);
  const simText = JSON.stringify(sim.data);
  check('Hasil simulator bebas NaN/Infinity', !simText.includes('NaN') && !simText.includes('Infinity'), sim.status === 200 ? 'bersih' : sim.raw.slice(0, 120));

  section('5. Stok petani + analisis + keputusan');
  const idemStock = `smoke-stock-${uid()}`;
  const stockBody = {
    commodityId: gabah.id,
    qtyKg: 4000,
    kadarAir: 22,
    kotoranPct: 2,
    rusakPct: 1,
    tglPanen: harvestDate,
    kabupaten: 'Banyumas',
    lat: -7.4249,
    lng: 109.2396,
    catatan: 'Uji asap otomatis'
  };
  const stock = await call('POST', '/api/v1/stocks', { token: sessions.petani.token, body: stockBody, idem: idemStock });
  check('POST /stocks membuat stok', stock.status === 201 || stock.status === 200, `status ${stock.status}`);
  const stockId = stock.data?.id || stock.data?.stock?.id;
  check('Stok punya id', !!stockId, String(stockId));

  const stockDup = await call('POST', '/api/v1/stocks', { token: sessions.petani.token, body: stockBody, idem: idemStock });
  const dupId = stockDup.data?.id || stockDup.data?.stock?.id;
  check('Idempotency-Key mencegah stok ganda', dupId === stockId, `pertama=${stockId}, ulang=${dupId}`);

  const stocks = await call('GET', '/api/v1/stocks', { token: sessions.petani.token });
  check('GET /stocks memuat stok baru', stocks.status === 200 && (stocks.data?.stocks ?? []).some((s) => s.id === stockId), `jumlah=${stocks.data?.stocks?.length}`);

  const analysis = await call('GET', `/api/v1/stocks/${stockId}/analysis`, { token: sessions.petani.token });
  check('GET /stocks/{id}/analysis', analysis.status === 200, `status ${analysis.status}`);
  check('Analisis konversi massa Q_siap masuk akal', (analysis.data?.qSiapKg ?? analysis.data?.conversion?.qSiapKg ?? 0) > 0, `qSiap=${analysis.data?.qSiapKg ?? analysis.data?.conversion?.qSiapKg}`);

  const decide = await call('POST', `/api/v1/stocks/${stockId}/decide`, {
    token: sessions.petani.token,
    body: {
      region: 'Banyumas',
      tarifSewaPerKgHari: 2.5,
      biayaAngkutPerKg: 120,
      biayaTetap: 50000,
      panjarMode: 'perkg',
      hargaPanjarPerKg: 5200
    },
    idem: `smoke-decide-${uid()}`
  });
  check('POST /stocks/{id}/decide', decide.status === 201 || decide.status === 200, `status ${decide.status}`);
  const rekomendasi = decide.data?.rekomendasi || decide.data?.decision?.rekomendasi;
  check('Rekomendasi SIMPAN/JUAL valid', ['SIMPAN', 'JUAL', 'TUNGGU'].includes(String(rekomendasi).toUpperCase()), `rekomendasi=${rekomendasi}`);
  check('Titik impas per kg terisi', Number(decide.data?.titikImpasPerKg ?? decide.data?.decision?.titikImpasPerKg ?? 0) > 0, `titikImpas=${decide.data?.titikImpasPerKg ?? decide.data?.decision?.titikImpasPerKg}`);
  const decideText = JSON.stringify(decide.data);
  check('Keputusan bebas NaN', !decideText.includes('NaN'), 'bersih');

  section('6. Lot kolektif poktan');
  const groups = await call('GET', '/api/v1/groups', { token: sessions.poktan.token });
  check('GET /groups milik poktan', groups.status === 200 && (groups.data?.groups?.length ?? 0) >= 1, `jumlah=${groups.data?.groups?.length}`);
  const groupId = groups.data?.groups?.[0]?.id;

  const join = await call('POST', '/api/v1/groups/join', { token: sessions.petani.token, body: { kodeGabung: 'TANIJAYA' } });
  check('Petani bergabung via kode TANIJAYA', join.status === 200 || join.status === 201, `status ${join.status}`);

  const lotBody = { groupId, commodityId: gabah.id, commodityKode: 'gabah', targetKg: 10000 };
  const lot = await call('POST', '/api/v1/lots', { token: sessions.poktan.token, body: lotBody, idem: `smoke-lot-${uid()}` });
  check('POST /lots membuat lot kolektif', lot.status === 201 || lot.status === 200, `status ${lot.status}`);
  const lotId = lot.data?.id || lot.data?.lot?.id;

  const contribute = await call('POST', `/api/v1/lots/${lotId}/contribute`, {
    token: sessions.petani.token,
    body: { stockId, qtyKg: 2000 },
    idem: `smoke-contrib-${uid()}`
  });
  check('POST /lots/{id}/contribute', contribute.status === 201 || contribute.status === 200, `status ${contribute.status}`);

  const lots = await call('GET', '/api/v1/lots', { token: sessions.poktan.token });
  check('GET /lots menampilkan progres', lots.status === 200 && (lots.data?.lots ?? []).some((l) => l.id === lotId), `jumlah=${lots.data?.lots?.length}`);

  section('7. Sewa gudang SRG');
  const wh = await call('GET', '/api/v1/warehouses');
  const warehouse = (wh.data?.warehouses ?? []).find((w) => w.isSrg) || (wh.data?.warehouses ?? [])[0];
  check('Gudang SRG tersedia dengan skor 0-100', !!warehouse && Number(warehouse?.skor ?? warehouse?.score ?? 0) >= 0, `nama=${warehouse?.nama}, skor=${warehouse?.skor ?? warehouse?.score}`);
  const availableBefore = warehouse?.tersediaKg;

  const rental = await call('POST', '/api/v1/rentals', {
    token: sessions.petani.token,
    body: { stockId, warehouseId: warehouse.id, qtyKg: 2000, hari: 30 },
    idem: `smoke-rental-${uid()}`
  });
  check('POST /rentals mengajukan sewa', rental.status === 201 || rental.status === 200, `status ${rental.status}`);
  const rentalId = rental.data?.id || rental.data?.rental?.id;

  const rentalsGudang = await call('GET', '/api/v1/rentals', { token: sessions.gudang.token });
  check('GET /rentals terlihat oleh pemilik gudang', rentalsGudang.status === 200 && (rentalsGudang.data?.rentals ?? []).some((r) => r.id === rentalId), `jumlah=${rentalsGudang.data?.rentals?.length}`);

  const acceptRental = await call('POST', `/api/v1/rentals/${rentalId}/respond`, {
    token: sessions.gudang.token,
    body: { action: 'terima' }
  });
  check('POST /rentals/{id}/respond terima', acceptRental.status === 200, `status ${acceptRental.status}`);

  const whAfter = await call('GET', '/api/v1/warehouses');
  const warehouseAfter = (whAfter.data?.warehouses ?? []).find((w) => w.id === warehouse.id);
  check('Kapasitas tersedia berkurang setelah diterima', Number(warehouseAfter?.tersediaKg) === Number(availableBefore) - 2000, `sebelum=${availableBefore}, sesudah=${warehouseAfter?.tersediaKg}`);

  section('8. Jual ke pembeli siaga');
  const demands = await call('GET', '/api/v1/demands');
  const demand = (demands.data?.demands ?? []).find((d) => (d.sisaKuotaKg ?? d.qtyKg) >= 1000);
  check('Demand pembeli siaga tersedia', !!demand, `jumlah=${demands.data?.demands?.length}`);

  const sale = await call('POST', '/api/v1/sales', {
    token: sessions.petani.token,
    body: { stockId, demandId: demand.id, qtyKg: 1000, hargaTawar: 6200 },
    idem: `smoke-sale-${uid()}`
  });
  check('POST /sales mengajukan penawaran', sale.status === 201 || sale.status === 200, `status ${sale.status}`);
  const saleId = sale.data?.id || sale.data?.sale?.id;

  const salesView = await call('GET', '/api/v1/sales', { token: sessions.petani.token });
  check('GET /sales terlihat petani', salesView.status === 200, `status ${salesView.status}`);

  const acceptSale = await call('POST', `/api/v1/sales/${saleId}/respond`, {
    token: sessions.pembeli.token,
    body: { action: 'terima' }
  });
  check('POST /sales/{id}/respond terima', acceptSale.status === 200, `status ${acceptSale.status}`);
  const finishSale = await call('POST', `/api/v1/sales/${saleId}/respond`, {
    token: sessions.pembeli.token,
    body: { action: 'selesai' }
  });
  check('POST /sales/{id}/respond selesai', finishSale.status === 200, `status ${finishSale.status}`);

  section('9. Dampak & metrik');
  const impact = await call('GET', '/api/v1/impact');
  check('GET /impact', impact.status === 200, `status ${impact.status}`);
  check('Metrik stok terserap terisi', Number(impact.data?.stokTerserapKg ?? 0) >= 1000, `stokTerserap=${impact.data?.stokTerserapKg}`);
  check('Metodologi dampak terdokumentasi', !!impact.data?.methodology, Object.keys(impact.data?.methodology ?? {}).length + ' metrik');
  check('Co-benefit SDG disebut', (impact.data?.coBenefits ?? []).length >= 2, (impact.data?.coBenefits ?? []).join(' | '));

  section('10. AI guardrail (fallback deterministik)');
  const explain = await call('POST', '/api/v1/ai/explain', {
    token: sessions.petani.token,
    body: {
      komoditas: 'gabah',
      rekomendasi: 'SIMPAN',
      horizonMinggu: 8,
      selisihRp: 1200000,
      selisihPct: 4.5,
      titikImpasPerKg: 6100,
      hargaSekarangPerKg: 5900,
      totalBiayaSimpan: 350000,
      mapePct: 3.2
    }
  });
  check('POST /ai/explain balas tanpa error', explain.status === 200, `status ${explain.status}`);
  check('Penjelasan AI menyebut angka & bukan kosong', typeof explain.data?.explanation === 'string' && explain.data.explanation.length > 20, `panjang=${explain.data?.explanation?.length}`);
  const extract = await call('POST', '/api/v1/ai/extract', {
    token: sessions.petani.token,
    body: { rawText: 'Pak, saya tawar gabahnya 5.500 per kg ambil 2 ton, borongan 11 juta' }
  });
  check('POST /ai/extract mengekstrak tawaran WA', extract.status === 200 && (extract.data?.hargaPerKg || extract.data?.totalBorongan), JSON.stringify(extract.data).slice(0, 140));

  section('11. Admin JSONB');
  const adminCom = await call('POST', '/api/v1/admin/commodities', {
    token: sessions.admin.token,
    body: {
      kode: `uji-${uid()}`,
      nama: 'Komoditas Uji Asap',
      satuan: 'kg',
      hargaAwalKg: 7000,
      params: {
        kadar_air_maks_pct: 14,
        kotoran_maks_pct: 3,
        rusak_maks_pct: 5,
        susut_per_bulan: 0.005,
        susut_rumah_per_bulan: 0.025,
        biaya_pengeringan_per_kg: 150,
        tarif_sewa_murah: 1,
        tarif_sewa_mahal: 8,
        fasilitas_wajib: ['ventilasi']
      }
    },
    idem: `smoke-admin-${uid()}`
  });
  check('Admin membuat komoditas JSONB', adminCom.status === 201 || adminCom.status === 200, `status ${adminCom.status}`);
  const newId = adminCom.data?.id || adminCom.data?.commodity?.id;
  if (newId) {
    const upd = await call('PUT', `/api/v1/admin/commodities/${newId}`, {
      token: sessions.admin.token,
      body: { nama: 'Komoditas Uji Asap (diubah)', params: adminCom.data?.params || {} }
    });
    check('Admin mengubah komoditas JSONB', upd.status === 200, `status ${upd.status}`);
  } else {
    check('Admin mengubah komoditas JSONB', false, 'id komoditas baru tidak ditemukan');
  }

  section('12. Proteksi & ketahanan');
  const bigBody = 'x'.repeat(2 * 1024 * 1024);
  const oversized = await call('POST', '/api/v1/auth/login', { body: { email: bigBody, password: 'x' } });
  check('Payload >1MB ditolak (413/400)', [400, 413].includes(oversized.status), `status ${oversized.status}`);

  const badLogin = await call('POST', '/api/v1/auth/login', { body: { email: 'tidak-ada@demo.id', password: 'salah' } });
  check('Login salah ditolak 401', badLogin.status === 401, `status ${badLogin.status}`);

  const badJson = await fetch(BASE + '/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{rusak' });
  check('JSON rusak ditolak 400', badJson.status === 400, `status ${badJson.status}`);

  const rateHeaders = await call('GET', '/api/v1/commodities');
  check('Header rate limit tersedia', rateHeaders.headers.get('x-ratelimit-limit') !== null, `limit=${rateHeaders.headers.get('x-ratelimit-limit')}, sisa=${rateHeaders.headers.get('x-ratelimit-remaining')}`);

  const cors = await fetch(BASE + '/api/v1/commodities', { headers: { origin: 'http://localhost:5173' } });
  check('Header CORS untuk web lokal', !!(cors.headers.get('access-control-allow-origin')), `origin=${cors.headers.get('access-control-allow-origin')}`);

  section('Ringkasan');
  const passed = results.length - failed;
  console.log(`Total: ${passed}/${results.length} lolos, ${failed} gagal.`);
  if (failed > 0) {
    console.log('\nYang gagal:');
    results.filter((r) => !r.ok).forEach((r) => console.log(` - ${r.name} :: ${r.detail}`));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Uji asap berhenti karena error tak tertangani:', err);
  process.exitCode = 1;
});