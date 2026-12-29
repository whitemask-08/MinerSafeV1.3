#include "LoRa_E22.h"
#if !defined(ARDUINO_ARCH_ESP32)
#include <SoftwareSerial.h>
#endif
#include <LiquidCrystal_I2C.h>
#include <Wire.h>

// ======================
// LCD
// ======================
LiquidCrystal_I2C lcd(0x27, 16, 2);

// ======================
// LORA
// ======================
#if defined(ARDUINO_ARCH_ESP32)
#define LORA_RX 16
#define LORA_TX 17
#define LORA_AUX 23
HardwareSerial mySerial(2);
LoRa_E22 e22ttl(&mySerial, LORA_AUX);
#else
#define LORA_RX 10
#define LORA_TX 11
SoftwareSerial mySerial(LORA_RX, LORA_TX);
LoRa_E22 e22ttl(&mySerial);
#endif

// ======================
// PIN
// ======================
#define SW420_PIN 4

#define NODE1_ADDL 0x01
#define NODE3_ADDL 0x03
#define CH 50
const char *REPEATER_NODE = "posA";

// ======================
// VIB CONFIG
// ======================
bool vibSent = false;
unsigned long lastVibSend = 0;
const int vibDelay = 500;

bool vibActive = false;
unsigned long vibStart = 0;

// 🔥 IGNORE SAAT BOOT
unsigned long startTime = 0;
const unsigned long ignoreTime = 3000;

// ======================
// DATA
// ======================
int sosStatus = 0;
int vibStatus = 0;
int rssiValue = 0;

unsigned long lastLCDUpdate = 0;
const unsigned long lcdInterval = 500; // Update setiap 500ms agar tidak flicker

// ======================
// SETUP
// ======================
void setup() {
  Serial.begin(115200);

#if defined(ARDUINO_ARCH_ESP32)
  mySerial.begin(9600, SERIAL_8N1, LORA_RX, LORA_TX);
#else
  mySerial.begin(9600);
#endif
  e22ttl.begin();

  pinMode(SW420_PIN, INPUT_PULLUP);

  lcd.init();
  lcd.backlight();

  lcd.setCursor(0, 0);
  lcd.print("REPEATER");

  startTime = millis();

  Serial.println("Node2 Ready (FINAL FIX)");
}

// ======================
// LOOP
// ======================
void loop() {

  // ======================
  // 📳 DETEKSI GETARAN
  // ======================
  detectVibration();
  // ======================
  // 🔔 KIRIM VIB LANGSUNG (REALTIME)
  // ======================
  if (vibActive && !vibSent) {
    // VIB dikirim ke Node1 (Helm) secara point-to-point
    sendToNode(NODE1_ADDL, "2,VIB,1\n");
    Serial.println("SEND VIB TO NODE1");

    vibSent = true;
  }

  // reset flag saat sudah OFF
  if (!vibActive) {
    vibSent = false;
  }

  // ======================
  // 📡 TERIMA LORA
  // ======================
  if (e22ttl.available() > 1) {

    ResponseContainer rc = e22ttl.receiveMessageRSSI();

    if (rc.status.code == 1) {

      String data = rc.data;
      data.trim();
      int rssi_dbm = -256 + rc.rssi;
      if (rc.rssi == 10)
        rssi_dbm = 0; // Failsafe jika hardware tidak disetting mengirim RSSI

      Serial.println("===== RX NODE1 =====");
      Serial.println(data);

      Serial.print("RSSI: ");
      Serial.println(rssi_dbm);

      parseCSV(data, rssi_dbm);

      vibStatus = vibActive ? 1 : 0;

      // ======================
      // 🔁 FORWARD BROADCAST
      // ======================
      String forwardBase = data;
      int startIdx = forwardBase.indexOf('#');
      if (startIdx != -1) {
        forwardBase = forwardBase.substring(startIdx + 1);
      }
      forwardBase.trim();

      bool hasVib = forwardBase.indexOf("VIB:") != -1;
      bool hasRssi = forwardBase.indexOf("RSSI:") != -1;
      bool hasLoc = forwardBase.indexOf("LOC:") != -1;
      bool hasFr = forwardBase.indexOf("FR:") != -1;

      // Jika data sudah di-forward oleh repeater lain (sudah ada tag FR:),
      // abaikan agar tidak terjadi loop berulang
      if (hasFr) {
        Serial.println("Data sudah diforward repeater lain. Diabaikan.");
        return;
      }

      if (!hasVib)
        forwardBase += ",VIB:" + String(vibStatus);
      if (!hasRssi)
        forwardBase += ",RSSI:" + String(rssi_dbm);
      if (!hasLoc)
        forwardBase += ",LOC:" + String(REPEATER_NODE);
      if (!hasFr)
        forwardBase += ",FR:" + String(REPEATER_NODE);

      String forwardData = "#" + forwardBase + "\n";
      sendToNode(NODE3_ADDL, forwardData);

      Serial.println("===== FORWARD TO NODE3 =====");
      Serial.println(forwardData);

      // ======================
      // 🔔 KIRIM VIB KE NODE1
      // ======================
    }
  }

  if (millis() - lastLCDUpdate > lcdInterval) {
    updateLCD();
    lastLCDUpdate = millis();
  }
}

// ======================
// 🔥 DETEKSI GETARAN FINAL
// ======================
void detectVibration() {

  // ⛔ ignore saat awal nyala
  if (millis() - startTime < ignoreTime)
    return;

  static bool initialized = false;
  static int lastState;
  static unsigned long lastPulseTime = 0;
  static bool everHigh = false;

  int state = digitalRead(SW420_PIN); // HIGH=diam, LOW=getar

  // ======================
  // INIT AWAL (hindari trigger palsu)
  // ======================
  if (!initialized) {
    lastState = state;
    initialized = true;
    return;
  }

  // ======================
  // TRACK apakah pernah HIGH
  // ======================
  if (state == HIGH) {
    everHigh = true;
  }

  // ======================
  // 🔥 DETEKSI GETARAN (EDGE)
  // ======================
  if (everHigh && state == LOW && lastState == HIGH) {

    lastPulseTime = millis();

    if (!vibActive && millis() - lastVibSend > vibDelay) {
      vibActive = true;
      vibStart = millis();
      lastVibSend = millis();

      Serial.println("VIB DETECTED!");
    }
  }

  lastState = state;

  // ======================
  // 🔥 AUTO OFF NORMAL
  // ======================
  if (vibActive && millis() - lastPulseTime > 3000 && state == HIGH) {
    vibActive = false;
    Serial.println("VIB OFF");
  }

  // ======================
  // 🔥 FAILSAFE (jika sensor macet LOW)
  // ======================
  if (vibActive && millis() - vibStart > 5000) {
    vibActive = false;
    Serial.println("FORCE RESET VIB");
  }
}

// ======================
// 🔥 KIRIM DATA POINT-TO-POINT
// ======================
void sendToNode(byte address, String msg) {
  ResponseStatus rs = e22ttl.sendFixedMessage(0x00, address, CH, msg);

  if (rs.code == 1) {
    Serial.print("Send OK -> ");
    Serial.println(address);
  } else {
    Serial.println("Send FAIL");
  }
}

// ======================
// 🔥 PARSE CSV
// ======================
void parseCSV(String data, int rssi) {

  String parts[30];
  int index = 0;

  int start = 0;
  for (int i = 0; i < data.length(); i++) {
    if (data[i] == ',' || i == data.length() - 1) {

      int end = (i == data.length() - 1) ? i + 1 : i;
      if (index < 30) {
        parts[index++] = data.substring(start, end);
      } else {
        break; // Mencegah buffer overflow jika data melebihi batas array
      }
      start = i + 1;
    }
  }

  if (index >= 8) {
    sosStatus = parts[7].toInt();
    rssiValue = rssi;

    Serial.print("SOS: ");
    Serial.println(sosStatus);
  }
}

// ======================
// 🔥 LCD
// ======================
void updateLCD() {
  lcd.setCursor(0, 0);
  lcd.print("RPTR: ");
  lcd.print(REPEATER_NODE);
  lcd.print("      "); // Clear sisa baris

  lcd.setCursor(0, 1);
  lcd.print("S:");
  lcd.print(sosStatus);
  lcd.print(" V:");
  lcd.print(vibActive ? 1 : 0);
  lcd.print(" RSSI:");
  lcd.print(rssiValue);
  lcd.print("    "); // Clear sisa baris
}
