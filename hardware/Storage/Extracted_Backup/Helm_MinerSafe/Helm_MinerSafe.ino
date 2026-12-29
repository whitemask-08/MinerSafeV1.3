#include "LoRa_E22.h"
#include <SoftwareSerial.h>

// ======================
// LORA
// ======================
SoftwareSerial mySerial(10, 11);
LoRa_E22 e22ttl(&mySerial, 4);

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
// TIMING
// ======================
unsigned long lastSend = 0;
const int interval = 2000;
unsigned long lastEmergencySend = 0;
const int emergencyCooldown = 300;
unsigned long lastSosPressTime = 0;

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

const float MQ4_WARN_THRESHOLD = 2000;
const float MQ7_WARN_THRESHOLD = 400;
const float MQ136_WARN_THRESHOLD = 20;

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

  calibrateSensors();

  Serial.println("Node1 Ready (FINAL GAS + LED)");
}

// ======================
// LOOP
// ======================
void loop() {

  // ======================
  // 🔹 TERIMA VIB
  // ======================
  if (e22ttl.available() > 1) {

    ResponseContainer rc = e22ttl.receiveMessage();

    if (rc.status.code == 1) {

      String data = rc.data;

      Serial.print("RX: ");
      Serial.println(data);

      if (data.indexOf("VIB,1") != -1) {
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
  // 🔹 BACA SENSOR GAS
  // ======================
  float mq2 = getPPM_MQ2(analogRead(MQ2_PIN));
  float mq4 = getPPM_MQ4(analogRead(MQ4_PIN));
  float mq7 = getPPM_MQ7(analogRead(MQ7_PIN));
  float mq135 = getPPM_MQ135(analogRead(MQ135_PIN));
  float mq136 = getPPM_MQ136(analogRead(MQ136_PIN));

  // ======================
  // 🔥 DETEKSI GAS
  // ======================
  gasDanger = false;
  gasWarning = false;

  if (mq4 > MQ4_WARN_THRESHOLD || mq7 > MQ7_WARN_THRESHOLD || mq136 > MQ136_WARN_THRESHOLD) {
    gasWarning = true;
  }

  if (mq4 > 5000) {
    gasDanger = true;
    Serial.println("DANGER: CH4");
  }

  if (mq7 > 1000) {
    gasDanger = true;
    Serial.println("DANGER: CO");
  }

  if (mq136 > 50) {
    gasDanger = true;
    Serial.println("DANGER: H2S");
  }

  if (gasDanger && !lastGasDanger) {
    Serial.println("ALARM: GAS");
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

    int sos = sosActive ? 1 : 0;
    String data = "1,GAS," + String(mq2) + "," + String(mq4) + "," + String(mq7) + "," + String(mq135) + "," + String(mq136) + "," + String(sos);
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
// 🔥 SEND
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
  float voltage = v * (5.0 / 1023.0);
  float RL = 10.0;
  return ((5.0 - voltage) / voltage) * RL;
}

float getPPM_MQ2(int v) {
  return pow(10, ((log10(getRS(v) / R0_MQ2) - 0.08) / -0.45));
}
float getPPM_MQ4(int v) {
  return pow(10, ((log10(getRS(v) / R0_MQ4) - 0.38) / -0.47));
}
float getPPM_MQ7(int v) {
  return pow(10, ((log10(getRS(v) / R0_MQ7) - 0.77) / -0.38));
}
float getPPM_MQ135(int v) {
  return pow(10, ((log10(getRS(v) / R0_MQ135) - 0.42) / -0.48));
}
float getPPM_MQ136(int v) {
  return pow(10, ((log10(getRS(v) / R0_MQ136) - 0.30) / -0.40));
}

// ======================
// 🔥 KALIBRASI
// ======================
void calibrateSensors() {

  Serial.println("Calibrating...");

  for (int i = 0; i < 50; i++) {
    R0_MQ2 += getRS(analogRead(MQ2_PIN));
    R0_MQ4 += getRS(analogRead(MQ4_PIN));
    R0_MQ7 += getRS(analogRead(MQ7_PIN));
    R0_MQ135 += getRS(analogRead(MQ135_PIN));
    R0_MQ136 += getRS(analogRead(MQ136_PIN));
    delay(200);
  }

  R0_MQ2 /= 50;
  R0_MQ4 /= 50;
  R0_MQ7 /= 50;
  R0_MQ135 /= 50;
  R0_MQ136 /= 50;

  Serial.println("Calibration Done");
}
