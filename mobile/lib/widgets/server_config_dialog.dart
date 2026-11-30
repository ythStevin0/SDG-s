import 'package:flutter/material.dart';
import '../core/app_state.dart';

Future<void> showServerConfigDialog(BuildContext context, AppState appState) async {
  final ctrl = TextEditingController(text: appState.api.baseUrl);
  var offline = appState.api.offlineFallbackMode;
  var saving = false;

  await showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: const Text('Koneksi Server Backend Go'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Aplikasi terhubung ke API Go Modular Monolith dan PostgreSQL Podman. Untuk HP fisik via kabel USB, jalankan "adb reverse tcp:8080 tcp:8080" di PC lalu pilih 127.0.0.1, atau pakai IP Wi-Fi PC.',
                style: TextStyle(fontSize: 13.5),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: ctrl,
                decoration: const InputDecoration(
                  labelText: 'Alamat URL API Backend',
                  hintText: 'Contoh: http://127.0.0.1:8080 atau http://10.0.2.2:8080',
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: () => setState(() => ctrl.text = 'http://127.0.0.1:8080'),
                    child: const Text('HP Fisik USB (127.0.0.1)'),
                  ),
                  OutlinedButton(
                    onPressed: () => setState(() => ctrl.text = 'http://10.0.2.2:8080'),
                    child: const Text('Emulator Android (10.0.2.2)'),
                  ),
                  OutlinedButton(
                    onPressed: () => setState(() => ctrl.text = 'http://localhost:8080'),
                    child: const Text('Web / Desktop (localhost)'),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Mode Simulasi Mandiri (Tanpa Server)'),
                subtitle: const Text('Menjalankan mesin hitung Dart secara lokal di perangkat'),
                value: offline,
                onChanged: (v) => setState(() => offline = v),
              ),
            ],
          ),
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Tutup'),
          ),
          FilledButton(
            onPressed: saving
                ? null
                : () async {
                    final nav = Navigator.of(ctx);
                    final rootMessenger = ScaffoldMessenger.maybeOf(context);
                    setState(() => saving = true);
                    await appState.updateServerConfig(url: ctrl.text, forceOffline: offline);
                    if (!ctx.mounted) return;
                    nav.pop();
                    if (!offline && appState.api.offlineFallbackMode) {
                      rootMessenger?.showSnackBar(
                        SnackBar(
                          content: Text(
                            'Server ${ctrl.text.trim()} belum terjangkau. Pastikan backend Go hidup & jalankan "adb reverse tcp:8080 tcp:8080" untuk HP USB.',
                          ),
                        ),
                      );
                    } else if (!offline) {
                      rootMessenger?.showSnackBar(
                        SnackBar(content: Text('Tersambung ke server (${appState.api.baseUrl}).')),
                      );
                    }
                  },
            child: Text(saving ? 'Menyambungkan...' : 'Simpan Koneksi'),
          ),
        ],
      ),
    ),
  );
}
