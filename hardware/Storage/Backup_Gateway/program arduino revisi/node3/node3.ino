#include <WiFi.h>
#include <PubSubClient.h>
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
#define LORA_AUX 23

HardwareSerial mySerial(2);
LoRa_E22 e22ttl(&mySerial, LORA_AUX);


long lastLoraTime = 0;
int lastRSSI = 0;
/* =======================
   WIFI
   ======================= */
const char* ssid = "MinerSafe Enterprise";
const char* password = "minersafe";

/* =======================
   MQTT
   ======================= */
const char* mqtt_server = "192.168.100.169";
const int mqtt_port = 1883;

WiFiClient espClient;
PubSubClient client(espClient);

String clientIdStr = "MinerSafe_GW01_";

/* =======================
   BUFFER
   ======================= */
String buffer = "";

/* =======================
   MQTT RECONNECT
   ======================= */
void reconnectMQTT() {
  while (!client.connected()) {
    Serial.print("Connecting MQTT...");
    lcd.setCursor(0, 1);
    lcd.print("Connecting...   ");

    if (client.connect(clientIdStr.c_str())) {
      Serial.println("CONNECTED");
      lcd.setCursor(0, 1);
      lcd.print("MQTT Connected ");
    } else {
      Serial.print("FAILED rc=");
      Serial.println(client.state());
      delay(3000);
    }
  }
}

/* =======================
   PROCESS DATA
   ======================= */
void processData(String incoming) {

  incoming.trim();
  Serial.println("RAW: " + incoming);

  int startIdx = incoming.indexOf('#');
  if (startIdx == -1) {
    Serial.println("NO START FRAME");
    return;
  }

  incoming = incoming.substring(startIdx + 1);
  Serial.println("CLEAN: " + incoming);

  String parts[15];
  int index = 0;

  int start = 0;
  for (int i = 0; i < incoming.length(); i++) {
    if (incoming[i] == ',' || i == incoming.length() - 1) {
      int end = (i == incoming.length() - 1) ? i + 1 : i;
      parts[index++] = incoming.substring(start, end);
      start = i + 1;
    }
  }

  if (index < 8) {
    Serial.println("FORMAT SALAH");
    return;
  }

  String nodeID = parts[0];

  float mq2 = parts[2].toFloat();
  float mq4 = parts[3].toFloat();
  float mq7 = parts[4].toFloat();
  float mq135 = parts[5].toFloat();
  float mq136 = parts[6].toFloat();
  int sos = parts[7].toInt();

  int vib = 0;
  int rssi = 0;

  lastRSSI = rssi;
  lastLoraTime = millis();

  for (int i = 8; i < index; i++) {
    if (parts[i].startsWith("VIB:")) {
      vib = parts[i].substring(4).toInt();
    }
    if (parts[i].startsWith("RSSI:")) {
      rssi = parts[i].substring(5).toInt();
    }
  }

  String payload = "{";
  payload += "\"gateway_id\":\"GW01\",";
  payload += "\"node_id\":\"" + nodeID + "\",";
  payload += "\"mq2_ppm\":" + String(mq2, 2) + ",";
  payload += "\"mq4_ppm\":" + String(mq4, 2) + ",";
  payload += "\"mq7_ppm\":" + String(mq7, 2) + ",";
  payload += "\"mq135_ppm\":" + String(mq135, 2) + ",";
  payload += "\"mq136_ppm\":" + String(mq136, 2) + ",";
  payload += "\"vibration\":" + String(vib) + ",";
  payload += "\"sos\":" + String(sos) + ",";
  payload += "\"rssi\":" + String(rssi) + ",";
  payload += "\"timestamp\":" + String(millis());
  payload += "}";

  String topic = "minersafe/helmet/" + nodeID;

  Serial.println("MQTT → " + topic);
  Serial.println(payload);

  client.publish(topic.c_str(), payload.c_str());

  // 🔥 UPDATE LCD SAAT DATA MASUK
  lcd.setCursor(0, 1);
  lcd.print("RSSI:");
  lcd.print(rssi);
  lcd.print(" dBm");

  if (sos == 1) {
    client.publish("minersafe/alarm", "SOS");
  }

  if (vib == 1) {
    client.publish("minersafe/alarm", "VIB");
  }
}

/* =======================
   SETUP
   ======================= */
void setup() {

  Serial.begin(115200);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("GATEWAY");
  lcd.setCursor(0, 1);
  lcd.print("Connecting...");

  // LoRa
  mySerial.begin(9600, SERIAL_8N1, LORA_RX, LORA_TX);
  e22ttl.begin();

  // WiFi
  WiFi.begin(ssid, password);
  Serial.print("Connecting WiFi");

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWiFi CONNECTED");

  // MQTT
  client.setServer(mqtt_server, mqtt_port);
  client.setBufferSize(512);

  randomSeed(micros());
  clientIdStr += String(random(0xffff), HEX);

  Serial.println("Gateway READY");
}

/* =======================
   LOOP
   ======================= */
void loop() {

  if (!client.connected()) {
    reconnectMQTT();
  }
  client.loop();

  // STATUS LORA TIMEOUT
  // ======================
  if (millis() - lastLoraTime > 5000) {
    lcd.setCursor(0, 1);
    lcd.print("Connecting...  ");
  }

  // ======================
  // BACA DATA LORA (E22)
  // ======================
  if (e22ttl.available() > 1) {

    ResponseContainer rc = e22ttl.receiveMessage();
    if (rc.status.code == 1) {

      String incoming = rc.data;
      processData(incoming);
    }
  }
}