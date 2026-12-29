/*
 * =====================================================================
 * SISTEM HELM REPLIKA - MINERSAFE SYSTEM (Ver 1.3)
 * Target Hardware : Arduino Nano (ATmega328P)
 * Deskripsi       : Duplikasi cara kerja sistem LED indikator, Buzzer alarm,
 *                   dan Tombol Darurat SOS dari Helm MinerSafe asli.
 * 
 * PEMETAAN PIN (ARDUINO NANO):
 * - LED HIJAU   : Pin 11 (Kondisi Normal / Standby)
 * - LED KUNING  : Pin 10 (Kondisi Warning / Peringatan)
 * - LED MERAH   : Pin 9  (Kondisi Danger / Bahaya / SOS)
 * - BUZZER      : Pin 8  (Alarm Suara Aktif - Mendukung Active & Passive Buzzer)
 * - SOS BUTTON  : Pin 7  (Push Button, Active LOW dengan INPUT_PULLUP)
 * 
 * PANDUAN SAMBUNGAN TOMBOL SOS (PIN 7):
 * - Kaki 1 Tombol -> Hubungkan ke PIN 7 Arduino Nano
 * - Kaki 2 Tombol -> Hubungkan ke PIN GND Arduino Nano
 * (Internal pull-up aktif, tidak perlu resistor tambahan)
 * =====================================================================
 */

// ======================
// DEFINISI PIN
// ======================
#define LED_HIJAU_PIN   11  // Indikator Normal (Aman)
#define LED_KUNING_PIN  10  // Indikator Warning (Waspada)
#define LED_MERAH_PIN    9  // Indikator Danger (Bahaya / SOS)
#define BUZZER_PIN       8  // Alarm Buzzer
#define SOS_PIN          7  // Tombol SOS Emergency

// ======================
// KONFIGURASI TOMBOL & BUZZER
// ======================
// Jika tombol Anda terhubung ke GND (standar), biarkan true.
// Jika tombol Anda berupa modul aktif HIGH (ke 5V), ubah ke false.
const bool SOS_ACTIVE_LOW = true; 

const unsigned long BUZZER_DURATION    = 10000; // Durasi alarm SOS: 10 detik
const unsigned long TOGGLE_INTERVAL    = 100;   // Interval toggle buzzer: 100ms ON, 100ms OFF (5Hz)
const unsigned long DEBOUNCE_DELAY     = 50;    // Filter debounce stabil 50ms

// ======================
// STATUS SISTEM
// ======================
bool sosActive       = false;
unsigned long sosUntil = 0;

// Variabel Debounce Tombol SOS
int lastRawReading       = HIGH;
int stableButtonState    = HIGH;
unsigned long lastDebounceTime = 0;

// Status simulasi bahaya / peringatan (bisa dikontrol lewat Serial Monitor untuk demo)
bool simulatedWarning = false;
bool simulatedDanger  = false;

// Status buzzer non-blocking
bool buzzerState       = false;
unsigned long lastToggle = 0;
bool lastRedAlarm      = false;

// Prototipe Fungsi
void updateLED();
void setBuzzer(bool on);
void handleSerialInput();
void printHelpMenu();

// =====================================================================
// SETUP SISTEM
// =====================================================================
void setup() {
  Serial.begin(9600);
  // CATATAN: Jangan gunakan 'while (!Serial)' agar Arduino langsung jalan 
  // meski tanpa membuka Serial Monitor atau saat ditenagai baterai/adaptor.

  // Konfigurasi pin I/O
  pinMode(LED_HIJAU_PIN, OUTPUT);
  pinMode(LED_KUNING_PIN, OUTPUT);
  pinMode(LED_MERAH_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  // Konfigurasi tombol SOS dengan Internal Pullup (Pin 7 terangkat ke 5V)
  if (SOS_ACTIVE_LOW) {
    pinMode(SOS_PIN, INPUT_PULLUP);
  } else {
    pinMode(SOS_PIN, INPUT);
  }

  Serial.println(F("\n=========================================="));
  Serial.println(F("   MINERSAFE - HELM REPLIKA SYSTEM        "));
  Serial.println(F("=========================================="));
  Serial.println(F("[INFO] Inisialisasi Hardware..."));

  // ----------------------------------------------------
  // Pemeriksaan Awal Status Pin 7 (Self-Diagnostic)
  // ----------------------------------------------------
  int initialRead = digitalRead(SOS_PIN);
  lastRawReading = initialRead;
  stableButtonState = initialRead;

  Serial.print(F("[DIAGNOSTIK] Status awal Pin 7: "));
  if (initialRead == LOW) {
    Serial.println(F("LOW (GND)"));
    if (SOS_ACTIVE_LOW) {
      Serial.println(F("[PERINGATAN] Pin 7 terbaca LOW sejak awal!"));
      Serial.println(F("  -> Pastikan tombol TIDAK sedang tertekan atau"));
      Serial.println(F("  -> Periksa apakah salah memasang kaki tombol (short ke GND)."));
    }
  } else {
    Serial.println(F("HIGH (5V - Siaga Standby OK)"));
  }

  // ----------------------------------------------------
  // Power-On Self Test (Sama seperti Helm MinerSafe asli)
  // ----------------------------------------------------
  digitalWrite(LED_HIJAU_PIN, HIGH);
  delay(250);
  digitalWrite(LED_KUNING_PIN, HIGH);
  delay(250);
  digitalWrite(LED_MERAH_PIN, HIGH);
  delay(250);

  // Beep singkat tanda buzzer berfungsi
  setBuzzer(true);
  delay(100);
  setBuzzer(false);

  // Matikan semua LED setelah test
  digitalWrite(LED_HIJAU_PIN, LOW);
  digitalWrite(LED_KUNING_PIN, LOW);
  digitalWrite(LED_MERAH_PIN, LOW);

  // ----------------------------------------------------
  // Animasi Cepat Startup Running LED (1 Siklus)
  // ----------------------------------------------------
  digitalWrite(LED_HIJAU_PIN, HIGH);  delay(200); digitalWrite(LED_HIJAU_PIN, LOW);
  digitalWrite(LED_KUNING_PIN, HIGH); delay(200); digitalWrite(LED_KUNING_PIN, LOW);
  digitalWrite(LED_MERAH_PIN, HIGH);  delay(200); digitalWrite(LED_MERAH_PIN, LOW);

  Serial.println(F("[INFO] Sistem Siap. Masuk Mode Normal."));
  printHelpMenu();

  // Aktifkan status LED Normal pertama kali
  updateLED();
}

// =====================================================================
// LOOP UTAMA
// =====================================================================
void loop() {
  unsigned long now = millis();

  // ----------------------------------------------------
  // 1. CEK SERIAL COMMAND (Fitur Demo Replika)
  // ----------------------------------------------------
  handleSerialInput();

  // ----------------------------------------------------
  // 2. DETEKSI & DEBOUNCE PUSH BUTTON SOS (PIN 7)
  // ----------------------------------------------------
  int currentReading = digitalRead(SOS_PIN);

  // Jika kondisi fisik pin berubah (karena ditekan atau noise getaran saklar)
  if (currentReading != lastRawReading) {
    lastDebounceTime = now;
    lastRawReading = currentReading;
  }

  // Jika nilai sudah stabil melewati batas debounce (50ms)
  if ((now - lastDebounceTime) >= DEBOUNCE_DELAY) {
    // Jika status yang stabil berbeda dengan status tombol sebelumnya
    if (currentReading != stableButtonState) {
      stableButtonState = currentReading;

      // Cek apakah tombol baru saja ditekan
      bool isPressed = (SOS_ACTIVE_LOW) ? (stableButtonState == LOW) : (stableButtonState == HIGH);

      if (isPressed) {
        Serial.println(F("\n>>> [EVENT] TOMBOL SOS FISIK (PIN 7) DITEKAN! <<<"));

        // Fitur Toggle Cerdas:
        // Jika alarm sedang aktif, tekan tombol lagi akan MEMATIKAN alarm (Reset).
        // Jika sedang normal, tekan tombol akan MENYALAKAN alarm 10 detik.
        if (sosActive) {
          sosActive = false;
          sosUntil = 0;
          Serial.println(F("[INFO] Alarm SOS Dimatikan Manual oleh Pengguna."));
        } else {
          sosActive = true;
          sosUntil = now + BUZZER_DURATION;
          Serial.println(F("[INFO] Alarm SOS Aktif Berbunyi Selama 10 Detik!"));
        }
      } else {
        Serial.println(F("[EVENT] Tombol SOS dilepas."));
      }
    }
  }

  // ----------------------------------------------------
  // 3. CEK MASA AKTIF ALARM SOS (TIMEOUT 10 DETIK)
  // ----------------------------------------------------
  if (sosActive) {
    if (now >= sosUntil) {
      sosActive = false;
      Serial.println(F("[INFO] Durasi 10 Detik Alarm SOS Selesai. Kembali Normal."));
    }
  }

  // ----------------------------------------------------
  // 4. UPDATE INDIKATOR LED
  // ----------------------------------------------------
  updateLED();

  // ----------------------------------------------------
  // 5. LOGIKA BUZZER (Bunyi saat Danger / SOS Aktif)
  // ----------------------------------------------------
  bool redAlarm = sosActive || simulatedDanger;

  // Jika alarm baru saja dimulai, reset state awal buzzer
  if (redAlarm && !lastRedAlarm) {
    lastToggle = now - TOGGLE_INTERVAL;
    buzzerState = false;
    setBuzzer(false);
  }
  lastRedAlarm = redAlarm;

  // Pola beeping intermiten cepat: 100ms ON / 100ms OFF (5 Hz)
  if (redAlarm) {
    if (now - lastToggle >= TOGGLE_INTERVAL) {
      lastToggle = now;
      buzzerState = !buzzerState;
      setBuzzer(buzzerState);
    }
  } else if (buzzerState) {
    // Pastikan buzzer mati jika alarm berhenti
    buzzerState = false;
    setBuzzer(false);
  }
}

// =====================================================================
// PENGONTROL BUZZER UNIVERSAL (Mendukung Active & Passive Buzzer)
// =====================================================================
void setBuzzer(bool on) {
  if (on) {
    digitalWrite(BUZZER_PIN, HIGH);
    tone(BUZZER_PIN, 2200); // 2.2 kHz square wave untuk passive buzzer
  } else {
    digitalWrite(BUZZER_PIN, LOW);
    noTone(BUZZER_PIN);
  }
}

// =====================================================================
// FUNGSI UPDATE STATUS LED
// Prioritas:
// 1. Bahaya / Danger (SOS / Simulasi Bahaya) -> Merah ON
// 2. Peringatan / Warning -> Kuning ON
// 3. Normal / Aman -> Hijau ON
// =====================================================================
void updateLED() {
  if (sosActive || simulatedDanger) {
    digitalWrite(LED_HIJAU_PIN, LOW);
    digitalWrite(LED_KUNING_PIN, LOW);
    digitalWrite(LED_MERAH_PIN, HIGH);
    return;
  }

  if (simulatedWarning) {
    digitalWrite(LED_HIJAU_PIN, LOW);
    digitalWrite(LED_KUNING_PIN, HIGH);
    digitalWrite(LED_MERAH_PIN, LOW);
    return;
  }

  // Kondisi Normal
  digitalWrite(LED_HIJAU_PIN, HIGH);
  digitalWrite(LED_KUNING_PIN, LOW);
  digitalWrite(LED_MERAH_PIN, LOW);
}

// =====================================================================
// MENU BANTUAN SERIAL UNTUK PENGUJIAN
// =====================================================================
void printHelpMenu() {
  Serial.println(F("\n--- PERINTAH SERIAL SIMULASI (DEMO REPLIKA) ---"));
  Serial.println(F(" Tekan '1' atau 'N' : Mode NORMAL (LED Hijau)"));
  Serial.println(F(" Tekan '2' atau 'W' : Mode WARNING (LED Kuning)"));
  Serial.println(F(" Tekan '3' atau 'D' : Mode DANGER (LED Merah + Buzzer)"));
  Serial.println(F(" Tekan 'S'          : Trigger SOS Alarm (10 Detik)"));
  Serial.println(F(" Tekan '0' atau 'R' : Reset / Matikan Alarm ke Normal"));
  Serial.println(F(" Tekan 'T'          : Tes Baca Nilai Fisik Pin 7 Langsung"));
  Serial.println(F("------------------------------------------------\n"));
}

// =====================================================================
// PEMBACAAN PERINTAH SERIAL
// =====================================================================
void handleSerialInput() {
  if (Serial.available() > 0) {
    char cmd = Serial.read();

    if (cmd == '\r' || cmd == '\n' || cmd == ' ') return;

    switch (cmd) {
      case '1':
      case 'N':
      case 'n':
        simulatedWarning = false;
        simulatedDanger = false;
        sosActive = false;
        sosUntil = 0;
        Serial.println(F("[CMD] Mode diatur: NORMAL (LED Hijau ON)"));
        break;

      case '2':
      case 'W':
      case 'w':
        simulatedWarning = true;
        simulatedDanger = false;
        sosActive = false;
        sosUntil = 0;
        Serial.println(F("[CMD] Mode diatur: WARNING (LED Kuning ON)"));
        break;

      case '3':
      case 'D':
      case 'd':
        simulatedDanger = true;
        simulatedWarning = false;
        Serial.println(F("[CMD] Mode diatur: DANGER (LED Merah ON + Buzzer Alarm ON)"));
        break;

      case 'S':
      case 's':
        sosActive = true;
        sosUntil = millis() + BUZZER_DURATION;
        Serial.println(F("[CMD] Trigger SOS Manual via Serial! Alarm Aktif 10 Detik"));
        break;

      case '0':
      case 'R':
      case 'r':
        simulatedWarning = false;
        simulatedDanger = false;
        sosActive = false;
        sosUntil = 0;
        Serial.println(F("[CMD] Reset Sistem ke Normal"));
        break;

      case 'T':
      case 't':
        Serial.print(F("[TES PIN 7] Nilai digitalRead(7) saat ini = "));
        if (digitalRead(SOS_PIN) == LOW) {
          Serial.println(F("0 (LOW / GND) -> Terhubung"));
        } else {
          Serial.println(F("1 (HIGH / 5V) -> Lepas"));
        }
        break;

      case '?':
      case 'H':
      case 'h':
        printHelpMenu();
        break;

      default:
        Serial.print(F("[CMD] Karakter tidak dikenali: '"));
        Serial.print(cmd);
        Serial.println(F("'. Ketik '?' untuk bantuan."));
        break;
    }
  }
}
