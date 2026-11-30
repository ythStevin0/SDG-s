import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'engine.dart';
import 'formatters.dart';
import 'models.dart';

class ApiClient {
  String baseUrl;
  String? token;
  bool offlineFallbackMode = false;
  bool userForcedOffline = false;

  ApiClient({required this.baseUrl, this.token});

  // Dukungan URL backend publik via --dart-define=API_BASE_URL serta jembatan 10.0.2.2 untuk emulator.
  static String defaultBaseUrl() {
    const envUrl = String.fromEnvironment('API_BASE_URL');
    if (envUrl.isNotEmpty) {
      return envUrl;
    }
    if (kIsWeb) return 'http://localhost:8080';
    if (defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:8080';
    }
    return 'http://127.0.0.1:8080';
  }

  final OfflineDemoStore _offline = OfflineDemoStore();

  String _idemKey() =>
      'idem-${DateTime.now().microsecondsSinceEpoch}-${math.Random().nextInt(999999)}';

  Map<String, String> _headers({bool withIdempotency = false}) {
    final h = <String, String>{
      'Content-Type': 'application/json',
      'X-Request-ID': 'mob-${DateTime.now().millisecondsSinceEpoch}',
    };
    if (token != null && token!.isNotEmpty) {
      h['Authorization'] = 'Bearer $token';
    }
    if (withIdempotency) {
      h['Idempotency-Key'] = _idemKey();
    }
    return h;
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final cleanBase = baseUrl.endsWith('/')
        ? baseUrl.substring(0, baseUrl.length - 1)
        : baseUrl;
    return Uri.parse('$cleanBase$path').replace(queryParameters: query);
  }

  Future<Map<String, dynamic>> getJson(String path,
      [Map<String, String>? query]) async {
    final resp = await http
        .get(_uri(path, query), headers: _headers())
        .timeout(const Duration(seconds: 6));
    final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
    if (resp.statusCode >= 400) {
      throw Exception(
          decoded['error'] ?? 'Permintaan gagal (${resp.statusCode})');
    }
    return decoded;
  }

  Future<Map<String, dynamic>> postJson(
    String path,
    Map<String, dynamic> body, {
    bool idempotent = false,
  }) async {
    final resp = await http
        .post(
          _uri(path),
          headers: _headers(withIdempotency: idempotent),
          body: jsonEncode(body),
        )
        .timeout(const Duration(seconds: 8));
    final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
    if (resp.statusCode >= 400) {
      throw Exception(
          decoded['error'] ?? 'Permintaan gagal (${resp.statusCode})');
    }
    return decoded;
  }

  Future<Map<String, dynamic>> putJson(
      String path, Map<String, dynamic> body) async {
    final resp = await http
        .put(_uri(path), headers: _headers(), body: jsonEncode(body))
        .timeout(const Duration(seconds: 8));
    final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
    if (resp.statusCode >= 400) {
      throw Exception(
          decoded['error'] ?? 'Permintaan gagal (${resp.statusCode})');
    }
    return decoded;
  }

  Future<void> deleteJson(String path) async {
    final resp = await http
        .delete(_uri(path), headers: _headers())
        .timeout(const Duration(seconds: 6));
    if (resp.statusCode >= 400) {
      final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
      throw Exception(decoded['error'] ?? 'Gagal menghapus');
    }
  }

  Future<Map<String, dynamic>> _probeHealth(
      String targetBaseUrl, Duration timeout) async {
    final cleanBase = targetBaseUrl.endsWith('/')
        ? targetBaseUrl.substring(0, targetBaseUrl.length - 1)
        : targetBaseUrl;
    final resp = await http
        .get(Uri.parse('$cleanBase/api/v1/health'), headers: _headers())
        .timeout(timeout);
    final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
    if (resp.statusCode >= 400) {
      throw Exception(
          decoded['error'] ?? 'Permintaan gagal (${resp.statusCode})');
    }
    return decoded;
  }

  Future<Map<String, dynamic>> checkHealth({bool forceRetry = false}) async {
    if (forceRetry) {
      offlineFallbackMode = false;
    }
    if (offlineFallbackMode) {
      return {
        'status': 'offline_standalone',
        'architecture': 'Mode Simulasi Offline Mandiri (Dart Engine)',
        'counts': {
          'users': 5,
          'commodities': _offline.commodities.length,
          'warehouses': 4,
          'demands': 4
        },
      };
    }

    // Pada HP fisik Android via "adb reverse tcp:8080 tcp:8080", 127.0.0.1 menghubungkan langsung ke PC.
    final canProbeUsbReverse = !kIsWeb &&
        defaultTargetPlatform == TargetPlatform.android &&
        const String.fromEnvironment('API_BASE_URL').isEmpty &&
        baseUrl == 'http://10.0.2.2:8080';

    if (canProbeUsbReverse) {
      try {
        final usbRes = await _probeHealth(
            'http://127.0.0.1:8080', const Duration(milliseconds: 1500));
        baseUrl = 'http://127.0.0.1:8080';
        return usbRes;
      } catch (_) {}
    }

    try {
      return await _probeHealth(
          baseUrl, Duration(seconds: canProbeUsbReverse ? 2 : 6));
    } catch (_) {
      offlineFallbackMode = true;
      return {
        'status': 'offline_standalone',
        'architecture':
            'Mode Simulasi Offline Mandiri (Server lokal tidak terjangkau)',
        'counts': {
          'users': 5,
          'commodities': _offline.commodities.length,
          'warehouses': 4,
          'demands': 4
        },
      };
    }
  }

  Future<({String token, UserProfile user})> demoLogin(String preset) async {
    if (!userForcedOffline && offlineFallbackMode) {
      await checkHealth(forceRetry: true);
    }
    if (!offlineFallbackMode) {
      try {
        final res = await postJson('/api/v1/auth/demo', {'preset': preset});
        final tok = res['token'].toString();
        final usr =
            UserProfile.fromJson((res['user'] as Map).cast<String, dynamic>());
        token = tok;
        return (token: tok, user: usr);
      } catch (_) {
        offlineFallbackMode = true;
      }
    }
    final usr = _offline.demoLogin(preset);
    token = 'offline-${usr.id}';
    return (token: token!, user: usr);
  }

  Future<({String token, UserProfile user})> login(
      String email, String password) async {
    if (!userForcedOffline && offlineFallbackMode) {
      await checkHealth(forceRetry: true);
    }
    if (offlineFallbackMode) {
      final usr = _offline.loginByEmail(email, password);
      token = 'offline-${usr.id}';
      return (token: token!, user: usr);
    }
    final res = await postJson(
        '/api/v1/auth/login', {'email': email, 'password': password});
    final tok = res['token'].toString();
    final usr =
        UserProfile.fromJson((res['user'] as Map).cast<String, dynamic>());
    token = tok;
    return (token: tok, user: usr);
  }

  Future<({String token, UserProfile user})> register({
    required String email,
    required String password,
    required String nama,
    required String role,
    required String kabupaten,
  }) async {
    if (!userForcedOffline && offlineFallbackMode) {
      await checkHealth(forceRetry: true);
    }
    if (offlineFallbackMode) {
      final usr = _offline.register(
          email: email, nama: nama, role: role, kabupaten: kabupaten);
      token = 'offline-${usr.id}';
      return (token: token!, user: usr);
    }
    final res = await postJson('/api/v1/auth/register', {
      'email': email,
      'password': password,
      'nama': nama,
      'role': role,
      'kabupaten': kabupaten,
    });
    final tok = res['token'].toString();
    final usr =
        UserProfile.fromJson((res['user'] as Map).cast<String, dynamic>());
    token = tok;
    return (token: tok, user: usr);
  }

  Future<List<CommodityModel>> fetchCommodities() async {
    if (offlineFallbackMode) return _offline.commodities;
    try {
      final res = await getJson('/api/v1/commodities');
      return (res['commodities'] as List)
          .map((e) =>
              CommodityModel.fromJson((e as Map).cast<String, dynamic>()))
          .toList();
    } catch (_) {
      offlineFallbackMode = true;
      return _offline.commodities;
    }
  }

  Future<
      ({
        List<PricePoint> series,
        ForecastOutput forecast,
        int latestPrice,
        CommodityModel commodity
      })> fetchPrices(String commodityKode, {String? region}) async {
    if (!offlineFallbackMode) {
      try {
        final res = await getJson('/api/v1/prices', {
          'commodity': commodityKode,
          if (region != null && region.isNotEmpty) 'region': region,
        });
        final series = (res['series'] as List)
            .map((e) => PricePoint.fromJson((e as Map).cast<String, dynamic>()))
            .toList();
        final fc = ForecastOutput.fromJson(
            (res['forecast'] as Map).cast<String, dynamic>());
        final comm = CommodityModel.fromJson(
            (res['commodity'] as Map).cast<String, dynamic>());
        final latest = (res['latestPrice'] as num).round();
        return (
          series: series,
          forecast: fc,
          latestPrice: latest,
          commodity: comm
        );
      } catch (_) {
        offlineFallbackMode = true;
      }
    }
    return _offline.pricesFor(commodityKode);
  }

  Future<Map<String, dynamic>> fetchImpact() async {
    if (!offlineFallbackMode) {
      try {
        return await getJson('/api/v1/impact');
      } catch (_) {
        offlineFallbackMode = true;
      }
    }
    return _offline.impactSummary();
  }

  Future<List<StockItem>> fetchStocks(String userId) async {
    if (offlineFallbackMode) return _offline.stocksFor(userId);
    final res = await getJson('/api/v1/stocks');
    return (res['stocks'] as List)
        .map((e) => StockItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> createStock(String userId, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.addStock(userId, payload);
      return;
    }
    await postJson('/api/v1/stocks', payload, idempotent: true);
  }

  Future<void> deleteStock(String stockId) async {
    if (offlineFallbackMode) {
      _offline.deleteStock(stockId);
      return;
    }
    await deleteJson('/api/v1/stocks/$stockId');
  }

  Future<Map<String, dynamic>> evaluateStockDecision(
    StockItem stock,
    Map<String, dynamic> params,
  ) async {
    if (!offlineFallbackMode) {
      final region = params['region']?.toString();
      final query = (region != null && region.isNotEmpty)
          ? '?region=${Uri.encodeQueryComponent(region)}'
          : '';
      return await postJson('/api/v1/stocks/${stock.id}/decide$query', params,
          idempotent: true);
    }
    return _offline.evaluateStock(stock, params);
  }

  Future<List<WarehouseItem>> fetchWarehouses({
    required String commodity,
    required String kabupaten,
    required double qtyKg,
    bool onlySrg = false,
    bool mine = false,
    String? ownerId,
  }) async {
    if (offlineFallbackMode) {
      return _offline.listWarehouses(
        commodity: commodity,
        kabupaten: kabupaten,
        qtyKg: qtyKg,
        onlySrg: onlySrg,
        mine: mine,
        ownerId: ownerId,
      );
    }
    final res = await getJson('/api/v1/warehouses', {
      'commodity': commodity,
      'kabupaten': kabupaten,
      'qtyKg': qtyKg.toStringAsFixed(0),
      if (onlySrg) 'onlySrg': 'true',
      if (mine) 'mine': 'true',
    });
    return (res['warehouses'] as List)
        .map((e) => WarehouseItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> createWarehouse(
      UserProfile user, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.createWarehouse(user, payload);
      return;
    }
    await postJson('/api/v1/warehouses', payload, idempotent: true);
  }

  Future<void> updateWarehouse(String id, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.updateWarehouse(id, payload);
      return;
    }
    await putJson('/api/v1/warehouses/$id', payload);
  }

  Future<List<GroupItem>> fetchGroups(String userId) async {
    if (offlineFallbackMode) return _offline.groupsFor(userId);
    final res = await getJson('/api/v1/groups');
    return (res['groups'] as List)
        .map((e) => GroupItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> joinGroup(String userId, String kodeGabung) async {
    if (offlineFallbackMode) {
      _offline.joinGroup(userId, kodeGabung);
      return;
    }
    await postJson('/api/v1/groups/join', {'kodeGabung': kodeGabung});
  }

  Future<void> createGroup(
      String userId, String userNama, String nama, String kabupaten) async {
    if (offlineFallbackMode) {
      _offline.createGroup(userId, userNama, nama, kabupaten);
      return;
    }
    await postJson('/api/v1/groups', {'nama': nama, 'kabupaten': kabupaten},
        idempotent: true);
  }

  Future<List<LotItem>> fetchLots(String userId) async {
    if (offlineFallbackMode) return _offline.lotsFor(userId);
    final res = await getJson('/api/v1/lots');
    return (res['lots'] as List)
        .map((e) => LotItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> createLot(
      String groupId, String commodityKode, double targetKg) async {
    if (offlineFallbackMode) {
      _offline.createLot(groupId, commodityKode, targetKg);
      return;
    }
    await postJson(
      '/api/v1/lots',
      {
        'groupId': groupId,
        'commodityKode': commodityKode,
        'targetKg': targetKg
      },
      idempotent: true,
    );
  }

  Future<void> contributeLot(String userId, String userNama, String lotId,
      String stockId, double qtyKg) async {
    if (offlineFallbackMode) {
      _offline.contributeLot(userId, userNama, lotId, stockId, qtyKg);
      return;
    }
    await postJson(
      '/api/v1/lots/$lotId/contribute',
      {'stockId': stockId, 'qtyKg': qtyKg},
      idempotent: true,
    );
  }

  Future<List<RentalItem>> fetchRentals(String userId, String role) async {
    if (offlineFallbackMode) return _offline.rentals;
    final res = await getJson('/api/v1/rentals');
    return (res['rentals'] as List)
        .map((e) => RentalItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> submitRental(
      UserProfile user, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.submitRental(user, payload);
      return;
    }
    await postJson('/api/v1/rentals', payload, idempotent: true);
  }

  Future<void> respondRental(String requestId, String action,
      [String? reason]) async {
    if (offlineFallbackMode) {
      _offline.respondRental(requestId, action);
      return;
    }
    await postJson('/api/v1/rentals/$requestId/respond', {
      'action': action,
      if (reason != null && reason.isNotEmpty) 'reason': reason,
    });
  }

  Future<List<DemandItem>> fetchDemands(
      {String? commodity, bool mine = false, String? buyerId}) async {
    if (offlineFallbackMode) {
      return _offline.listDemands(
          commodity: commodity, mine: mine, buyerId: buyerId);
    }
    final res = await getJson('/api/v1/demands', {
      if (commodity != null && commodity.isNotEmpty) 'commodity': commodity,
      if (mine) 'mine': 'true',
    });
    return (res['demands'] as List)
        .map((e) => DemandItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> createDemand(
      UserProfile user, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.createDemand(user, payload);
      return;
    }
    await postJson('/api/v1/demands', payload, idempotent: true);
  }

  Future<List<SaleItem>> fetchSales() async {
    if (offlineFallbackMode) return _offline.sales;
    final res = await getJson('/api/v1/sales');
    return (res['sales'] as List)
        .map((e) => SaleItem.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> submitSale(
      UserProfile user, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.submitSale(user, payload);
      return;
    }
    await postJson('/api/v1/sales', payload, idempotent: true);
  }

  Future<void> respondSale(String offerId, String action,
      [String? reason]) async {
    if (offlineFallbackMode) {
      _offline.respondSale(offerId, action);
      return;
    }
    await postJson('/api/v1/sales/$offerId/respond', {
      'action': action,
      if (reason != null && reason.isNotEmpty) 'reason': reason,
    });
  }

  Future<void> adminCreateCommodity(Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.addCommodity(payload);
      return;
    }
    await postJson('/api/v1/admin/commodities', payload, idempotent: true);
  }

  Future<void> adminUpdateCommodity(
      String id, Map<String, dynamic> payload) async {
    if (offlineFallbackMode) {
      _offline.updateCommodity(id, payload);
      return;
    }
    await putJson('/api/v1/admin/commodities/$id', payload);
  }

  Future<Map<String, dynamic>> explainAI(Map<String, dynamic> payload) async {
    if (!offlineFallbackMode) {
      try {
        final res = await postJson('/api/v1/ai/explain', payload);
        return (res['explanation'] as Map).cast<String, dynamic>();
      } catch (_) {}
    }
    final rec = (payload['rekomendasi'] ?? 'JUAL').toString();
    final weeks = (payload['horizonMinggu'] as num? ?? 8).toInt();
    final be = formatIntId((payload['titikImpasPerKg'] as num? ?? 5500));
    final biaya = formatIntId((payload['totalBiayaSimpan'] as num? ?? 1200000));
    final selisih = formatIntId(((payload['selisihRp'] as num? ?? 0)).abs());
    return {
      'ringkasan': rec == 'JUAL'
          ? 'Sebaiknya jual sekarang karena perkiraan kenaikan harga belum menutup biaya simpan (Rp$biaya).'
          : 'Disarankan menahan selama $weeks minggu dengan potensi tambahan hasil Rp$selisih bila harga minimal Rp$be/kg.',
      'alasan': [
        'Titik impas harga jual setelah simpan adalah Rp$be/kg.',
        'Total biaya simpan, angkut, susut, dan bunga tercatat Rp$biaya.',
      ],
      'langkah_berikut': rec == 'JUAL'
          ? [
              'Buka tab Janji Beli untuk memilih pembeli siaga.',
              'Pastikan harga tawar di atas harga pasar.'
            ]
          : [
              'Cek kesiapan kadar air stok panen.',
              'Cari gudang terdekat atau gabung Lot Kolektif poktan.'
            ],
      'peringatan': rec == 'TAHAN_BERISIKO'
          ? 'Prediksi masih memiliki risiko turun di batas bawah. Pantau harga mingguan.'
          : null,
      'fallback_used': true,
    };
  }

  Future<Map<String, dynamic>> extractWaOffer(String rawText) async {
    if (!offlineFallbackMode) {
      try {
        final res = await postJson('/api/v1/ai/extract', {'rawText': rawText});
        return (res['extracted'] as Map).cast<String, dynamic>();
      } catch (_) {}
    }
    final priceMatch =
        RegExp(r'Rp\.?\s*([\d.,]+)\s*(rb|ribu|jt|juta)?', caseSensitive: false)
            .firstMatch(rawText);
    int? perKg;
    int? borongan;
    if (priceMatch != null) {
      final rawNum =
          priceMatch.group(1)!.replaceAll('.', '').replaceAll(',', '.');
      final base = double.tryParse(rawNum) ?? 0;
      final unit = (priceMatch.group(2) ?? '').toLowerCase();
      final mult = (unit == 'jt' || unit == 'juta')
          ? 1000000
          : (unit == 'rb' || unit == 'ribu')
              ? 1000
              : 1;
      final val = (base * mult).round();
      if (val >= 100 && val <= 200000) {
        perKg = val;
      } else if (val > 200000) {
        borongan = val;
      }
    }
    int? jumlahKg;
    final qtyMatch = RegExp(r'([\d.,]+)\s*(ton|kuintal|kwintal|karung|kg)\b',
            caseSensitive: false)
        .firstMatch(rawText);
    if (qtyMatch != null) {
      final rawQ = double.tryParse(
              qtyMatch.group(1)!.replaceAll('.', '').replaceAll(',', '.')) ??
          0;
      final qUnit = (qtyMatch.group(2) ?? '').toLowerCase();
      final qMult = qUnit == 'ton'
          ? 1000
          : (qUnit == 'kuintal' || qUnit == 'kwintal')
              ? 100
              : (qUnit == 'karung')
                  ? 50
                  : 1;
      if (rawQ > 0) jumlahKg = (rawQ * qMult).round();
    }
    final uncertain = <String>[];
    if (perKg == null && borongan == null) uncertain.add('harga');
    if (jumlahKg == null) uncertain.add('jumlah_kg');
    return {
      'jenis':
          RegExp(r'panjar|ijon|tebas', caseSensitive: false).hasMatch(rawText)
              ? 'panjar'
              : 'pembelian',
      'harga_per_kg': perKg,
      'harga_total_borongan': borongan,
      'jumlah_kg': jumlahKg,
      'field_tidak_pasti': uncertain,
      'catatan': jumlahKg != null
          ? 'Volume terdeteksi ${formatKg(jumlahKg.toDouble())} dari pesan.'
          : 'Pembacaan lokal dari pesan WhatsApp.',
      'fallback_used': true,
    };
  }
}

// Penyimpanan status lokal saat APK dijalankan mandiri tanpa koneksi server.
class OfflineDemoStore {
  final List<UserProfile> users = [
    const UserProfile(
      id: 'u-petani',
      email: 'petani@demo.id',
      role: 'petani',
      nama: 'Pak Slamet',
      noWa: '6281234567801',
      kabupaten: 'Banyumas',
      isDemo: true,
    ),
    const UserProfile(
      id: 'u-poktan',
      email: 'poktan@demo.id',
      role: 'petani',
      nama: 'Bu Rini (Ketua Poktan)',
      noWa: '6281234567802',
      kabupaten: 'Banyumas',
      namaOrg: 'Poktan Tani Jaya',
      isDemo: true,
    ),
    const UserProfile(
      id: 'u-gudang',
      email: 'gudang@demo.id',
      role: 'gudang',
      nama: 'Pak Joko (Pengelola SRG)',
      noWa: '6281234567803',
      kabupaten: 'Banyumas',
      namaOrg: 'Gudang SRG Banyumas',
      isDemo: true,
    ),
    const UserProfile(
      id: 'u-pembeli',
      email: 'pembeli@demo.id',
      role: 'pembeli',
      nama: 'Koperasi & SPPG Mitra Banyumas',
      noWa: '6281234567804',
      kabupaten: 'Banyumas',
      namaOrg: 'Koperasi Pangan Banyumas (Mitra SPPG)',
      tipePembeli: 'sppg',
      isDemo: true,
    ),
    const UserProfile(
      id: 'u-admin',
      email: 'admin@demo.id',
      role: 'admin',
      nama: 'Admin SiJul',
      noWa: '6281234567805',
      kabupaten: 'Banyumas',
      isDemo: true,
    ),
  ];

  late List<CommodityModel> commodities;
  late Map<String, List<PricePoint>> priceSeries;
  late List<StockItem> stocks;
  late List<WarehouseItem> rawWarehouses;
  late List<GroupItem> groups;
  late List<LotItem> lots;
  final List<RentalItem> rentals = [];
  late List<DemandItem> demands;
  final List<SaleItem> sales = [];
  final Map<String, List<({String stockId, double qtyKg})>> _lotAllocations = {
    'lot-1': [(stockId: 'st-3', qtyKg: 6000)],
  };
  double impactTambahanRp = 4250000;
  double impactTerserapKg = 10000;
  double impactSusutKg = 240;
  int _memberCount = 2;

  OfflineDemoStore() {
    const jagungParams = CommodityParams(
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
    const gabahParams = CommodityParams(
      kadarAirMaksPct: 14,
      kotoranMaksPct: 3,
      rusakMaksPct: 5,
      susutPerBulan: 0.005,
      susutRumahPerBulan: 0.025,
      biayaPengeringanPerKg: 150,
      tarifSewaMurah: 1,
      tarifSewaMahal: 8,
      fasilitasWajib: ['ventilasi', 'lantai_palet_kering', 'kontrol_hama'],
    );
    commodities = [
      const CommodityModel(
        id: 'c-jagung',
        kode: 'jagung',
        nama: 'Jagung Pipil',
        satuan: 'kg',
        params: jagungParams,
      ),
      const CommodityModel(
        id: 'c-gabah',
        kode: 'gabah',
        nama: 'Gabah Kering Giling (GKG)',
        satuan: 'kg',
        params: gabahParams,
      ),
    ];
    priceSeries = {
      'jagung': SimpanJualEngine.generateSeasonalSeries(4950, 550, 64),
      'gabah': SimpanJualEngine.generateSeasonalSeries(6400, 650, 64),
    };
    stocks = [
      const StockItem(
        id: 'st-1',
        ownerId: 'u-petani',
        commodityId: 'c-jagung',
        commodityKode: 'jagung',
        commodityNama: 'Jagung Pipil',
        commodityParams: jagungParams,
        qtyKg: 5000,
        reservedKg: 0,
        soldKg: 0,
        freeKg: 5000,
        kadarAir: 14.5,
        kotoranPct: 2.0,
        rusakPct: 3.0,
        tglPanen: '2026-11-20',
        kabupaten: 'Banyumas',
        status: 'tersedia',
        catatan: 'Panen blok sawah Sokaraja, jagung pipil kuning',
      ),
      const StockItem(
        id: 'st-2',
        ownerId: 'u-petani',
        commodityId: 'c-gabah',
        commodityKode: 'gabah',
        commodityNama: 'Gabah Kering Giling (GKG)',
        commodityParams: gabahParams,
        qtyKg: 4000,
        reservedKg: 0,
        soldKg: 0,
        freeKg: 4000,
        kadarAir: 22.0,
        kotoranPct: 2.5,
        rusakPct: 3.5,
        tglPanen: '2026-11-22',
        kabupaten: 'Banyumas',
        status: 'tersedia',
        catatan:
            'Gabah Kering Panen (GKP) basah, perlu dijemur sebelum masuk SRG',
      ),
      const StockItem(
        id: 'st-3',
        ownerId: 'u-poktan',
        commodityId: 'c-jagung',
        commodityKode: 'jagung',
        commodityNama: 'Jagung Pipil',
        commodityParams: jagungParams,
        qtyKg: 6000,
        reservedKg: 6000,
        soldKg: 0,
        freeKg: 0,
        kadarAir: 14.0,
        kotoranPct: 2.0,
        rusakPct: 2.5,
        tglPanen: '2026-11-18',
        kabupaten: 'Banyumas',
        status: 'teralokasi_penuh',
        catatan: 'Stok himpunan anggota Poktan Tani Jaya',
      ),
    ];

    const emptyScore = WarehouseScoreModel(
      isEligible: true,
      totalScore: 95,
      distanceKm: 10,
      fasilitasWajib: 30,
      kondisiDanSrg: 30,
      jarak: 14,
      tarif: 12,
      kapasitas: 10,
    );
    rawWarehouses = [
      const WarehouseItem(
        id: 'wh-1',
        ownerId: 'u-gudang',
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
        checklist: {
          'atap_tidak_bocor': true,
          'ventilasi': true,
          'lantai_palet_kering': true,
          'kontrol_hama': true,
          'alat_ukur_ka': true,
          'keamanan_suhu': true,
        },
        kontakWa: '6281234567803',
        isDemo: true,
        score: emptyScore,
        estimasiSewa30Hr: 375000,
      ),
      const WarehouseItem(
        id: 'wh-2',
        ownerId: 'u-gudang',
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
        checklist: {
          'atap_tidak_bocor': true,
          'ventilasi': true,
          'lantai_palet_kering': true,
          'kontrol_hama': true,
          'alat_ukur_ka': false,
          'keamanan_suhu': false,
        },
        kontakWa: '6281234567803',
        isDemo: true,
        score: emptyScore,
        estimasiSewa30Hr: 450000,
      ),
      const WarehouseItem(
        id: 'wh-3',
        ownerId: 'u-gudang',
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
        checklist: {
          'atap_tidak_bocor': true,
          'ventilasi': true,
          'lantai_palet_kering': true,
          'kontrol_hama': false,
          'alat_ukur_ka': true,
          'keamanan_suhu': false,
        },
        kontakWa: '6281234567803',
        isDemo: true,
        score: emptyScore,
        estimasiSewa30Hr: 525000,
      ),
      const WarehouseItem(
        id: 'wh-4',
        ownerId: 'u-gudang',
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
        checklist: {
          'atap_tidak_bocor': true,
          'ventilasi': true,
          'lantai_palet_kering': true,
          'kontrol_hama': true,
          'alat_ukur_ka': false,
          'keamanan_suhu': false,
        },
        kontakWa: '6281234567803',
        isDemo: true,
        score: emptyScore,
        estimasiSewa30Hr: 600000,
      ),
    ];

    groups = [
      const GroupItem(
        id: 'grp-1',
        nama: 'Poktan Tani Jaya Banyumas',
        kabupaten: 'Banyumas',
        ketuaId: 'u-poktan',
        ketuaNama: 'Bu Rini (Ketua Poktan)',
        kodeGabung: 'TANIJAYA',
        isKetua: true,
        memberCount: 2,
      ),
    ];

    lots = [
      const LotItem(
        id: 'lot-1',
        groupId: 'grp-1',
        groupNama: 'Poktan Tani Jaya Banyumas',
        kodeGabung: 'TANIJAYA',
        isKetua: true,
        commodityId: 'c-jagung',
        commodityKode: 'jagung',
        commodityNama: 'Jagung Pipil',
        targetKg: 10000,
        terkumpulKg: 6000,
        progressPct: 60.0,
        status: 'mengumpulkan',
        warehouseNama: 'Gudang SRG Banyumas (Data Ilustrasi)',
        contributions: [
          LotContributionItem(
            id: 'lc-1',
            userNama: 'Bu Rini (Ketua Poktan)',
            qtyKg: 6000,
            sharePct: 100.0,
          ),
        ],
      ),
    ];

    demands = [
      const DemandItem(
        id: 'dem-1',
        buyerId: 'u-pembeli',
        buyerNama: 'Koperasi & SPPG Mitra Banyumas',
        buyerOrg: 'Koperasi Pangan Banyumas (Mitra SPPG)',
        commodityId: 'c-jagung',
        commodityKode: 'jagung',
        commodityNama: 'Jagung Pipil',
        qtyKg: 15000,
        terpenuhiKg: 3000,
        sisaKuotaKg: 12000,
        progressPct: 20.0,
        hargaAcuan: 5850,
        dibutuhkanPada: '2027-01-15',
        kabupaten: 'Banyumas',
        kadarAirMaksPct: 15,
        catatanMutu: 'Jagung pipil kering bersih bebas jamur',
        status: 'aktif',
        isDemo: true,
      ),
      const DemandItem(
        id: 'dem-2',
        buyerId: 'u-pembeli',
        buyerNama: 'Koperasi & SPPG Mitra Banyumas',
        buyerOrg: 'Koperasi Pangan Banyumas (Mitra SPPG)',
        commodityId: 'c-gabah',
        commodityKode: 'gabah',
        commodityNama: 'Gabah Kering Giling (GKG)',
        qtyKg: 20000,
        terpenuhiKg: 5000,
        sisaKuotaKg: 15000,
        progressPct: 25.0,
        hargaAcuan: 7200,
        dibutuhkanPada: '2027-01-20',
        kabupaten: 'Banyumas',
        kadarAirMaksPct: 14,
        catatanMutu: 'Gabah Kering Giling standar RMU/SPPG',
        status: 'aktif',
        isDemo: true,
      ),
      const DemandItem(
        id: 'dem-3',
        buyerId: 'u-pembeli',
        buyerNama: 'Koperasi & SPPG Mitra Banyumas',
        buyerOrg: 'Koperasi Pangan Banyumas (Mitra SPPG)',
        commodityId: 'c-jagung',
        commodityKode: 'jagung',
        commodityNama: 'Jagung Pipil',
        qtyKg: 8000,
        terpenuhiKg: 0,
        sisaKuotaKg: 8000,
        progressPct: 0.0,
        hargaAcuan: 5650,
        dibutuhkanPada: '2026-12-28',
        kabupaten: 'Cilacap',
        kadarAirMaksPct: 15,
        catatanMutu: 'Pasokan pakan ternak koperasi',
        status: 'aktif',
        isDemo: true,
      ),
      const DemandItem(
        id: 'dem-4',
        buyerId: 'u-pembeli',
        buyerNama: 'Koperasi & SPPG Mitra Banyumas',
        buyerOrg: 'Koperasi Pangan Banyumas (Mitra SPPG)',
        commodityId: 'c-gabah',
        commodityKode: 'gabah',
        commodityNama: 'Gabah Kering Giling (GKG)',
        qtyKg: 12000,
        terpenuhiKg: 2000,
        sisaKuotaKg: 10000,
        progressPct: 16.7,
        hargaAcuan: 7050,
        dibutuhkanPada: '2027-01-10',
        kabupaten: 'Purbalingga',
        kadarAirMaksPct: 14,
        catatanMutu: 'Kebutuhan beras dapur SPPG regional',
        status: 'aktif',
        isDemo: true,
      ),
    ];
  }

  UserProfile demoLogin(String preset) {
    final normalized = preset.trim().toLowerCase();
    if (normalized == 'admin' || normalized == 'admin@demo.id') {
      throw Exception(
          'Akun admin wajib masuk menggunakan email dan kata sandi.');
    }
    final map = {
      'petani': 'petani@demo.id',
      'poktan': 'poktan@demo.id',
      'gudang': 'gudang@demo.id',
      'pembeli': 'pembeli@demo.id',
    };
    final email = map[normalized] ?? 'petani@demo.id';
    return users.firstWhere((u) => u.email == email);
  }

  UserProfile loginByEmail(String email, String password) {
    final match =
        users.where((u) => u.email.toLowerCase() == email.toLowerCase());
    if (match.isEmpty || password.length < 4) {
      throw Exception('Email atau kata sandi salah');
    }
    return match.first;
  }

  UserProfile register({
    required String email,
    required String nama,
    required String role,
    required String kabupaten,
  }) {
    final u = UserProfile(
      id: 'u-${DateTime.now().millisecondsSinceEpoch}',
      email: email,
      role: role,
      nama: nama,
      kabupaten: kabupaten,
    );
    users.add(u);
    return u;
  }

  ({
    List<PricePoint> series,
    ForecastOutput forecast,
    int latestPrice,
    CommodityModel commodity
  }) pricesFor(String kode) {
    final comm = commodities.firstWhere(
      (c) => c.kode == kode || c.id == kode,
      orElse: () => commodities.first,
    );
    final series = priceSeries[comm.kode] ??
        SimpanJualEngine.generateSeasonalSeries(5500, 500, 64);
    final fc = SimpanJualEngine.generateForecast(series);
    return (
      series: series,
      forecast: fc,
      latestPrice: series.last.hargaPerKg,
      commodity: comm
    );
  }

  Map<String, dynamic> impactSummary() => {
        'tambahanPendapatanRp': impactTambahanRp.round(),
        'stokTerserapKg': impactTerserapKg,
        'susutDicegahKg': impactSusutKg,
        'petaniTergabung': _memberCount,
        'lotKolektifCount': lots.length,
      };

  static String _computeStockStatus(double qty, double reserved, double sold) {
    if (sold >= qty) return 'terjual';
    final free = qty - reserved - sold;
    if (free <= 0) return 'teralokasi_penuh';
    if (reserved > 0 || sold > 0) return 'teralokasi_sebagian';
    return 'tersedia';
  }

  void _updateStockAlloc(String stockId,
      {double reservedDelta = 0, double soldDelta = 0}) {
    final idx = stocks.indexWhere((s) => s.id == stockId);
    if (idx < 0) return;
    final old = stocks[idx];
    final nextRes = (old.reservedKg + reservedDelta).clamp(0.0, old.qtyKg);
    final nextSold = (old.soldKg + soldDelta).clamp(0.0, old.qtyKg);
    final nextFree = math.max(0.0, old.qtyKg - nextRes - nextSold);
    stocks[idx] = StockItem(
      id: old.id,
      ownerId: old.ownerId,
      commodityId: old.commodityId,
      commodityKode: old.commodityKode,
      commodityNama: old.commodityNama,
      commodityParams: old.commodityParams,
      qtyKg: old.qtyKg,
      reservedKg: nextRes,
      soldKg: nextSold,
      freeKg: nextFree,
      kadarAir: old.kadarAir,
      kotoranPct: old.kotoranPct,
      rusakPct: old.rusakPct,
      tglPanen: old.tglPanen,
      kabupaten: old.kabupaten,
      status: _computeStockStatus(old.qtyKg, nextRes, nextSold),
      catatan: old.catatan,
    );
  }

  void _setLotStatus(String lotId, String nextStatus) {
    final idx = lots.indexWhere((l) => l.id == lotId);
    if (idx < 0) return;
    final old = lots[idx];
    lots[idx] = LotItem(
      id: old.id,
      groupId: old.groupId,
      groupNama: old.groupNama,
      kodeGabung: old.kodeGabung,
      isKetua: old.isKetua,
      commodityId: old.commodityId,
      commodityKode: old.commodityKode,
      commodityNama: old.commodityNama,
      targetKg: old.targetKg,
      terkumpulKg: old.terkumpulKg,
      progressPct: old.progressPct,
      status: nextStatus,
      warehouseNama: old.warehouseNama,
      contributions: old.contributions,
    );
  }

  void _revertLotStatus(String lotId) {
    final idx = lots.indexWhere((l) => l.id == lotId);
    if (idx < 0) return;
    final old = lots[idx];
    final hasStored =
        rentals.any((r) => r.lotId == lotId && r.status == 'diterima');
    final nextStatus = hasStored
        ? 'disimpan'
        : old.terkumpulKg >= old.targetKg
            ? 'siap_ajukan'
            : 'mengumpulkan';
    _setLotStatus(lotId, nextStatus);
  }

  List<StockItem> stocksFor(String userId) =>
      stocks.where((s) => s.ownerId == userId).toList();

  void addStock(String userId, Map<String, dynamic> p) {
    final kode =
        (p['commodityKode'] ?? p['commodityId'] ?? 'jagung').toString();
    final comm = commodities.firstWhere((c) => c.kode == kode || c.id == kode,
        orElse: () => commodities.first);
    final qty = (p['qtyKg'] as num).toDouble();
    stocks.insert(
      0,
      StockItem(
        id: 'st-${DateTime.now().millisecondsSinceEpoch}',
        ownerId: userId,
        commodityId: comm.id,
        commodityKode: comm.kode,
        commodityNama: comm.nama,
        commodityParams: comm.params,
        qtyKg: qty,
        reservedKg: 0,
        soldKg: 0,
        freeKg: qty,
        kadarAir: (p['kadarAir'] as num? ?? 14).toDouble(),
        kotoranPct: (p['kotoranPct'] as num? ?? 2).toDouble(),
        rusakPct: (p['rusakPct'] as num? ?? 3).toDouble(),
        tglPanen: (p['tglPanen'] ?? '2026-11-27').toString(),
        kabupaten: (p['kabupaten'] ?? 'Banyumas').toString(),
        status: 'tersedia',
        catatan: p['catatan']?.toString(),
      ),
    );
  }

  void deleteStock(String stockId) {
    stocks.removeWhere(
        (s) => s.id == stockId && s.reservedKg == 0 && s.soldKg == 0);
  }

  Map<String, dynamic> evaluateStock(StockItem st, Map<String, dynamic> p) {
    final pr = pricesFor(st.commodityKode);
    final dec = SimpanJualEngine.evaluateHoldVsSell(
      qtyKg: st.qtyKg,
      kadarAirAktual: st.kadarAir,
      kadarAirAmbang: st.commodityParams.kadarAirMaksPct,
      biayaPengeringanPerKg: (p['biayaPengeringanPerKg'] as num?)?.toDouble() ??
          st.commodityParams.biayaPengeringanPerKg,
      p0Dry: pr.latestPrice.toDouble(),
      predictions: pr.forecast.predictions,
      tarifSewaPerKgHari: (p['tarifSewaPerKgHari'] as num?)?.toDouble() ?? 2.5,
      biayaAngkutPerKg: (p['biayaAngkutPerKg'] as num?)?.toDouble() ?? 20,
      biayaTetap: (p['biayaTetap'] as num?)?.toDouble() ?? 100000,
      susutPerBulan: (p['susutPerBulan'] as num?)?.toDouble() ??
          st.commodityParams.susutPerBulan,
      rasioPinjaman: (p['rasioPinjaman'] as num?)?.toDouble() ?? 0.70,
      bungaTahunan: (p['bungaTahunan'] as num?)?.toDouble() ?? 0.06,
    );
    PanjarResult? pj;
    final mode = (p['panjarMode'] ?? 'per_kg').toString();
    if (mode == 'borongan' && (p['totalBoronganRp'] as num? ?? 0) > 0) {
      pj = SimpanJualEngine.evaluatePanjar(
        mode: 'borongan',
        totalBoronganRp: (p['totalBoronganRp'] as num).toDouble(),
        qtyKg: st.qtyKg,
        p0Actual: pr.latestPrice.toDouble(),
        pendapatanTahanRp: dec.best.pendapatanTahan.toDouble(),
        pinjamanSrgRp: dec.pinjamanAwal.toDouble(),
      );
    } else if ((p['hargaPanjarPerKg'] as num? ?? 0) > 0) {
      pj = SimpanJualEngine.evaluatePanjar(
        mode: 'per_kg',
        hargaPanjarPerKg: (p['hargaPanjarPerKg'] as num).toDouble(),
        qtyKg: st.qtyKg,
        p0Actual: pr.latestPrice.toDouble(),
        pendapatanTahanRp: dec.best.pendapatanTahan.toDouble(),
        pinjamanSrgRp: dec.pinjamanAwal.toDouble(),
      );
    }
    return {
      'latestPrice': pr.latestPrice,
      'forecast': pr.forecast,
      'decision': dec,
      'panjar': pj,
      'readiness': SimpanJualEngine.evaluateReadiness(
        kadarAir: st.kadarAir,
        kotoranPct: st.kotoranPct,
        rusakPct: st.rusakPct,
        params: st.commodityParams,
      ),
    };
  }

  List<WarehouseItem> listWarehouses({
    required String commodity,
    required String kabupaten,
    required double qtyKg,
    bool onlySrg = false,
    bool mine = false,
    String? ownerId,
  }) {
    final comm = commodities.firstWhere((c) => c.kode == commodity,
        orElse: () => commodities.first);
    final scored = rawWarehouses
        .where((w) => (!onlySrg || w.isSrg) && (!mine || w.ownerId == ownerId))
        .map((w) {
      final sc = SimpanJualEngine.scoreWarehouse(
        komoditasDiterima: w.komoditasDiterima,
        tersediaKg: w.tersediaKg,
        tarifPerKgHari: w.tarifPerKgHari,
        isSrg: w.isSrg,
        checklist: w.checklist,
        whLat: w.lat,
        whLng: w.lng,
        commodityCode: comm.kode,
        params: comm.params,
        qtyDibutuhkan: qtyKg,
        farmerKab: kabupaten,
      );
      return WarehouseItem(
        id: w.id,
        ownerId: w.ownerId,
        nama: w.nama,
        kabupaten: w.kabupaten,
        lat: w.lat,
        lng: w.lng,
        kapasitasKg: w.kapasitasKg,
        tersediaKg: w.tersediaKg,
        tarifPerKgHari: w.tarifPerKgHari,
        minVolumeKg: w.minVolumeKg,
        minHari: w.minHari,
        isSrg: w.isSrg,
        komoditasDiterima: w.komoditasDiterima,
        checklist: w.checklist,
        kontakWa: w.kontakWa,
        isDemo: w.isDemo,
        score: sc,
        estimasiSewa30Hr: (qtyKg * w.tarifPerKgHari * 30).round(),
      );
    }).toList();
    scored.sort((a, b) {
      if (a.score.isEligible != b.score.isEligible) {
        return a.score.isEligible ? -1 : 1;
      }
      return b.score.totalScore.compareTo(a.score.totalScore);
    });
    return scored;
  }

  void createWarehouse(UserProfile user, Map<String, dynamic> p) {
    final kab = (p['kabupaten'] ?? user.kabupaten).toString();
    final coords = SimpanJualEngine.resolveCoords(kab);
    final cap = (p['kapasitasKg'] as num? ?? 50000).toDouble();
    final avail = (p['tersediaKg'] as num? ?? cap).toDouble();
    final tarif = (p['tarifPerKgHari'] as num? ?? 2.5).toDouble();
    final checks = (p['checklist'] as Map?)?.cast<String, bool>() ??
        const {
          'atap_tidak_bocor': true,
          'ventilasi': true,
          'lantai_palet_kering': true,
          'kontrol_hama': true,
          'alat_ukur_ka': false,
          'keamanan_suhu': false,
        };
    final coms =
        (p['komoditasDiterima'] as List?)?.map((e) => e.toString()).toList() ??
            commodities.map((c) => c.kode).toList();
    rawWarehouses.insert(
      0,
      WarehouseItem(
        id: 'wh-${DateTime.now().millisecondsSinceEpoch}',
        ownerId: user.id,
        nama: (p['nama'] ?? 'Gudang Mitra Baru').toString(),
        kabupaten: kab,
        lat: coords[0],
        lng: coords[1],
        kapasitasKg: cap,
        tersediaKg: avail,
        tarifPerKgHari: tarif,
        minVolumeKg: (p['minVolumeKg'] as num? ?? 2000).toDouble(),
        minHari: (p['minHari'] as num? ?? 14).toInt(),
        isSrg: p['isSrg'] == true,
        komoditasDiterima: coms,
        checklist: checks,
        kontakWa: p['kontakWa']?.toString() ?? user.noWa,
        isDemo: false,
        score: const WarehouseScoreModel(
          isEligible: true,
          totalScore: 88,
          distanceKm: 5,
          fasilitasWajib: 30,
          kondisiDanSrg: 25,
          jarak: 15,
          tarif: 12,
          kapasitas: 10,
        ),
        estimasiSewa30Hr: (5000 * tarif * 30).round(),
      ),
    );
  }

  void updateWarehouse(String id, Map<String, dynamic> p) {
    final idx = rawWarehouses.indexWhere((w) => w.id == id);
    if (idx < 0) return;
    final old = rawWarehouses[idx];
    rawWarehouses[idx] = WarehouseItem(
      id: old.id,
      ownerId: old.ownerId,
      nama: old.nama,
      kabupaten: old.kabupaten,
      lat: old.lat,
      lng: old.lng,
      kapasitasKg: (p['kapasitasKg'] as num?)?.toDouble() ?? old.kapasitasKg,
      tersediaKg: (p['tersediaKg'] as num?)?.toDouble() ?? old.tersediaKg,
      tarifPerKgHari:
          (p['tarifPerKgHari'] as num?)?.toDouble() ?? old.tarifPerKgHari,
      minVolumeKg: old.minVolumeKg,
      minHari: old.minHari,
      isSrg: old.isSrg,
      komoditasDiterima: old.komoditasDiterima,
      checklist:
          (p['checklist'] as Map?)?.cast<String, bool>() ?? old.checklist,
      kontakWa: old.kontakWa,
      isDemo: old.isDemo,
      score: old.score,
      estimasiSewa30Hr: old.estimasiSewa30Hr,
    );
  }

  List<GroupItem> groupsFor(String userId) => groups
      .map((g) => GroupItem(
            id: g.id,
            nama: g.nama,
            kabupaten: g.kabupaten,
            ketuaId: g.ketuaId,
            ketuaNama: g.ketuaNama,
            kodeGabung: g.kodeGabung,
            isKetua: g.ketuaId == userId,
            memberCount: g.memberCount,
          ))
      .toList();

  void joinGroup(String userId, String kode) {
    final idx = groups
        .indexWhere((g) => g.kodeGabung.toUpperCase() == kode.toUpperCase());
    if (idx < 0) throw Exception('Kode gabung tidak ditemukan');
    final g = groups[idx];
    groups[idx] = GroupItem(
      id: g.id,
      nama: g.nama,
      kabupaten: g.kabupaten,
      ketuaId: g.ketuaId,
      ketuaNama: g.ketuaNama,
      kodeGabung: g.kodeGabung,
      isKetua: g.isKetua,
      memberCount: g.memberCount + 1,
    );
    _memberCount++;
  }

  void createGroup(String userId, String userNama, String nama, String kab) {
    groups.insert(
      0,
      GroupItem(
        id: 'grp-${DateTime.now().millisecondsSinceEpoch}',
        nama: nama,
        kabupaten: kab,
        ketuaId: userId,
        ketuaNama: userNama,
        kodeGabung: 'PKT${math.Random().nextInt(9000) + 1000}',
        isKetua: true,
        memberCount: 1,
      ),
    );
  }

  List<LotItem> lotsFor(String userId) => lots
      .map((l) => LotItem(
            id: l.id,
            groupId: l.groupId,
            groupNama: l.groupNama,
            kodeGabung: l.kodeGabung,
            isKetua: userId == 'u-poktan',
            commodityId: l.commodityId,
            commodityKode: l.commodityKode,
            commodityNama: l.commodityNama,
            targetKg: l.targetKg,
            terkumpulKg: l.terkumpulKg,
            progressPct: l.progressPct,
            status: l.status,
            warehouseNama: l.warehouseNama,
            contributions: l.contributions,
          ))
      .toList();

  void createLot(String groupId, String commodityKode, double targetKg) {
    final g =
        groups.firstWhere((e) => e.id == groupId, orElse: () => groups.first);
    final c = commodities.firstWhere((e) => e.kode == commodityKode,
        orElse: () => commodities.first);
    lots.insert(
      0,
      LotItem(
        id: 'lot-${DateTime.now().millisecondsSinceEpoch}',
        groupId: g.id,
        groupNama: g.nama,
        kodeGabung: g.kodeGabung,
        isKetua: true,
        commodityId: c.id,
        commodityKode: c.kode,
        commodityNama: c.nama,
        targetKg: targetKg,
        terkumpulKg: 0,
        progressPct: 0,
        status: 'mengumpulkan',
        contributions: const [],
      ),
    );
  }

  void contributeLot(String userId, String userNama, String lotId,
      String stockId, double qtyKg) {
    final idx = lots.indexWhere((l) => l.id == lotId);
    if (idx < 0) throw Exception('Lot tidak ditemukan');
    final old = lots[idx];
    if (old.status != 'mengumpulkan' && old.status != 'siap_ajukan') {
      throw Exception('Lot sudah dalam proses pengajuan/selesai');
    }
    final stIdx =
        stocks.indexWhere((s) => s.id == stockId && s.ownerId == userId);
    if (stIdx < 0) throw Exception('Stok tidak ditemukan');
    final st = stocks[stIdx];
    if (st.commodityKode != old.commodityKode) {
      throw Exception(
          'Komoditas stok harus sama dengan komoditas Lot Kolektif');
    }
    if (qtyKg <= 0 || st.freeKg < qtyKg) {
      throw Exception('Stok bebas tidak mencukupi');
    }

    _updateStockAlloc(stockId, reservedDelta: qtyKg);
    _lotAllocations
        .putIfAbsent(lotId, () => [])
        .add((stockId: stockId, qtyKg: qtyKg));

    final nextKg = old.terkumpulKg + qtyKg;
    final rawContribs = [
      ...old.contributions,
      LotContributionItem(
        id: 'lc-${DateTime.now().millisecondsSinceEpoch}',
        userNama: userNama,
        qtyKg: qtyKg,
        sharePct: 0,
      ),
    ];
    final recalc = rawContribs
        .map((c) => LotContributionItem(
              id: c.id,
              userNama: c.userNama,
              qtyKg: c.qtyKg,
              sharePct: nextKg > 0
                  ? ((c.qtyKg / nextKg) * 1000).roundToDouble() / 10
                  : 0,
            ))
        .toList();

    lots[idx] = LotItem(
      id: old.id,
      groupId: old.groupId,
      groupNama: old.groupNama,
      kodeGabung: old.kodeGabung,
      isKetua: old.isKetua,
      commodityId: old.commodityId,
      commodityKode: old.commodityKode,
      commodityNama: old.commodityNama,
      targetKg: old.targetKg,
      terkumpulKg: nextKg,
      progressPct: ((nextKg / old.targetKg) * 100).clamp(0, 100),
      status: nextKg >= old.targetKg ? 'siap_ajukan' : 'mengumpulkan',
      warehouseNama: old.warehouseNama,
      contributions: recalc,
    );
  }

  void submitRental(UserProfile user, Map<String, dynamic> p) {
    final wh = rawWarehouses.firstWhere((w) => w.id == p['warehouseId']);
    final qty = (p['qtyKg'] as num).toDouble();
    final hari = (p['hari'] as num).toInt();
    final stockId = p['stockId']?.toString();
    final lotId = p['lotId']?.toString();
    if ((stockId == null) == (lotId == null)) {
      throw Exception(
          'Pilih tepat satu sumber: stok mandiri atau lot kolektif');
    }
    if (qty <= 0 || hari <= 0) {
      throw Exception('Jumlah dan lama simpan harus lebih besar dari nol');
    }
    String commKode;
    if (stockId != null) {
      final st = stocks.firstWhere((s) => s.id == stockId);
      if (st.freeKg < qty) {
        throw Exception(
            'Stok bebas tidak mencukupi (tersisa ${st.freeKg.toStringAsFixed(0)} kg)');
      }
      commKode = st.commodityKode;
    } else {
      final lt = lots.firstWhere((l) => l.id == lotId);
      if (lt.status != 'siap_ajukan' && lt.status != 'mengumpulkan') {
        throw Exception('Status lot belum/tidak siap diajukan');
      }
      if (lt.terkumpulKg <= 0 || qty > lt.terkumpulKg) {
        throw Exception('Jumlah sewa melebihi volume lot terkumpul');
      }
      commKode = lt.commodityKode;
    }
    if (!wh.komoditasDiterima.contains(commKode)) {
      throw Exception('Gudang ini tidak menerima komoditas $commKode');
    }
    if (wh.tersediaKg < qty) {
      throw Exception('Kapasitas gudang tidak cukup');
    }
    if (qty < wh.minVolumeKg || hari < wh.minHari) {
      throw Exception('Volume atau durasi di bawah batas minimum gudang');
    }
    if (stockId != null) {
      _updateStockAlloc(stockId, reservedDelta: qty);
    } else if (lotId != null) {
      _setLotStatus(lotId, 'diajukan_sewa');
    }

    rentals.insert(
      0,
      RentalItem(
        id: 'rr-${DateTime.now().millisecondsSinceEpoch}',
        requesterId: user.id,
        requesterNama: user.nama,
        stockId: stockId,
        lotId: lotId,
        warehouseId: wh.id,
        warehouseNama: wh.nama,
        kabupaten: wh.kabupaten,
        kontakWa: wh.kontakWa,
        qtyKg: qty,
        hari: hari,
        estimasiBiaya: (qty * wh.tarifPerKgHari * hari).round(),
        status: 'diajukan',
      ),
    );
  }

  void respondRental(String id, String action) {
    final idx = rentals.indexWhere((r) => r.id == id);
    if (idx < 0) return;
    final r = rentals[idx];
    final nextStatus = action == 'terima'
        ? 'diterima'
        : action == 'tolak'
            ? 'ditolak'
            : action == 'selesai'
                ? 'selesai'
                : 'dibatalkan';
    rentals[idx] = RentalItem(
      id: r.id,
      requesterId: r.requesterId,
      requesterNama: r.requesterNama,
      stockId: r.stockId,
      lotId: r.lotId,
      warehouseId: r.warehouseId,
      warehouseNama: r.warehouseNama,
      kabupaten: r.kabupaten,
      kontakWa: r.kontakWa,
      qtyKg: r.qtyKg,
      hari: r.hari,
      estimasiBiaya: r.estimasiBiaya,
      status: nextStatus,
    );

    final whIdx = rawWarehouses.indexWhere((w) => w.id == r.warehouseId);
    if (action == 'terima') {
      if (whIdx >= 0) {
        final wh = rawWarehouses[whIdx];
        updateWarehouse(
            wh.id, {'tersediaKg': math.max(0.0, wh.tersediaKg - r.qtyKg)});
      }
      if (r.lotId != null) _setLotStatus(r.lotId!, 'disimpan');
    } else if (action == 'tolak' || action == 'batal') {
      if (action == 'batal' && r.status == 'diterima' && whIdx >= 0) {
        final wh = rawWarehouses[whIdx];
        updateWarehouse(wh.id,
            {'tersediaKg': math.min(wh.kapasitasKg, wh.tersediaKg + r.qtyKg)});
      }
      if (r.stockId != null) {
        _updateStockAlloc(r.stockId!, reservedDelta: -r.qtyKg);
      }
      if (r.lotId != null) _revertLotStatus(r.lotId!);
    } else if (action == 'selesai' && r.status == 'diterima') {
      if (whIdx >= 0) {
        final wh = rawWarehouses[whIdx];
        updateWarehouse(wh.id,
            {'tersediaKg': math.min(wh.kapasitasKg, wh.tersediaKg + r.qtyKg)});
      }
      String? commKode;
      if (r.stockId != null) {
        final st = stocks.where((s) => s.id == r.stockId).firstOrNull;
        commKode = st?.commodityKode;
        _updateStockAlloc(r.stockId!, reservedDelta: -r.qtyKg);
      } else if (r.lotId != null) {
        final lIdx = lots.indexWhere((l) => l.id == r.lotId);
        if (lIdx >= 0) {
          commKode = lots[lIdx].commodityKode;
          final activeSale = sales.any((s) =>
              s.lotId == r.lotId &&
              (s.status == 'diajukan' || s.status == 'diterima'));
          if (lots[lIdx].status != 'selesai' && !activeSale) {
            for (final alloc in _lotAllocations[r.lotId!] ?? const []) {
              _updateStockAlloc(alloc.stockId, reservedDelta: -alloc.qtyKg);
            }
            _setLotStatus(r.lotId!, 'selesai');
          }
        }
      }
      final comm = commodities.where((c) => c.kode == commKode).firstOrNull;
      final susutDiff = comm == null
          ? 0.02
          : math.max(
              0.0, comm.params.susutRumahPerBulan - comm.params.susutPerBulan);
      impactSusutKg += (r.qtyKg * susutDiff * (r.hari / 30.0)).roundToDouble();
    }
  }

  List<DemandItem> listDemands(
      {String? commodity, bool mine = false, String? buyerId}) {
    return demands.where((d) {
      if (commodity != null &&
          commodity.isNotEmpty &&
          d.commodityKode != commodity) {
        return false;
      }
      if (mine && buyerId != null && d.buyerId != buyerId) return false;
      return true;
    }).toList();
  }

  void createDemand(UserProfile user, Map<String, dynamic> p) {
    final kode = (p['commodityKode'] ?? 'jagung').toString();
    final comm = commodities.firstWhere((c) => c.kode == kode,
        orElse: () => commodities.first);
    final qty = (p['qtyKg'] as num).toDouble();
    demands.insert(
      0,
      DemandItem(
        id: 'dem-${DateTime.now().millisecondsSinceEpoch}',
        buyerId: user.id,
        buyerNama: user.nama,
        buyerOrg: user.namaOrg,
        commodityId: comm.id,
        commodityKode: comm.kode,
        commodityNama: comm.nama,
        qtyKg: qty,
        terpenuhiKg: 0,
        sisaKuotaKg: qty,
        progressPct: 0,
        hargaAcuan: (p['hargaAcuan'] as num).round(),
        dibutuhkanPada: (p['dibutuhkanPada'] ?? '2027-01-30').toString(),
        kabupaten: (p['kabupaten'] ?? user.kabupaten).toString(),
        catatanMutu: p['catatan']?.toString(),
        status: 'aktif',
        isDemo: false,
      ),
    );
  }

  void submitSale(UserProfile user, Map<String, dynamic> p) {
    final dIdx = demands.indexWhere((e) => e.id == p['demandId']);
    if (dIdx < 0) throw Exception('Kebutuhan pembeli tidak ditemukan');
    final d = demands[dIdx];
    final qty = (p['qtyKg'] as num).toDouble();
    final tawar = (p['hargaTawar'] as num).round();
    final stockId = p['stockId']?.toString();
    final lotId = p['lotId']?.toString();
    if ((stockId == null) == (lotId == null)) {
      throw Exception(
          'Pilih tepat satu sumber: stok mandiri atau lot kolektif');
    }
    if (qty <= 0 || tawar <= 0) {
      throw Exception('Volume dan harga tawar harus positif');
    }
    if (qty > d.sisaKuotaKg) {
      throw Exception(
          'Sisa kuota pembeli tinggal ${d.sisaKuotaKg.toStringAsFixed(0)} kg');
    }
    if (stockId != null) {
      final st = stocks.firstWhere((s) => s.id == stockId);
      if (st.commodityKode != d.commodityKode || st.freeKg < qty) {
        throw Exception(
            'Stok bebas tidak mencukupi atau komoditas tidak sesuai');
      }
      _updateStockAlloc(stockId, reservedDelta: qty);
    } else if (lotId != null) {
      final lt = lots.firstWhere((l) => l.id == lotId);
      if (lt.commodityKode != d.commodityKode) {
        throw Exception('Komoditas lot harus sesuai dengan kebutuhan pembeli');
      }
      if (lt.status != 'siap_ajukan' &&
          lt.status != 'mengumpulkan' &&
          lt.status != 'disimpan') {
        throw Exception('Status lot belum/tidak siap dijual');
      }
      if (lt.terkumpulKg <= 0 || qty > lt.terkumpulKg) {
        throw Exception('Jumlah jual melebihi volume lot terkumpul');
      }
      _setLotStatus(lotId, 'diajukan_jual');
    }

    sales.insert(
      0,
      SaleItem(
        id: 'so-${DateTime.now().millisecondsSinceEpoch}',
        sellerId: user.id,
        sellerNama: user.nama,
        stockId: stockId,
        lotId: lotId,
        demandId: d.id,
        buyerNama: d.buyerNama,
        buyerNoWa: '6281234567804',
        commodityKode: d.commodityKode,
        commodityNama: d.commodityNama,
        hargaAcuan: d.hargaAcuan,
        qtyKg: qty,
        hargaTawar: tawar,
        totalNilaiRp: (qty * tawar).round(),
        status: 'diajukan',
      ),
    );
  }

  void _updateDemandFulfillment(String demandId, double deltaKg) {
    final idx = demands.indexWhere((d) => d.id == demandId);
    if (idx < 0) return;
    final old = demands[idx];
    final nextFul = (old.terpenuhiKg + deltaKg).clamp(0.0, old.qtyKg);
    final sisa = math.max(0.0, old.qtyKg - nextFul);
    demands[idx] = DemandItem(
      id: old.id,
      buyerId: old.buyerId,
      buyerNama: old.buyerNama,
      buyerOrg: old.buyerOrg,
      commodityId: old.commodityId,
      commodityKode: old.commodityKode,
      commodityNama: old.commodityNama,
      qtyKg: old.qtyKg,
      terpenuhiKg: nextFul,
      sisaKuotaKg: sisa,
      progressPct: old.qtyKg > 0
          ? ((nextFul / old.qtyKg) * 1000).roundToDouble() / 10
          : 0,
      hargaAcuan: old.hargaAcuan,
      dibutuhkanPada: old.dibutuhkanPada,
      kabupaten: old.kabupaten,
      kadarAirMaksPct: old.kadarAirMaksPct,
      catatanMutu: old.catatanMutu,
      status: nextFul >= old.qtyKg ? 'terpenuhi' : 'aktif',
      isDemo: old.isDemo,
    );
  }

  void respondSale(String id, String action) {
    final idx = sales.indexWhere((s) => s.id == id);
    if (idx < 0) return;
    final s = sales[idx];
    final nextStatus = action == 'terima'
        ? 'diterima'
        : action == 'tolak'
            ? 'ditolak'
            : action == 'selesai'
                ? 'selesai'
                : 'dibatalkan';
    sales[idx] = SaleItem(
      id: s.id,
      sellerId: s.sellerId,
      sellerNama: s.sellerNama,
      stockId: s.stockId,
      lotId: s.lotId,
      demandId: s.demandId,
      buyerNama: s.buyerNama,
      buyerNoWa: s.buyerNoWa,
      commodityKode: s.commodityKode,
      commodityNama: s.commodityNama,
      hargaAcuan: s.hargaAcuan,
      qtyKg: s.qtyKg,
      hargaTawar: s.hargaTawar,
      totalNilaiRp: s.totalNilaiRp,
      status: nextStatus,
    );

    if (action == 'terima') {
      _updateDemandFulfillment(s.demandId, s.qtyKg);
    } else if (action == 'tolak' || action == 'batal') {
      if (action == 'batal' && s.status == 'diterima') {
        _updateDemandFulfillment(s.demandId, -s.qtyKg);
      }
      if (s.stockId != null) {
        _updateStockAlloc(s.stockId!, reservedDelta: -s.qtyKg);
      }
      if (s.lotId != null) _revertLotStatus(s.lotId!);
    } else if (action == 'selesai' && s.status == 'diterima') {
      if (s.stockId != null) {
        _updateStockAlloc(s.stockId!,
            reservedDelta: -s.qtyKg, soldDelta: s.qtyKg);
      } else if (s.lotId != null) {
        final lIdx = lots.indexWhere((l) => l.id == s.lotId);
        if (lIdx >= 0 && lots[lIdx].status != 'selesai') {
          final lt = lots[lIdx];
          final allocs = _lotAllocations[s.lotId!] ?? const [];
          if (s.qtyKg >= lt.terkumpulKg - 1e-6 || lt.terkumpulKg <= 0) {
            for (final alloc in allocs) {
              _updateStockAlloc(alloc.stockId,
                  reservedDelta: -alloc.qtyKg, soldDelta: alloc.qtyKg);
            }
            _setLotStatus(s.lotId!, 'selesai');
          } else {
            final ratio = s.qtyKg / lt.terkumpulKg;
            var remTarget = s.qtyKg;
            final updatedAllocs = <({String stockId, double qtyKg})>[];
            for (var i = 0; i < allocs.length; i++) {
              final alloc = allocs[i];
              final share = i == allocs.length - 1
                  ? math.min(alloc.qtyKg, remTarget)
                  : ((alloc.qtyKg * ratio * 100).roundToDouble() / 100)
                      .clamp(0.0, alloc.qtyKg);
              remTarget = math.max(
                  0.0, ((remTarget - share) * 100).roundToDouble() / 100);
              _updateStockAlloc(alloc.stockId,
                  reservedDelta: -share, soldDelta: share);
              final left = ((alloc.qtyKg - share) * 100).roundToDouble() / 100;
              if (left > 0.01) {
                updatedAllocs.add((stockId: alloc.stockId, qtyKg: left));
              }
            }
            _lotAllocations[s.lotId!] = updatedAllocs;
            final nextTerkumpul = math.max(
                0.0, ((lt.terkumpulKg - s.qtyKg) * 100).roundToDouble() / 100);
            final nextContribs = lt.contributions
                .map((c) {
                  final left =
                      ((c.qtyKg * (1 - ratio)) * 100).roundToDouble() / 100;
                  return left <= 0.01
                      ? null
                      : LotContributionItem(
                          id: c.id,
                          userNama: c.userNama,
                          qtyKg: left,
                          sharePct: nextTerkumpul > 0
                              ? ((left / nextTerkumpul) * 1000)
                                      .roundToDouble() /
                                  10
                              : 0,
                        );
                })
                .whereType<LotContributionItem>()
                .toList();
            lots[lIdx] = LotItem(
              id: lt.id,
              groupId: lt.groupId,
              groupNama: lt.groupNama,
              kodeGabung: lt.kodeGabung,
              isKetua: lt.isKetua,
              commodityId: lt.commodityId,
              commodityKode: lt.commodityKode,
              commodityNama: lt.commodityNama,
              targetKg: lt.targetKg,
              terkumpulKg: nextTerkumpul,
              progressPct: lt.targetKg > 0
                  ? ((nextTerkumpul / lt.targetKg) * 100).clamp(0.0, 100.0)
                  : 0,
              status: lt.status,
              warehouseNama: lt.warehouseNama,
              contributions: nextContribs,
            );
            _revertLotStatus(s.lotId!);
          }
        }
      }
      impactTerserapKg += s.qtyKg;
      impactTambahanRp += (s.qtyKg * s.hargaTawar * 0.12).roundToDouble();
    }
  }

  void addCommodity(Map<String, dynamic> p) {
    final kode = (p['kode'] ?? 'kedelai').toString().toLowerCase();
    final nama = (p['nama'] ?? 'Kedelai Lokal').toString();
    final base = (p['hargaAwalKg'] as num? ?? 9200).toDouble();
    final params = CommodityParams.fromJson(
      (p['params'] as Map?)?.cast<String, dynamic>() ?? const {},
    );
    commodities.add(CommodityModel(
      id: 'c-$kode',
      kode: kode,
      nama: nama,
      satuan: 'kg',
      params: params,
    ));
    priceSeries[kode] =
        SimpanJualEngine.generateSeasonalSeries(base, base * 0.08, 64);
  }

  void updateCommodity(String id, Map<String, dynamic> p) {
    final idx = commodities.indexWhere((c) => c.id == id || c.kode == id);
    if (idx < 0) return;
    final old = commodities[idx];
    final nextParams = CommodityParams.fromJson(
      (p['params'] as Map?)?.cast<String, dynamic>() ?? old.params.toJson(),
    );
    commodities[idx] = CommodityModel(
      id: old.id,
      kode: old.kode,
      nama: (p['nama'] ?? old.nama).toString(),
      satuan: old.satuan,
      params: nextParams,
    );
    for (var i = 0; i < stocks.length; i++) {
      if (stocks[i].commodityId == old.id ||
          stocks[i].commodityKode == old.kode) {
        final st = stocks[i];
        stocks[i] = StockItem(
          id: st.id,
          ownerId: st.ownerId,
          commodityId: st.commodityId,
          commodityKode: st.commodityKode,
          commodityNama: commodities[idx].nama,
          commodityParams: nextParams,
          qtyKg: st.qtyKg,
          reservedKg: st.reservedKg,
          soldKg: st.soldKg,
          freeKg: st.freeKg,
          kadarAir: st.kadarAir,
          kotoranPct: st.kotoranPct,
          rusakPct: st.rusakPct,
          tglPanen: st.tglPanen,
          kabupaten: st.kabupaten,
          status: st.status,
          catatan: st.catatan,
        );
      }
    }
  }
}
