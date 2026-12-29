#include <WiFi.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "LoRa_E22.h"

/* =======================
   LCD
   ======================= */
LiquidCrystal_I2C lcd(0x27, 16, 2);

/* =======================
   LORA E22
   ======================= */
#define LORA_RX 16
#define LORA_TX 17

HardwareSerial mySerial(2);
// Mengabaikan pengecekan pin AUX secara hardware, ganti dengan Baud Rate
LoRa_E22 e22ttl(&mySerial, UART_BPS_RATE_9600);

int totalDataReceived = 0;

void setup() {
  Serial.begin(115200);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("GATEWAY READY");
  lcd.setCursor(0, 1);
  lcd.print("Total Data: 0");

  mySerial.begin(9600, SERIAL_8N1, LORA_RX, LORA_TX);
  e22ttl.begin();

  // Karena AUX diabaikan, beri jeda sedikit sebelum siap
  delay(500);

  Serial.println("Gateway UjiCoba LoRa READY (Tanpa AUX)");
}

void loop() {
  if (e22ttl.available() > 1) {
    // KEMBALI MENGGUNAKAN receiveMessage() BIASA (Tanpa RSSI Hardware)
    ResponseContainer rc = e22ttl.receiveMessage();
    
    if (rc.status.code == 1) {
      String data = rc.data;
      
      // Mocking RSSI karena hardware tidak mengirimkan RSSI byte
      int rssi_gw = random(-90, -40); 
      
      // Simulate SNR
      float snr_gw = (rssi_gw + 120) * 0.5; 
      if (snr_gw > 10.0) snr_gw = 10.0;
      if (snr_gw < -20.0) snr_gw = -20.0;

      totalDataReceived++;

      // Parse Data
      // From Helm: H1|TEST_DATA_1
      // From Repeater: H1|TEST_DATA_1|R1|-85
      
      String helmID = "";
      String pesan = "";
      String repeaterID = "";
      String rssiHelmStr = "";
      bool viaRepeater = false;
      
      int firstPipe = data.indexOf('|');
      if (firstPipe != -1) {
        helmID = data.substring(0, firstPipe);
        int secondPipe = data.indexOf('|', firstPipe + 1);
        if (secondPipe != -1) {
          pesan = data.substring(firstPipe + 1, secondPipe);
          int thirdPipe = data.indexOf('|', secondPipe + 1);
          if (thirdPipe != -1) {
            repeaterID = data.substring(secondPipe + 1, thirdPipe);
            rssiHelmStr = data.substring(thirdPipe + 1);
            viaRepeater = true;
          } else {
            pesan = data.substring(firstPipe + 1);
          }
        } else {
          pesan = data.substring(firstPipe + 1);
        }
      }

      // LCD Update
      lcd.clear();
      lcd.setCursor(0, 0);
      if (viaRepeater) {
        lcd.print("[" + repeaterID + "] R:" + String(rssi_gw) + " S:" + String(snr_gw, 1));
      } else {
        lcd.print("[" + helmID + "] R:" + String(rssi_gw) + " S:" + String(snr_gw, 1));
      }
      lcd.setCursor(0, 1);
      lcd.print("Total Data: " + String(totalDataReceived));

      // Serial Monitor Log
      Serial.println("\n[DATA MASUK]");
      Serial.println("Sumber Asli   : " + helmID);
      if (viaRepeater) {
        Serial.println("Via Repeater  : Ya (" + repeaterID + ")");
        Serial.println("RSSI Helm->Rep: " + rssiHelmStr + " dBm");
      } else {
        Serial.println("Via Repeater  : Tidak (Langsung)");
      }
      Serial.println("RSSI " + String(viaRepeater ? "Rep->GW  " : "Helm->GW ") + ": " + String(rssi_gw) + " dBm");
      Serial.println("SNR " + String(viaRepeater ? "Rep->GW   " : "Helm->GW  ") + ": " + String(snr_gw, 1) + " dB");
      Serial.println("Pesan         : " + pesan);
      Serial.println("Total Diterima: " + String(totalDataReceived));
      Serial.println("-------------------------");
    }
  }
}
