# KasirKu Cafe — Server Wi-Fi Lokal

Versi ini menyiapkan APK Owner sebagai server web lokal pada port **8080**. Tablet Owner menyajikan website Customer langsung dari APK; Customer tidak perlu memasang APK terpisah.

## Cara kerja
1. Pasang dan buka APK Owner pada tablet. Biarkan aplikasi tetap terbuka selama kafe menerima pesanan.
2. Sambungkan tablet Owner ke router Wi-Fi atau aktifkan hotspot tablet.
3. Sambungkan semua HP Customer ke jaringan Wi-Fi yang sama. Pastikan fitur **AP/client isolation** pada router tidak memblokir komunikasi antarperangkat.
4. Di APK Owner buka **Atur IP & Link QR Customer**. IP Wi-Fi tablet dideteksi otomatis bila Android melaporkan antarmuka Wi-Fi.
5. Tampilkan/cetak QR masing-masing meja. Customer scan QR untuk membuka `http://IP-TABLET:8080/customer.html?meja=Meja%2001`.
6. Menu dan pesanan berjalan melalui jaringan lokal. Server menyimpan menu dan pesanan pada SharedPreferences tablet.

## Build APK Owner
Workflow GitHub Actions **Build KasirKu Cafe POS, Kasir & Web Server APK** membangun APK Owner. Jalankan workflow `build-owner-apk.yml` melalui tab Actions atau push perubahan pada branch `main`. Artefak hasil build bernama `KasirKu-Cafe-Admin-APK`.

## Catatan jaringan
- HP Customer dan tablet Owner harus berada di subnet/Wi-Fi yang sama. QR Code hanya membuka halaman; QR tidak menyambungkan HP ke Wi-Fi secara otomatis.
- Komunikasi menu/pesanan lokal tidak membutuhkan internet. Internet hanya diperlukan untuk fitur eksternal seperti WhatsApp.
- Jika IP terdeteksi salah, isi IP IPv4 Wi-Fi tablet secara manual di pengaturan QR (tanpa `http://` dan tanpa `:8080`); port `8080` ditambahkan otomatis.
- Jika QR tidak tampil di APK Owner, pastikan server lokal aktif dan buka ulang tab QR. Endpoint gambar QR diambil dari `http://127.0.0.1:8080/api/qr`.
- Jika sinkron menu gagal, lihat indikator server di Owner. Menu akan dicoba ulang tiga kali; pastikan port `8080` tidak dipakai aplikasi lain.
- Hindari Wi-Fi tamu atau router dengan client isolation.
- Server lokal aktif selama proses APK Owner berjalan; jangan paksa berhenti aplikasi.


## Integrasi Server Tablet + Web Menu Customer (Wi-Fi Lokal)

Proyek ini menggunakan **APK Owner/Kasir di tablet Android sebagai server utama**.
Server lokal berjalan di port `8080`, menyimpan data di penyimpanan aplikasi Android
(SharedPreferences), dan menyajikan web menu pelanggan dari server yang sama.

### Alur penggunaan
1. Pasang dan buka APK `KasirKu Cafe POS & Server` pada tablet Android.
2. Sambungkan tablet dan HP pelanggan ke router/Wi-Fi yang sama.
3. Pada aplikasi Owner, buka pengaturan jaringan/QR meja. Pastikan IP tablet yang
   tampil adalah IP Wi-Fi tablet saat ini.
4. Cetak/tampilkan QR meja. Pelanggan memindai QR dan membuka
   `http://IP-TABLET:8080/meja/1?meja=Meja%2001` (nomor meja mengikuti QR).
5. Menu dan identitas kafe diambil dari server tablet. Perubahan menu, harga,
   ketersediaan, logo, dan nama kafe yang disimpan dari Owner disinkronkan ke web.
6. Pesanan pelanggan dikirim ke server tablet dan muncul di daftar pesanan Owner/Kasir.
   Perubahan status dan pembayaran disimpan di server agar status pelanggan ikut diperbarui.

### Hal penting
- Tidak memakai Firebase dan tidak membutuhkan internet untuk komunikasi lokal.
- Internet tetap diperlukan untuk mengunduh APK/akses GitHub, tetapi tidak untuk
  pemesanan setelah perangkat berada pada Wi-Fi lokal yang sama.
- APK Owner harus tetap berjalan/aktif agar server lokal tersedia. Jangan force-stop
  atau menutup paksa aplikasi Owner. Jika Android mematikan proses aplikasi, buka
  kembali APK Owner.
- Customer tidak perlu memasang APK khusus jika memakai QR web. Browser HP pelanggan
  cukup membuka alamat QR dari server tablet.
- Jika router mengganti IP tablet, perbarui IP/QR dari aplikasi Owner.
- Data pesanan tersimpan lokal pada tablet; lakukan backup berkala sebelum reset
  atau menghapus data aplikasi.

### Build dari GitHub lewat HP Android
1. Upload seluruh isi ZIP ini ke repository GitHub (branch `main`).
2. Buka tab **Actions**.
3. Jalankan workflow **Build KasirKu Cafe POS, Kasir & Web Server APK**.
4. Setelah sukses, unduh artifact **KasirKu-Cafe-Admin-APK** atau APK dari Releases.
5. Pasang APK pada tablet yang akan menjadi server.

Workflow **Build Menu Kafe Customer APK** tetap disediakan untuk menjaga proyek asli.
Untuk pola QR meja yang terhubung ke server tablet, gunakan web menu yang disajikan
oleh APK Owner melalui alamat IP tablet, bukan membuka Customer APK secara terpisah.

### Catatan pengujian
Paket ini mempertahankan dua workflow APK dan halaman utama proyek. Sinkronisasi
menu customer kini melakukan pemeriksaan berkala saat server online, dan data status
pesanan dari server menjadi sumber utama pada aplikasi Owner. Pengujian akhir tetap
harus dilakukan pada tablet dan HP nyata di jaringan Wi-Fi yang sama.

## Kafe Nusantara Order (tampilan baru pelanggan)
- Web pelanggan ada di `www_customer/index.html` (satu file): beranda + tab kategori, pilihan opsi menu, ringkasan pesanan (pajak 10%), pembayaran QRIS dengan timer 10 menit, riwayat & profil tamu.
- Judul APK: **Kafe Nusantara Order**. Ikon dibuat oleh `scripts/generate-icons.py` (cangkir kopi + hati di atas latar pink).
- Build APK pelanggan: tab Actions → **Build Menu Kafe Customer APK** → unduh artifact `Menu-Kafe-Customer-APK`. Pada APK, isi alamat server di Profil › Pengaturan (mis. `192.168.1.10:8080`).
- QRIS: tablet menyediakan gambar QR lewat `/api/qr`. Untuk QRIS toko asli, isi `shop.qris` (URL/data gambar QRIS statis toko) pada data brand dari Owner.
