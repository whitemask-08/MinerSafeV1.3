#include <Wire.h>
#include <LiquidCrystal_I2C.h>

/**
 * FILE UJI COBA LCD - NODE 2 (REPEATER)
 * ------------------------------------
 * Setting sesuai konfigurasi Node 2:
 * - Address: 0x27
 * - Size: 16x2
 * - SDA: GPIO 21 (ESP32 Default)
 * - SCL: GPIO 22 (ESP32 Default)
 */

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  // Inisialisasi Serial untuk debugging
  Serial.begin(115200);
  Serial.println("LCD Test Node 2 - Starting...");

  // Inisialisasi LCD
  lcd.init();
  lcd.backlight();

  // Tampilkan pesan Hello
  lcd.setCursor(0, 0);
  lcd.print("HELLO MINERSAFE");
  
  lcd.setCursor(0, 1);
  lcd.print("LCD TEST OK!");

  Serial.println("LCD should display HELLO now.");
}

void loop() {
  // Kedipkan backlight setiap 2 detik untuk memastikan LCD merespon
  lcd.backlight();
  delay(2000);
  lcd.noBacklight();
  delay(500);
  lcd.backlight();
  delay(2000);
}
