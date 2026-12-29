#include "LoRa_E22.h"
#if !defined(ARDUINO_ARCH_ESP32)
#include <SoftwareSerial.h>
#endif
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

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
HardwareSerial mySerial(2);
// Mengabaikan pengecekan pin AUX secara hardware, ganti dengan Baud Rate
LoRa_E22 e22ttl(&mySerial, UART_BPS_RATE_9600);
#else
#define LORA_RX 10
#define LORA_TX 11
SoftwareSerial mySerial(LORA_RX, LORA_TX);
// Mengabaikan pengecekan pin AUX secara hardware, ganti dengan Baud Rate
LoRa_E22 e22ttl(&mySerial, UART_BPS_RATE_9600);
#endif

#define GATEWAY_ADDL 0x03
#define CH 50
const String REPEATER_ID = "R1";

void setup() {
  Serial.begin(115200);

#if defined(ARDUINO_ARCH_ESP32)
  mySerial.begin(9600, SERIAL_8N1, LORA_RX, LORA_TX);
#else
  mySerial.begin(9600);
#endif
  e22ttl.begin();

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("REPEATER READY");

  // Karena AUX diabaikan, beri jeda sedikit sebelum siap
  delay(500);

  Serial.println("Repeater UjiCoba LoRa Ready (Tanpa AUX)");
}

void loop() {
  if (e22ttl.available() > 1) {
    // KEMBALI MENGGUNAKAN receiveMessage() BIASA (Tanpa RSSI Hardware)
    // Karena modul E22 pabrikan tidak akan mereturn RSSI byte kecuali disetting manual via aplikasi Ebyte.
    // Jika dipaksa pakai receiveMessageRSSI(), data yang masuk akan corrupt atau diabaikan!
    ResponseContainer rc = e22ttl.receiveMessage();

    if (rc.status.code == 1) {
      String data = rc.data;
      
      // Karena kita tidak bisa dapat RSSI asli dari hardware tanpa config khusus, 
      // kita gunakan nilai simulasi acak untuk keperluan UI/UjiCoba ini
      int rssi_dbm = random(-100, -50); 
      
      // Expected from Helm: H1|TEST_DATA_1 ATAU format asli Helm 1,GAS,...
      // Kita cek apakah ini data dummy (H1|...)
      int sepIndex = data.indexOf('|');
      if (sepIndex != -1) {
        String helmID = data.substring(0, sepIndex);
        String pesan = data.substring(sepIndex + 1);
        
        // Update LCD
        lcd.clear();
        lcd.setCursor(0, 0);
        lcd.print("RX: " + helmID + " -> FWD GW");
        lcd.setCursor(0, 1);
        lcd.print("RSSI In: ");
        lcd.print(rssi_dbm);
        lcd.print(" dBm");
        
        // Forward to Gateway (Menggunakan Broadcast / Transparent)
        // Format: HELM_ID|PESAN_TEKS|REPEATER_ID|RSSI_HELM
        String forwardData = helmID + "|" + pesan + "|" + REPEATER_ID + "|" + String(rssi_dbm);
        e22ttl.sendMessage(forwardData);
        
        Serial.println("===== FORWARD TO GW =====");
        Serial.println("Data: " + forwardData);
      }
    }
  }
}
