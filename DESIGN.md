# DESIGN.md: Arah Visual & Standar Kemudahan Pakai SimpanJual (Tema Rimbun Panen & Lumbung)

Dokumen ini menetapkan identitas visual, sistem warna teruji kontras WCAG AA/AAA, tipografi ramah mata, motif arsitektural, serta standar kemudahan pakai (*low-digital-literacy UX*) lintas perangkat (`mobile/` Flutter & `web/` React.js) bagi petani desa, pengurus kelompok tani, pengelola gudang SRG, dan pembeli siaga daerah yang jarang menggunakan gawai atau aplikasi kompleks.

Membaca antarmuka ini sebagai: panggung keputusan pascapanen dan buku hitung koperasi ramah warga desa bagi petani padi/jagung, kelompok tani, pengelola gudang SRG, serta pembeli siaga daerah, dalam bahasa visual editorial botani hijau-emas Nusantara yang hangat dan gamblang, dial `ENERGY 3 / RHYTHM 3 / MOTION 1`.

Dial: `ENERGY 3 / RHYTHM 3 / MOTION 1`

## 1. Karakter Visual & Motif Identitas Utama
SimpanJual mengadaptasi tata panggung editorial botani hijau-emas ke dalam ruang hitung pascapanen Nusantara yang akrab bagi petani:

1. **Panggung Daun & Lengkungan Sudut Kiri Atas (*Asymmetric Top-Left Arch*)**: Bidang pameran hasil panen memakai panel hijau pucuk pucat (`#CEDFB5`), permukaan jerami hangat (`#F5E6C4`), dan kartu hasil bumi berwarna emas panen (`#E5AF42`) dengan lengkungan khas hanya pada sudut kiri atas (`border-top-left-radius: 88px` pada hero desktop, `52px` pada hero ponsel, `36px` pada kartu panen bawah, dan `24px` pada kartu keputusan), sementara kolom isian tetap bersudut tegas `10px` agar langsung dikenali sebagai kotak ketik.
2. **Navigasi Pita Atas Berpenanda Emas + Label Teks Terbuka**: Header panggung memakai penanda garis emas horizontal di tepi atas menu aktif, kapsul aksi berwarna emas (`#E5AF42`) berlabel jelas, serta tombol alat bantu baca (**Suara**, **Huruf Besar Aa+**, dan **Menu**) yang selalu menyertakan kata tertulis, bukan sekadar ikon bisu yang membingungkan pengguna awam.
3. **Tombol Kapsul Belah Lingkaran Panah Emas (*Split Gold-Circle CTA*)**: Aksi penggerak utama ditampilkan sebagai kapsul berbingkai emas (`1.5px solid #E5AF42`) berisi kalimat kerja jelas di sisi kiri dan lingkaran emas penuh (`#E5AF42`) berisi panah hijau gelap (`#193226`) hanya pada satu CTA fokus utama per bidang.
4. **Logo & Ikon Aplikasi "Atap Lumbung & Jarum Timbangan"**: Simbol siluet atap gudang yang menyatu dengan jarum timbangan koperasi dan bulir panen emas sebagai titik tumpu keseimbangan, disandingkan dengan susunan teks dua baris `Simpan` / `Jual`.

## 2. Prinsip UX Ramah Pengguna Jarang Pakai Gadget (6 Kerangka Evaluasi)
Seluruh layar dirancang khusus untuk pengguna pedesaan (usia 40 sampai 65 tahun, terbiasa dengan percakapan lisan/WhatsApp, sering membaca di teras terang matahari, dan enggan mengetik banyak angka):

1. **Cognitive Walkthrough (Minim Ketik & Sekali Ketuk)**:
   - Pilihan komoditas berbentuk **kartu besar bergambar ikon hasil bumi** (bukan disembunyikan di dalam daftar tarik kecil).
   - Berat panen dilengkapi **tombol cepat sekali ketuk** (`1 Ton`, `3 Ton`, `5 Ton`, `10 Ton`), tombol kurang/tambah (`-500 kg` / `+500 kg`), serta terjemahan satuan sehari-hari secara langsung (`setara ~50 karung @100 kg`).
   - Kadar air dilengkapi **3 pilihan kondisi fisik nyata** yang dikenali petani tanpa alat ukur digital: *Baru Panen Basah (~22%)*, *Setengah Jemur (~18%)*, dan *Kering Siap Gudang (14%)*.
   - Pesan WhatsApp tengkulak dan kode kelompok tani (`TANIJAYA`) memiliki **tombol isi contoh 1 klik** agar pengguna tidak bingung harus mengetik apa.
2. **Heuristic Evaluation (Bahasa Manusia, Bukan Bahasa Sistem)**:
   - Dilarang menampilkan kode spesifikasi teknis seperti `(F3)`, `(F6)`, `(F8)`, `(F14)`, `(F15)`, `JSONB`, `MAPE`, atau `secara atomik` pada judul dan kalimat utama petani.
   - Setiap istilah teknis diterjemahkan ke bahasa pasar desa: *Titik Impas* dijelaskan sebagai *"Harga jual minimal nanti agar tidak rugi ongkos simpan"*; *Plafon S-SRG 70%* dijelaskan sebagai *"Uang tunai yang tetap bisa dibawa pulang hari ini sambil barang disimpan di gudang"*.
   - Tersedia tombol **Kembalikan Angka Awal** agar pengguna tidak takut salah pencet saat mencoba simulasi.
3. **Visual Hierarchy & Kartu Keputusan Dua Sisi (Buku Kas Desa)**:
   - Hasil simulasi tidak langsung menumpuk belasan baris tabel akuntansi, melainkan dibuka oleh **1 Papan Kesimpulan Besar** (*Disarankan Tahan Simpan* atau *Lebih Aman Jual Sekarang*) lengkap dengan tombol besar **Dengarkan Suara**, diikuti **2 Kotak Banding Berdampingan** (*Uang Jika Terima Panjar / Jual Hari Ini* lawan *Uang Jika Simpan di Gudang SRG*), baru rincian ongkos dan grafik di bawahnya.
4. **Progressive Disclosure (Pengungkapan Bertahap Bebas Sesak)**:
   - Formulir pencatatan stok dan parameter lanjutan hanya menampilkan **3 sampai 4 isian inti** di permukaan utama; rincian opsional (kadar kotoran, butir rusak, catatan blok sawah, asumsi rincian ongkos) disimpan rapi dalam laci lipat berlabel jelas.
5. **Accessibility Audit (Kontras Tinggi Sinar Matahari & Jempol Lebar)**:
   - Ukuran huruf dasar dinaikkan (`15px` sampai `16px`, dan membesar proporsional pada mode `Huruf Besar Aa+` hingga `118%`), tinggi minimal tombol dan kotak isian `48px` sampai `54px` dengan jarak aman antar kontrol minimal `10px`.
6. **UI Inventory & Consistency Lock**:
   - Tiga tingkat tombol konsisten di Web dan Mobile: (a) `SplitGoldCtaButton` khusus 1 keputusan utama per panggung, (b) tombol penuh solid (`FilledButton` / `.sj-btn-primary`) untuk aksi simpan/kirim utama, dan (c) tombol garis tegas (`OutlinedButton` / `.sj-btn-outline`) untuk aksi bantu seperti suara, peta, dan reset.

## 3. Palet Warna Terbatas & Rasio Kontras Terukur (R-25, R-29)
Seluruh pasangan warna diuji menggunakan `.agents/skills/antislop-human/contrast-check.py` (minimal `4.5:1` teks normal, `3.0:1` teks besar dan batas komponen non-teks):

| Peran | Hex | Pasangan Teks / Latar | Rasio Terukur | Status WCAG |
|---|---|---|---|---|
| Hutan Gelap Dasar (`frameBg`) | `#193226` | Teks `#F3F7F0` di atas `#193226` | `12.70:1` | Lulus AAA |
| Teks Sekunder Pita Bawah | `#C2D6C4` | Teks `#C2D6C4` di atas `#193226` | `8.99:1` | Lulus AAA |
| Hutan Kiri Panggung (`stageLeft`) | `#183D31` | Judul `#FFFFFF` / `#FFF8E7` di atas `#183D31` | `12.00:1` | Lulus AAA |
| Hutan Tengah Teks (`stageMid`) | `#265340` | Subjudul `#EAF4EC` di titik paling terang area teks | `7.79:1` | Lulus AAA |
| Blok Menu Kanan Atas | `#284D38` | Ikon & label `#FFFFFF` di atas `#284D38` | `9.51:1` | Lulus AAA |
| Emas Menu Aktif (`goldTextOnDark`) | `#F4C95D` | Teks `#F4C95D` di atas `#183D31` | `7.63:1` | Lulus AAA |
| Aksen Emas Panen (`harvestGold`) | `#E5AF42` | Teks `#193226` di atas `#E5AF42` | `6.91:1` | Lulus AA |
| Permukaan Jerami Hangat (`strawBg`) | `#F5E6C4` | Teks `#193226` di atas `#F5E6C4` | `11.14:1` | Lulus AAA |
| Lengkungan Pucuk Padi (`archSage`) | `#CEDFB5` | Titik/teks `#193226` di atas `#CEDFB5` | `9.73:1` | Lulus AAA |
| Panel Aksi Daun (`sagePanel`) | `#84AE6B` | Kontrol `#193226` di atas `#84AE6B` | `5.41:1` | Lulus AA |
| Dasar Mode Terang (`bg`) | `#F4F7F1` | Tinta `#162A20` di atas `#F4F7F1` | `14.01:1` | Lulus AAA |
| Teks Sekunder Kartu Terang | `#2C4437` | Teks `#2C4437` di atas `#FFFFFF` | `10.56:1` | Lulus AAA |
| Garis Kontrol Mode Terang | `#506A5B` | Garis `#506A5B` di atas `#F4F7F1` | `5.46:1` | Lulus (> 3:1 UI) |
| Dasar Mode Gelap (`darkBg`) | `#13261D` | Teks `#EDF5EE` di atas `#13261D` | `14.29:1` | Lulus AAA |
| Permukaan Kartu Gelap (`darkCard`) | `#1B3529` | Teks `#C6DDD0` di atas `#1B3529` | `9.05:1` | Lulus AAA |
| Sorotan Jerami Mode Gelap | `#3A2B12` | Teks `#FEF3C7` di atas `#3A2B12` | `11.83:1` | Lulus AAA |
| Garis Kartu Mode Gelap | `#6E917D` | Garis `#6E917D` di atas `#1B3529` | `3.78:1` | Lulus (> 3:1 UI) |
| Ikon Aplikasi Latar Krem | `#FAF7F0` | Simbol `#163A2A` (`11.73:1`) & bulir `#9A4206` (`6.22:1`) | `11.73:1` | Lulus AAA |

## 4. Tipografi & Hierarki (R-06)
- **Rumpun Huruf Sistem Manusiawi (`Plus Jakarta Sans`, `Segoe UI`, `Roboto`, `system-ui`)**: Memuat instan di jaringan desa yang lambat dengan bentuk angka dan huruf Indonesia yang bulat dan terang.
- **Skala Ukuran Nyaman Mata**: Teks isi dan label minimal `14px` sampai `16px` dengan jarak baris longgar (`1.5`), angka keputusan utama `28px` sampai `38px`, dan tajuk panggung menggunakan `clamp()`.
- **Angka & Rekap Hitungan**: Seluruh angka Rupiah, kilogram, karung, kadar air, dan skor gudang memakai `tabular-nums` (`FontFeature.tabularFigures()`) agar lurus sejajar saat dibandingkan.

## 5. Reflow 3 Rentang Lebar Layar (R-03 & antislop-layoutmobile)
1. **Ponsel (`< 640px`)**: Satu kolom lega tanpa desakan menyamping, tombol cepat tersusun rapi dalam baris lipat (`flex-wrap` / `Wrap`), tinggi sentuh minimal `48px`, bilah pandu langkah di atas, dan bilah navigasi bawah berjarak aman (`112px`).
2. **Tablet (`640px - 1023px`)**: Hero dua kolom proporsional, perbandingan Panjar vs SRG dua kotak sejajar, dan navigasi tahapan jelas di bagian atas/samping.
3. **Desktop / Web Lebar (`>= 1024px`)**: Panggung penuh dari tepi ke tepi (*full-bleed*), panduan alur 3 langkah terintegrasi, kalkulator dua bidang (*Input Sekali Ketuk* di kiri, *Papan Keputusan + Banding 2 Kotak* di kanan), serta bilah samping bernomor jelas yang dapat diciutkan.

## 6. Alasan Tertulis Satu Baris per Keputusan Utama (R-31 & Purpose-Gate)
- **Gradasi daun terarah (`#183D31` -> `#265340` -> `#7BA866`, R-01)**: Membedakan panggung pengantar dan kartu kesimpulan utama dari lembar kerja formulir putih sembari menjaga kontras teks putih minimal `7.79:1`.
- **Lengkungan asimetris sudut kiri atas (`#CEDFB5` & `#E5AF42`, R-11, R-20)**: Memberikan siluet khas lumbung SimpanJual pada kartu panggung, sementara tombol kerja dan kotak ketik tetap bersudut `10px` agar fungsi kontrol tidak rancu.
- **Permukaan jerami hangat `#F5E6C4` pada kotak pembanding & petunjuk (`R-29`)**: Menyorot informasi uang tunai dan panduan langkah tanpa menambah warna pelangi baru di luar keluarga hijau-emas panen.
- **Aksen emas panen `#E5AF42` hanya pada titik keputusan (`R-29`)**: Mengarahkan pandangan pengguna awam langsung ke satu tombol utama dan penanda posisi halaman aktif.
- **Panah dalam lingkaran emas khusus pada CTA penggerak utama (`SplitGoldCtaButton`, R-08)**: Menandakan langkah maju utama (mulai hitung atau masuk peran), bukan ornamen berulang di setiap tombol kecil.
- **Lencana status persegi asimetris berikon jelas (`StampBadge`, R-09)**: Menandai status nyata (`DISARANKAN TAHAN`, `PERLU JEMUR DULU`, `STANDAR SRG`) dengan teks + ikon kontras tinggi tanpa pendar kabur.
- **Tanpa kaca buram, pendar neon, atau bayangan mengambang (`R-10, R-12, R-13`)**: Batas komponen menggunakan garis tegas (`>= 3.78:1`) agar tetap terbaca tajam pada layar ponsel murah di bawah terik matahari sawah.
- **Hierarki peran unggulan + 3 peran pendukung (`R-14, R-05`)**: Petani ditempatkan sebagai kartu panggung penuh karena menjadi pengguna utama, diikuti 3 peran ekosistem dengan penjelasan singkat sehari-hari.
- **Gerak tenang `MOTION 1` (`R-19`)**: Hanya perubahan warna/tekanan saat disentuh (`:hover`, `:active`, `:focus-visible`) dan gulir halus yang menghormati `prefers-reduced-motion: reduce`.
- **Ilustrasi hasil bumi Nusantara (`hero_harvest.jpg` & `crop_cluster.jpg`, R-22)**: Menampilkan malai padi gabah dan tongkol jagung yang langsung dikenali petani sebagai komoditas yang sedang dihitung.
- **Ikon SVG fungsional berlabel kata (`R-04, R-39`)**: Seluruh ikon kustom selalu didampingi kata bahasa Indonesia (`Suara`, `Huruf Besar`, `Menu`, `Peta`) agar pengguna yang jarang memakai aplikasi tidak perlu menebak arti simbol.
- **Mode Kertas Terang, Mode Rimbun Gelap, & Huruf Besar `Aa+` (`R-21, R-34`)**: Memastikan keterbacaan maksimal baik bagi mata lansia di luar ruangan maupun saat malam hari di gudang desa.
