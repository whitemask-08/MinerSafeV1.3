#include "LoRa_E22.h"
#include <SoftwareSerial.h>

// ======================
// LORA
// ======================
SoftwareSerial mySerial(10, 11);
LoRa_E22 e22ttl(&mySerial); // Mengabaikan pin AUX jika tidak tersambung

#define NODE2_ADDL 0x02
#define CH 50

// ======================
// SENSOR
// ======================
#define MQ2_PIN A0
#define MQ4_PIN A1
#define MQ7_PIN A2
#define MQ135_PIN A3
#define MQ136_PIN A6

#define SOS_PIN 2
#define BUZZER_PIN A4

// ======================
// LED
// ======================
#define LED_NORMAL_PIN 5
#define LED_WARNING_PIN 6
#define LED_DANGER_PIN 7

// ======================
// TIMING & IDENTIFIER
// ======================
unsigned long lastSend = 0;
const int interval = 5000; // Mengirim data setiap 5 detik
unsigned long lastEmergencySend = 0;
const int emergencyCooldown = 300;
unsigned long lastSosPressTime = 0;
unsigned long msgCounter = 0; // Untuk mencegah duplikasi di Gateway

// ======================
// STATE
// ======================
bool sosActive = false;
bool lastSOSState = HIGH;

bool vibDetected = false;
unsigned long vibTimer = 0;
const unsigned long vibTimeout = 5000;

bool gasDanger = false;
bool gasWarning = false;
bool lastGasDanger = false;
bool lastRedAlarm = false;

// ======================
// BUZZER
// ======================
bool buzzerState = false;
unsigned long lastToggle = 0;
unsigned long sosUntil = 0;

const unsigned long buzzerDuration = 10000;
const unsigned long toggleInterval = 100;

// ======================================================================
// 🛡️ AMBANG BATAS DETEKSI (ADC 0-1023)
// Menggunakan nilai analog langsung untuk stabilitas alarm hardware
// ======================================================================
int MQ2_ADC_WARN   = 650;
int MQ2_ADC_DANGER = 800;

int MQ4_ADC_WARN   = 720;
int MQ4_ADC_DANGER = 850;

int MQ7_ADC_WARN   = 600;
int MQ7_ADC_DANGER = 750;

int MQ135_ADC_WARN = 600;
int MQ135_ADC_DANGER = 750;

int MQ136_ADC_WARN = 550;
int MQ136_ADC_DANGER = 700;

// ======================
// KALIBRASI
// ======================
float R0_MQ2 = 0;
float R0_MQ4 = 0;
float R0_MQ7 = 0;
float R0_MQ135 = 0;
float R0_MQ136 = 0;

// ======================
// SETUP
// ======================
void setup() {
  Serial.begin(9600);
  mySerial.begin(9600);

  e22ttl.begin();

  pinMode(LED_NORMAL_PIN, OUTPUT);
  pinMode(LED_WARNING_PIN, OUTPUT);
  pinMode(LED_DANGER_PIN, OUTPUT);
  pinMode(SOS_PIN, INPUT_PULLUP);
  pinMode(BUZZER_PIN, OUTPUT);

  // test LED
  digitalWrite(LED_NORMAL_PIN, HIGH);
  delay(300);
  digitalWrite(LED_WARNING_PIN, HIGH);
  delay(300);
  digitalWrite(LED_DANGER_PIN, HIGH);
  delay(300);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(100);
  digitalWrite(BUZZER_PIN, LOW);

  digitalWrite(LED_NORMAL_PIN, LOW);
  digitalWrite(LED_WARNING_PIN, LOW);
  digitalWrite(LED_DANGER_PIN, LOW);

  // Preheating sensors for 10 seconds (Green -> Yellow -> Red loading animation)
  Serial.println("Preheating sensors (10s)...");
  for (int i = 0; i < 10; i++) {
    // Green
    digitalWrite(LED_NORMAL_PIN, HIGH);
    digitalWrite(LED_WARNING_PIN, LOW);
    digitalWrite(LED_DANGER_PIN, LOW);
    delay(333);

    // Yellow
    digitalWrite(LED_NORMAL_PIN, LOW);
    digitalWrite(LED_WARNING_PIN, HIGH);
    digitalWrite(LED_DANGER_PIN, LOW);
    delay(333);

    // Red
    digitalWrite(LED_NORMAL_PIN, LOW);
    digitalWrite(LED_WARNING_PIN, LOW);
    digitalWrite(LED_DANGER_PIN, HIGH);
    delay(334);

    Serial.print(10 - i);
    Serial.print("... ");
  }
  // Turn off all LEDs before calibration
  digitalWrite(LED_NORMAL_PIN, LOW);
  digitalWrite(LED_WARNING_PIN, LOW);
  digitalWrite(LED_DANGER_PIN, LOW);
  Serial.println("\nPreheating complete.");

  calibrateSensors();

  // Evaluasi kondisi sekitar segera setelah kalibrasi selesai
  int initRaw2   = analogRead(MQ2_PIN);
  int initRaw4   = analogRead(MQ4_PIN);
  int initRaw7   = analogRead(MQ7_PIN);
  int initRaw135 = analogRead(MQ135_PIN);
  int initRaw136 = analogRead(MQ136_PIN);

  gasWarning = (initRaw2 > MQ2_ADC_WARN || initRaw4 > MQ4_ADC_WARN || initRaw7 > MQ7_ADC_WARN || initRaw135 > MQ135_ADC_WARN || initRaw136 > MQ136_ADC_WARN);
  gasDanger  = (initRaw2 > MQ2_ADC_DANGER || initRaw4 > MQ4_ADC_DANGER || initRaw7 > MQ7_ADC_DANGER || initRaw135 > MQ135_ADC_DANGER || initRaw136 > MQ136_ADC_DANGER);

  // Langsung nyalakan LED sesuai kondisi lingkungan (Hijau / Kuning / Merah)
  updateLED();

  // Notifikasi buzzer bahwa kalibrasi selesai dan sistem siap beroperasi (2x bip konfirmasi)
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);
  delay(100);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);

  Serial.println("Node1 Ready (FINAL GAS + LED - ADC Version)");
}

// ======================
// LOOP
// ======================
void loop() {

  // ======================
  // 🔹 TERIMA VIB
  // ======================
  if (e22ttl.available() > 1) {

    ResponseContainer rc = e22ttl.receiveMessageRSSI();

    if (rc.status.code == 1) {

      String data = rc.data;
      data.trim();

      Serial.print("RX: ");
      Serial.println(data);

      if (data.indexOf("VIB,1") != -1 || data.indexOf("VIB:1") != -1) {
        vibDetected = true;
        vibTimer = millis();
      }
    }
  }

  // ======================
  // 🔹 SOS BUTTON
  // ======================
  bool currentSOS = digitalRead(SOS_PIN);

  bool sosPressed = (lastSOSState == HIGH && currentSOS == LOW);
  bool sosPressAccepted = false;
  if (sosPressed) {
    unsigned long now = millis();
    if (now - lastSosPressTime >= (unsigned long)emergencyCooldown) {
      lastSosPressTime = now;
      sosUntil = now + buzzerDuration;
      sosPressAccepted = true;
    }
  }

  lastSOSState = currentSOS;
  sosActive = millis() < sosUntil;

  // ======================
  // 🔹 RESET VIB
  // ======================
  if (vibDetected && millis() - vibTimer > vibTimeout) {
    vibDetected = false;
  }

  // ======================
  // 📈 BACA SENSOR (ADC)
  // ======================
  int raw2   = analogRead(MQ2_PIN);
  int raw4   = analogRead(MQ4_PIN);
  int raw7   = analogRead(MQ7_PIN);
  int raw135 = analogRead(MQ135_PIN);
  int raw136 = analogRead(MQ136_PIN);

  // Hitung PPM untuk data (Tetap dikirim ke dashboard)
  float mq2   = getPPM_MQ2(raw2);
  float mq4   = getPPM_MQ4(raw4);
  float mq7   = getPPM_MQ7(raw7);
  float mq135 = getPPM_MQ135(raw135);
  float mq136 = getPPM_MQ136(raw136);

  // ======================
  // 🔥 DETEKSI GAS (LOGIKA ANALOG)
  // ======================
  gasDanger = false;
  gasWarning = false;

  // Cek Warning
  if (raw2 > MQ2_ADC_WARN || raw4 > MQ4_ADC_WARN || raw7 > MQ7_ADC_WARN || raw135 > MQ135_ADC_WARN || raw136 > MQ136_ADC_WARN) {
    gasWarning = true;
  }

  // Cek Danger
  if (raw2 > MQ2_ADC_DANGER) {
    gasDanger = true;
    Serial.print("DANGER: MQ2 (ADC:"); Serial.print(raw2); Serial.println(")");
  }
  if (raw4 > MQ4_ADC_DANGER) {
    gasDanger = true;
    Serial.print("DANGER: CH4 (ADC:"); Serial.print(raw4); Serial.println(")");
  }
  if (raw7 > MQ7_ADC_DANGER) {
    gasDanger = true;
    Serial.print("DANGER: CO (ADC:"); Serial.print(raw7); Serial.println(")");
  }
  if (raw135 > MQ135_ADC_DANGER) {
    gasDanger = true;
    Serial.print("DANGER: MQ135 (ADC:"); Serial.print(raw135); Serial.println(")");
  }
  if (raw136 > MQ136_ADC_DANGER) {
    gasDanger = true;
    Serial.print("DANGER: H2S (ADC:"); Serial.print(raw136); Serial.println(")");
  }

  if (gasDanger && !lastGasDanger) {
    Serial.println(">>> GAS ALARM TRIGGERED <<<");
  }
  bool gasDangerRising = gasDanger && !lastGasDanger;
  lastGasDanger = gasDanger;

  // ======================
  // 🔹 UPDATE LED
  // ======================
  updateLED();

  // ======================
  // 🔹 BUZZER (ikut kondisi LED merah)
  // ======================
  bool redAlarm = sosActive || vibDetected || gasDanger;
  if (redAlarm && !lastRedAlarm) {
    lastToggle = millis() - toggleInterval;
    buzzerState = false;
    digitalWrite(BUZZER_PIN, LOW);
  }
  lastRedAlarm = redAlarm;

  if (redAlarm) {
    if (millis() - lastToggle >= toggleInterval) {
      lastToggle = millis();
      buzzerState = !buzzerState;
      digitalWrite(BUZZER_PIN, buzzerState);
    }
  } else if (buzzerState) {
    buzzerState = false;
    digitalWrite(BUZZER_PIN, LOW);
  }

  // ======================
  // 🔹 KIRIM DATA
  // ======================
  unsigned long now = millis();
  bool emergency = sosPressAccepted || gasDangerRising;
  bool intervalDue = (now - lastSend >= (unsigned long)interval);
  bool emergencyAllowed = (now - lastEmergencySend >= (unsigned long)emergencyCooldown);

  if ((emergency && emergencyAllowed) || intervalDue) {
    if (emergency && emergencyAllowed) {
      lastEmergencySend = now;
    }
    lastSend = now;
    msgCounter++;

    float volt2 = raw2 * (5.0 / 1023.0);
    float volt4 = raw4 * (5.0 / 1023.0);
    float volt7 = raw7 * (5.0 / 1023.0);
    float volt135 = raw135 * (5.0 / 1023.0);
    float volt136 = raw136 * (5.0 / 1023.0);

    int sos = sosActive ? 1 : 0;
    // Tambahkan # di awal agar dikenali oleh Gateway, dan tambahkan MSG:counter untuk deduplikasi
    String data = "#1,GAS," + String(mq2) + "," + String(mq4) + "," + String(mq7) + "," + String(mq135) + "," + String(mq136) + "," + String(sos);
    
    // Tambahan data Tegangan (Volt) untuk masing-masing sensor gas
    data += ",A2:" + String(volt2, 2);
    data += ",A4:" + String(volt4, 2);
    data += ",A7:" + String(volt7, 2);
    data += ",A135:" + String(volt135, 2);
    data += ",A136:" + String(volt136, 2);
    
    data += ",MSG:" + String(msgCounter) + "\n";
    
    // Kembali ke Point-to-Point (Fixed Transmission) seperti backup asli
    sendToNode(NODE2_ADDL, data);

    Serial.print(emergency ? "TX-EMERGENCY: " : "TX: ");
    Serial.println(data);
  }
}

// ======================
// 🔥 LED LOGIC
// ======================
void updateLED() {

  if (sosActive || vibDetected || gasDanger) {
    digitalWrite(LED_NORMAL_PIN, LOW);
    digitalWrite(LED_WARNING_PIN, LOW);
    digitalWrite(LED_DANGER_PIN, HIGH);
    return;
  }

  if (gasWarning) {
    digitalWrite(LED_NORMAL_PIN, LOW);
    digitalWrite(LED_WARNING_PIN, HIGH);
    digitalWrite(LED_DANGER_PIN, LOW);
    return;
  }

  digitalWrite(LED_NORMAL_PIN, HIGH);
  digitalWrite(LED_WARNING_PIN, LOW);
  digitalWrite(LED_DANGER_PIN, LOW);
}

// ======================
// 🔥 BUZZER
// ======================
void triggerBuzzer(String source) {

  if (source == "SOS") {
    sosUntil = millis() + buzzerDuration;
  }

  Serial.print("ALARM: ");
  Serial.println(source);
}

// ======================
// 🔥 SEND FIXED (POINT-TO-POINT)
// ======================
void sendToNode(byte address, String msg) {
  ResponseStatus rs = e22ttl.sendFixedMessage(
    0x00,
    address,
    CH,
    msg);

  if (rs.code != 1) {
    Serial.println("Send FAIL");
  }
}

// ======================
// 🔥 SENSOR
// ======================
float getRS(int v) {
  // Cegah pembagian dengan nol atau nilai yang terlalu rendah (floating/noise)
  if (v <= 10) v = 10; 
  if (v >= 1010) v = 1010; // Cegah nilai terlalu dekat ke 1023 agar RS tidak nol
  
  float voltage = v * (5.0 / 1023.0);
  float RL = 10.0;
  
  // RS = ((Vcc / Vout) - 1) * RL
  float rs = ((5.0 - voltage) / voltage) * RL;
  if (rs <= 0.1) rs = 0.1; // Batas bawah RS
  return rs;
}

float getPPM_MQ2(int v) {
  if (R0_MQ2 <= 0.0) return 0.0;
  float rs = getRS(v);
  float ratio = R0_MQ2 / rs;
  float ppm = 0.0;
  if (ratio <= 1.0) {
    ppm = 100.0 * ratio; // Udara normal / bersih ~100 ppm (Batas Waspada: 1000 ppm)
  } else {
    ppm = 100.0 * pow(ratio, 2.3);
  }
  if (ppm < 0.0 || isnan(ppm) || isinf(ppm)) ppm = 0.0;
  return ppm;
}

float getPPM_MQ4(int v) {
  if (R0_MQ4 <= 0.0) return 0.0;
  float rs = getRS(v);
  float ratio = R0_MQ4 / rs;
  float ppm = 0.0;
  if (ratio <= 1.0) {
    ppm = 500.0 * ratio; // Udara normal ~500 ppm (Batas Waspada: 5000 ppm)
  } else {
    ppm = 500.0 * pow(ratio, 2.4);
  }
  if (ppm < 0.0 || isnan(ppm) || isinf(ppm)) ppm = 0.0;
  return ppm;
}

float getPPM_MQ7(int v) {
  if (R0_MQ7 <= 0.0) return 0.0;
  float rs = getRS(v);
  float ratio = R0_MQ7 / rs;
  float ppm = 0.0;
  if (ratio <= 1.0) {
    ppm = 3.0 * ratio; // Udara normal ~3 ppm (Batas Waspada: 25 ppm, Bahaya: 50 ppm)
  } else {
    ppm = 3.0 * pow(ratio, 2.8);
  }
  if (ppm < 0.0 || isnan(ppm) || isinf(ppm)) ppm = 0.0;
  return ppm;
}

float getPPM_MQ135(int v) {
  if (R0_MQ135 <= 0.0) return 0.0;
  float rs = getRS(v);
  float ratio = R0_MQ135 / rs;
  float ppm = 0.0;
  if (ratio <= 1.0) {
    ppm = 200.0 * ratio; // Udara normal ~200 ppm (Batas Waspada: 1000 ppm)
  } else {
    ppm = 200.0 * pow(ratio, 2.2);
  }
  if (ppm < 0.0 || isnan(ppm) || isinf(ppm)) ppm = 0.0;
  return ppm;
}

float getPPM_MQ136(int v) {
  if (R0_MQ136 <= 0.0) return 0.0;
  float rs = getRS(v);
  float ratio = R0_MQ136 / rs;
  float ppm = 0.0;
  if (ratio <= 1.0) {
    ppm = 0.8 * ratio; // Udara normal ~0.8 ppm (Batas Waspada: 5 ppm, Bahaya: 10 ppm)
  } else {
    ppm = 0.8 * pow(ratio, 2.5);
  }
  if (ppm < 0.0 || isnan(ppm) || isinf(ppm)) ppm = 0.0;
  return ppm;
}

// ======================
// 🔥 KALIBRASI
// ======================
void calibrateSensors() {
  Serial.println("Calibrating sensors... Please wait.");
  
  float sumMQ2 = 0, sumMQ4 = 0, sumMQ7 = 0, sumMQ135 = 0, sumMQ136 = 0;
  long sumRaw2 = 0, sumRaw4 = 0, sumRaw7 = 0, sumRaw135 = 0, sumRaw136 = 0;

  for (int i = 0; i < 300; i++) {
    int r2   = analogRead(MQ2_PIN);
    int r4   = analogRead(MQ4_PIN);
    int r7   = analogRead(MQ7_PIN);
    int r135 = analogRead(MQ135_PIN);
    int r136 = analogRead(MQ136_PIN);

    sumRaw2   += r2;
    sumRaw4   += r4;
    sumRaw7   += r7;
    sumRaw135 += r135;
    sumRaw136 += r136;

    sumMQ2   += getRS(r2);
    sumMQ4   += getRS(r4);
    sumMQ7   += getRS(r7);
    sumMQ135 += getRS(r135);
    sumMQ136 += getRS(r136);

    delay(100);
    if (i % 30 == 0) Serial.print(".");
  }
  Serial.println();

  R0_MQ2   = sumMQ2 / 300.0;
  R0_MQ4   = sumMQ4 / 300.0;
  R0_MQ7   = sumMQ7 / 300.0;
  R0_MQ135 = sumMQ135 / 300.0;
  R0_MQ136 = sumMQ136 / 300.0;

  // Failsafe: Jika R0 terlalu rendah, gunakan nilai default agar tidak error
  if (R0_MQ2 < 0.1) R0_MQ2 = 10.0;
  if (R0_MQ4 < 0.1) R0_MQ4 = 10.0;
  if (R0_MQ7 < 0.1) R0_MQ7 = 10.0;
  if (R0_MQ135 < 0.1) R0_MQ135 = 10.0;
  if (R0_MQ136 < 0.1) R0_MQ136 = 10.0;

  // 🛡️ DYNAMIC GUARDRAIL: Ambang batas alarm otomatis disesuaikan di atas baseline udara kamar
  int baseADC2   = sumRaw2 / 300;
  int baseADC4   = sumRaw4 / 300;
  int baseADC7   = sumRaw7 / 300;
  int baseADC135 = sumRaw135 / 300;
  int baseADC136 = sumRaw136 / 300;

  if (baseADC2 + 150 > MQ2_ADC_WARN)     { MQ2_ADC_WARN = baseADC2 + 150;     MQ2_ADC_DANGER = baseADC2 + 250; }
  if (baseADC4 + 150 > MQ4_ADC_WARN)     { MQ4_ADC_WARN = baseADC4 + 150;     MQ4_ADC_DANGER = baseADC4 + 250; }
  if (baseADC7 + 150 > MQ7_ADC_WARN)     { MQ7_ADC_WARN = baseADC7 + 150;     MQ7_ADC_DANGER = baseADC7 + 250; }
  if (baseADC135 + 150 > MQ135_ADC_WARN) { MQ135_ADC_WARN = baseADC135 + 150; MQ135_ADC_DANGER = baseADC135 + 250; }
  if (baseADC136 + 150 > MQ136_ADC_WARN) { MQ136_ADC_WARN = baseADC136 + 150; MQ136_ADC_DANGER = baseADC136 + 250; }

  // Batasi maksimal agar tidak melebihi skala 1023
  if (MQ2_ADC_DANGER > 950) MQ2_ADC_DANGER = 950;
  if (MQ4_ADC_DANGER > 950) MQ4_ADC_DANGER = 950;
  if (MQ7_ADC_DANGER > 950) MQ7_ADC_DANGER = 950;
  if (MQ135_ADC_DANGER > 950) MQ135_ADC_DANGER = 950;
  if (MQ136_ADC_DANGER > 950) MQ136_ADC_DANGER = 950;

  Serial.println("Calibration Done");
  Serial.print("Base ADC - MQ7: "); Serial.print(baseADC7); Serial.print(" | MQ136: "); Serial.println(baseADC136);
  Serial.print("R0 - MQ7: "); Serial.print(R0_MQ7); Serial.print(" | MQ136: "); Serial.println(R0_MQ136);
}
