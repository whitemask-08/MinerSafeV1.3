#include <WiFi.h>
#define MQTT_VERSION MQTT_VERSION_3_1_1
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
unsigned long lastWiFiAttempt = 0;
unsigned long lastMqttAttempt = 0;
const unsigned long wifiReconnectInterval = 5000;
const unsigned long mqttReconnectInterval = 3000;

/* =======================
   WIFI
   ======================= */
const char* ssid = "MinerSafe Enterprise";
const char* password = "minersafe";

/* =======================
   MQTT
   ======================= */
const char* mqtt_server = "192.168.137.1";
const int mqtt_port = 1883;

WiFiClient espClient;
PubSubClient client(espClient);

static char clientId[24] = {0};
static bool clientIdReady = false;

/* =======================
   BUFFER
   ======================= */
String buffer = "";

/* =======================
   MQTT RECONNECT
   ======================= */
static void makeClientId(char* out, size_t outLen) {
  uint8_t mac[6] = {0};
  WiFi.macAddress(mac);
  uint64_t chip = ESP.getEfuseMac();
  uint32_t rnd = (uint32_t)(chip ^ (chip >> 32) ^ micros());
  snprintf(out, outLen, "MSGW_%02X%02X%02X_%08lX", mac[3], mac[4], mac[5], (unsigned long)rnd);
  out[outLen - 1] = '\0';
}

static void printClientIdDebug(const char* id) {
  size_t len = strlen(id);
  Serial.print("ClientID len=");
  Serial.print(len);
  Serial.print(" str=");
  Serial.println(id);
  Serial.print("ClientID hex=");
  for (size_t i = 0; i < len; i++) {
    uint8_t b = (uint8_t)id[i];
    if (b < 16) Serial.print('0');
    Serial.print(b, HEX);
    if (i + 1 < len) Serial.print(' ');
  }
  Serial.println();
}

static void tryConnectMQTT() {
  if (client.connected()) return;
  if (WiFi.status() != WL_CONNECTED) return;
  unsigned long now = millis();
  if (now - lastMqttAttempt < mqttReconnectInterval) return;
  lastMqttAttempt = now;

  Serial.print("Connecting MQTT...");
  lcd.setCursor(0, 1);
  lcd.print("MQTT Connecting");

  if (!clientIdReady) {
    makeClientId(clientId, sizeof(clientId));
    clientIdReady = true;
  }

  printClientIdDebug(clientId);

  if (client.connect(clientId)) {
    Serial.println("CONNECTED");
    lcd.setCursor(0, 1);
    lcd.print("MQTT Connected ");
  } else {
    Serial.print("FAILED rc=");
    Serial.println(client.state());
    if (client.state() == 2) {
      makeClientId(clientId, sizeof(clientId));
      printClientIdDebug(clientId);
      if (client.connect(clientId)) {
        Serial.println("CONNECTED");
        lcd.setCursor(0, 1);
        lcd.print("MQTT Connected ");
      } else {
        Serial.print("FAILED rc=");
        Serial.println(client.state());
      }
    }
  }
}

static void startWiFi(bool force) {
  unsigned long now = millis();
  if (!force && (now - lastWiFiAttempt < wifiReconnectInterval)) return;
  lastWiFiAttempt = now;

  WiFi.mode(WIFI_STA);
  WiFi.persistent(false);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.disconnect(true);
  delay(100);
  WiFi.begin(ssid, password);

  Serial.print("WiFi begin: ");
  Serial.println(ssid);
  lcd.setCursor(0, 1);
  lcd.print("WiFi Connecting");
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
  String loc = "";
  String firstReceiver = "";

  lastRSSI = rssi;
  lastLoraTime = millis();

  for (int i = 8; i < index; i++) {
    if (parts[i].startsWith("VIB:")) {
      vib = parts[i].substring(4).toInt();
    }
    if (parts[i].startsWith("RSSI:")) {
      rssi = parts[i].substring(5).toInt();
    }
    if (parts[i].startsWith("LOC:")) {
      loc = parts[i].substring(4);
      loc.trim();
    }
    if (parts[i].startsWith("FR:")) {
      firstReceiver = parts[i].substring(3);
      firstReceiver.trim();
    }
  }

  String location = firstReceiver.length() > 0 ? firstReceiver : loc;
  location.trim();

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
  payload += "\"location\":\"" + location + "\",";
  payload += "\"first_receiver_node_id\":\"" + location + "\",";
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
  startWiFi(true);

  // MQTT
  client.setServer(mqtt_server, mqtt_port);
  client.setBufferSize(512);

  makeClientId(clientId, sizeof(clientId));
  clientIdReady = true;
  printClientIdDebug(clientId);

  Serial.println("Gateway READY");
}

/* =======================
   LOOP
   ======================= */
void loop() {

  if (WiFi.status() != WL_CONNECTED) {
    startWiFi(false);
  } else {
    tryConnectMQTT();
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
