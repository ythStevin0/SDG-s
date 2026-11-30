import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/engine.dart';
import '../core/formatters.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/role_app_bar.dart';
import '../widgets/server_config_dialog.dart';

Future<void> _runDashboardAction(
  BuildContext context,
  Future<void> Function() action,
  Future<void> Function() reload, {
  NavigatorState? popNav,
}) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  try {
    await action();
    if (popNav != null && popNav.mounted) popNav.pop();
    await reload();
  } catch (e) {
    messenger?.showSnackBar(
      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
    );
  }
}

class GudangDashboardScreen extends StatefulWidget {
  final AppState appState;
  const GudangDashboardScreen({super.key, required this.appState});

  @override
  State<GudangDashboardScreen> createState() => _GudangDashboardScreenState();
}

class _GudangDashboardScreenState extends State<GudangDashboardScreen> {
  bool _loading = true;
  String? _error;
  List<WarehouseItem> _warehouses = const [];
  List<RentalItem> _rentals = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final user = widget.appState.currentUser!;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final whs = await widget.appState.api.fetchWarehouses(
        commodity: 'jagung',
        kabupaten: user.kabupaten,
        qtyKg: 1000,
        mine: true,
        ownerId: user.id,
      );
      final rnts = await widget.appState.api.fetchRentals(user.id, user.role);
      if (mounted) {
        setState(() {
          _warehouses = whs;
          _rentals = rnts;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  void _editWarehouseDialog(WarehouseItem wh) {
    final tersediaCtrl =
        TextEditingController(text: wh.tersediaKg.toStringAsFixed(0));
    final tarifCtrl = TextEditingController(text: wh.tarifPerKgHari.toString());
    final checks = Map<String, bool>.from(wh.checklist);

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: Text('Perbarui Gudang: ${wh.nama}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: tersediaCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                      labelText: 'Kapasitas Tersedia (kg)'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: tarifCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                      labelText: 'Tarif Sewa (Rp/kg/hari)'),
                ),
                const SizedBox(height: 12),
                ...checks.keys.map((k) => CheckboxListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(k.replaceAll('_', ' ')),
                      value: checks[k] == true,
                      onChanged: (v) => setModal(() => checks[k] = v ?? false),
                    )),
              ],
            ),
          ),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Batal')),
            FilledButton(
              onPressed: () {
                final nav = Navigator.of(ctx);
                _runDashboardAction(
                  ctx,
                  () => widget.appState.api.updateWarehouse(wh.id, {
                    'tersediaKg':
                        double.tryParse(tersediaCtrl.text) ?? wh.tersediaKg,
                    'tarifPerKgHari':
                        double.tryParse(tarifCtrl.text) ?? wh.tarifPerKgHari,
                    'checklist': checks,
                  }),
                  _load,
                  popNav: nav,
                );
              },
              child: const Text('Simpan Perubahan'),
            ),
          ],
        ),
      ),
    );
  }

  void _showCreateWarehouseDialog() {
    final user = widget.appState.currentUser!;
    final namaCtrl = TextEditingController();
    var kab = SimpanJualEngine.jatengCoords.keys.contains(user.kabupaten)
        ? user.kabupaten
        : 'Banyumas';
    final capCtrl = TextEditingController(text: '50000');
    final tarifCtrl = TextEditingController(text: '2.5');
    final minVolCtrl = TextEditingController(text: '2000');
    final minHariCtrl = TextEditingController(text: '14');
    final waCtrl = TextEditingController(text: user.noWa ?? '6281234567803');
    var isSrg = false;

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: const Text('Daftarkan Gudang Baru'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: namaCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Nama Gudang / Lumbung',
                    hintText: 'Contoh: Lumbung Koperasi Cilacap',
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: kab,
                  decoration:
                      const InputDecoration(labelText: 'Kabupaten Lokasi'),
                  items: SimpanJualEngine.jatengCoords.keys
                      .map((k) => DropdownMenuItem(value: k, child: Text(k)))
                      .toList(),
                  onChanged: (v) => kab = v ?? kab,
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: capCtrl,
                  keyboardType: TextInputType.number,
                  decoration:
                      const InputDecoration(labelText: 'Kapasitas Total (kg)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: tarifCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                      labelText: 'Tarif Sewa (Rp/kg/hari)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: minVolCtrl,
                  keyboardType: TextInputType.number,
                  decoration:
                      const InputDecoration(labelText: 'Volume Minimum (kg)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: minHariCtrl,
                  keyboardType: TextInputType.number,
                  decoration:
                      const InputDecoration(labelText: 'Durasi Minimum (hari)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: waCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                      labelText: 'Nomor WhatsApp Pengelola'),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Gudang SRG Resmi'),
                  value: isSrg,
                  onChanged: (v) => setModal(() => isSrg = v),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Batal')),
            FilledButton(
              onPressed: () {
                final nav = Navigator.of(ctx);
                final cap = double.tryParse(capCtrl.text) ?? 50000;
                _runDashboardAction(
                  ctx,
                  () => widget.appState.api.createWarehouse(user, {
                    'nama': namaCtrl.text.trim().isEmpty
                        ? 'Gudang Mitra $kab'
                        : namaCtrl.text.trim(),
                    'kabupaten': kab,
                    'kapasitasKg': cap,
                    'tersediaKg': cap,
                    'tarifPerKgHari': double.tryParse(tarifCtrl.text) ?? 2.5,
                    'minVolumeKg': double.tryParse(minVolCtrl.text) ?? 2000,
                    'minHari': int.tryParse(minHariCtrl.text) ?? 14,
                    'isSrg': isSrg,
                    'kontakWa': waCtrl.text.trim(),
                    'komoditasDiterima': const ['jagung', 'gabah'],
                    'checklist': {
                      'atap_tidak_bocor': true,
                      'ventilasi': true,
                      'lantai_palet_kering': true,
                      'kontrol_hama': true,
                      'alat_ukur_ka': isSrg,
                      'keamanan_suhu': isSrg,
                    },
                  }),
                  _load,
                  popNav: nav,
                );
              },
              child: const Text('Simpan Gudang'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = SimpanJualPalette.of(context);
    final user = widget.appState.currentUser!;
    return Scaffold(
      appBar: buildSimpanJualAppBar(
        context,
        appState: widget.appState,
        subtitle: '${user.nama} • Pengelola Gudang',
        onRefresh: _load,
      ),
      floatingActionButton: SplitGoldCtaButton(
        label: 'Tambah Gudang',
        onPressed: _showCreateWarehouseDialog,
      ),
      body: _loading
          ? const Padding(
              padding: EdgeInsets.all(20),
              child: StatePanel(
                icon: Icons.warehouse_outlined,
                title: 'Memuat data kapasitas gudang & antrean sewa',
                message: 'Mengambil status transaksi atomik terkini.',
                isLoading: true,
              ),
            )
          : _error != null
              ? Padding(
                  padding: const EdgeInsets.all(20),
                  child: StatePanel(
                    icon: Icons.error_outline_rounded,
                    title: 'Gagal memuat panel gudang',
                    message: _error!,
                    actionLabel: 'Muat Ulang',
                    onAction: _load,
                    isError: true,
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(18),
                  children: [
                    _roleStageHeader(
                      p,
                      eyebrow: 'OPERASIONAL LUMBUNG & SRG',
                      title: 'Persetujuan Sewa Ruang Simpan',
                      subtitle:
                          'Kapasitas gudang hanya terpotong saat pengajuan disetujui dan pulih otomatis ketika selesai.',
                    ),
                    const SizedBox(height: 18),
                    Text('Antrean Permintaan Sewa Petani/Poktan',
                        style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: p.ink)),
                    const SizedBox(height: 10),
                    if (_rentals.isEmpty)
                      const StatePanel(
                        icon: Icons.inbox_outlined,
                        title: 'Belum ada pengajuan sewa masuk',
                        message:
                            'Permintaan sewa baru dari petani atau ketua poktan akan muncul di daftar ini.',
                      )
                    else
                      ..._rentals.map((r) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            '${r.requesterNama} ke ${r.warehouseNama}',
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 15.5,
                                              color: p.ink,
                                            ),
                                          ),
                                        ),
                                        StampBadge(
                                            label: formatStatusLabel(r.status)),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    LedgerRow(
                                      label: 'Volume & durasi simpan',
                                      value:
                                          '${formatKg(r.qtyKg)} • ${r.hari} hari',
                                    ),
                                    LedgerRow(
                                      label: 'Estimasi biaya sewa',
                                      value: formatRupiah(r.estimasiBiaya),
                                      emphasize: true,
                                    ),
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        if (r.status == 'diajukan') ...[
                                          FilledButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondRental(
                                                      r.id, 'terima'),
                                              _load,
                                            ),
                                            child: const Text(
                                                'Setujui & Kunci Ruang'),
                                          ),
                                          OutlinedButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondRental(
                                                r.id,
                                                'tolak',
                                                'Ruang simpan sedang pemeliharaan berkala',
                                              ),
                                              _load,
                                            ),
                                            child: const Text('Tolak'),
                                          ),
                                        ],
                                        if (r.status == 'diterima')
                                          FilledButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondRental(
                                                      r.id, 'selesai'),
                                              _load,
                                            ),
                                            child: const Text(
                                                'Tandai Selesai & Catat Dampak'),
                                          ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          )),
                    const SizedBox(height: 20),
                    Text('Daftar Gudang Kelolaan Saya',
                        style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: p.ink)),
                    const SizedBox(height: 10),
                    ResponsiveThreeStageGrid(
                      maxColumns: 2,
                      children: _warehouses
                          .map((wh) => Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        children: [
                                          Expanded(
                                            child: Text(
                                              wh.nama,
                                              style: TextStyle(
                                                fontWeight: FontWeight.w900,
                                                fontSize: 15.5,
                                                color: p.ink,
                                              ),
                                            ),
                                          ),
                                          if (wh.isSrg)
                                            const StampBadge(
                                                label: 'SRG',
                                                tone: StampTone.ok),
                                        ],
                                      ),
                                      const SizedBox(height: 8),
                                      LedgerRow(
                                        label: 'Kapasitas tersedia',
                                        value:
                                            '${formatKg(wh.tersediaKg)} / ${formatKg(wh.kapasitasKg)}',
                                        emphasize: true,
                                      ),
                                      LedgerRow(
                                        label: 'Tarif harian',
                                        value: 'Rp${wh.tarifPerKgHari}/kg/hari',
                                      ),
                                      const SizedBox(height: 10),
                                      OutlinedButton.icon(
                                        onPressed: () =>
                                            _editWarehouseDialog(wh),
                                        icon: const Icon(Icons.edit_outlined,
                                            size: 18),
                                        label: const Text(
                                            'Ubah Kapasitas & Ceklis'),
                                      ),
                                    ],
                                  ),
                                ),
                              ))
                          .toList(),
                    ),
                  ],
                ),
    );
  }
}

class PembeliDashboardScreen extends StatefulWidget {
  final AppState appState;
  const PembeliDashboardScreen({super.key, required this.appState});

  @override
  State<PembeliDashboardScreen> createState() => _PembeliDashboardScreenState();
}

class _PembeliDashboardScreenState extends State<PembeliDashboardScreen> {
  bool _loading = true;
  String? _error;
  List<CommodityModel> _commodities = const [];
  List<DemandItem> _demands = const [];
  List<SaleItem> _sales = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final user = widget.appState.currentUser!;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final comms = await widget.appState.api.fetchCommodities();
      final dems =
          await widget.appState.api.fetchDemands(mine: true, buyerId: user.id);
      final sls = await widget.appState.api.fetchSales();
      if (mounted) {
        setState(() {
          _commodities = comms;
          _demands = dems;
          _sales = sls;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  void _showAddDemandDialog() {
    var kode = _commodities.isNotEmpty ? _commodities.first.kode : 'jagung';
    var kab = SimpanJualEngine.jatengCoords.keys
            .contains(widget.appState.currentUser!.kabupaten)
        ? widget.appState.currentUser!.kabupaten
        : 'Banyumas';
    final qtyCtrl = TextEditingController();
    final hargaCtrl = TextEditingController();
    final tglCtrl = TextEditingController(text: '2027-02-01');
    final kaCtrl = TextEditingController(text: '15');
    final catatanCtrl = TextEditingController();

    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Pasang Kebutuhan Pasokan (Janji Beli)'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: _commodities.any((c) => c.kode == kode)
                    ? kode
                    : (_commodities.isNotEmpty
                        ? _commodities.first.kode
                        : null),
                decoration: const InputDecoration(labelText: 'Pilih Komoditas'),
                items: _commodities
                    .map((c) => DropdownMenuItem(
                          value: c.kode,
                          child: Text(c.nama, overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: (v) => kode = v ?? 'jagung',
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: kab,
                decoration:
                    const InputDecoration(labelText: 'Kabupaten Penyerahan'),
                items: SimpanJualEngine.jatengCoords.keys
                    .map((k) => DropdownMenuItem(
                          value: k,
                          child: Text(k, overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: (v) => kab = v ?? kab,
              ),
              const SizedBox(height: 10),
              TextField(
                controller: qtyCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Volume Dibutuhkan (kg)',
                  hintText: 'Contoh: 10000',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: hargaCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Harga Beli Acuan (Rp/kg)',
                  hintText: 'Contoh: 5900',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: tglCtrl,
                decoration: const InputDecoration(
                  labelText: 'Dibutuhkan Pada (YYYY-MM-DD)',
                  hintText: '2027-02-01',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: kaCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Batas Kadar Air Maks (%)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: catatanCtrl,
                decoration: const InputDecoration(
                  labelText: 'Syarat Mutu Singkat',
                  hintText: 'Contoh: Kering bersih bebas jamur',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final nav = Navigator.of(ctx);
              final user = widget.appState.currentUser!;
              _runDashboardAction(
                ctx,
                () => widget.appState.api.createDemand(user, {
                  'commodityKode': kode,
                  'qtyKg': double.tryParse(qtyCtrl.text) ?? 10000,
                  'hargaAcuan': int.tryParse(hargaCtrl.text) ?? 5800,
                  'dibutuhkanPada': tglCtrl.text.trim().isEmpty
                      ? '2027-02-01'
                      : tglCtrl.text.trim(),
                  'kabupaten': kab,
                  'kadarAirMaksPct': double.tryParse(kaCtrl.text) ?? 15,
                  'catatan': catatanCtrl.text.trim(),
                }),
                _load,
                popNav: nav,
              );
            },
            child: const Text('Tayangkan Janji Beli'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = SimpanJualPalette.of(context);
    final user = widget.appState.currentUser!;
    return Scaffold(
      appBar: buildSimpanJualAppBar(
        context,
        appState: widget.appState,
        subtitle: '${user.nama} • Pembeli Siaga',
        onRefresh: _load,
      ),
      floatingActionButton: SplitGoldCtaButton(
        label: 'Pasang Janji Beli',
        onPressed: _showAddDemandDialog,
      ),
      body: _loading
          ? const Padding(
              padding: EdgeInsets.all(20),
              child: StatePanel(
                icon: Icons.storefront_outlined,
                title: 'Memuat daftar Janji Beli & penawaran petani',
                message: 'Mengambil kuota terserap terkini.',
                isLoading: true,
              ),
            )
          : _error != null
              ? Padding(
                  padding: const EdgeInsets.all(20),
                  child: StatePanel(
                    icon: Icons.error_outline_rounded,
                    title: 'Gagal memuat dashboard pembeli',
                    message: _error!,
                    actionLabel: 'Muat Ulang',
                    onAction: _load,
                    isError: true,
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(18, 18, 18, 108),
                  children: [
                    _roleStageHeader(
                      p,
                      eyebrow: 'PENGADAAN PANGAN DAERAH & SPPG',
                      title: 'Kuota Janji Beli & Serapan Petani',
                      subtitle:
                          'Terima penawaran dari petani atau lot poktan dengan pemotongan kuota otomatis bebas bentrok.',
                    ),
                    const SizedBox(height: 18),
                    Text('Penawaran Masuk dari Petani / Poktan',
                        style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: p.ink)),
                    const SizedBox(height: 10),
                    if (_sales.isEmpty)
                      const StatePanel(
                        icon: Icons.local_shipping_outlined,
                        title: 'Belum ada penawaran masuk',
                        message:
                            'Penawaran jual dari petani terhadap pengumuman Janji Beli Anda akan tampil di sini.',
                      )
                    else
                      ..._sales.map((s) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            '${s.sellerNama}: ${s.commodityNama}',
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 15.5,
                                              color: p.ink,
                                            ),
                                          ),
                                        ),
                                        StampBadge(
                                            label: formatStatusLabel(s.status)),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    LedgerRow(
                                        label: 'Volume ditawarkan',
                                        value: formatKg(s.qtyKg)),
                                    LedgerRow(
                                      label: 'Harga tawar & nilai total',
                                      value:
                                          '${formatRupiah(s.hargaTawar)}/kg (${formatRupiah(s.totalNilaiRp)})',
                                      emphasize: true,
                                    ),
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        if (s.status == 'diajukan') ...[
                                          FilledButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondSale(s.id, 'terima'),
                                              _load,
                                            ),
                                            child:
                                                const Text('Terima Penawaran'),
                                          ),
                                          OutlinedButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondSale(
                                                s.id,
                                                'tolak',
                                                'Jadwal penerimaan gudang penuh',
                                              ),
                                              _load,
                                            ),
                                            child: const Text('Tolak'),
                                          ),
                                        ],
                                        if (s.status == 'diterima')
                                          FilledButton(
                                            onPressed: () =>
                                                _runDashboardAction(
                                              context,
                                              () => widget.appState.api
                                                  .respondSale(s.id, 'selesai'),
                                              _load,
                                            ),
                                            child: const Text(
                                                'Tandai Serah Terima Selesai'),
                                          ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          )),
                    const SizedBox(height: 20),
                    Text('Pengumuman Janji Beli Aktif Saya',
                        style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: p.ink)),
                    const SizedBox(height: 10),
                    ResponsiveThreeStageGrid(
                      maxColumns: 2,
                      children: _demands
                          .map((d) => Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${d.commodityNama} (${formatRupiah(d.hargaAcuan)}/kg)',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 15.5,
                                          color: p.ink,
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                      LedgerRow(
                                        label: 'Kuota terpenuhi',
                                        value:
                                            '${formatKg(d.terpenuhiKg)} / ${formatKg(d.qtyKg)} (${d.progressPct}%)',
                                        emphasize: true,
                                      ),
                                      const SizedBox(height: 6),
                                      LinearProgressIndicator(
                                        value: (d.progressPct / 100.0)
                                            .clamp(0.0, 1.0),
                                        minHeight: 7,
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                    ],
                                  ),
                                ),
                              ))
                          .toList(),
                    ),
                  ],
                ),
    );
  }
}

class AdminDashboardScreen extends StatefulWidget {
  final AppState appState;
  const AdminDashboardScreen({super.key, required this.appState});

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  bool _loading = true;
  String? _error;
  List<CommodityModel> _commodities = const [];
  Map<String, dynamic>? _health;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool forceRetry = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (forceRetry) {
        await widget.appState.updateServerConfig(
          url: widget.appState.api.baseUrl,
          forceOffline: false,
        );
      }
      final h = await widget.appState.api.checkHealth(forceRetry: forceRetry);
      final comms = await widget.appState.api.fetchCommodities();
      if (mounted) {
        setState(() {
          _commodities = comms;
          _health = h;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  String _formatUptime(dynamic rawSec) {
    final sec = rawSec is num ? rawSec.toInt() : int.tryParse('$rawSec') ?? -1;
    if (sec < 0) return '-';
    final hrs = sec ~/ 3600;
    final mins = (sec % 3600) ~/ 60;
    final rem = sec % 60;
    if (hrs > 0) return '${hrs}j ${mins}m';
    if (mins > 0) return '${mins}m ${rem}dtk';
    return '${rem}dtk';
  }

  Widget _buildMonitoringCard(SimpanJualPalette p) {
    final health = _health!;
    final status = (health['status'] ?? 'offline_standalone').toString();
    final isReady = status == 'ready';
    final counts = (health['counts'] is Map)
        ? (health['counts'] as Map).cast<String, dynamic>()
        : const <String, dynamic>{};
    final pool = (health['pool'] is Map)
        ? (health['pool'] as Map).cast<String, dynamic>()
        : null;

    final statTiles = <(String, String)>[
      ('Pengguna', '${counts['users'] ?? '-'}'),
      ('Komoditas', '${counts['commodities'] ?? _commodities.length}'),
      ('Gudang', '${counts['warehouses'] ?? '-'}'),
      ('Janji Beli', '${counts['demands'] ?? '-'}'),
    ];

    return Card(
      color: p.surfaceAlt,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                StampBadge(
                  label: isReady ? 'LIVE API READY' : 'MODE OFFLINE',
                  tone: isReady ? StampTone.ok : StampTone.warn,
                  icon: isReady
                      ? Icons.cloud_done_outlined
                      : Icons.portable_wifi_off_outlined,
                ),
                Text(
                  widget.appState.api.baseUrl,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: p.inkMuted,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              '${health['architecture'] ?? 'SiJul Backend'}',
              style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: p.ink,
                  height: 1.3),
            ),
            const SizedBox(height: 12),
            ResponsiveThreeStageGrid(
              maxColumns: 4,
              spacing: 10,
              children: statTiles
                  .map(
                    (item) => Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(
                        color: p.surface,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: p.borderSubtle, width: 1.1),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            item.$1,
                            style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: p.inkMuted),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            item.$2,
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: p.ink,
                              fontFeatures: const [
                                FontFeature.tabularFigures()
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 10),
            const Divider(height: 16),
            if (health['uptimeSec'] != null)
              LedgerRow(
                label: 'Uptime server API',
                value: _formatUptime(health['uptimeSec']),
              ),
            if (health['cacheActiveEntries'] != null)
              LedgerRow(
                label: 'Entri cache TTL aktif',
                value: '${health['cacheActiveEntries']} kunci',
              ),
            if (pool != null) ...[
              LedgerRow(
                label: 'Koneksi PostgreSQL (aktif / total)',
                value:
                    '${pool['acquiredConns'] ?? 0} / ${pool['totalConns'] ?? 0}',
                emphasize: true,
              ),
              LedgerRow(
                label: 'Idle / batas maksimal pool',
                value:
                    '${pool['idleConns'] ?? 0} / ${pool['maxConns'] ?? 0} conn',
              ),
            ],
            const SizedBox(height: 12),
            Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: () => _load(forceRetry: true),
                  icon: const Icon(Icons.sync_rounded, size: 18),
                  label: const Text('Uji Ulang Koneksi'),
                ),
                OutlinedButton.icon(
                  onPressed: () async {
                    await showServerConfigDialog(context, widget.appState);
                    if (mounted) await _load();
                  },
                  icon: const Icon(Icons.dns_outlined, size: 18),
                  label: const Text('Atur Alamat Server'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  void _showAddCommodityDialog() {
    final kodeCtrl = TextEditingController();
    final namaCtrl = TextEditingController();
    final hargaCtrl = TextEditingController();
    final kaCtrl = TextEditingController();

    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Tambah Komoditas Baru (Konfigurasi JSONB)'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Komoditas baru otomatis langsung mengaktifkan proyeksi harga, cek kesiapan simpan, dan skor gudang tanpa perubahan kode mesin hitung.',
                style: TextStyle(fontSize: 12.5),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: kodeCtrl,
                decoration: const InputDecoration(
                  labelText: 'Kode Unik Komoditas',
                  hintText: 'Contoh: kedelai',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: namaCtrl,
                decoration: const InputDecoration(
                  labelText: 'Nama Lengkap Komoditas',
                  hintText: 'Contoh: Kedelai Kering Lokal',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: hargaCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Harga Acuan Awal (Rp/kg)',
                  hintText: 'Contoh: 9400',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: kaCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Batas Kadar Air Simpan (%)',
                  hintText: 'Contoh: 13',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final nav = Navigator.of(ctx);
              final kode = kodeCtrl.text.trim().isEmpty
                  ? 'kedelai'
                  : kodeCtrl.text.trim().toLowerCase();
              final nama = namaCtrl.text.trim().isEmpty
                  ? 'Kedelai Kering Lokal'
                  : namaCtrl.text.trim();
              _runDashboardAction(
                ctx,
                () => widget.appState.api.adminCreateCommodity({
                  'kode': kode,
                  'nama': nama,
                  'satuan': 'kg',
                  'hargaAwalKg': int.tryParse(hargaCtrl.text) ?? 9400,
                  'params': {
                    'kadar_air_maks_pct': double.tryParse(kaCtrl.text) ?? 13,
                    'kotoran_maks_pct': 3,
                    'rusak_maks_pct': 5,
                    'susut_per_bulan': 0.004,
                    'susut_rumah_per_bulan': 0.025,
                    'biaya_pengeringan_per_kg': 160,
                    'tarif_sewa_murah': 1,
                    'tarif_sewa_mahal': 8,
                    'fasilitas_wajib': [
                      'ventilasi',
                      'lantai_palet_kering',
                      'kontrol_hama'
                    ],
                  },
                }),
                _load,
                popNav: nav,
              );
            },
            child: const Text('Simpan Komoditas'),
          ),
        ],
      ),
    );
  }

  void _showEditCommodityDialog(CommodityModel c) {
    final namaCtrl = TextEditingController(text: c.nama);
    final kaCtrl =
        TextEditingController(text: c.params.kadarAirMaksPct.toString());
    final kotCtrl =
        TextEditingController(text: c.params.kotoranMaksPct.toString());
    final rskCtrl =
        TextEditingController(text: c.params.rusakMaksPct.toString());
    final susutCtrl =
        TextEditingController(text: c.params.susutPerBulan.toString());
    final susutRumahCtrl =
        TextEditingController(text: c.params.susutRumahPerBulan.toString());
    final keringCtrl = TextEditingController(
        text: c.params.biayaPengeringanPerKg.toStringAsFixed(0));
    final murahCtrl =
        TextEditingController(text: c.params.tarifSewaMurah.toString());
    final mahalCtrl =
        TextEditingController(text: c.params.tarifSewaMahal.toString());

    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Ubah Parameter JSONB: ${c.kode}'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                  controller: namaCtrl,
                  decoration:
                      const InputDecoration(labelText: 'Nama Komoditas')),
              const SizedBox(height: 8),
              TextField(
                controller: kaCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration:
                    const InputDecoration(labelText: 'Maks Kadar Air (%)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: kotCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration:
                    const InputDecoration(labelText: 'Maks Kotoran (%)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: rskCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Maks Rusak (%)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: susutCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                    labelText: 'Susut Gudang/Bln (desimal)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: susutRumahCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                    labelText: 'Susut Simpan Rumah/Bln (desimal)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: keringCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Biaya Penjemuran (Rp/kg)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: murahCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                    labelText: 'Patokan Tarif Murah (Rp/kg/hari)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: mahalCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                    labelText: 'Patokan Tarif Mahal (Rp/kg/hari)'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final nav = Navigator.of(ctx);
              _runDashboardAction(
                ctx,
                () => widget.appState.api.adminUpdateCommodity(c.id, {
                  'nama': namaCtrl.text.trim().isEmpty
                      ? c.nama
                      : namaCtrl.text.trim(),
                  'params': {
                    'kadar_air_maks_pct': double.tryParse(kaCtrl.text) ??
                        c.params.kadarAirMaksPct,
                    'kotoran_maks_pct': double.tryParse(kotCtrl.text) ??
                        c.params.kotoranMaksPct,
                    'rusak_maks_pct':
                        double.tryParse(rskCtrl.text) ?? c.params.rusakMaksPct,
                    'susut_per_bulan': double.tryParse(susutCtrl.text) ??
                        c.params.susutPerBulan,
                    'susut_rumah_per_bulan':
                        double.tryParse(susutRumahCtrl.text) ??
                            c.params.susutRumahPerBulan,
                    'biaya_pengeringan_per_kg':
                        double.tryParse(keringCtrl.text) ??
                            c.params.biayaPengeringanPerKg,
                    'tarif_sewa_murah': double.tryParse(murahCtrl.text) ??
                        c.params.tarifSewaMurah,
                    'tarif_sewa_mahal': double.tryParse(mahalCtrl.text) ??
                        c.params.tarifSewaMahal,
                    'fasilitas_wajib': c.params.fasilitasWajib,
                  },
                }),
                _load,
                popNav: nav,
              );
            },
            child: const Text('Simpan Perubahan'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = SimpanJualPalette.of(context);
    final user = widget.appState.currentUser!;
    return Scaffold(
      appBar: buildSimpanJualAppBar(
        context,
        appState: widget.appState,
        subtitle: '${user.nama} • Admin Sistem',
        onRefresh: _load,
      ),
      floatingActionButton: SplitGoldCtaButton(
        label: 'Tambah Komoditas',
        onPressed: _showAddCommodityDialog,
      ),
      body: _loading
          ? const Padding(
              padding: EdgeInsets.all(20),
              child: StatePanel(
                icon: Icons.tune_rounded,
                title: 'Memuat konfigurasi sistem & kesehatan server',
                message: 'Memeriksa pool koneksi PostgreSQL dan katalog JSONB.',
                isLoading: true,
              ),
            )
          : _error != null
              ? Padding(
                  padding: const EdgeInsets.all(20),
                  child: StatePanel(
                    icon: Icons.error_outline_rounded,
                    title: 'Gagal memuat panel admin',
                    message: _error!,
                    actionLabel: 'Muat Ulang',
                    onAction: _load,
                    isError: true,
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(18, 18, 18, 108),
                  children: [
                    _roleStageHeader(
                      p,
                      eyebrow: 'SKALABILITAS PARAMETER KOMODITAS',
                      title: 'Panel Konfigurasi JSONB & Kesehatan Backend',
                      subtitle:
                          'Tambahkan komoditas pertanian baru kapan saja tanpa mengubah kode mesin hitung Go maupun Dart.',
                    ),
                    const SizedBox(height: 16),
                    if (_health != null) _buildMonitoringCard(p),
                    const SizedBox(height: 18),
                    Text('Katalog Parameter Komoditas Aktif',
                        style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: p.ink)),
                    const SizedBox(height: 10),
                    ResponsiveThreeStageGrid(
                      maxColumns: 2,
                      children: _commodities
                          .map((c) => Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Expanded(
                                            child: Text(
                                              '${c.nama} (${c.kode})',
                                              style: TextStyle(
                                                fontWeight: FontWeight.w900,
                                                fontSize: 15.5,
                                                color: p.ink,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          StampBadge(
                                              label:
                                                  'SATUAN ${c.satuan.toUpperCase()}'),
                                        ],
                                      ),
                                      const Divider(height: 16),
                                      LedgerRow(
                                        label: 'Ambang kadar air simpan',
                                        value: '${c.params.kadarAirMaksPct}%',
                                      ),
                                      LedgerRow(
                                        label: 'Laju susut gudang vs rumah',
                                        value:
                                            '${(c.params.susutPerBulan * 100).toStringAsFixed(1)}% vs ${(c.params.susutRumahPerBulan * 100).toStringAsFixed(1)}%/bln',
                                      ),
                                      LedgerRow(
                                        label: 'Biaya jemur patokan',
                                        value:
                                            'Rp${c.params.biayaPengeringanPerKg.toStringAsFixed(0)}/kg',
                                      ),
                                      const SizedBox(height: 10),
                                      OutlinedButton.icon(
                                        onPressed: () =>
                                            _showEditCommodityDialog(c),
                                        icon: const Icon(Icons.edit_outlined,
                                            size: 18),
                                        label:
                                            const Text('Ubah Parameter JSONB'),
                                      ),
                                    ],
                                  ),
                                ),
                              ))
                          .toList(),
                    ),
                  ],
                ),
    );
  }
}

Widget _roleStageHeader(
  SimpanJualPalette p, {
  required String eyebrow,
  required String title,
  required String subtitle,
}) {
  return Container(
    padding: const EdgeInsets.all(20),
    decoration: BoxDecoration(
      gradient: LinearGradient(
        colors: [p.stageLeft, p.stageMid],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ),
      borderRadius: const BorderRadius.only(
        topLeft: Radius.circular(30),
        topRight: Radius.circular(8),
        bottomLeft: Radius.circular(8),
        bottomRight: Radius.circular(16),
      ),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          eyebrow,
          style: TextStyle(
            color: p.goldTextOnDark,
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            letterSpacing: 1.3,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          title,
          style: const TextStyle(
              color: Colors.white, fontSize: 21, fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 4),
        Text(
          subtitle,
          style: const TextStyle(
              color: Color(0xFFEAF4EC), fontSize: 13.5, height: 1.4),
        ),
      ],
    ),
  );
}
