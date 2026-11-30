import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_state.dart';
import '../core/engine.dart';
import '../core/formatters.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/price_forecast_chart.dart';
import '../widgets/role_app_bar.dart';
import '../widgets/warehouse_map_card.dart';
import 'stock_decision_screen.dart';

class PetaniShell extends StatefulWidget {
  final AppState appState;

  const PetaniShell({super.key, required this.appState});

  @override
  State<PetaniShell> createState() => _PetaniShellState();
}

class _PetaniShellState extends State<PetaniShell> {
  int _navIndex = 0;
  bool _sidebarExpanded = true;
  bool _loading = true;
  String? _loadError;

  List<CommodityModel> _commodities = const [];
  List<StockItem> _stocks = const [];
  List<WarehouseItem> _warehouses = const [];
  List<GroupItem> _groups = const [];
  List<LotItem> _lots = const [];
  List<DemandItem> _demands = const [];
  List<RentalItem> _rentals = const [];
  List<SaleItem> _sales = const [];

  String _selectedPriceComm = 'jagung';
  List<PricePoint> _priceSeries = const [];
  ForecastOutput? _forecast;
  int _latestPrice = 0;

  String _whFilterComm = 'jagung';
  bool _whFilterInitialized = false;
  bool _onlySrg = false;
  int _simpanInitialTab = 0;
  int _simpanTabVersion = 0;
  int _jualInitialTab = 0;

  bool get _isKetuaPoktan => _groups.any((g) => g.isKetua) || _lots.any((l) => l.isKetua);

  @override
  void initState() {
    super.initState();
    _refreshAll();
  }

  Future<void> _refreshAll() async {
    final user = widget.appState.currentUser;
    if (user == null) return;
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final comms = await widget.appState.api.fetchCommodities();
      final stocks = await widget.appState.api.fetchStocks(user.id);
      final grps = await widget.appState.api.fetchGroups(user.id);
      final lots = await widget.appState.api.fetchLots(user.id);

      if (!_whFilterInitialized) {
        final freeStocks = stocks.where((s) => s.freeKg > 0).toList();
        final activeLots =
            lots.where((l) => l.isKetua && l.terkumpulKg > 0 && l.status != 'selesai').toList();
        if (freeStocks.isNotEmpty) {
          _whFilterComm = freeStocks.first.commodityKode;
          _selectedPriceComm = freeStocks.first.commodityKode;
        } else if (activeLots.isNotEmpty) {
          _whFilterComm = activeLots.first.commodityKode;
          _selectedPriceComm = activeLots.first.commodityKode;
        } else if (comms.isNotEmpty) {
          _whFilterComm = comms.first.kode;
          _selectedPriceComm = comms.first.kode;
        }
        _whFilterInitialized = true;
      }

      final matchedStocks =
          stocks.where((s) => s.freeKg > 0 && s.commodityKode == _whFilterComm).toList();
      final matchedLots = lots
          .where((l) => l.isKetua && l.terkumpulKg > 0 && l.commodityKode == _whFilterComm)
          .toList();
      final double whQtyKg = matchedStocks.isNotEmpty
          ? matchedStocks.first.freeKg
          : matchedLots.isNotEmpty
              ? matchedLots.first.terkumpulKg
              : (stocks.isNotEmpty && stocks.first.freeKg > 0 ? stocks.first.freeKg : 5000);

      final pr = await widget.appState.api.fetchPrices(_selectedPriceComm);
      final whs = await widget.appState.api.fetchWarehouses(
        commodity: _whFilterComm,
        kabupaten: user.kabupaten,
        qtyKg: whQtyKg,
        onlySrg: _onlySrg,
      );
      final dems = await widget.appState.api.fetchDemands();
      final rnts = await widget.appState.api.fetchRentals(user.id, user.role);
      final sls = await widget.appState.api.fetchSales();

      if (mounted) {
        setState(() {
          _commodities = comms;
          _stocks = stocks;
          _priceSeries = pr.series;
          _forecast = pr.forecast;
          _latestPrice = pr.latestPrice;
          _warehouses = whs;
          _groups = grps;
          _lots = lots;
          _demands = dems;
          _rentals = rnts;
          _sales = sls;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadError = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<void> _openWhatsApp(String? wa, String message) async {
    if (wa == null || wa.contains('*')) return;
    final clean = wa.replaceAll(RegExp(r'[^0-9]'), '');
    final uri = Uri.parse('https://wa.me/$clean?text=${Uri.encodeComponent(message)}');
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _runSafeAction(
    Future<void> Function() action, {
    NavigatorState? popNav,
    BuildContext? errorContext,
  }) async {
    final messenger = ScaffoldMessenger.maybeOf(errorContext ?? context);
    try {
      await action();
      if (popNav != null && popNav.mounted) popNav.pop();
      await _refreshAll();
    } catch (e) {
      messenger?.showSnackBar(
        SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
      );
    }
  }

  void _showAddStockSheet() {
    final user = widget.appState.currentUser!;
    var kode = _commodities.isNotEmpty ? _commodities.first.kode : 'jagung';
    final qtyCtrl = TextEditingController();
    final kaCtrl = TextEditingController();
    final catatanCtrl = TextEditingController();
    var kab = user.kabupaten;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: StatefulBuilder(
          builder: (ctx, setModal) => SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Catat Stok Panen Baru',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: kode,
                  decoration: const InputDecoration(labelText: 'Pilih Komoditas'),
                  items: _commodities
                      .map((c) => DropdownMenuItem(
                            value: c.kode,
                            child: Text('${c.nama} (${c.kode})', overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => kode = v ?? 'jagung'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Berat Panen (kg)',
                    hintText: 'Contoh: 3500',
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final presetKg in [1000, 3500, 5000])
                      ActionChip(
                        label: Text('${presetKg ~/ 1000}${presetKg % 1000 != 0 ? ",5" : ""} Ton'),
                        onPressed: () => setModal(() => qtyCtrl.text = presetKg.toString()),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: kaCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Kadar Air Aktual (%)',
                    hintText: 'Contoh: 18',
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    ActionChip(
                      label: const Text('Basah 22%'),
                      onPressed: () => setModal(() => kaCtrl.text = '22'),
                    ),
                    ActionChip(
                      label: const Text('Setengah 18%'),
                      onPressed: () => setModal(() => kaCtrl.text = '18'),
                    ),
                    ActionChip(
                      label: const Text('Kering 14%'),
                      onPressed: () => setModal(() => kaCtrl.text = '14'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: SimpanJualEngine.jatengCoords.containsKey(kab) ? kab : 'Banyumas',
                  decoration: const InputDecoration(labelText: 'Kabupaten Lokasi Panen'),
                  items: SimpanJualEngine.jatengCoords.keys
                      .map((k) => DropdownMenuItem(
                            value: k,
                            child: Text(k, overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => kab = v ?? 'Banyumas'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: catatanCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Catatan Blok Sawah / Mutu',
                    hintText: 'Opsional, misal blok sawah utara',
                  ),
                ),
                const SizedBox(height: 18),
                FilledButton(
                  onPressed: () async {
                    final nav = Navigator.of(ctx);
                    final qty = double.tryParse(qtyCtrl.text) ?? 0;
                    final ka = double.tryParse(kaCtrl.text.replaceAll(',', '.')) ?? 14;
                    if (qty <= 0) return;
                    await widget.appState.api.createStock(user.id, {
                      'commodityKode': kode,
                      'qtyKg': qty,
                      'kadarAir': ka,
                      'kabupaten': kab,
                      'catatan': catatanCtrl.text.trim(),
                    });
                    if (ctx.mounted) nav.pop();
                    await _refreshAll();
                  },
                  child: const Text('Simpan Catatan Stok'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showRentalDialog(WarehouseItem wh) {
    final freeStocks = _stocks
        .where((s) => s.freeKg > 0 && wh.komoditasDiterima.contains(s.commodityKode))
        .toList();
    final readyLots = _lots
        .where((l) =>
            l.isKetua &&
            l.terkumpulKg > 0 &&
            (l.status == 'siap_ajukan' || l.status == 'mengumpulkan') &&
            wh.komoditasDiterima.contains(l.commodityKode))
        .toList();
    if (freeStocks.isEmpty && readyLots.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Belum ada stok bebas atau Lot Poktan yang sesuai komoditas gudang ini.'),
        ),
      );
      return;
    }
    var useLot = freeStocks.isEmpty && readyLots.isNotEmpty;
    String? selectedStockId = freeStocks.isNotEmpty ? freeStocks.first.id : null;
    String? selectedLotId = readyLots.isNotEmpty ? readyLots.first.id : null;
    final qtyCtrl = TextEditingController(
      text: (useLot
              ? (readyLots.isNotEmpty ? readyLots.first.terkumpulKg : wh.minVolumeKg)
              : (freeStocks.isNotEmpty ? freeStocks.first.freeKg : wh.minVolumeKg))
          .toStringAsFixed(0),
    );
    final hariCtrl = TextEditingController(text: wh.minHari.toString());

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: Text('Ajukan Sewa Ruang: ${wh.nama}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Minimum ${formatKg(wh.minVolumeKg)} • Minimum ${wh.minHari} hari • Tarif Rp${wh.tarifPerKgHari}/kg/hari',
                  style: const TextStyle(fontSize: 12.5),
                ),
                const SizedBox(height: 12),
                if (readyLots.isNotEmpty && freeStocks.isNotEmpty)
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(value: false, label: Text('Stok Mandiri')),
                      ButtonSegment(value: true, label: Text('Lot Poktan')),
                    ],
                    selected: {useLot},
                    onSelectionChanged: (s) => setModal(() {
                      useLot = s.first;
                      if (useLot && selectedLotId != null) {
                        final lt = readyLots.firstWhere((e) => e.id == selectedLotId);
                        qtyCtrl.text = lt.terkumpulKg.toStringAsFixed(0);
                      } else if (!useLot && selectedStockId != null) {
                        final st = freeStocks.firstWhere((e) => e.id == selectedStockId);
                        qtyCtrl.text = st.freeKg.toStringAsFixed(0);
                      }
                    }),
                  ),
                const SizedBox(height: 12),
                if (!useLot && freeStocks.isNotEmpty)
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: selectedStockId,
                    decoration: const InputDecoration(labelText: 'Pilih Stok Bebas'),
                    items: freeStocks
                        .map((s) => DropdownMenuItem(
                              value: s.id,
                              child: Text(
                                '${s.commodityNama} (${formatKg(s.freeKg)} bebas)',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() {
                      selectedStockId = v;
                      if (v != null) {
                        final st = freeStocks.firstWhere((e) => e.id == v);
                        qtyCtrl.text = st.freeKg.toStringAsFixed(0);
                      }
                    }),
                  ),
                if (useLot && readyLots.isNotEmpty)
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: selectedLotId,
                    decoration: const InputDecoration(labelText: 'Pilih Lot Kolektif'),
                    items: readyLots
                        .map((l) => DropdownMenuItem(
                              value: l.id,
                              child: Text(
                                '${l.groupNama} - ${l.commodityNama} (${formatKg(l.terkumpulKg)})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() {
                      selectedLotId = v;
                      if (v != null) {
                        final lt = readyLots.firstWhere((e) => e.id == v);
                        qtyCtrl.text = lt.terkumpulKg.toStringAsFixed(0);
                      }
                    }),
                  ),
                const SizedBox(height: 12),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Volume Diajukan (kg)'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: hariCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Lama Simpan (hari)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
            FilledButton(
              onPressed: () async {
                final rootMessenger = ScaffoldMessenger.of(context);
                final dialogMessenger = ScaffoldMessenger.of(ctx);
                final nav = Navigator.of(ctx);
                try {
                  await widget.appState.api.submitRental(widget.appState.currentUser!, {
                    if (!useLot) 'stockId': selectedStockId,
                    if (useLot) 'lotId': selectedLotId,
                    'warehouseId': wh.id,
                    'qtyKg': double.tryParse(qtyCtrl.text) ?? 0,
                    'hari': int.tryParse(hariCtrl.text) ?? 30,
                  });
                  if (ctx.mounted) nav.pop();
                  await _refreshAll();
                  if (mounted) {
                    rootMessenger.showSnackBar(
                      const SnackBar(content: Text('Pemesanan ruang gudang berhasil dikirim dan dikunci.')),
                    );
                  }
                } catch (e) {
                  if (ctx.mounted) {
                    dialogMessenger.showSnackBar(
                      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                    );
                  }
                }
              },
              child: const Text('Kirim Pengajuan'),
            ),
          ],
        ),
      ),
    );
  }

  void _showSaleDialog(DemandItem dem) {
    final matchingStocks =
        _stocks.where((s) => s.freeKg > 0 && s.commodityKode == dem.commodityKode).toList();
    final matchingLots = _lots
        .where((l) =>
            l.isKetua &&
            l.terkumpulKg > 0 &&
            l.commodityKode == dem.commodityKode &&
            (l.status == 'siap_ajukan' || l.status == 'mengumpulkan' || l.status == 'disimpan'))
        .toList();
    if (matchingStocks.isEmpty && matchingLots.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Belum ada stok bebas atau Lot Poktan ${dem.commodityNama} yang dapat ditawarkan.',
          ),
        ),
      );
      return;
    }
    var useLot = matchingStocks.isEmpty && matchingLots.isNotEmpty;
    String? stockId = matchingStocks.isNotEmpty ? matchingStocks.first.id : null;
    String? lotId = matchingLots.isNotEmpty ? matchingLots.first.id : null;
    final initialQty = useLot
        ? matchingLots.first.terkumpulKg.clamp(1, dem.sisaKuotaKg)
        : matchingStocks.first.freeKg.clamp(1, dem.sisaKuotaKg);
    final qtyCtrl = TextEditingController(text: initialQty.toStringAsFixed(0));
    final tawarCtrl = TextEditingController(text: dem.hargaAcuan.toString());

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: Text('Ajukan Jual ke ${dem.buyerNama}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Sisa kuota pembeli: ${formatKg(dem.sisaKuotaKg)} • Harga acuan ${formatRupiah(dem.hargaAcuan)}/kg',
                  style: const TextStyle(fontSize: 12.5),
                ),
                const SizedBox(height: 12),
                if (matchingStocks.isNotEmpty && matchingLots.isNotEmpty) ...[
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(value: false, label: Text('Stok Mandiri')),
                      ButtonSegment(value: true, label: Text('Lot Poktan')),
                    ],
                    selected: {useLot},
                    onSelectionChanged: (s) => setModal(() {
                      useLot = s.first;
                      final vol = useLot && lotId != null
                          ? matchingLots.firstWhere((e) => e.id == lotId).terkumpulKg
                          : matchingStocks.firstWhere((e) => e.id == stockId).freeKg;
                      qtyCtrl.text = vol.clamp(1, dem.sisaKuotaKg).toStringAsFixed(0);
                    }),
                  ),
                  const SizedBox(height: 12),
                ],
                if (!useLot && matchingStocks.isNotEmpty)
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: stockId,
                    decoration: const InputDecoration(labelText: 'Pilih Stok Bebas'),
                    items: matchingStocks
                        .map((s) => DropdownMenuItem(
                              value: s.id,
                              child: Text(
                                '${s.commodityNama} (${formatKg(s.freeKg)})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() {
                      stockId = v;
                      if (v != null) {
                        final vol = matchingStocks.firstWhere((e) => e.id == v).freeKg;
                        qtyCtrl.text = vol.clamp(1, dem.sisaKuotaKg).toStringAsFixed(0);
                      }
                    }),
                  ),
                if (useLot && matchingLots.isNotEmpty)
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: lotId,
                    decoration: const InputDecoration(labelText: 'Pilih Lot Kolektif Poktan'),
                    items: matchingLots
                        .map((l) => DropdownMenuItem(
                              value: l.id,
                              child: Text(
                                '${l.groupNama} (${formatKg(l.terkumpulKg)})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() {
                      lotId = v;
                      if (v != null) {
                        final vol = matchingLots.firstWhere((e) => e.id == v).terkumpulKg;
                        qtyCtrl.text = vol.clamp(1, dem.sisaKuotaKg).toStringAsFixed(0);
                      }
                    }),
                  ),
                const SizedBox(height: 12),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Volume Ditawarkan (kg)'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: tawarCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Harga Tawar (Rp/kg)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
            FilledButton(
              onPressed: () async {
                final rootMessenger = ScaffoldMessenger.of(context);
                final dialogMessenger = ScaffoldMessenger.of(ctx);
                final nav = Navigator.of(ctx);
                try {
                  await widget.appState.api.submitSale(widget.appState.currentUser!, {
                    if (!useLot) 'stockId': stockId,
                    if (useLot) 'lotId': lotId,
                    'demandId': dem.id,
                    'qtyKg': double.tryParse(qtyCtrl.text) ?? 0,
                    'hargaTawar': int.tryParse(tawarCtrl.text) ?? dem.hargaAcuan,
                  });
                  if (ctx.mounted) nav.pop();
                  await _refreshAll();
                  if (mounted) {
                    rootMessenger.showSnackBar(
                      const SnackBar(content: Text('Penawaran jual berhasil diajukan.')),
                    );
                  }
                } catch (e) {
                  if (ctx.mounted) {
                    dialogMessenger.showSnackBar(
                      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                    );
                  }
                }
              },
              child: const Text('Ajukan Jual'),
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
    final w = MediaQuery.sizeOf(context).width;
    final isDesktop = w >= 1024;
    final isTablet = w >= 640 && w < 1024;

    final mainContent = _loading
        ? const Padding(
            padding: EdgeInsets.all(20),
            child: StatePanel(
              icon: Icons.sync_rounded,
              title: 'Memuat data panen, gudang, dan bursa pembeli',
              message: 'Menyinkronkan stok bebas dan status pengajuan terkini.',
              isLoading: true,
            ),
          )
        : _loadError != null
            ? Padding(
                padding: const EdgeInsets.all(20),
                child: StatePanel(
                  icon: Icons.cloud_off_rounded,
                  title: 'Gagal memuat data ruang kerja petani',
                  message: _loadError!,
                  actionLabel: 'Muat Ulang Data',
                  onAction: _refreshAll,
                  isError: true,
                ),
              )
            : IndexedStack(
                index: _navIndex,
                children: [
                  _buildStokDanHargaTab(p),
                  _buildSimpanDanLotTab(p),
                  _buildJualDanRiwayatTab(p),
                ],
              );

    return Scaffold(
      appBar: buildSimpanJualAppBar(
        context,
        appState: widget.appState,
        subtitle: _isKetuaPoktan
            ? '${user.nama} • Ketua Poktan (${user.kabupaten})'
            : '${user.nama} (${user.kabupaten})',
        onRefresh: _refreshAll,
      ),
      floatingActionButton: _navIndex == 0
          ? SplitGoldCtaButton(
              label: 'Catat Stok Panen',
              onPressed: _showAddStockSheet,
            )
          : null,
      bottomNavigationBar: (!isDesktop && !isTablet)
          ? SafeArea(
              top: false,
              child: NavigationBar(
                selectedIndex: _navIndex,
                onDestinationSelected: (i) => setState(() => _navIndex = i),
                destinations: const [
                  NavigationDestination(
                    icon: Icon(Icons.inventory_2_outlined),
                    selectedIcon: Icon(Icons.inventory_2_rounded),
                    label: 'Stok & Harga',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.warehouse_outlined),
                    selectedIcon: Icon(Icons.warehouse_rounded),
                    label: 'Simpan & Lot',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.storefront_outlined),
                    selectedIcon: Icon(Icons.storefront_rounded),
                    label: 'Jual & Status',
                  ),
                ],
              ),
            )
          : null,
      body: isDesktop
          ? Row(
              children: [
                _buildDesignedDesktopSidebar(p),
                Expanded(child: mainContent),
              ],
            )
          : isTablet
              ? Row(
                  children: [
                    NavigationRail(
                      backgroundColor: p.frameBg,
                      selectedIndex: _navIndex,
                      indicatorColor: p.harvestGold,
                      selectedIconTheme: IconThemeData(color: p.onGold),
                      unselectedIconTheme: const IconThemeData(color: Color(0xFFC2D6C4)),
                      selectedLabelTextStyle:
                          TextStyle(color: p.goldTextOnDark, fontWeight: FontWeight.w800),
                      unselectedLabelTextStyle: const TextStyle(color: Color(0xFFC2D6C4)),
                      onDestinationSelected: (i) => setState(() => _navIndex = i),
                      labelType: NavigationRailLabelType.all,
                      destinations: const [
                        NavigationRailDestination(
                          icon: Icon(Icons.inventory_2_outlined),
                          selectedIcon: Icon(Icons.inventory_2_rounded),
                          label: Text('Stok & Harga'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.warehouse_outlined),
                          selectedIcon: Icon(Icons.warehouse_rounded),
                          label: Text('Simpan & Lot'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.storefront_outlined),
                          selectedIcon: Icon(Icons.storefront_rounded),
                          label: Text('Jual & Status'),
                        ),
                      ],
                    ),
                    Expanded(child: mainContent),
                  ],
                )
              : mainContent,
    );
  }

  Widget _buildDesignedDesktopSidebar(SimpanJualPalette p) {
    const items = [
      (icon: Icons.inventory_2_rounded, label: 'Stok & Proyeksi Harga'),
      (icon: Icons.warehouse_rounded, label: 'Gudang SRG & Lot Poktan'),
      (icon: Icons.storefront_rounded, label: 'Janji Beli & Riwayat'),
    ];

    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      width: _sidebarExpanded ? 248 : 76,
      color: p.frameBg,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 12, 10),
            child: Row(
              mainAxisAlignment:
                  _sidebarExpanded ? MainAxisAlignment.spaceBetween : MainAxisAlignment.center,
              children: [
                if (_sidebarExpanded)
                  Text(
                    'MENU PETANI',
                    style: TextStyle(
                      color: p.goldTextOnDark,
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.2,
                    ),
                  ),
                IconButton(
                  tooltip: _sidebarExpanded ? 'Ciutkan bilah menu' : 'Bentangkan bilah menu',
                  onPressed: () => setState(() => _sidebarExpanded = !_sidebarExpanded),
                  icon: Icon(
                    _sidebarExpanded
                        ? Icons.keyboard_double_arrow_left_rounded
                        : Icons.keyboard_double_arrow_right_rounded,
                    color: Colors.white,
                  ),
                ),
              ],
            ),
          ),
          for (var i = 0; i < items.length; i++)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              child: Semantics(
                button: true,
                selected: _navIndex == i,
                label: items[i].label,
                child: InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => setState(() => _navIndex = i),
                  child: Container(
                    height: 48,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: _navIndex == i ? p.harvestGold : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Row(
                      mainAxisAlignment:
                          _sidebarExpanded ? MainAxisAlignment.start : MainAxisAlignment.center,
                      children: [
                        Icon(
                          items[i].icon,
                          color: _navIndex == i ? p.onGold : const Color(0xFFC2D6C4),
                          size: 20,
                        ),
                        if (_sidebarExpanded) ...[
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              items[i].label,
                              style: TextStyle(
                                color: _navIndex == i ? p.onGold : Colors.white,
                                fontWeight: _navIndex == i ? FontWeight.w900 : FontWeight.w600,
                                fontSize: 13.5,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          const Spacer(),
          if (_sidebarExpanded)
            Container(
              margin: const EdgeInsets.all(14),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: p.stageLeft,
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(18),
                  topRight: Radius.circular(6),
                  bottomLeft: Radius.circular(6),
                  bottomRight: Radius.circular(10),
                ),
              ),
              child: Text(
                'Stok aktif: ${_stocks.length} lot panen\nKode poktan demo: TANIJAYA',
                style: const TextStyle(color: Color(0xFFC2D6C4), fontSize: 12, height: 1.4),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildStokDanHargaTab(SimpanJualPalette p) {
    final activeLots =
        _lots.where((l) => l.isKetua && l.status != 'selesai').toList();

    return RefreshIndicator(
      onRefresh: _refreshAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 108),
        children: [
          // Banner ringkas beraksen lengkung emas sesuai identitas visual
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [p.stageLeft, p.stageMid],
                begin: Alignment.centerLeft,
                end: Alignment.centerRight,
              ),
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(30),
                topRight: Radius.circular(8),
                bottomLeft: Radius.circular(8),
                bottomRight: Radius.circular(16),
              ),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _isKetuaPoktan ? 'LUMBUNG POKTAN & STOK ANGGOTA' : 'LUMBUNG STOK PETANI',
                        style: TextStyle(
                          color: p.goldTextOnDark,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.3,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        _isKetuaPoktan
                            ? 'Pantau lot himpunan anggota poktan atau hitung keputusan simpan stok.'
                            : 'Pilih stok panen untuk menghitung titik impas tahan gudang atau adu panjar.',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (_isKetuaPoktan && activeLots.isNotEmpty) ...[
            const SizedBox(height: 14),
            Builder(builder: (context) {
              final leadLot = activeLots.first;
              return Card(
                color: p.surfaceAlt,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          StampBadge(
                            label: 'KETUA: ${leadLot.kodeGabung}',
                            tone: StampTone.ok,
                            icon: Icons.verified_user_outlined,
                          ),
                          StampBadge(
                            label: formatStatusLabel(leadLot.status),
                            tone: leadLot.status == 'siap_ajukan' ? StampTone.ok : StampTone.neutral,
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        '${leadLot.groupNama}: Lot ${leadLot.commodityNama}',
                        style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: p.ink),
                      ),
                      const SizedBox(height: 6),
                      LedgerRow(
                        label: 'Terkumpul kolektif',
                        value:
                            '${formatKg(leadLot.terkumpulKg)} / ${formatKg(leadLot.targetKg)} (${leadLot.progressPct}%)',
                        emphasize: true,
                      ),
                      const SizedBox(height: 6),
                      LinearProgressIndicator(
                        value: (leadLot.progressPct / 100.0).clamp(0.0, 1.0),
                        minHeight: 7,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton.icon(
                            onPressed: () => setState(() {
                              _simpanInitialTab = 1;
                              _simpanTabVersion++;
                              _navIndex = 1;
                            }),
                            icon: const Icon(Icons.groups_rounded, size: 18),
                            label: const Text('Kelola Lot Kolektif'),
                          ),
                          OutlinedButton.icon(
                            onPressed: () {
                              setState(() {
                                _whFilterComm = leadLot.commodityKode;
                                _simpanInitialTab = 0;
                                _simpanTabVersion++;
                                _navIndex = 1;
                              });
                              _refreshAll();
                            },
                            icon: const Icon(Icons.warehouse_outlined, size: 18),
                            label: const Text('Sewa Gudang Lot'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
          ],
          const SizedBox(height: 16),
          if (_stocks.isEmpty)
            StatePanel(
              icon: Icons.inventory_2_outlined,
              title: 'Belum ada catatan stok panen',
              message:
                  'Tambahkan stok gabah atau jagung Anda terlebih dahulu untuk membuka kalkulator titik impas dan pencarian gudang.',
              actionLabel: 'Catat Stok Pertama',
              onAction: _showAddStockSheet,
            )
          else
            ResponsiveThreeStageGrid(
              maxColumns: 2,
              children: _stocks.map((st) {
                final perluJemur = st.kadarAir > st.commodityParams.kadarAirMaksPct;
                return Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Text(
                                st.commodityNama,
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w900,
                                  color: p.ink,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            StampBadge(
                              label: formatStatusLabel(st.status),
                              tone: st.freeKg > 0 ? StampTone.ok : StampTone.neutral,
                            ),
                          ],
                        ),
                        if (st.freeKg == 0 && st.reservedKg > 0) ...[
                          const SizedBox(height: 4),
                          Text(
                            'Seluruh volume sedang terkunci pada sewa gudang atau Lot Poktan.',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: p.inkMuted,
                            ),
                          ),
                        ],
                        const SizedBox(height: 4),
                        Text(
                          'Panen ${st.tglPanen} • ${st.kabupaten}',
                          style: TextStyle(fontSize: 12.5, color: p.inkMuted),
                        ),
                        const Divider(height: 18),
                        LedgerRow(
                          label: 'Total panen tercatat',
                          value: '${formatKg(st.qtyKg)} (${formatSetaraKarung(st.qtyKg)})',
                        ),
                        LedgerRow(label: 'Terkunci pada sewa/lot', value: formatKg(st.reservedKg)),
                        LedgerRow(
                          label: 'Stok bebas siap alokasi',
                          value: formatKg(st.freeKg),
                          emphasize: true,
                          valueColor: p.okInk,
                        ),
                        LedgerRow(
                          label: 'Kadar air aktual',
                          value: perluJemur
                              ? '${st.kadarAir}% (Jemur ke ≤${st.commodityParams.kadarAirMaksPct}%)'
                              : '${st.kadarAir}% (Siap simpan)',
                          valueColor: perluJemur ? p.warnInk : p.okInk,
                        ),
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton.icon(
                                onPressed: () => Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) =>
                                        StockDecisionScreen(appState: widget.appState, stock: st),
                                  ),
                                ),
                                icon: const Icon(Icons.calculate_outlined, size: 18),
                                label: const Text('Buka Hitungan Keputusan'),
                              ),
                            ),
                            if (st.reservedKg == 0 && st.soldKg == 0) ...[
                              const SizedBox(width: 8),
                              IconButton(
                                tooltip: 'Hapus catatan stok ini',
                                onPressed: () async {
                                  final confirmed = await showDialog<bool>(
                                    context: context,
                                    builder: (ctx) => AlertDialog(
                                      title: const Text('Hapus Catatan Stok?'),
                                      content: Text(
                                        'Catatan ${st.commodityNama} (${formatKg(st.qtyKg)}) akan dihapus permanen.',
                                      ),
                                      actions: [
                                        TextButton(
                                          onPressed: () => Navigator.pop(ctx, false),
                                          child: const Text('Batal'),
                                        ),
                                        FilledButton(
                                          onPressed: () => Navigator.pop(ctx, true),
                                          child: const Text('Hapus'),
                                        ),
                                      ],
                                    ),
                                  );
                                  if (confirmed == true) {
                                    await _runSafeAction(() => widget.appState.api.deleteStock(st.id));
                                  }
                                },
                                icon: Icon(Icons.delete_outline_rounded, color: p.dangerInk),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }).toList(),
            ),
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Bagaimana arah harga $_selectedPriceComm dalam 4 sampai 12 minggu ke depan?',
                    style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900, color: p.ink),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: _commodities.any((c) => c.kode == _selectedPriceComm)
                        ? _selectedPriceComm
                        : (_commodities.isNotEmpty ? _commodities.first.kode : 'jagung'),
                    decoration: const InputDecoration(labelText: 'Pilih Komoditas Grafik Harga'),
                    items: _commodities
                        .map((c) => DropdownMenuItem(
                              value: c.kode,
                              child: Text(c.nama, overflow: TextOverflow.ellipsis),
                            ))
                        .toList(),
                    onChanged: (v) async {
                      if (v == null) return;
                      setState(() => _selectedPriceComm = v);
                      await _refreshAll();
                    },
                  ),
                  const SizedBox(height: 10),
                  Text(
                    'Harga acuan terkini: ${formatRupiah(_latestPrice)}/kg (Data ilustrasi Jawa Tengah)',
                    style: TextStyle(fontSize: 13, color: p.inkMuted),
                  ),
                  const SizedBox(height: 12),
                  if (_forecast != null)
                    PriceForecastChart(series: _priceSeries, forecast: _forecast!),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSimpanDanLotTab(SimpanJualPalette p) {
    final user = widget.appState.currentUser!;
    return DefaultTabController(
      key: ValueKey('simpan-tab-$_simpanInitialTab-$_simpanTabVersion'),
      initialIndex: _simpanInitialTab,
      length: 2,
      child: Column(
        children: [
          Material(
            color: p.surface,
            child: const TabBar(
              tabs: [
                Tab(text: 'Peta & Skor Gudang'),
                Tab(text: 'Lot Kolektif Poktan'),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              children: [
                ListView(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 96),
                  children: [
                    Wrap(
                      spacing: 12,
                      runSpacing: 8,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        DropdownButton<String>(
                          value: _commodities.any((c) => c.kode == _whFilterComm)
                              ? _whFilterComm
                              : 'jagung',
                          items: _commodities
                              .map((c) => DropdownMenuItem(
                                    value: c.kode,
                                    child: Text('Komoditas: ${c.nama}'),
                                  ))
                              .toList(),
                          onChanged: (v) async {
                            if (v == null) return;
                            setState(() => _whFilterComm = v);
                            await _refreshAll();
                          },
                        ),
                        FilterChip(
                          label: const Text('Khusus Gudang SRG'),
                          selected: _onlySrg,
                          onSelected: (v) async {
                            setState(() => _onlySrg = v);
                            await _refreshAll();
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    WarehouseMapCard(
                      farmerKabupaten: user.kabupaten,
                      warehouses: _warehouses,
                      onSelectWarehouse: (wh) {
                        if (wh.score.isEligible) _showRentalDialog(wh);
                      },
                    ),
                    const SizedBox(height: 16),
                    if (_warehouses.isEmpty)
                      const StatePanel(
                        icon: Icons.warehouse_outlined,
                        title: 'Tidak ada gudang yang cocok dengan saringan ini',
                        message: 'Matikan filter Khusus Gudang SRG atau ganti komoditas.',
                      )
                    else
                      ResponsiveThreeStageGrid(
                        maxColumns: 2,
                        children: _warehouses.map((wh) {
                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          wh.nama,
                                          style: TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w900,
                                            color: p.ink,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      StampBadge(
                                        label: wh.score.isEligible
                                            ? 'SKOR ${wh.score.totalScore}/100'
                                            : 'TIDAK MEMENUHI',
                                        tone: wh.score.isEligible ? StampTone.ok : StampTone.warn,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  LedgerRow(
                                    label: 'Lokasi & estimasi jarak jalan',
                                    value: '${wh.kabupaten} (~${wh.score.distanceKm} km)',
                                  ),
                                  LedgerRow(
                                    label: 'Sisa ruang tersedia',
                                    value: formatKg(wh.tersediaKg),
                                    emphasize: true,
                                  ),
                                  LedgerRow(
                                    label: 'Tarif simpan harian',
                                    value: 'Rp${wh.tarifPerKgHari}/kg/hari',
                                  ),
                                  if (!wh.score.isEligible && wh.score.ineligibleReason != null)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 8),
                                      child: Text(
                                        'Kendala: ${wh.score.ineligibleReason}',
                                        style: TextStyle(
                                          color: p.dangerInk,
                                          fontWeight: FontWeight.w700,
                                          fontSize: 13,
                                        ),
                                      ),
                                    )
                                  else ...[
                                    const SizedBox(height: 8),
                                    Text(
                                      '${wh.score.totalScore >= 75 ? "Cocok & Dekat" : "Layak Dipakai"} • Estimasi ${wh.score.distanceKm} km dari lokasi Anda',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: p.okInk,
                                      ),
                                    ),
                                    Theme(
                                      data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                                      child: ExpansionTile(
                                        tilePadding: EdgeInsets.zero,
                                        title: Text(
                                          'Lihat Rincian Skor Gudang',
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w700,
                                            color: p.inkMuted,
                                          ),
                                        ),
                                        children: [
                                          Padding(
                                            padding: const EdgeInsets.only(bottom: 8),
                                            child: Text(
                                              'Fasilitas ${wh.score.fasilitasWajib}/30 • Kondisi/SRG ${wh.score.kondisiDanSrg}/30 • Jarak ${wh.score.jarak}/15 • Tarif ${wh.score.tarif}/15 • Ruang ${wh.score.kapasitas}/10',
                                              style: TextStyle(fontSize: 12, color: p.inkMuted),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    FilledButton.icon(
                                      onPressed: () => _showRentalDialog(wh),
                                      icon: const Icon(Icons.lock_clock_outlined, size: 18),
                                      label: const Text('Ajukan Sewa Ruang'),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                  ],
                ),

                ListView(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 96),
                  children: [
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _showJoinGroupDialog,
                          icon: const Icon(Icons.group_add_outlined),
                          label: const Text('Gabung Kode Poktan'),
                        ),
                        FilledButton.icon(
                          onPressed: _showCreateGroupOrLotDialog,
                          icon: const Icon(Icons.add_business_outlined),
                          label: const Text('Buat Poktan / Lot Baru'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    if (_groups.isNotEmpty)
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: _groups
                            .map((g) => StampBadge(
                                  label: '${g.nama} • KODE: ${g.kodeGabung}',
                                  icon: Icons.groups_rounded,
                                ))
                            .toList(),
                      ),
                    const SizedBox(height: 14),
                    if (_lots.isEmpty)
                      StatePanel(
                        icon: Icons.groups_outlined,
                        title: 'Belum tergabung pada Lot Kolektif',
                        message:
                            'Masukkan kode gabung TANIJAYA untuk ikut menghimpun stok bersama kelompok tani.',
                        actionLabel: 'Masukkan Kode Poktan',
                        onAction: _showJoinGroupDialog,
                      )
                    else
                      ..._lots.map((lt) {
                        final hasFreeMatch =
                            _stocks.any((s) => s.freeKg > 0 && s.commodityKode == lt.commodityKode);
                        final canTransactLot = lt.isKetua &&
                            lt.terkumpulKg > 0 &&
                            (lt.status == 'mengumpulkan' ||
                                lt.status == 'siap_ajukan' ||
                                lt.status == 'disimpan');

                        return Padding(
                          padding: const EdgeInsets.only(bottom: 14),
                          child: Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${lt.groupNama}: Lot ${lt.commodityNama}',
                                          style: TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w900,
                                            color: p.ink,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      StampBadge(
                                        label: formatStatusLabel(lt.status),
                                        tone: lt.status == 'siap_ajukan'
                                            ? StampTone.ok
                                            : StampTone.neutral,
                                      ),
                                    ],
                                  ),
                                  if (lt.isKetua) ...[
                                    const SizedBox(height: 8),
                                    StampBadge(
                                      label: 'KETUA POKTAN • KODE ${lt.kodeGabung}',
                                      tone: StampTone.ok,
                                      icon: Icons.verified_user_outlined,
                                    ),
                                  ],
                                  const SizedBox(height: 8),
                                  LedgerRow(
                                    label: 'Progres volume terkumpul',
                                    value:
                                        '${formatKg(lt.terkumpulKg)} / ${formatKg(lt.targetKg)} (${lt.progressPct}%)',
                                    emphasize: true,
                                  ),
                                  const SizedBox(height: 6),
                                  LinearProgressIndicator(
                                    value: (lt.progressPct / 100.0).clamp(0.0, 1.0),
                                    minHeight: 8,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  const SizedBox(height: 10),
                                  ...lt.contributions.map((c) => Text(
                                        '- ${c.userNama}: ${formatKg(c.qtyKg)} (${c.sharePct}% porsi)',
                                        style: TextStyle(fontSize: 13, color: p.inkMuted),
                                      )),
                                  const SizedBox(height: 12),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      if ((lt.status == 'mengumpulkan' || lt.status == 'siap_ajukan') &&
                                          hasFreeMatch)
                                        FilledButton.icon(
                                          onPressed: () => _showContributeLotDialog(lt),
                                          icon: const Icon(Icons.merge_type_rounded),
                                          label: const Text('Sumbang Stok Bebas'),
                                        ),
                                      if (canTransactLot) ...[
                                        OutlinedButton.icon(
                                          onPressed: () {
                                            setState(() {
                                              _whFilterComm = lt.commodityKode;
                                              _simpanInitialTab = 0;
                                              _simpanTabVersion++;
                                            });
                                            _refreshAll();
                                          },
                                          icon: const Icon(Icons.warehouse_outlined, size: 18),
                                          label: const Text('Sewa Gudang Lot'),
                                        ),
                                        OutlinedButton.icon(
                                          onPressed: () => setState(() {
                                            _jualInitialTab = 0;
                                            _navIndex = 2;
                                          }),
                                          icon: const Icon(Icons.storefront_outlined, size: 18),
                                          label: const Text('Jual Lot ke Pembeli'),
                                        ),
                                      ],
                                    ],
                                  ),
                                  if ((lt.status == 'mengumpulkan' || lt.status == 'siap_ajukan') &&
                                      !hasFreeMatch) ...[
                                    const SizedBox(height: 6),
                                    Text(
                                      'Stok bebas ${lt.commodityNama} Anda saat ini 0 kg. Catat panen baru di tab Stok & Harga untuk menyumbang.',
                                      style: TextStyle(fontSize: 12, color: p.inkMuted),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        );
                      }),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  StampTone _statusTone(String status) {
    return switch (status) {
      'diterima' || 'selesai' => StampTone.ok,
      'ditolak' || 'dibatalkan' => StampTone.danger,
      _ => StampTone.warn,
    };
  }

  Widget _buildJualDanRiwayatTab(SimpanJualPalette p) {
    return DefaultTabController(
      key: ValueKey('jual-tab-$_jualInitialTab'),
      initialIndex: _jualInitialTab,
      length: 2,
      child: Column(
        children: [
          Material(
            color: p.surface,
            child: const TabBar(
              tabs: [
                Tab(text: 'Bursa Janji Beli'),
                Tab(text: 'Status Sewa & Jual'),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              children: [
                ListView(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 96),
                  children: [
                    if (_demands.isEmpty)
                      const StatePanel(
                        icon: Icons.storefront_outlined,
                        title: 'Belum ada pengumuman Janji Beli aktif',
                        message: 'Kebutuhan pasokan baru dari koperasi dan SPPG akan tampil di sini.',
                      )
                    else
                      ResponsiveThreeStageGrid(
                        maxColumns: 2,
                        children: _demands.map((d) {
                          final hasMatch = _stocks.any(
                                (s) => s.freeKg > 0 && s.commodityKode == d.commodityKode,
                              ) ||
                              _lots.any(
                                (l) =>
                                    l.isKetua &&
                                    l.terkumpulKg > 0 &&
                                    l.commodityKode == d.commodityKode &&
                                    (l.status == 'siap_ajukan' ||
                                        l.status == 'mengumpulkan' ||
                                        l.status == 'disimpan'),
                              );
                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${d.commodityNama}: ${d.buyerNama}',
                                          style: TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w900,
                                            color: p.ink,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      StampBadge(
                                        label: '${formatRupiah(d.hargaAcuan)}/kg',
                                        tone: StampTone.warn,
                                        icon: Icons.payments_outlined,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  LedgerRow(label: 'Wilayah serah terima', value: d.kabupaten),
                                  LedgerRow(label: 'Batas waktu butuh', value: d.dibutuhkanPada),
                                  LedgerRow(
                                    label: 'Sisa kuota belum terpenuhi',
                                    value: formatKg(d.sisaKuotaKg),
                                    emphasize: true,
                                  ),
                                  if (d.catatanMutu != null)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 4),
                                      child: Text(
                                        'Syarat mutu: ${d.catatanMutu}',
                                        style: TextStyle(fontSize: 12.5, color: p.inkMuted),
                                      ),
                                    ),
                                  const SizedBox(height: 8),
                                  LinearProgressIndicator(
                                    value: (d.progressPct / 100.0).clamp(0.0, 1.0),
                                    minHeight: 7,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  const SizedBox(height: 12),
                                  Wrap(
                                    spacing: 10,
                                    runSpacing: 8,
                                    crossAxisAlignment: WrapCrossAlignment.center,
                                    children: [
                                      if (hasMatch)
                                        const StampBadge(
                                          label: 'COCOK DENGAN STOK ANDA',
                                          tone: StampTone.ok,
                                        ),
                                      FilledButton(
                                        onPressed: () => _showSaleDialog(d),
                                        child: const Text('Ajukan Penawaran Jual'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                  ],
                ),

                ListView(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 96),
                  children: [
                    Text('Pengajuan Sewa Gudang',
                        style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900, color: p.ink)),
                    const SizedBox(height: 10),
                    if (_rentals.isEmpty)
                      StatePanel(
                        icon: Icons.warehouse_outlined,
                        title: 'Belum ada pengajuan sewa ruang simpan',
                        message:
                            'Buka tab Simpan & Lot untuk memilih gudang SRG atau koperasi terdekat.',
                        actionLabel: 'Cari Gudang Simpan',
                        onAction: () => setState(() => _navIndex = 1),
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
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            r.warehouseNama,
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 15.5,
                                              color: p.ink,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        StampBadge(
                                          label: formatStatusLabel(r.status),
                                          tone: _statusTone(r.status),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    LedgerRow(
                                      label: 'Volume & durasi',
                                      value: '${formatKg(r.qtyKg)} • ${r.hari} hari',
                                    ),
                                    LedgerRow(
                                      label: 'Estimasi biaya sewa',
                                      value: formatRupiah(r.estimasiBiaya),
                                      emphasize: true,
                                    ),
                                    if (r.status == 'ditolak' &&
                                        r.alasanTolak != null &&
                                        r.alasanTolak!.isNotEmpty) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        'Alasan ditolak: ${r.alasanTolak}',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w700,
                                          color: p.dangerInk,
                                        ),
                                      ),
                                    ],
                                    if (((r.status == 'diterima' || r.status == 'selesai') &&
                                            r.kontakWa != null) ||
                                        r.status == 'diajukan' ||
                                        r.status == 'diterima') ...[
                                      const SizedBox(height: 12),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          if ((r.status == 'diterima' || r.status == 'selesai') &&
                                              r.kontakWa != null)
                                            FilledButton.tonalIcon(
                                              onPressed: () => _openWhatsApp(
                                                r.kontakWa,
                                                'Halo Pengelola ${r.warehouseNama}, terkait pengajuan sewa ${formatKg(r.qtyKg)} (${formatStatusLabel(r.status)}).',
                                              ),
                                              icon: const Icon(Icons.chat_outlined, size: 16),
                                              label: const Text('WhatsApp'),
                                            ),
                                          if (r.status == 'diajukan' || r.status == 'diterima')
                                            OutlinedButton(
                                              onPressed: () => _runSafeAction(
                                                () => widget.appState.api.respondRental(r.id, 'batal'),
                                              ),
                                              child: const Text('Batalkan'),
                                            ),
                                        ],
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          )),
                    const SizedBox(height: 20),
                    Text('Penawaran Jual ke Pembeli Siaga',
                        style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900, color: p.ink)),
                    const SizedBox(height: 10),
                    if (_sales.isEmpty)
                      const StatePanel(
                        icon: Icons.handshake_outlined,
                        title: 'Belum ada penawaran jual aktif',
                        message: 'Pilih salah satu kebutuhan pembeli di tab Bursa Janji Beli.',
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
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            '${s.commodityNama} ke ${s.buyerNama}',
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 15.5,
                                              color: p.ink,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        StampBadge(
                                          label: formatStatusLabel(s.status),
                                          tone: _statusTone(s.status),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    LedgerRow(
                                      label: 'Volume & harga tawar',
                                      value: '${formatKg(s.qtyKg)} @ ${formatRupiah(s.hargaTawar)}/kg',
                                    ),
                                    LedgerRow(
                                      label: 'Total nilai transaksi',
                                      value: formatRupiah(s.totalNilaiRp),
                                      emphasize: true,
                                    ),
                                    if (s.status == 'ditolak' &&
                                        s.alasanTolak != null &&
                                        s.alasanTolak!.isNotEmpty) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        'Alasan ditolak: ${s.alasanTolak}',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w700,
                                          color: p.dangerInk,
                                        ),
                                      ),
                                    ],
                                    if (((s.status == 'diterima' || s.status == 'selesai') &&
                                            s.buyerNoWa != null) ||
                                        s.status == 'diajukan' ||
                                        s.status == 'diterima') ...[
                                      const SizedBox(height: 12),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          if ((s.status == 'diterima' || s.status == 'selesai') &&
                                              s.buyerNoWa != null)
                                            FilledButton.tonalIcon(
                                              onPressed: () => _openWhatsApp(
                                                s.buyerNoWa,
                                                'Halo ${s.buyerNama}, terkait penawaran ${s.commodityNama} (${formatKg(s.qtyKg)}) status ${formatStatusLabel(s.status)}.',
                                              ),
                                              icon: const Icon(Icons.chat_outlined, size: 16),
                                              label: const Text('WhatsApp'),
                                            ),
                                          if (s.status == 'diajukan' || s.status == 'diterima')
                                            OutlinedButton(
                                              onPressed: () => _runSafeAction(
                                                () => widget.appState.api.respondSale(s.id, 'batal'),
                                              ),
                                              child: const Text('Batalkan'),
                                            ),
                                        ],
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          )),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _showJoinGroupDialog() {
    final ctrl = TextEditingController();
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Gabung Kelompok Tani via Kode'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'Kode Gabung 8 Karakter',
            hintText: 'Contoh demo: TANIJAYA',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () async {
              final nav = Navigator.of(ctx);
              final msg = ScaffoldMessenger.of(ctx);
              try {
                final code = ctrl.text.trim().isEmpty ? 'TANIJAYA' : ctrl.text.trim();
                await widget.appState.api.joinGroup(widget.appState.currentUser!.id, code);
                if (ctx.mounted) nav.pop();
                await _refreshAll();
              } catch (e) {
                if (ctx.mounted) {
                  msg.showSnackBar(SnackBar(content: Text('$e')));
                }
              }
            },
            child: const Text('Gabung Poktan'),
          ),
        ],
      ),
    );
  }

  void _showCreateGroupOrLotDialog() {
    final user = widget.appState.currentUser!;
    final leaderGroups = _groups.where((g) => g.isKetua).toList();
    if (leaderGroups.isEmpty) {
      final namaCtrl = TextEditingController();
      showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Buat Kelompok Tani Baru'),
          content: TextField(
            controller: namaCtrl,
            decoration: const InputDecoration(
              labelText: 'Nama Kelompok Tani',
              hintText: 'Contoh: Poktan Sri Rejeki',
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
            FilledButton(
              onPressed: () {
                final nav = Navigator.of(ctx);
                final name =
                    namaCtrl.text.trim().isEmpty ? 'Poktan Harapan Tani' : namaCtrl.text.trim();
                _runSafeAction(
                  () => widget.appState.api.createGroup(user.id, user.nama, name, user.kabupaten),
                  popNav: nav,
                  errorContext: ctx,
                );
              },
              child: const Text('Buat Poktan'),
            ),
          ],
        ),
      );
      return;
    }

    var grpId = leaderGroups.first.id;
    var commKode = _commodities.isNotEmpty ? _commodities.first.kode : 'jagung';
    final targetCtrl = TextEditingController(text: '10000');
    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: const Text('Buat Lot Kolektif Baru'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: grpId,
                  decoration: const InputDecoration(labelText: 'Pilih Poktan'),
                  items: leaderGroups
                      .map((g) => DropdownMenuItem(
                            value: g.id,
                            child: Text(g.nama, overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => grpId = v ?? grpId),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: _commodities.any((c) => c.kode == commKode)
                      ? commKode
                      : (_commodities.isNotEmpty ? _commodities.first.kode : null),
                  decoration: const InputDecoration(labelText: 'Komoditas Lot'),
                  items: _commodities
                      .map((c) => DropdownMenuItem(
                            value: c.kode,
                            child: Text(c.nama, overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => commKode = v ?? commKode),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: targetCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Target Volume Lot (kg)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
            FilledButton(
              onPressed: () {
                final nav = Navigator.of(ctx);
                _runSafeAction(
                  () => widget.appState.api
                      .createLot(grpId, commKode, double.tryParse(targetCtrl.text) ?? 10000),
                  popNav: nav,
                  errorContext: ctx,
                );
              },
              child: const Text('Simpan Lot'),
            ),
          ],
        ),
      ),
    );
  }

  void _showContributeLotDialog(LotItem lt) {
    final matching =
        _stocks.where((s) => s.freeKg > 0 && s.commodityKode == lt.commodityKode).toList();
    if (matching.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Tidak ada stok bebas ${lt.commodityNama} untuk disumbangkan.')),
      );
      return;
    }
    var stId = matching.first.id;
    final qtyCtrl = TextEditingController(text: matching.first.freeKg.toStringAsFixed(0));
    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => AlertDialog(
          title: Text('Kontribusi Stok ke ${lt.groupNama}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: stId,
                  decoration: const InputDecoration(labelText: 'Pilih Stok Bebas'),
                  items: matching
                      .map((s) => DropdownMenuItem(
                            value: s.id,
                            child: Text(
                              '${s.commodityNama} (${formatKg(s.freeKg)})',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() {
                    stId = v ?? stId;
                    final found = matching.where((e) => e.id == stId).toList();
                    if (found.isNotEmpty) {
                      qtyCtrl.text = found.first.freeKg.toStringAsFixed(0);
                    }
                  }),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: qtyCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Berat Disumbangkan (kg)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
            FilledButton(
              onPressed: () {
                final nav = Navigator.of(ctx);
                final user = widget.appState.currentUser!;
                _runSafeAction(
                  () => widget.appState.api.contributeLot(
                    user.id,
                    user.nama,
                    lt.id,
                    stId,
                    double.tryParse(qtyCtrl.text) ?? 0,
                  ),
                  popNav: nav,
                  errorContext: ctx,
                );
              },
              child: const Text('Simpan Kontribusi'),
            ),
          ],
        ),
      ),
    );
  }
}
