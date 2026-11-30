import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/engine.dart';
import '../core/formatters.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/price_forecast_chart.dart';
import '../widgets/server_config_dialog.dart';

class LandingScreen extends StatefulWidget {
  final AppState appState;
  final VoidCallback onOpenAuth;

  const LandingScreen({
    super.key,
    required this.appState,
    required this.onOpenAuth,
  });

  @override
  State<LandingScreen> createState() => _LandingScreenState();
}

class _LandingScreenState extends State<LandingScreen> {
  final ScrollController _scrollCtrl = ScrollController();
  final GlobalKey _simulatorKey = GlobalKey();
  final GlobalKey _actorsKey = GlobalKey();

  int _heroSlide = 0;
  String _selectedKode = 'jagung';
  String _selectedRegion = 'Jawa Tengah';
  double _qtyKg = 5000;
  double _kadarAir = 18;
  bool _useSrgLoan = true;
  String _panjarMode = 'per_kg';
  bool _demoBusy = false;
  bool _showAdvancedInputs = false;
  bool _showCostDetails = false;
  final _panjarCtrl = TextEditingController(text: '3800');
  final _waCtrl = TextEditingController();
  String? _waFeedback;

  bool _loadingImpact = true;
  String? _impactError;
  Map<String, dynamic>? _impact;
  DecisionResult? _simDecision;
  PanjarResult? _simPanjar;
  List<PricePoint> _latestSeries = const [];
  ForecastOutput? _latestForecast;
  int _latestPrice = 5200;

  static const _slides = [
    (
      tabLabel: '1. Panen Raya',
      eyebrow: 'BANTUAN HITUNG PETANI DESA',
      headline: 'PANEN RAYA',
      subtitlePlain: 'Jangan buru-buru lepas panen murah. Hitung dulu apakah ',
      subtitleBold1: 'simpan di gudang desa',
      subtitleMid: ' lebih untung daripada ',
      subtitleBold2: 'terima uang panjar tengkulak',
      ctaLabel: 'Mulai Hitung Panen Saya',
      kode: 'jagung',
    ),
    (
      tabLabel: '2. Padi Gabah',
      eyebrow: 'HITUNG POTONGAN JEMUR GABAH BASAH',
      headline: 'PADI GABAH',
      subtitlePlain: 'Gabah baru dipanen masih lembap? Hitung otomatis ',
      subtitleBold1: 'susut jemur basah ke kering',
      subtitleMid: ' sebelum dibandingkan ',
      subtitleBold2: 'tebasan tengkulak',
      ctaLabel: 'Coba Hitung Padi Gabah',
      kode: 'gabah',
    ),
    (
      tabLabel: '3. Patungan Poktan',
      eyebrow: 'GABUNG KELOMPOK TANI & KOPERASI',
      headline: 'LUMBUNG DESA',
      subtitlePlain:
          'Panen kecil 1 sampai 3 ton tetap bisa masuk gudang lewat ',
      subtitleBold1: 'patungan Kelompok Tani',
      subtitleMid: ' dan tawarkan ke ',
      subtitleBold2: 'pembeli pasti koperasi',
      ctaLabel: 'Coba 5 Akun Contoh',
      kode: 'jagung',
    ),
  ];

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _scrollCtrl.dispose();
    _panjarCtrl.dispose();
    _waCtrl.dispose();
    super.dispose();
  }

  Future<void> _extractWaOffer() async {
    final txt = _waCtrl.text.trim();
    if (txt.isEmpty) {
      setState(() =>
          _waFeedback = 'Tempel pesan WhatsApp tengkulak terlebih dahulu.');
      return;
    }
    try {
      final res = await widget.appState.api.extractWaOffer(txt);
      if (!mounted) return;
      final qty = (res['jumlah_kg'] as num?)?.toDouble();
      final perKg = (res['harga_per_kg'] as num?)?.toInt();
      final borongan = (res['harga_total_borongan'] as num?)?.toInt();
      final uncertain = (res['field_tidak_pasti'] as List?)?.join(', ') ?? '';
      final catatan = res['catatan']?.toString() ?? '';

      setState(() {
        if (qty != null && qty >= 500 && qty <= 15000) _qtyKg = qty;
        if (borongan != null &&
            borongan > 200000 &&
            (perKg == null || perKg <= 0)) {
          _panjarMode = 'borongan';
          _panjarCtrl.text = borongan.toString();
        } else if (perKg != null && perKg > 0) {
          _panjarMode = 'per_kg';
          _panjarCtrl.text = perKg.toString();
        }
        _waFeedback =
            'Jenis ${res['jenis'] ?? 'panjar'}${qty != null ? ' • ${formatKg(qty)}' : ''}${uncertain.isNotEmpty ? ' • Periksa: $uncertain' : ''}${catatan.isNotEmpty ? ' ($catatan)' : ''}';
      });
      await _recalculateLocal();
    } catch (e) {
      if (!mounted) return;
      setState(() => _waFeedback =
          'Gagal membaca pesan WA: ${e.toString().replaceFirst('Exception: ', '')}');
    }
  }

  Future<void> _quickDemoLogin(String preset) async {
    if (_demoBusy) return;
    setState(() => _demoBusy = true);
    try {
      await widget.appState.loginWithDemo(preset);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text(
                  'Gagal masuk demo: ${e.toString().replaceFirst('Exception: ', '')}')),
        );
      }
    } finally {
      if (mounted) setState(() => _demoBusy = false);
    }
  }

  Future<void> _loadData() async {
    setState(() {
      _loadingImpact = true;
      _impactError = null;
    });
    try {
      final imp = await widget.appState.api.fetchImpact();
      await _recalculateLocal();
      if (mounted) {
        setState(() {
          _impact = imp;
          _loadingImpact = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _impactError = e.toString().replaceFirst('Exception: ', '');
          _loadingImpact = false;
        });
      }
    }
  }

  Future<void> _recalculateLocal() async {
    final pr = await widget.appState.api
        .fetchPrices(_selectedKode, region: _selectedRegion);
    final parsedPanjar =
        double.tryParse(_panjarCtrl.text.replaceAll('.', '')) ??
            (_panjarMode == 'borongan' ? 19000000 : 3800);
    final dec = SimpanJualEngine.evaluateHoldVsSell(
      qtyKg: _qtyKg,
      kadarAirAktual: _kadarAir,
      kadarAirAmbang: pr.commodity.params.kadarAirMaksPct,
      biayaPengeringanPerKg: pr.commodity.params.biayaPengeringanPerKg,
      p0Dry: pr.latestPrice.toDouble(),
      predictions: pr.forecast.predictions,
      tarifSewaPerKgHari: 2.5,
      biayaAngkutPerKg: 20,
      biayaTetap: 100000,
      susutPerBulan: pr.commodity.params.susutPerBulan,
      rasioPinjaman: _useSrgLoan ? 0.70 : 0.0,
      bungaTahunan: 0.06,
    );
    final pj = SimpanJualEngine.evaluatePanjar(
      mode: _panjarMode,
      hargaPanjarPerKg: _panjarMode == 'per_kg'
          ? (parsedPanjar > 0 ? parsedPanjar : 3800)
          : 0,
      totalBoronganRp: _panjarMode == 'borongan'
          ? (parsedPanjar > 0 ? parsedPanjar : 19000000)
          : 0,
      qtyKg: _qtyKg,
      p0Actual: pr.latestPrice.toDouble(),
      pendapatanTahanRp: dec.best.pendapatanTahan.toDouble(),
      pinjamanSrgRp: dec.pinjamanAwal.toDouble(),
    );
    if (mounted) {
      setState(() {
        _latestPrice = pr.latestPrice;
        _latestSeries = pr.series;
        _latestForecast = pr.forecast;
        _simDecision = dec;
        _simPanjar = pj;
      });
    }
  }

  void _scrollToSection(GlobalKey key) {
    final ctx = key.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 380),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = SimpanJualPalette.of(context);
    final w = MediaQuery.sizeOf(context).width;
    final isDesktop = w >= 1024;
    final isTablet = w >= 640 && w < 1024;

    return Scaffold(
      backgroundColor: p.bg,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [p.stageLeft, p.stageMid, p.stageRight],
                  stops: const [0.0, 0.50, 1.0],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                ),
              ),
              child: _buildStageTopNavbar(p,
                  isDesktop: isDesktop, isTablet: isTablet),
            ),
            Expanded(
              child: SingleChildScrollView(
                controller: _scrollCtrl,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Panggung Utama Editorial Botani penuh dari tepi ke tepi tanpa bingkai luar
                    _buildBotanicalShowcaseStage(p, w,
                        isDesktop: isDesktop, isTablet: isTablet),

                    // Area Konten Bawah di atas permukaan bg mode Terang / Gelap
                    Container(
                      color: p.bg,
                      padding: EdgeInsets.symmetric(
                        horizontal: isDesktop ? 36 : (isTablet ? 22 : 16),
                        vertical: isDesktop ? 36 : 24,
                      ),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 1140),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _buildEasyThreeStepBanner(p),
                              SizedBox(height: isDesktop ? 24 : 16),
                              Container(
                                key: _simulatorKey,
                                child: _buildInteractiveSimulatorSection(p,
                                    isDesktop: isDesktop),
                              ),
                              SizedBox(height: isDesktop ? 32 : 22),
                              Container(
                                key: _actorsKey,
                                child: _buildFourActorsSection(p),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBotanicalShowcaseStage(
    SimpanJualPalette p,
    double screenW, {
    required bool isDesktop,
    required bool isTablet,
  }) {
    final slide = _slides[_heroSlide];

    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            p.stageLeft,
            p.stageMid,
            p.stageRight,
          ],
          stops: const [0.0, 0.50, 1.0],
          begin: Alignment.centerLeft,
          end: Alignment.centerRight,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (isDesktop || isTablet)
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: isDesktop ? 476 : 416),
              child: IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      flex: isDesktop ? 55 : 54,
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(
                          isDesktop ? 52 : 28,
                          isDesktop ? 44 : 28,
                          20,
                          24,
                        ),
                        child: _buildHeroCopyBlock(p, slide,
                            isDesktop: isDesktop, isMobile: false),
                      ),
                    ),
                    Expanded(
                      flex: isDesktop ? 45 : 46,
                      child: _buildRightSageArchShowcase(p,
                          isDesktop: isDesktop, isMobile: false),
                    ),
                  ],
                ),
              ),
            )
          else ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 18, 18, 14),
              child: _buildHeroCopyBlock(p, slide,
                  isDesktop: false, isMobile: true),
            ),
            SizedBox(
              height: 200,
              child: _buildRightSageArchShowcase(p,
                  isDesktop: false, isMobile: true),
            ),
          ],
          _buildStageBottomStrip(p, isDesktop: isDesktop, isTablet: isTablet),
        ],
      ),
    );
  }

  Widget _buildStageTopNavbar(
    SimpanJualPalette p, {
    required bool isDesktop,
    required bool isTablet,
  }) {
    final isMobile = !isDesktop && !isTablet;
    final rightSafeInset = MediaQuery.paddingOf(context).right;
    final menuNudge = isMobile ? rightSafeInset : 0.0;
    return SizedBox(
      height: 68,
      child: Row(
        children: [
          SizedBox(width: isDesktop ? 44 : 14),
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: SimpanJualBrand(lightOnDark: true, compact: isMobile),
            ),
          ),
          if (isDesktop || isTablet) ...[
            SizedBox(width: isDesktop ? 56 : 24),
            _stageNavItem(
              label: 'Beranda',
              active: true,
              gold: p.harvestGold,
              goldText: p.goldTextOnDark,
              onTap: () {
                if (_scrollCtrl.hasClients) {
                  _scrollCtrl.animateTo(
                    0,
                    duration: const Duration(milliseconds: 300),
                    curve: Curves.easeOutCubic,
                  );
                }
              },
            ),
            _navDot(),
            _stageNavItem(
              label: 'Simulasi Impas',
              active: false,
              gold: p.harvestGold,
              goldText: p.goldTextOnDark,
              onTap: () => _scrollToSection(_simulatorKey),
            ),
            _navDot(),
            _stageNavItem(
              label: 'Panjar & Peran',
              active: false,
              gold: p.harvestGold,
              goldText: p.goldTextOnDark,
              onTap: () => _scrollToSection(_actorsKey),
            ),
          ],
          const Spacer(),
          IconButton(
            tooltip:
                widget.appState.darkMode ? 'Mode Terang' : 'Mode Rimbun Gelap',
            onPressed: widget.appState.toggleDarkMode,
            icon: Icon(
              widget.appState.darkMode
                  ? Icons.light_mode_outlined
                  : Icons.dark_mode_outlined,
              color: Colors.white,
              size: 20,
            ),
          ),
          if (isDesktop || isTablet)
            IconButton(
              tooltip: 'Masuk Akun Petani / Gudang / Pembeli',
              onPressed: widget.onOpenAuth,
              icon: const Icon(Icons.person_outline_rounded,
                  color: Colors.white, size: 21),
            ),
          SizedBox(width: isMobile ? 2 : 4),
          // Kapsul Emas "5 Demo" dengan area sentuh minimal 44px (R-03)
          Semantics(
            button: true,
            label: 'Buka 5 akun demo siap pakai',
            child: InkWell(
              onTap: widget.onOpenAuth,
              borderRadius: BorderRadius.circular(999),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 44),
                child: Center(
                  child: Container(
                    height: 36,
                    padding:
                        EdgeInsets.symmetric(horizontal: isMobile ? 11 : 14),
                    decoration: BoxDecoration(
                      color: p.harvestGold,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '5 Demo',
                          style: TextStyle(
                            color: p.onGold,
                            fontWeight: FontWeight.w900,
                            fontSize: 12.5,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(Icons.login_rounded, size: 15, color: p.onGold),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          SizedBox(width: isMobile ? 4 : 12),
          // Tombol menu cepat dengan sudut membulat & ruang aman kanan agar menyatu dengan navbar
          Transform.translate(
            offset: Offset(menuNudge, 0),
            child: Padding(
              padding: EdgeInsets.only(right: isMobile ? 14 : 20),
              child: PopupMenuButton<String>(
                tooltip: 'Buka menu navigasi SiJul',
                position: PopupMenuPosition.under,
                offset: const Offset(0, 8),
                padding: EdgeInsets.zero,
                color: p.surface,
                surfaceTintColor: Colors.transparent,
                shape: const RoundedRectangleBorder(
                  borderRadius: BorderRadius.only(
                    topLeft: Radius.circular(20),
                    topRight: Radius.circular(8),
                    bottomLeft: Radius.circular(12),
                    bottomRight: Radius.circular(12),
                  ),
                ),
                popUpAnimationStyle: MediaQuery.disableAnimationsOf(context)
                    ? AnimationStyle.noAnimation
                    : const AnimationStyle(
                        duration: Duration(milliseconds: 220),
                        reverseDuration: Duration(milliseconds: 160),
                        curve: Curves.easeOutCubic,
                      ),
                onSelected: (value) {
                  switch (value) {
                    case 'simulator':
                      _scrollToSection(_simulatorKey);
                      break;
                    case 'actors':
                      _scrollToSection(_actorsKey);
                      break;
                    case 'server':
                      showServerConfigDialog(context, widget.appState);
                      break;
                    case 'auth':
                      widget.onOpenAuth();
                      break;
                  }
                },
                itemBuilder: (_) => [
                  PopupMenuItem<String>(
                    value: 'simulator',
                    child: Row(
                      children: [
                        Icon(Icons.calculate_outlined, color: p.primary),
                        const SizedBox(width: 12),
                        const Flexible(
                          child: Text('Kalkulator Tahan vs Panjar'),
                        ),
                      ],
                    ),
                  ),
                  PopupMenuItem<String>(
                    value: 'actors',
                    child: Row(
                      children: [
                        Icon(Icons.groups_outlined, color: p.primary),
                        const SizedBox(width: 12),
                        const Flexible(
                          child: Text('Alur 4 Peran Pascapanen'),
                        ),
                      ],
                    ),
                  ),
                  PopupMenuItem<String>(
                    value: 'server',
                    child: Row(
                      children: [
                        Icon(Icons.dns_outlined, color: p.primary),
                        const SizedBox(width: 12),
                        const Flexible(
                          child: Text('Atur Koneksi Server'),
                        ),
                      ],
                    ),
                  ),
                  const PopupMenuDivider(),
                  PopupMenuItem<String>(
                    value: 'auth',
                    child: Row(
                      children: [
                        Icon(Icons.login_rounded, color: p.primary),
                        const SizedBox(width: 12),
                        const Flexible(
                          child: Text('Masuk / Pilih 5 Akun Demo'),
                        ),
                      ],
                    ),
                  ),
                ],
                child: Material(
                  color: const Color(0xFF284D38),
                  borderRadius: BorderRadius.circular(12),
                  clipBehavior: Clip.antiAlias,
                  child: const SizedBox(
                    width: 46,
                    height: 46,
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.menu_rounded, color: Colors.white, size: 20),
                        SizedBox(height: 1),
                        Text(
                          'Menu',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 10,
                            height: 1,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _stageNavItem({
    required String label,
    required bool active,
    required Color gold,
    required Color goldText,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      child: SizedBox(
        height: 68,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              width: 34,
              height: 4,
              decoration: BoxDecoration(
                color: active ? gold : Colors.transparent,
                borderRadius:
                    const BorderRadius.vertical(bottom: Radius.circular(3)),
              ),
            ),
            Text(
              label,
              style: TextStyle(
                color: active ? goldText : Colors.white,
                fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                fontSize: 13.5,
              ),
            ),
            const SizedBox(height: 4),
          ],
        ),
      ),
    );
  }

  Widget _navDot() {
    return const Padding(
      padding: EdgeInsets.symmetric(horizontal: 14),
      child: Text('•', style: TextStyle(color: Colors.white70, fontSize: 13)),
    );
  }

  Widget _buildHeroCopyBlock(
    SimpanJualPalette p,
    ({
      String tabLabel,
      String eyebrow,
      String headline,
      String subtitlePlain,
      String subtitleBold1,
      String subtitleMid,
      String subtitleBold2,
      String ctaLabel,
      String kode,
    }) slide, {
    required bool isDesktop,
    required bool isMobile,
  }) {
    final headlineSize = isDesktop ? 72.0 : (isMobile ? 44.0 : 54.0);

    void handlePrimaryAction() {
      if (_heroSlide == 2) {
        widget.onOpenAuth();
      } else {
        setState(() => _selectedKode = slide.kode);
        _recalculateLocal();
        _scrollToSection(_simulatorKey);
      }
    }

    void handleSpeechAction() {
      widget.appState.speakText(
        'Selamat datang di SiJul. Gulir ke bawah untuk memilih jagung atau gabah dan melihat apakah panen lebih untung disimpan di gudang atau dijual hari ini.',
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text(
          slide.eyebrow,
          style: TextStyle(
            color: p.goldTextOnDark,
            fontSize: 12,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.9,
          ),
        ),
        const SizedBox(height: 8),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(
            slide.headline,
            style: TextStyle(
              color: Colors.white,
              fontSize: headlineSize,
              fontWeight: FontWeight.w900,
              height: 0.96,
              letterSpacing: -1.2,
            ),
          ),
        ),
        const SizedBox(height: 14),
        RichText(
          text: TextSpan(
            style: TextStyle(
              color: const Color(0xFFEAF4EC),
              fontSize: isDesktop ? 16 : 14.5,
              height: 1.45,
            ),
            children: [
              TextSpan(text: slide.subtitlePlain),
              TextSpan(
                text: slide.subtitleBold1,
                style: const TextStyle(
                    fontWeight: FontWeight.w900, color: Colors.white),
              ),
              TextSpan(text: slide.subtitleMid),
              TextSpan(
                text: slide.subtitleBold2,
                style: const TextStyle(
                    fontWeight: FontWeight.w900, color: Colors.white),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: List.generate(_slides.length, (idx) {
            final active = idx == _heroSlide;
            return InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: () {
                setState(() {
                  _heroSlide = idx;
                  _selectedKode = _slides[idx].kode;
                });
                _recalculateLocal();
              },
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(
                  color: active ? Colors.white : Colors.black26,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: active ? Colors.white : Colors.white38,
                  ),
                ),
                child: Text(
                  _slides[idx].tabLabel,
                  style: TextStyle(
                    color: active ? p.onGold : Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            );
          }),
        ),
        const SizedBox(height: 20),
        if (isMobile)
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: SplitGoldCtaButton(
                  label: slide.ctaLabel,
                  compact: true,
                  onPressed: handlePrimaryAction,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: const BorderSide(color: Colors.white54),
                    minimumSize: const Size(0, 54),
                    padding:
                        const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                  ),
                  onPressed: handleSpeechAction,
                  icon: const Icon(Icons.volume_up_outlined, size: 16),
                  label: const Text(
                    'Dengarkan Cara Pakai',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11.5, height: 1.1),
                  ),
                ),
              ),
            ],
          )
        else
          Wrap(
            spacing: 12,
            runSpacing: 12,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              SplitGoldCtaButton(
                label: slide.ctaLabel,
                onPressed: handlePrimaryAction,
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: const BorderSide(color: Colors.white54),
                ),
                onPressed: handleSpeechAction,
                icon: const Icon(Icons.volume_up_outlined, size: 18),
                label: const Text('Dengarkan Cara Pakai'),
              ),
            ],
          ),
      ],
    );
  }

  Widget _buildRightSageArchShowcase(
    SimpanJualPalette p, {
    required bool isDesktop,
    required bool isMobile,
  }) {
    final archRadius = BorderRadius.only(
      topLeft: Radius.circular(isDesktop ? 88 : 52),
    );
    return Padding(
      padding: EdgeInsets.only(
        top: isMobile ? 8 : 28,
        left: isMobile ? 16 : 10,
        right: isMobile ? 8 : 0,
      ),
      child: ClipRRect(
        borderRadius: archRadius,
        child: ColoredBox(
          color: p.archSage,
          child: Stack(
            fit: StackFit.expand,
            clipBehavior: Clip.hardEdge,
            children: [
              Padding(
                padding: EdgeInsets.only(
                  left: isMobile ? 16 : 14,
                  right: isMobile ? 48 : 52,
                  top: isMobile ? 14 : 14,
                ),
                child: Image.asset(
                  'assets/images/hero_harvest.png',
                  fit: BoxFit.contain,
                  alignment: Alignment.bottomCenter,
                  semanticLabel: 'Rumpun jagung emas dan malai padi siap panen',
                ),
              ),
              Positioned(
                right: isMobile ? 4 : 8,
                top: 0,
                bottom: 0,
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: List.generate(_slides.length, (idx) {
                      final active = idx == _heroSlide;
                      return Semantics(
                        button: true,
                        selected: active,
                        label: 'Tampilkan panggung ${_slides[idx].headline}',
                        child: InkWell(
                          onTap: () {
                            setState(() {
                              _heroSlide = idx;
                              _selectedKode = _slides[idx].kode;
                            });
                            _recalculateLocal();
                          },
                          customBorder: const CircleBorder(),
                          child: Padding(
                            padding: const EdgeInsets.all(8),
                            child: Container(
                              width: active ? 22 : 8,
                              height: active ? 22 : 8,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: active
                                    ? Colors.transparent
                                    : p.frameBg.withValues(alpha: 0.65),
                                border: active
                                    ? Border.all(color: p.frameBg, width: 2)
                                    : null,
                              ),
                              child: active
                                  ? Center(
                                      child: Container(
                                        width: 7,
                                        height: 7,
                                        decoration: BoxDecoration(
                                          color: p.frameBg,
                                          shape: BoxShape.circle,
                                        ),
                                      ),
                                    )
                                  : null,
                            ),
                          ),
                        ),
                      );
                    }),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStageBottomStrip(
    SimpanJualPalette p, {
    required bool isDesktop,
    required bool isTablet,
  }) {
    final tambahanRp =
        formatRupiah((_impact?['tambahanPendapatanRp'] as num? ?? 4250000));
    final terserapKg = formatKg((_impact?['stokTerserapKg'] as num? ?? 10000));
    final susutKg = formatKg((_impact?['susutDicegahKg'] as num? ?? 240));
    final petaniCnt = (_impact?['petaniTergabung'] as num? ?? 2).toInt();
    final lotCnt = (_impact?['lotKolektifCount'] as num? ?? 1).toInt();

    if (!isDesktop && !isTablet) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            color: p.frameBg,
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 84,
                      height: 68,
                      decoration: BoxDecoration(
                        color: p.harvestGold,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(24),
                          topRight: Radius.circular(6),
                          bottomLeft: Radius.circular(6),
                          bottomRight: Radius.circular(6),
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Image.asset(
                        'assets/images/crop_cluster.jpg',
                        fit: BoxFit.contain,
                        alignment: Alignment.center,
                        semanticLabel:
                            'Ikatan malai padi dan tongkol jagung kering',
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Pendapatan terlindungi: $tambahanRp',
                            style: const TextStyle(
                              color: Color(0xFFF3F7F0),
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '$petaniCnt petani tergabung • $lotCnt Lot Kolektif Poktan aktif.',
                            style: const TextStyle(
                              color: Color(0xFFC2D6C4),
                              fontSize: 12,
                              height: 1.35,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  'Pasokan terserap: $terserapKg • Susut dicegah $susutKg',
                  style: const TextStyle(
                    color: Color(0xFFF3F7F0),
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
          ),
          Container(
            color: p.sagePanel,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'Alat bantu lapangan:',
                    style: TextStyle(
                      color: p.onGold,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _circleQuickAction(
                      icon: Icons.volume_up_outlined,
                      tooltip: 'Bacakan ringkasan SiJul',
                      fgColor: p.onGold,
                      onTap: () => widget.appState.speakText(
                        'SiJul membantu petani menghitung titik impas simpan gudang S R G dibanding panjar tengkulak.',
                      ),
                    ),
                    const SizedBox(width: 6),
                    _circleQuickAction(
                      icon: Icons.format_size_rounded,
                      tooltip: 'Perbesar huruf Mode Lapangan Aa+',
                      fgColor: p.onGold,
                      onTap: widget.appState.toggleFieldMode,
                    ),
                    const SizedBox(width: 6),
                    _circleQuickAction(
                      icon: Icons.dns_outlined,
                      tooltip: 'Pengaturan server & 5 akun demo',
                      fgColor: p.onGold,
                      filledWhite: true,
                      onTap: widget.onOpenAuth,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      );
    }

    // Tata pita bawah 4 bagian persis seperti foto referensi untuk Tablet & Desktop
    return SizedBox(
      height: 108,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 1. Tombol panah gulir ke kalkulator di kiri bawah
          Container(
            width: isDesktop ? 92 : 64,
            color: p.stageLeft,
            child: Center(
              child: IconButton(
                tooltip: 'Gulir ke Kalkulator Titik Impas',
                onPressed: () => _scrollToSection(_simulatorKey),
                icon: const Icon(Icons.south_rounded,
                    color: Colors.white, size: 24),
              ),
            ),
          ),
          // 2. Kartu sudut kiri atas melengkung warna emas (#E5AF42) berisi hasil panen
          Container(
            width: isDesktop ? 196 : 144,
            decoration: BoxDecoration(
              color: p.harvestGold,
              borderRadius:
                  const BorderRadius.only(topLeft: Radius.circular(36)),
            ),
            clipBehavior: Clip.antiAlias,
            child: Image.asset(
              'assets/images/crop_cluster.jpg',
              fit: BoxFit.cover,
              alignment: Alignment.bottomCenter,
              semanticLabel: 'Hasil panen gabah dan jagung kering',
            ),
          ),
          // 3. Dua kolom fakta dampak di atas hijau hutan gelap (#193226)
          Expanded(
            child: Container(
              color: p.frameBg,
              padding: EdgeInsets.symmetric(
                  horizontal: isDesktop ? 32 : 18, vertical: 16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'Pendapatan petani terlindungi: $tambahanRp',
                          style: const TextStyle(
                            color: Color(0xFFF3F7F0),
                            fontWeight: FontWeight.w800,
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '$petaniCnt petani tergabung • $lotCnt Lot Kolektif Poktan aktif',
                          style: const TextStyle(
                              color: Color(0xFFC2D6C4), fontSize: 12),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 20),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'Pasokan terserap: $terserapKg (Susut dicegah $susutKg)',
                          style: const TextStyle(
                            color: Color(0xFFF3F7F0),
                            fontWeight: FontWeight.w800,
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          _loadingImpact
                              ? 'Memuat data simulasi...'
                              : (_impactError != null
                                  ? 'Mode simulasi mandiri aktif'
                                  : 'Terhubung ke Lot Poktan & Janji Beli daerah'),
                          style: const TextStyle(
                              color: Color(0xFFC2D6C4), fontSize: 12),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          // 4. Blok kanan bawah hijau daun berisi tombol bundar aksesibilitas lapangan
          Container(
            width: isDesktop ? 204 : 164,
            color: p.sagePanel,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _circleQuickAction(
                  icon: Icons.volume_up_outlined,
                  tooltip: 'Bacakan pengantar suara Bahasa Indonesia',
                  fgColor: p.onGold,
                  onTap: () => widget.appState.speakText(
                    'Selamat datang di SiJul. Hitung titik impas tahan panen atau coba lima akun demo.',
                  ),
                ),
                const SizedBox(width: 8),
                _circleQuickAction(
                  icon: Icons.format_size_rounded,
                  tooltip: 'Mode huruf besar lapangan Aa+',
                  fgColor: p.onGold,
                  onTap: widget.appState.toggleFieldMode,
                ),
                const SizedBox(width: 8),
                _circleQuickAction(
                  icon: Icons.dns_outlined,
                  tooltip: 'Pengaturan koneksi server',
                  fgColor: p.onGold,
                  filledWhite: true,
                  onTap: () => showServerConfigDialog(context, widget.appState),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _circleQuickAction({
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
    Color fgColor = Colors.white,
    bool filledWhite = false,
  }) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        customBorder: const CircleBorder(),
        child: SizedBox(
          width: 44,
          height: 44,
          child: Center(
            child: Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: filledWhite ? Colors.white : Colors.transparent,
                border: Border.all(
                  color: filledWhite ? Colors.white : fgColor,
                  width: 1.5,
                ),
              ),
              child: Icon(icon, color: fgColor, size: 18),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEasyThreeStepBanner(SimpanJualPalette p) {
    final steps = [
      (
        no: '1',
        title: 'Ketuk Panen & Beratnya',
        desc:
            'Tinggal ketuk tombol Jagung/Gabah serta berat ton atau karung tanpa ketik rumit.',
        onTap: () => _scrollToSection(_simulatorKey),
      ),
      (
        no: '2',
        title: 'Baca atau Dengarkan Saran',
        desc:
            'Langsung terlihat jelas lebih untung simpan gudang atau jual hari ini, bisa dibacakan suara.',
        onTap: () => _scrollToSection(_simulatorKey),
      ),
      (
        no: '3',
        title: 'Titip Gudang / Jual Koperasi',
        desc:
            'Masuk 1 klik sebagai Pak Slamet untuk memesan gudang desa atau jual ke koperasi.',
        onTap: () => _scrollToSection(_actorsKey),
      ),
    ];

    return ResponsiveThreeStageGrid(
      maxColumns: 3,
      spacing: 12,
      children: steps
          .map(
            (st) => Material(
              color: p.surface,
              shape: RoundedRectangleBorder(
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(20),
                  topRight: Radius.circular(8),
                  bottomLeft: Radius.circular(8),
                  bottomRight: Radius.circular(12),
                ),
                side: BorderSide(color: p.borderSubtle, width: 1.2),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: st.onTap,
                child: Padding(
                  padding: const EdgeInsets.all(15),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 28,
                        height: 28,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: p.harvestGold,
                          shape: BoxShape.circle,
                        ),
                        child: Text(
                          st.no,
                          style: TextStyle(
                            color: p.onGold,
                            fontWeight: FontWeight.w900,
                            fontSize: 13,
                          ),
                        ),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'LANGKAH 0${st.no}',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.6,
                                color: p.inkMuted,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              st.title,
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w900,
                                color: p.ink,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              st.desc,
                              style: TextStyle(
                                fontSize: 12.5,
                                color: p.inkMuted,
                                height: 1.35,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          )
          .toList(),
    );
  }

  Widget _buildInteractiveSimulatorSection(SimpanJualPalette p,
      {required bool isDesktop}) {
    final dec = _simDecision;
    final pj = _simPanjar;
    final parsedInputVal =
        double.tryParse(_panjarCtrl.text.replaceAll('.', '')) ?? 0;

    return Card(
      child: Padding(
        padding: EdgeInsets.all(isDesktop ? 26 : 18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 10,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 680),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Alat Hitung Mudah: Simpan di Gudang atau Terima Panjar?',
                        style: TextStyle(
                            fontSize: 19,
                            fontWeight: FontWeight.w900,
                            color: p.ink),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Harga pasar kering wajar saat ini: ${formatRupiah(_latestPrice)}/kg di $_selectedRegion (bisa langsung dicoba tanpa login).',
                        style: TextStyle(fontSize: 13, color: p.inkMuted),
                      ),
                    ],
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: () {
                    setState(() {
                      _selectedKode = 'jagung';
                      _selectedRegion = 'Jawa Tengah';
                      _qtyKg = 5000;
                      _kadarAir = 18;
                      _useSrgLoan = true;
                      _panjarMode = 'per_kg';
                      _panjarCtrl.text = '3800';
                      _waCtrl.clear();
                      _waFeedback = null;
                    });
                    _recalculateLocal();
                  },
                  icon: const Icon(Icons.refresh_rounded, size: 17),
                  label: const Text('Ulangi Awal'),
                ),
              ],
            ),
            const Divider(height: 26),
            ResponsiveThreeStageGrid(
              maxColumns: 2,
              spacing: 22,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text.rich(
                      TextSpan(
                        text: '1. Hasil panen: ',
                        style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w900,
                            color: p.ink),
                        children: [
                          TextSpan(
                            text: _selectedKode == 'jagung'
                                ? 'Jagung Pipil'
                                : 'Padi Gabah',
                            style: TextStyle(
                                fontWeight: FontWeight.w700, color: p.okInk),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        ChoiceChip(
                          label: const Text('Jagung Pipil (Maks 15% air)'),
                          selected: _selectedKode == 'jagung',
                          onSelected: (_) {
                            setState(() => _selectedKode = 'jagung');
                            _recalculateLocal();
                          },
                        ),
                        ChoiceChip(
                          label: const Text('Padi Gabah GKG (Maks 14% air)'),
                          selected: _selectedKode == 'gabah',
                          onSelected: (_) {
                            setState(() => _selectedKode = 'gabah');
                            _recalculateLocal();
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: _selectedRegion,
                      decoration: const InputDecoration(
                          labelText: 'Lokasi Pasar / Kabupaten'),
                      items: <String>{
                        'Jawa Tengah',
                        ...SimpanJualEngine.jatengCoords.keys
                      }
                          .map((r) => DropdownMenuItem(
                                value: r,
                                child: Text(r, overflow: TextOverflow.ellipsis),
                              ))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) {
                          setState(() => _selectedRegion = v);
                          _recalculateLocal();
                        }
                      },
                    ),
                    const SizedBox(height: 14),
                    Text.rich(
                      TextSpan(
                        text: '2. Berat panen: ',
                        style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w900,
                            color: p.ink),
                        children: [
                          TextSpan(
                            text:
                                '${formatKg(_qtyKg)} (${formatSetaraKarung(_qtyKg)})',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: p.okInk,
                              fontFeatures: const [
                                FontFeature.tabularFigures()
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        for (final ton in [1, 3, 5, 10])
                          ChoiceChip(
                            label: Text('$ton Ton'),
                            selected: (_qtyKg - ton * 1000).abs() < 50,
                            onSelected: (_) {
                              setState(() => _qtyKg = ton * 1000.0);
                              _recalculateLocal();
                            },
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text.rich(
                      TextSpan(
                        text: '3. Kondisi kekeringan: ',
                        style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w900,
                            color: p.ink),
                        children: [
                          TextSpan(
                            text: '${_kadarAir.toStringAsFixed(1)}% air',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: p.okInk,
                              fontFeatures: const [
                                FontFeature.tabularFigures()
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        ChoiceChip(
                          label: const Text('Basah 22%'),
                          selected: (_kadarAir - 22).abs() < 0.6,
                          onSelected: (_) {
                            setState(() => _kadarAir = 22);
                            _recalculateLocal();
                          },
                        ),
                        ChoiceChip(
                          label: const Text('Setengah 18%'),
                          selected: (_kadarAir - 18).abs() < 0.6,
                          onSelected: (_) {
                            setState(() => _kadarAir = 18);
                            _recalculateLocal();
                          },
                        ),
                        ChoiceChip(
                          label: const Text('Kering 14%'),
                          selected: (_kadarAir - 14).abs() < 0.6,
                          onSelected: (_) {
                            setState(() => _kadarAir = 14);
                            _recalculateLocal();
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    InkWell(
                      borderRadius: BorderRadius.circular(10),
                      onTap: isDesktop
                          ? null
                          : () => setState(
                              () => _showAdvancedInputs = !_showAdvancedInputs),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Atur Tawaran Tengkulak, Geser Halus & Pesan WA (Opsional)',
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                  color: p.ink,
                                ),
                              ),
                            ),
                            if (!isDesktop)
                              Icon(
                                _showAdvancedInputs
                                    ? Icons.keyboard_arrow_up_rounded
                                    : Icons.keyboard_arrow_down_rounded,
                                color: p.ink,
                              ),
                          ],
                        ),
                      ),
                    ),
                    AnimatedSize(
                      duration: const Duration(milliseconds: 180),
                      curve: Curves.easeOut,
                      alignment: Alignment.topCenter,
                      child: (isDesktop || _showAdvancedInputs)
                          ? Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Geser Berat Halus (${formatKg(_qtyKg)})',
                                    style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: p.inkMuted),
                                  ),
                                  Slider(
                                    value: _qtyKg,
                                    min: 500,
                                    max: 15000,
                                    divisions: 29,
                                    onChanged: (v) {
                                      setState(() => _qtyKg = v);
                                      _recalculateLocal();
                                    },
                                  ),
                                  Text(
                                    'Geser Kadar Air Halus (${_kadarAir.toStringAsFixed(1)}%)',
                                    style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: p.inkMuted),
                                  ),
                                  Slider(
                                    value: _kadarAir,
                                    min: 12,
                                    max: 26,
                                    divisions: 28,
                                    onChanged: (v) {
                                      setState(() => _kadarAir = v);
                                      _recalculateLocal();
                                    },
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    'Cara Tengkulak Menawar Panen',
                                    style: TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w900,
                                        color: p.ink),
                                  ),
                                  const SizedBox(height: 6),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      ChoiceChip(
                                        label: const Text('Panjar Per Kg'),
                                        selected: _panjarMode == 'per_kg',
                                        onSelected: (_) {
                                          setState(() {
                                            _panjarMode = 'per_kg';
                                            _panjarCtrl.text = '3800';
                                          });
                                          _recalculateLocal();
                                        },
                                      ),
                                      ChoiceChip(
                                        label: const Text('Borongan Total'),
                                        selected: _panjarMode == 'borongan',
                                        onSelected: (_) {
                                          setState(() {
                                            _panjarMode = 'borongan';
                                            _panjarCtrl.text = '19000000';
                                          });
                                          _recalculateLocal();
                                        },
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: TextField(
                                          controller: _panjarCtrl,
                                          keyboardType: TextInputType.number,
                                          decoration: InputDecoration(
                                            labelText: _panjarMode == 'borongan'
                                                ? 'Total uang tebasan borongan (Rp)'
                                                : 'Tawaran panjar tengkulak (Rp/kg)',
                                            hintText: _panjarMode == 'borongan'
                                                ? 'Contoh: 19000000'
                                                : 'Contoh: 3800',
                                          ),
                                          onChanged: (_) => setState(() {}),
                                          onSubmitted: (_) =>
                                              _recalculateLocal(),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      FilledButton(
                                        onPressed: _recalculateLocal,
                                        child: const Text('Hitung'),
                                      ),
                                    ],
                                  ),
                                  if (parsedInputVal > 0) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      _panjarMode == 'borongan'
                                          ? 'Terbaca: ${formatTerbacaRupiah(parsedInputVal)}'
                                          : 'Total jika dijual semua: ${formatTerbacaRupiah(parsedInputVal * _qtyKg)}',
                                      style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w700,
                                          color: p.inkMuted),
                                    ),
                                  ],
                                  const SizedBox(height: 6),
                                  SwitchListTile(
                                    contentPadding: EdgeInsets.zero,
                                    title: Text(
                                      'Ambil uang muka resi gudang 70% hari ini (bunga ringan 6%/tahun)',
                                      style: TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w600,
                                          color: p.ink),
                                    ),
                                    value: _useSrgLoan,
                                    onChanged: (v) {
                                      setState(() => _useSrgLoan = v);
                                      _recalculateLocal();
                                    },
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: TextField(
                                          controller: _waCtrl,
                                          decoration: const InputDecoration(
                                            labelText:
                                                'Tempel pesan WA tengkulak (opsional)',
                                            hintText:
                                                'Misal: jagung 5 ton Rp3.800/kg',
                                          ),
                                          onSubmitted: (_) => _extractWaOffer(),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      OutlinedButton(
                                        onPressed: _extractWaOffer,
                                        child: const Text('Baca WA'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Align(
                                    alignment: Alignment.centerLeft,
                                    child: TextButton.icon(
                                      onPressed: () {
                                        _waCtrl.text =
                                            'Pak Slamet, jagung 5 ton saya tebas Rp18.500.000 tunai hari ini';
                                        _extractWaOffer();
                                      },
                                      icon: const Icon(Icons.chat_outlined,
                                          size: 16),
                                      label: const Text(
                                          'Isi Contoh Pesan WA Tengkulak'),
                                    ),
                                  ),
                                  if (_waFeedback != null) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      _waFeedback!,
                                      style: TextStyle(
                                          fontSize: 12,
                                          color: p.inkMuted,
                                          fontWeight: FontWeight.w700),
                                    ),
                                  ],
                                ],
                              ),
                            )
                          : const SizedBox.shrink(),
                    ),
                  ],
                ),
                if (dec != null)
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: p.surfaceAlt,
                      borderRadius: const BorderRadius.only(
                        topLeft: Radius.circular(24),
                        topRight: Radius.circular(8),
                        bottomLeft: Radius.circular(8),
                        bottomRight: Radius.circular(14),
                      ),
                      border: Border.all(color: p.border, width: 1.4),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        LayoutBuilder(
                          builder: (context, constraints) {
                            final title = Text(
                              'REKAP KEPUTUSAN',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: p.inkMuted,
                              ),
                            );
                            final badge = StampBadge(
                              label: dec.recommendation == 'JUAL'
                                  ? 'LEBIH AMAN JUAL'
                                  : '${formatStatusLabel(dec.recommendation)} ${dec.bestHorizonWeeks} MINGGU',
                              tone: dec.recommendation == 'TAHAN'
                                  ? StampTone.ok
                                  : (dec.recommendation == 'TAHAN_BERISIKO'
                                      ? StampTone.warn
                                      : StampTone.danger),
                            );

                            if (constraints.maxWidth < 240) {
                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  title,
                                  const SizedBox(height: 8),
                                  badge,
                                ],
                              );
                            }

                            return Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(child: title),
                                const SizedBox(width: 8),
                                badge,
                              ],
                            );
                          },
                        ),
                        const SizedBox(height: 10),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: p.strawBg,
                            borderRadius: BorderRadius.circular(10),
                            border:
                                Border.all(color: p.strawBorder, width: 1.4),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                pj != null
                                    ? 'Hasil panen terselamatkan dibanding terima panjar:'
                                    : 'Tambahan hasil bersih sesudah potong ongkos simpan:',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: p.strawInk,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                formatRupiah(
                                  pj != null
                                      ? pj.selisihTerhadapTahanRp
                                      : dec.best.selisihRp,
                                  showPlus: true,
                                ),
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  color: p.strawInk,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures()
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 10),
                        ResponsiveThreeStageGrid(
                          maxColumns: 2,
                          spacing: 10,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: p.surface,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: p.borderSubtle),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    pj != null
                                        ? 'PILIHAN A · TERIMA PANJAR'
                                        : 'PILIHAN A · JUAL HARI INI',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w900,
                                      color: p.inkMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    formatRupiah(
                                      pj != null
                                          ? pj.pendapatanPanjarRp
                                          : dec.pendapatanJualSegera,
                                    ),
                                    style: TextStyle(
                                      fontSize: 16.5,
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
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: p.surface,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                    color: p.strawBorder, width: 1.3),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'PILIHAN B · SIMPAN (${dec.bestHorizonWeeks} MGG)',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w900,
                                      color: p.ink,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    formatRupiah(dec.best.pendapatanTahan),
                                    style: TextStyle(
                                      fontSize: 16.5,
                                      fontWeight: FontWeight.w900,
                                      color: p.okInk,
                                      fontFeatures: const [
                                        FontFeature.tabularFigures()
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          dec.summarySentence,
                          style: TextStyle(
                              fontSize: 13, color: p.inkMuted, height: 1.45),
                        ),
                        const SizedBox(height: 14),
                        Wrap(
                          spacing: 10,
                          runSpacing: 10,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            OutlinedButton.icon(
                              onPressed: () => widget.appState
                                  .speakText(dec.summarySentence),
                              icon: const Icon(Icons.volume_up_outlined,
                                  size: 18),
                              label: Text(widget.appState.isSpeaking
                                  ? 'Hentikan'
                                  : 'Dengarkan Suara'),
                            ),
                            SplitGoldCtaButton(
                              label: 'Lanjut Pilih Gudang & Pembeli',
                              onPressed: widget.onOpenAuth,
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: isDesktop
                              ? null
                              : () => setState(
                                  () => _showCostDetails = !_showCostDetails),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    'Lihat Rincian Ongkos & Grafik Harga',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w800,
                                      color: p.ink,
                                    ),
                                  ),
                                ),
                                if (!isDesktop)
                                  Icon(
                                    _showCostDetails
                                        ? Icons.keyboard_arrow_up_rounded
                                        : Icons.keyboard_arrow_down_rounded,
                                    color: p.ink,
                                  ),
                              ],
                            ),
                          ),
                        ),
                        AnimatedSize(
                          duration: const Duration(milliseconds: 180),
                          curve: Curves.easeOut,
                          alignment: Alignment.topCenter,
                          child: (isDesktop || _showCostDetails)
                              ? Padding(
                                  padding: const EdgeInsets.only(top: 4),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      LedgerRow(
                                        label: 'Jual langsung hari ini',
                                        value: formatRupiah(
                                            dec.pendapatanJualSegera),
                                      ),
                                      if (dec.perluPengeringan)
                                        LedgerRow(
                                          label: 'Berat kering siap simpan',
                                          value:
                                              '${formatKg(dec.qtySiap)} (-${formatKg(dec.susutPengeringanKg)})',
                                        ),
                                      LedgerRow(
                                        label: 'Ongkos jemur, sewa & bunga',
                                        value: formatRupiah(
                                            dec.best.totalBiayaSimpan),
                                      ),
                                      LedgerRow(
                                        label: 'Harga minimal impas nanti',
                                        value:
                                            '${formatRupiah(dec.best.titikImpasPerKg)}/kg',
                                        emphasize: true,
                                      ),
                                      if (pj != null) ...[
                                        const Divider(height: 18),
                                        LedgerRow(
                                          label:
                                              'Tunai hari ini (Panjar vs Muka 70%)',
                                          value:
                                              '${formatRupiahCompact(pj.tunaiHariIniPanjarRp)} vs ${formatRupiahCompact(pj.tunaiHariIniSrgRp)}',
                                        ),
                                      ],
                                      if (_latestSeries.isNotEmpty &&
                                          _latestForecast != null) ...[
                                        const Divider(height: 22),
                                        PriceForecastChart(
                                          series: _latestSeries,
                                          forecast: _latestForecast!,
                                          breakEvenPerKg:
                                              dec.best.titikImpasPerKg,
                                        ),
                                      ],
                                    ],
                                  ),
                                )
                              : const SizedBox.shrink(),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFourActorsSection(SimpanJualPalette p) {
    const supportingActors = [
      (
        no: '02',
        preset: 'poktan',
        role: 'Kelompok Tani (Lot Kolektif)',
        desc:
            'Menggabungkan stok kecil 1 sampai 3 ton antaranggota lewat kode TANIJAYA sehingga menembus batas minimum 5 sampai 10 ton gudang SRG.',
        btn: 'Coba Akun Ketua Poktan',
      ),
      (
        no: '03',
        preset: 'gudang',
        role: 'Pengelola Gudang Daerah',
        desc:
            'Menayangkan sisa kapasitas dan 6 ceklis kelayakan fisik gudang, lalu menyetujui sewa tanpa bentrok kuota.',
        btn: 'Coba Akun Gudang SRG',
      ),
      (
        no: '04',
        preset: 'pembeli',
        role: 'Pembeli Siaga (Koperasi & SPPG)',
        desc:
            'Memasang kebutuhan pasokan Janji Beli beserta harga acuan dan standar kadar air agar petani punya pembeli pasti.',
        btn: 'Coba Akun Pembeli Siaga',
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Alur Terpadu Empat Peran Pascapanen',
          style: TextStyle(
              fontSize: 19, fontWeight: FontWeight.w900, color: p.ink),
        ),
        const SizedBox(height: 12),
        // Kartu utama lebar penuh untuk pelaku inti (Petani) agar hierarki peran menonjol jelas (R-14)
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: p.frameBg,
            borderRadius: const BorderRadius.only(
              topLeft: Radius.circular(28),
              topRight: Radius.circular(8),
              bottomLeft: Radius.circular(8),
              bottomRight: Radius.circular(14),
            ),
            border: Border.all(color: p.harvestGold, width: 1.4),
          ),
          child: Wrap(
            spacing: 18,
            runSpacing: 14,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 680),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '01 · PERAN UTAMA LAPANGAN',
                      style: TextStyle(
                        color: p.goldTextOnDark,
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.8,
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Petani Padi & Jagung',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Mencatat berat dan kadar air panen, menempel pesan WhatsApp tengkulak untuk diadu dengan bunga ringan 6%, serta mendengarkan bacaan rekomendasi suara Bahasa Indonesia.',
                      style: TextStyle(
                        color: Color(0xFFF3F7F0),
                        fontSize: 13.5,
                        height: 1.45,
                      ),
                    ),
                  ],
                ),
              ),
              SplitGoldCtaButton(
                label: 'Masuk sebagai Pak Slamet',
                onPressed: _demoBusy ? null : () => _quickDemoLogin('petani'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        ResponsiveThreeStageGrid(
          maxColumns: 3,
          children: supportingActors
              .map(
                (it) => Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: p.surface,
                    borderRadius: const BorderRadius.only(
                      topLeft: Radius.circular(22),
                      topRight: Radius.circular(8),
                      bottomLeft: Radius.circular(8),
                      bottomRight: Radius.circular(12),
                    ),
                    border: Border.all(color: p.border, width: 1.2),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: p.surfaceAlt,
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: p.borderSubtle),
                        ),
                        child: Text(
                          '${it.no} · PERAN PENDUKUNG',
                          style: TextStyle(
                            color: p.ink,
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.4,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(it.role,
                          style: TextStyle(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w800,
                              color: p.ink)),
                      const SizedBox(height: 6),
                      Text(it.desc,
                          style: TextStyle(
                              fontSize: 13.5, color: p.inkMuted, height: 1.4)),
                      const SizedBox(height: 14),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: _demoBusy
                              ? null
                              : () => _quickDemoLogin(it.preset),
                          icon:
                              const Icon(Icons.arrow_forward_rounded, size: 17),
                          label: Text(it.btn),
                        ),
                      ),
                    ],
                  ),
                ),
              )
              .toList(),
        ),
      ],
    );
  }
}
