String formatIntId(num value) {
  final intVal = value.round();
  final neg = intVal < 0;
  var s = intVal.abs().toString();
  final parts = <String>[];
  while (s.length > 3) {
    parts.insert(0, s.substring(s.length - 3));
    s = s.substring(0, s.length - 3);
  }
  parts.insert(0, s);
  return '${neg ? "-" : ""}${parts.join(".")}';
}

String formatRupiah(num value, {bool showPlus = false}) {
  final intVal = value.round();
  if (intVal < 0) {
    return '-Rp${formatIntId(intVal.abs())}';
  }
  final prefix = showPlus && intVal > 0 ? '+' : '';
  return '${prefix}Rp${formatIntId(intVal)}';
}

String formatRupiahCompact(num value) {
  final abs = value.abs();
  final sign = value < 0 ? '-' : '';
  if (abs >= 1000000) {
    final jt = (abs / 1000000).toStringAsFixed(2).replaceAll('.', ',');
    return '${sign}Rp$jt jt';
  }
  if (abs >= 1000) {
    final rb = (abs / 1000).toStringAsFixed(0);
    return '${sign}Rp$rb rb';
  }
  return formatRupiah(value);
}

String formatKg(num value) {
  if (value == value.roundToDouble()) {
    return '${formatIntId(value)} kg';
  }
  return '${value.toStringAsFixed(1).replaceAll('.', ',')} kg';
}

String formatSetaraKarung(num valueKg) {
  final safeKg = valueKg < 0 ? 0 : valueKg.round();
  final tonStr = (safeKg / 1000).toStringAsFixed(safeKg % 1000 == 0 ? 0 : 1).replaceAll('.', ',');
  final karung = (safeKg / 100).round().clamp(1, 999999);
  return '$tonStr ton (~${formatIntId(karung)} karung @100 kg)';
}

String formatTerbacaRupiah(num value) {
  final abs = value.abs().round();
  if (abs >= 1000000) {
    final jt = (abs / 1000000).toStringAsFixed(1).replaceAll('.', ',');
    return 'sekitar Rp$jt juta';
  }
  return formatRupiah(abs);
}

String formatStatusLabel(String status) {
  final s = status.toLowerCase();
  if (s == 'tersedia') return 'SIAP DIPAKAI';
  if (s == 'mengumpulkan') return 'SEDANG PATUNGAN';
  if (s == 'siap_ajukan') return 'SIAP MASUK GUDANG';
  if (s == 'diajukan' || s == 'diajukan_sewa' || s == 'diajukan_jual') return 'MENUNGGU PERSETUJUAN';
  if (s == 'diterima' || s == 'disimpan') return 'SUDAH DISETUJUI';
  if (s == 'perlu_perbaikan') return 'PERLU JEMUR DULU';
  if (s == 'belum_layak') return 'PERLU DIBERSIHKAN';
  return status.replaceAll('_', ' ').toUpperCase();
}
