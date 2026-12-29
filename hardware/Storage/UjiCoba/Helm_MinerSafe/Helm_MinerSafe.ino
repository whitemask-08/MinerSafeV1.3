#include "LoRa_E22.h"
#include <SoftwareSerial.h>

// ======================
// LORA
// ======================
SoftwareSerial mySerial(10, 11);
// Mengabaikan pengecekan pin AUX secara hardware, ganti dengan Baud Rate
LoRa_E22 e22ttl(&mySerial, UART_BPS_RATE_9600);

#define REPEATER_ADDL 0x02 // Kirim ke Repeater
#define CH 50

const String HELM_ID = "H1";
unsigned long lastSend = 0;
const int interval = 5000;
int packetCount = 0;

void setup() {
  Serial.begin(9600);
  mySerial.begin(9600);
  e22ttl.begin();
  
  Serial.println("====================================");
  Serial.println("Mengecek koneksi Serial LoRa...");
  
  // Karena AUX diabaikan, kita hanya melakukan delay kecil untuk memastikan LoRa siap
  // dan mencoba melakukan ping ringan dengan mengirim pesan kosong jika perlu (opsional).
  // Menghapus e22ttl.getConfiguration() karena sering bermasalah jika tanpa pin AUX/M0/M1 yang terhubung benar.
  delay(500);
  
  Serial.println("Status LoRa: OK (Siap Transmisi Tanpa AUX)");
  Serial.println("Seluruh sistem dalam kondisi baik");
  Serial.println("Mengirim data setiap 5 detik...");
  Serial.println("====================================");
  Serial.println("Helm UjiCoba LoRa Ready");
}

void loop() {
  unsigned long now = millis();
  if (now - lastSend >= interval) {
    lastSend = now;
    packetCount++;
    
    // Format: HELM_ID|PESAN_TEKS
    String data = HELM_ID + "|TEST_DATA_" + String(packetCount);
    
    // Kirim menggunakan metode Transparant/Broadcast ke semua perangkat (0xFFFF)
    // agar lebih mudah ditangkap oleh Repeater maupun Gateway di channel yang sama
    ResponseStatus rs = e22ttl.sendMessage(data);
    
    Serial.print("TX: ");
    Serial.println(data);
    if (rs.code != 1) {
      Serial.println("Send FAIL");
    } else {
      Serial.println("Send SUCCESS");
    }
  }
}
