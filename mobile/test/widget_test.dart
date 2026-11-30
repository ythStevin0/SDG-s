import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:simpanjual_mobile/core/api_client.dart';
import 'package:simpanjual_mobile/core/app_state.dart';
import 'package:simpanjual_mobile/core/engine.dart';
import 'package:simpanjual_mobile/core/models.dart';
import 'package:simpanjual_mobile/core/theme.dart';
import 'package:simpanjual_mobile/screens/landing_screen.dart';
import 'package:simpanjual_mobile/screens/petani_shell.dart';
import 'package:simpanjual_mobile/screens/role_dashboards.dart';

void main() {
  test('Fixture PRD 8.6: Hold vs Sell & Panjar Tandingan akurat di Dart Engine', () {
    final dec = SimpanJualEngine.evaluateHoldVsSell(
      qtyKg: 5000,
      kadarAirAktual: 14,
      kadarAirAmbang: 15,
      p0Dry: 5000,
      predictions: const [
        HorizonPrediction(
          horizonWeeks: 8,
          pricePoint: 5800,
          priceLow: 5500,
          priceHigh: 6100,
        ),
      ],
      tarifSewaPerKgHari: 3,
      biayaAngkutPerKg: 20,
      biayaTetap: 150000,
      susutPerBulan: 0.01,
      rasioPinjaman: 0.70,
      bungaTahunan: 0.12,
    );

    expect(dec.pendapatanJualSegera, 25000000);
    expect(dec.pinjamanAwal, 17500000);
    expect(dec.best.qtyEff, 4907.07);
    expect(dec.best.totalBiayaSimpan, 1412192);
    expect(dec.best.pendapatanTahan, 27048822);
    expect(dec.best.selisihRp, 2048822);
    expect(dec.best.titikImpasPerKg, 5383);
    expect(dec.recommendation, 'TAHAN');

    final pj = SimpanJualEngine.evaluatePanjar(
      mode: 'borongan',
      totalBoronganRp: 17500000,
      qtyKg: 5000,
      p0Actual: 5000,
      pendapatanTahanRp: dec.best.pendapatanTahan.toDouble(),
      pinjamanSrgRp: dec.pinjamanAwal.toDouble(),
    );
    expect(pj.selisihTerhadapTahanRp, 9548822);
    expect(pj.diskonTerhadapPasarPct, 30.0);
  });

  test('Konversi Gabah Basah GKP 24% ke GKG 14% & Skor Gudang Anti-NaN', () {
    final dry = SimpanJualEngine.calculateDrying(
      qtyKg: 5000,
      kadarAirAktual: 24,
      kadarAirAmbang: 14,
      biayaPengeringanPerKg: 150,
    );
    expect(dry.perluPengeringan, isTrue);
    expect(dry.qtySiap, 4418.60);
    expect(dry.biayaRp, 750000);

    const params = CommodityParams(
      kadarAirMaksPct: 15,
      kotoranMaksPct: 3,
      rusakMaksPct: 5,
      susutPerBulan: 0.005,
      susutRumahPerBulan: 0.03,
      biayaPengeringanPerKg: 150,
      tarifSewaMurah: 1,
      tarifSewaMahal: 8,
      fasilitasWajib: ['ventilasi', 'lantai_palet_kering', 'kontrol_hama'],
    );
    final score = SimpanJualEngine.scoreWarehouse(
      komoditasDiterima: const ['jagung'],
      tersediaKg: 82000,
      tarifPerKgHari: 2.5,
      isSrg: true,
      checklist: const {
        'atap_tidak_bocor': true,
        'ventilasi': true,
        'lantai_palet_kering': true,
        'kontrol_hama': true,
        'alat_ukur_ka': true,
        'keamanan_suhu': true,
      },
      whLat: -7.4314,
      whLng: 109.2478,
      commodityCode: 'jagung',
      params: params,
      qtyDibutuhkan: 5000,
      farmerKab: 'Banyumas',
    );
    expect(score.isEligible, isTrue);
    expect(score.totalScore, greaterThan(80));
    expect(score.distanceKm.isNaN, isFalse);
  });

  test('Forecast backtest 3 model & OfflineDemoStore siklus Lot Kolektif sinkron', () {
    final series = SimpanJualEngine.generateSeasonalSeries(4950, 550, 64);
    final fc = SimpanJualEngine.generateForecast(series);
    expect(['WMA-4', 'Holt-Damped', 'Seasonal-MA'], contains(fc.selectedModel));
    expect(fc.mapePct.isFinite, isTrue);
    expect(fc.predictions.length, 3);
    expect(fc.predictions.last.priceHigh, greaterThanOrEqualTo(fc.predictions.last.pricePoint));

    final store = OfflineDemoStore();
    expect(store.rawWarehouses.length, 4);
    expect(store.demands.length, 4);

    final pakSlamet = store.demoLogin('petani');
    final buRini = store.demoLogin('poktan');
    final pembeli = store.demoLogin('pembeli');
    store.contributeLot(pakSlamet.id, pakSlamet.nama, 'lot-1', 'st-1', 4000);

    final lotAfterContrib = store.lots.firstWhere((l) => l.id == 'lot-1');
    expect(lotAfterContrib.terkumpulKg, 10000);
    expect(lotAfterContrib.status, 'siap_ajukan');

    store.submitSale(buRini, {
      'lotId': 'lot-1',
      'demandId': 'dem-1',
      'qtyKg': 10000,
      'hargaTawar': 5850,
    });
    final offerId = store.sales.first.id;
    store.respondSale(offerId, 'terima');
    store.respondSale(offerId, 'selesai');

    final st1After = store.stocks.firstWhere((s) => s.id == 'st-1');
    final st3After = store.stocks.firstWhere((s) => s.id == 'st-3');
    expect(st1After.reservedKg, 0);
    expect(st1After.soldKg, 4000);
    expect(st3After.reservedKg, 0);
    expect(st3After.soldKg, 6000);
    expect(store.lots.firstWhere((l) => l.id == 'lot-1').status, 'selesai');
    expect(pembeli.role, 'pembeli');

    // Uji penjualan parsial lot tidak menghabiskan seluruh reserved_kg kontributor
    final storePartial = OfflineDemoStore();
    final riniPartial = storePartial.demoLogin('poktan');
    storePartial.submitSale(riniPartial, {
      'lotId': 'lot-1',
      'demandId': 'dem-1',
      'qtyKg': 4000,
      'hargaTawar': 5850,
    });
    final partialSaleId = storePartial.sales.first.id;
    storePartial.respondSale(partialSaleId, 'terima');
    storePartial.respondSale(partialSaleId, 'selesai');

    final st3Partial = storePartial.stocks.firstWhere((s) => s.id == 'st-3');
    final lotPartial = storePartial.lots.firstWhere((l) => l.id == 'lot-1');
    expect(st3Partial.soldKg, 4000);
    expect(st3Partial.reservedKg, 2000);
    expect(lotPartial.terkumpulKg, 2000);
    expect(lotPartial.status, 'mengumpulkan');
  });

  testWidgets('AdminDashboardScreen monitoring bebas overflow di layar HP 360px', (tester) async {
    SharedPreferences.setMockInitialValues({'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;
    appState.currentUser = const UserProfile(
      id: 'u-adm',
      email: 'admin@demo.id',
      role: 'admin',
      nama: 'Admin Sistem SiJul',
      kabupaten: 'Semarang',
      isDemo: true,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: false, fieldMode: true),
        home: AdminDashboardScreen(appState: appState),
      ),
    );
    await tester.pumpAndSettle();

  expectNoWidgetErrors(tester);
    expect(find.text('MODE OFFLINE'), findsOneWidget);
    expect(find.text('Uji Ulang Koneksi'), findsOneWidget);
    expect(find.text('Atur Alamat Server'), findsOneWidget);
    expect(find.text('Pengguna'), findsOneWidget);
    expect(find.text('Komoditas'), findsOneWidget);
    expect(find.textContaining('{"'), findsNothing);
  });

  testWidgets('Pak Slamet PetaniShell & StockDecisionScreen bebas overflow di HP 360px Aa+', (tester) async {
    SharedPreferences.setMockInitialValues({'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;
    await appState.loginWithDemo('petani');

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: false, fieldMode: true),
        home: MediaQuery(
          data: const MediaQueryData(size: Size(360, 780), textScaler: TextScaler.linear(1.14)),
          child: PetaniShell(appState: appState),
        ),
      ),
    );
    await tester.pumpAndSettle();

  expectNoWidgetErrors(tester);
    expect(find.text('LUMBUNG STOK PETANI'), findsOneWidget);
    final openCalc = find.text('Buka Hitungan Keputusan').first;
    await tester.ensureVisible(openCalc);
    await tester.pumpAndSettle();
    await tester.tap(openCalc);
    await tester.pumpAndSettle();

  expectNoWidgetErrors(tester);
    expect(find.text('Kesiapan Mutu Simpan'), findsOneWidget);
    final assumptionsToggle = find.text('Atur Ongkos Simpan & Uang Muka (Opsional)');
    await tester.ensureVisible(assumptionsToggle);
    await tester.pumpAndSettle();
    await tester.tap(assumptionsToggle);
    await tester.pumpAndSettle();

    final susutField = find.text('Susut Gudang (/bln)');
    await tester.ensureVisible(susutField);
    await tester.pumpAndSettle();
    expect(susutField, findsOneWidget);

    final panjarSummary = find.text('Pendapatan petani yang diselamatkan');
    await tester.ensureVisible(panjarSummary);
    await tester.pumpAndSettle();
    expect(panjarSummary, findsOneWidget);
  expectNoWidgetErrors(tester);
  });

  testWidgets('Bu Rini Ketua Poktan tampil ringkasan Lot & kelola Poktan bebas overflow di 360px', (tester) async {
    SharedPreferences.setMockInitialValues({'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;
    await appState.loginWithDemo('poktan');

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: false, fieldMode: true),
        home: MediaQuery(
          data: const MediaQueryData(size: Size(360, 780), textScaler: TextScaler.linear(1.14)),
          child: PetaniShell(appState: appState),
        ),
      ),
    );
    await tester.pumpAndSettle();

  expectNoWidgetErrors(tester);
    expect(find.text('LUMBUNG POKTAN & STOK ANGGOTA'), findsOneWidget);
    final manageLotBtn = find.text('Kelola Lot Kolektif');
    await tester.ensureVisible(manageLotBtn);
    await tester.pumpAndSettle();
    await tester.tap(manageLotBtn);
    await tester.pumpAndSettle();

  expectNoWidgetErrors(tester);
    final rentLotBtn = find.text('Sewa Gudang Lot');
    await tester.ensureVisible(rentLotBtn);
    await tester.pumpAndSettle();
    expect(rentLotBtn, findsWidgets);

    final sellLotBtn = find.text('Jual Lot ke Pembeli');
    await tester.ensureVisible(sellLotBtn);
    await tester.pumpAndSettle();
    await tester.tap(sellLotBtn);
    await tester.pumpAndSettle();
  expectNoWidgetErrors(tester);
    expect(find.text('Ajukan Penawaran Jual'), findsWidgets);
  });

  testWidgets(
      'LandingScreen sejajarkan menu dengan tepi logo saat ada safe inset kanan',
      (tester) async {
    SharedPreferences.setMockInitialValues(
        {'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(400, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: false, fieldMode: true),
        home: MediaQuery(
          data: const MediaQueryData(
            size: Size(400, 780),
            padding: EdgeInsets.only(right: 24),
            viewPadding: EdgeInsets.only(right: 24),
          ),
          child: LandingScreen(appState: appState, onOpenAuth: () {}),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final brandRect = tester.getRect(find.byType(SimpanJualBrand));
    final menuRect = tester.getRect(find.byTooltip('Buka menu navigasi SiJul'));
    expect(400 - menuRect.right, closeTo(brandRect.left, 1));
    expectNoWidgetErrors(tester);
  });

  testWidgets('LandingScreen bebas overflow di HP 360px Aa+ & punya 4 aksi peran', (tester) async {
    SharedPreferences.setMockInitialValues({'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: false, fieldMode: true),
        home: MediaQuery(
          data: const MediaQueryData(size: Size(360, 780), textScaler: TextScaler.linear(1.14)),
          child: LandingScreen(appState: appState, onOpenAuth: () {}),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expectNoWidgetErrors(tester);
    expect(find.text('Alat bantu lapangan:'), findsOneWidget);

    final menuBtn = find.byTooltip('Buka menu navigasi SiJul');
    expect(find.text('SiJul'), findsOneWidget);
    expect(find.text('Menu'), findsOneWidget);
    final brandRect = tester.getRect(find.byType(SimpanJualBrand));
    final themeButtonRect = tester.getRect(find.byTooltip('Mode Rimbun Gelap'));
    final menuButtonRect = tester.getRect(menuBtn);
    expect(brandRect.left, closeTo(14, 1));
    expect(themeButtonRect.left - tester.getRect(find.text('SiJul')).right,
        greaterThan(40));
    expect(360 - menuButtonRect.right, closeTo(brandRect.left, 1));

    final primaryCta = tester.getRect(find.byType(SplitGoldCtaButton).first);
    final speechCta = tester.getRect(
      find.ancestor(
        of: find.text('Dengarkan Cara Pakai').first,
        matching: find.byType(OutlinedButton),
      ).first,
    );
    expect(primaryCta.center.dy, closeTo(speechCta.center.dy, 1));
    expect(primaryCta.right, lessThan(speechCta.left));

    await tester.tap(menuBtn);
    await tester.pumpAndSettle();
    expect(find.text('Kalkulator Tahan vs Panjar'), findsOneWidget);
    await tester.tap(find.text('Alur 4 Peran Pascapanen'));
    await tester.pumpAndSettle();
    expect(find.text('Kalkulator Tahan vs Panjar'), findsNothing);

    final advancedSimToggle =
        find.text('Atur Tawaran Tengkulak, Geser Halus & Pesan WA (Opsional)');
    await tester.ensureVisible(advancedSimToggle);
    await tester.pumpAndSettle();
    await tester.tap(advancedSimToggle);
    await tester.pumpAndSettle();

    final boronganBtn = find.text('Borongan Total');
    await tester.ensureVisible(boronganBtn);
    await tester.pumpAndSettle();
    await tester.tap(boronganBtn);
    await tester.pumpAndSettle();

    // Setelah konten digulir ke bawah, navbar & hamburger tetap menempel di atas layar
    expect(tester.getTopLeft(menuBtn).dy, lessThan(68));

    final rekapTitle = find.text('REKAP KEPUTUSAN');
    await tester.ensureVisible(rekapTitle);
    await tester.pumpAndSettle();
    expect(rekapTitle, findsOneWidget);

    final poktanBtn = find.text('Coba Akun Ketua Poktan');
    await tester.ensureVisible(poktanBtn);
    await tester.pumpAndSettle();
    expect(poktanBtn, findsOneWidget);
    expect(find.text('Masuk sebagai Pak Slamet'), findsOneWidget);
  });

  testWidgets('Landing menu dan CTA muat di layar 320px mode gelap', (tester) async {
    SharedPreferences.setMockInitialValues({'server_base_url': 'http://127.0.0.1:8080'});
    tester.view.physicalSize = const Size(320, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final appState = AppState();
    appState.api.offlineFallbackMode = true;

    await tester.pumpWidget(
      MaterialApp(
        theme: buildSimpanJualTheme(isDark: true, fieldMode: true),
        home: MediaQuery(
          data: const MediaQueryData(
            size: Size(320, 780),
            textScaler: TextScaler.linear(1.14),
            disableAnimations: true,
          ),
          child: LandingScreen(appState: appState, onOpenAuth: () {}),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expectNoWidgetErrors(tester);
    final menuBtn = find.byTooltip('Buka menu navigasi SiJul');
    expect(find.text('SiJul'), findsOneWidget);
    final primaryCta = tester.getRect(find.byType(SplitGoldCtaButton).first);
    final speechCta = tester.getRect(
      find.ancestor(
        of: find.text('Dengarkan Cara Pakai').first,
        matching: find.byType(OutlinedButton),
      ).first,
    );
    expect(primaryCta.right, lessThan(speechCta.left));
    expect(speechCta.right, lessThanOrEqualTo(320));
    await tester.tap(menuBtn);
    await tester.pumpAndSettle();
    expect(find.text('Kalkulator Tahan vs Panjar'), findsOneWidget);
    expectNoWidgetErrors(tester);
  });
}

void expectNoWidgetErrors(WidgetTester tester) {
  final err = tester.takeException();
  expect(err, isNull);
}
