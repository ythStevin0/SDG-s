import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/theme.dart';
import 'server_config_dialog.dart';

PreferredSizeWidget buildSimpanJualAppBar(
  BuildContext context, {
  required AppState appState,
  required String subtitle,
  required VoidCallback onRefresh,
}) {
  final p = SimpanJualPalette.of(context);
  final isCompact = MediaQuery.sizeOf(context).width < 460;
  final isOffline = appState.api.offlineFallbackMode;

  return AppBar(
    title: Row(
      children: [
        const SimpanJualBrand(lightOnDark: true, compact: true),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            subtitle,
            style: TextStyle(fontSize: 13.5, color: p.goldTextOnDark, fontWeight: FontWeight.w700),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    ),
    actions: [
      if (!isCompact) ...[
        IconButton(
          tooltip: appState.darkMode ? 'Mode Terang' : 'Mode Rimbun Gelap',
          onPressed: appState.toggleDarkMode,
          icon: Icon(appState.darkMode ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
        ),
        IconButton(
          tooltip: 'Perbesar huruf Mode Lapangan Aa+',
          onPressed: appState.toggleFieldMode,
          icon: const Icon(Icons.format_size_rounded),
        ),
        IconButton(
          tooltip: isOffline ? 'Server Offline (Ketuk untuk atur)' : 'Pengaturan Server Backend',
          onPressed: () => showServerConfigDialog(context, appState),
          icon: Icon(isOffline ? Icons.portable_wifi_off_outlined : Icons.dns_outlined),
        ),
      ] else
        PopupMenuButton<String>(
          tooltip: 'Tampilan & Server',
          icon: Icon(isOffline ? Icons.portable_wifi_off_outlined : Icons.tune_rounded),
          onSelected: (val) {
            if (val == 'theme') appState.toggleDarkMode();
            if (val == 'font') appState.toggleFieldMode();
            if (val == 'server') showServerConfigDialog(context, appState);
          },
          itemBuilder: (_) => [
            PopupMenuItem(
              value: 'theme',
              child: Text(appState.darkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Rimbun Gelap'),
            ),
            PopupMenuItem(
              value: 'font',
              child: Text(appState.fieldMode ? 'Ukuran Teks Normal' : 'Mode Teks Besar Lapangan Aa+'),
            ),
            PopupMenuItem(
              value: 'server',
              child: Text(isOffline ? 'Server Backend (Mode Offline)' : 'Server Backend (Live)'),
            ),
          ],
        ),
      IconButton(
        tooltip: 'Muat Ulang Data',
        onPressed: onRefresh,
        icon: const Icon(Icons.refresh_rounded),
      ),
      IconButton(
        tooltip: 'Keluar / Ganti Akun Peran',
        onPressed: appState.logout,
        icon: const Icon(Icons.logout_rounded),
      ),
    ],
  );
}
