# Panduan Arsitektur & UI MinerSafe Dashboard

Dokumen ini dikhususkan sebagai referensi bagi **AI/Developer** saat akan melakukan redesain, *styling*, atau modifikasi khusus pada antarmuka **MinerSafe Dashboard**.

Tujuan dokumen ini adalah memastikan tidak ada komponen fungsional yang rusak (seperti animasi *scroll* atau *layout* modal tersembunyi) saat file CSS diperbarui.

---

## 1. Komponen Utama Dashboard (Main View)

*   **Header & Title:** Terdiri dari judul halaman dan deretan tombol aksi (*Refresh Data*, *Export Report*, *Riwayat*).
*   **Stat Cards (Overview):** Kartu indikator metrik (Total Users, Active/Offline, Status Sensor). Kelas utama: `.stat-card`.
*   **Map Section (`.map-section`):** Kontainer untuk menampilkan peta area tambang beserta penanda/koordinat (*marker*) helm pekerja.
*   **Terminal Section (`.terminal-section`):** Panel untuk menampilkan *live feed* notifikasi. 
    *   **⚠️ PERINGATAN KRITIS:** Fitur *Auto-scroll* notifikasi (tombol `.feed-autoscroll-btn`) **sangat bergantung** pada CSS `.notifications-container { flex-direction: column-reverse; }`. Jangan pernah mengubah nilai *flex-direction* ini.
*   **Gas Trend Line Chart (`.gas-trend-card`):** Grafik garis interaktif (menggunakan *Recharts*) untuk menampilkan tren gas secara *real-time*.

---

## 2. Navigasi Panel Samping (Sidebar)

*   **Menu Navigasi:** Berisi menu "Dashboard", "Users", dan "Map Editor".
*   **Indikator Aktif:** Status menu yang aktif (`.active`) menggunakan *linear-gradient* berwarna *Amber* yang memudar transparan ke arah kanan agar memberikan efek "menyala" pada antarmuka gelap.

---

## 3. Komponen Mengambang & Tersembunyi (Modals / Overlays)

Komponen-komponen di bawah ini sering **tidak terlihat** secara langsung pada *source code* karena hanya akan di-*render* (atau dimunculkan) berdasarkan interaksi (*state*). **Wajib** memeriksa kelas-kelas ini saat melakukan perombakan warna massal:

1.  **History Modal (`.history-overlay` & `.history-modal`)**
    *   Muncul saat tombol "Riwayat" diklik.
    *   **Tata Letak:** Menggunakan struktur 2-kolom. Daftar *Snapshot* di sebelah kiri, dan Panel Konten (dengan *sub-tab Sensors* dan *Notif*) di sebelah kanan.
    *   Memiliki modal konfirmasi bertumpuk di dalamnya (`.history-confirm-float`) jika pengguna ingin menghapus riwayat.
2.  **Settings Panel (`.settings-panel`)**
    *   Panel *accordion* tersembunyi di bagian bawah *Dashboard*.
    *   Berisi pengaturan khusus seperti "Simulation" dengan tombol interaktif tipe *toggle* (`.settings-toggle`).
3.  **User Detail Modal (`.modal-overlay` & `.modal-container detail-modal` di `Users.js`)**
    *   Berada di halaman "Users", akan muncul sebagai *pop-up card* saat baris tabel data pengguna diklik.

---

## 4. Fitur Fungsional Khusus (Non-UI)

*   **Web Audio API Alarm:** Dashboard memiliki fungsi peringatan sirine bahaya otomatis. Logika ini terpasang erat di dalam *React Lifecycle* (`useEffect`). 
    *   *Catatan:* Dilarang keras melakukan modifikasi *state* sembarangan yang memicu *re-render* secara terus-menerus, karena dapat menyebabkan tabrakan suara (*audio overlapping*).
