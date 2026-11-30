# Panduan Deploy SiJul ke VPS NAT (`sijul.web.id`)

Arsitektur produksi (`compose.prod.yaml`):
- `postgres` (`postgres:17-alpine`): hanya di jaringan internal `sijul_net` (tidak terekspos ke internet).
- `api` (Go Modular Monolith `:8080`): hanya di jaringan internal `sijul_net`, menjalankan migrasi & seeder otomatis saat startup.
- `web` (Nginx + React Vite build): mendengarkan `WEB_PORT` (default `8088`), melayani SPA + reverse proxy `/api/` dan `/healthz` ke `api:8080` sehingga **same-origin** di `https://sijul.web.id`.

## 1. Jalankan di VPS NAT
```bash
git clone <repo-url> sijul && cd sijul
chmod +x deploy/deploy-vps-nat.sh
./deploy/deploy-vps-nat.sh
```
Skrip otomatis membuat `.env.prod` (dengan `POSTGRES_PASSWORD` & `JWT_SECRET` acak), membangun container, dan memverifikasi `http://127.0.0.1:8088/api/v1/health`.

## 2. Hubungkan Domain `sijul.web.id` pada VPS NAT
### Opsi A: Cloudflare Tunnel (Disarankan untuk VPS NAT tanpa port 80/443 publik)
1. Di dashboard Cloudflare Zero Trust -> **Networks -> Tunnels -> Create a tunnel**, pilih `Cloudflared` dan jalankan token di VPS.
2. Pada **Public Hostname**, tambahkan:
   - Domain: `sijul.web.id`
   - Service: `HTTP` -> `127.0.0.1:8088`
3. Cloudflare otomatis menyediakan HTTPS (`https://sijul.web.id`) tanpa perlu membuka port 80/443 di router NAT VPS.
4. (Opsional) Jika hanya diakses via Cloudflare Tunnel, ubah `WEB_BIND_IP=127.0.0.1` di `.env.prod` lalu jalankan ulang `docker compose --env-file .env.prod -f compose.prod.yaml up -d`.

### Opsi B: Port Forwarding NAT VPS
- Jika panel VPS NAT memberi jatah port eksternal (misal `20088 -> 8088`), arahkan DNS/proxy ke IP publik + port forward tersebut, atau pasang `WEB_PORT` di `.env.prod` sesuai port internal yang di-forward.

## 3. Build APK Mobile Terhubung ke `https://sijul.web.id`
```bash
cd mobile
flutter build apk --release --dart-define=API_BASE_URL=https://sijul.web.id
```
