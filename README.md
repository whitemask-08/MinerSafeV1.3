# MinerSafe System v1.3

Sistem monitoring keselamatan pekerja tambang berbasis LoRa, MQTT (Mosquitto), Express + MariaDB, dan React Dashboard. Dilengkapi simulator helm Python serta bridge USB serial untuk perangkat Helm Replika.

## Kebutuhan Sistem

- Windows 10 / 11
- Node.js, XAMPP (MariaDB), Eclipse Mosquitto, dan Python 3.12 *(tidak perlu instal manual, bisa langsung lewat `Setup_MinerSafe.bat`)*

## Instalasi (Laptop Baru)

```cmd
git clone https://github.com/whitemask-08/MinerSafeV1.3.git
cd MinerSafeV1.3
```

Setelah selesai clone, klik kanan `Setup_MinerSafe.bat` lalu pilih **Run as Administrator**, kemudian pilih menu **`[1] Install / Setup Baru`**.

Proses setup akan:
1. Mengecek dan menginstal dependency yang belum ada lewat `winget`.
2. Membuat direktori kerja lokal (`database\data`, `database\tmp`, `backend\uploads\maps`) dan konfigurasi perangkat.
3. Mengatur Mosquitto agar menerima koneksi LAN (port `1883` dan WebSocket `9001`).
4. Membangun database `minersafe` dalam keadaan bersih (hanya berisi akun bawaan `admin`).
5. Menghasilkan file `Start_MinerSafe.bat` di folder utama.

## Penggunaan Harian

Jalankan `Start_MinerSafe.bat` untuk mengoperasikan sistem:

- **[1] Jalankan MinerSafe** — menyalakan MariaDB, Mosquitto, Backend (`:5000`), Frontend (`:3000`), dan membuka dashboard di browser.
- **[2] Matikan MinerSafe** — menghentikan seluruh layanan beserta graceful shutdown MariaDB.
- **[3] Quick Check** — memeriksa kelengkapan path, versi runtime, dan status port aktif.
- **[4] Restore Database** — mengembalikan database ke kondisi awal dari `database\minersafe.sql`.
- **[5] Panduan** — ringkasan perintah cepat dan pintasan ke file ini.

> Biasakan menutup sistem lewat menu **[2] Matikan MinerSafe** sebelum mematikan laptop agar InnoDB tidak korup.

### Akses Default

- Dashboard lokal: `http://localhost:3000`
- Dashboard jaringan (LAN): `http://<IP_LAN>:3000`
- Backend API: `http://<IP_LAN>:5000`
- Login admin awal: `admin` / `admin`

## Cek Kerusakan & Perbaikan

Jika sistem bermasalah atau folder baru saja dipindahkan ke lokasi lain, buka kembali `Setup_MinerSafe.bat`:

- **[2] Cek Kesehatan Sistem** — memeriksa 10 titik utama (folder, runtime, sinkronisasi config, `node_modules`, `.venv`, Mosquitto, integritas tabel MariaDB, launcher, dan Firewall).
- **[3] Perbaiki Sistem Otomatis** — hanya memperbaiki bagian yang terdeteksi bermasalah tanpa mengganggu data yang masih sehat.
- **[4] Reset Database ke Bersih** — mengosongkan seluruh data dan kembali ke baseline akun `admin`.

## Koneksi Hardware (ESP32 & Helm Replika)

- **Gateway ESP32 (`hardware/Gateway_MinerSafe`):** secara default mencari Wi-Fi `MinerSafe Enterprise` (password `minersafe`) dan mendeteksi IP server otomatis lewat UDP broadcast port `41234`, lalu mengirim data ke broker MQTT port `1883`.
- **Helm Replika (`hardware/helm_replika`):** hubungkan Arduino Nano lewat kabel USB (pastikan driver CH340 terpasang), lalu pilih port COM dari halaman `/simulator` di dashboard.

## Struktur Folder

```text
.
├── Setup_MinerSafe.bat      # Installer, cek kesehatan, dan auto-repair
├── Start_MinerSafe.bat      # Launcher operasional (dibuat oleh Setup_MinerSafe.bat)
├── backend/                 # Express REST API, MQTT subscriber, dan file upload peta
├── frontend/                # Aplikasi web React
├── simulation/              # Script simulator helm & bridge serial Arduino (.venv)
├── hardware/                # Firmware ESP32, LoRa Node, Gateway, dan Helm Replika
├── database/                # Skema SQL bersih (minersafe.sql), config, dan data lokal
├── scripts/                 # Skrip setup, restore DB, config lokal, template, dan dev-tools
└── docs/                    # Dokumentasi arsitektur & design system dashboard
```

---

**Adly Absyari | AernestLab Dev**  
Instagram: [@adlyabsyari_](https://instagram.com/adlyabsyari_)  
Profile: https://profile.aernest.id/adlyabsyari
