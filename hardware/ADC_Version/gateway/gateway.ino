#include <WiFi.h>
#define MQTT_VERSION MQTT_VERSION_3_1_1
#include "LoRa_E22.h"
#include <LiquidCrystal_I2C.h>
#include <PubSubClient.h>
#include <Wire.h>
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
const char *ssid = "MinerSafe Enterprise";
const char *password = "minersafe";

#include <WiFiUdp.h>
WiFiUDP udp;
const unsigned int udpPort = 41234;
char mqtt_server[40] = "192.168.137.1";
const int mqtt_port = 1883;

WiFiClient espClient;
PubSubClient client(espClient);

static char clientId[24] = {0};
static bool clientIdReady = false;

/* =======================
   DEDUPLIKASI LORA PER-NODE (Node 1..200)
   ======================= */
unsigned long lastMsgCounters[201] = {0};
int mqttFailCount = 0;

/* =======================
   MQTT RECONNECT
   ======================= */
static void makeClientId(char *out, size_t outLen) {
  uint8_t mac[6] = {0};
  WiFi.macAddress(mac);
  uint64_t chip = ESP.getEfuseMac();
  uint32_t rnd = (uint32_t)(chip ^ (chip >> 32) ^ micros());
  snprintf(out, outLen, "MSGW_%02X%02X%02X_%08lX", mac[3], mac[4], mac[5],
           (unsigned long)rnd);
  out[outLen - 1] = '\0';
}

static void printClientIdDebug(const char *id) {
  size_t len = strlen(id);
  Serial.print("ClientID len=");
  Serial.print(len);
  Serial.print(" str=");
  Serial.println(id);
  Serial.print("ClientID hex=");
  for (size_t i = 0; i < len; i++) {
    uint8_t b = (uint8_t)id[i];
    if (b < 16)
      Serial.print('0');
    Serial.print(b, HEX);
    if (i + 1 < len)
      Serial.print(' ');
  }
  Serial.println();
}

static void tryConnectMQTT() {
  if (client.connected())
    return;
  if (WiFi.status() != WL_CONNECTED)
    return;
  unsigned long now = millis();
  if (now - lastMqttAttempt < mqttReconnectInterval)
    return;
  lastMqttAttempt = now;

  Serial.print("Connecting MQTT...");
  Serial.println(mqtt_server);
  lcd.setCursor(0, 1);
  lcd.print("Connecting MQTT ");

  if (!clientIdReady) {
    makeClientId(clientId, sizeof(clientId));
    clientIdReady = true;
  }

  printClientIdDebug(clientId);

  if (client.connect(clientId)) {
    Serial.println("MQTT: CONNECTED");
    lcd.setCursor(0, 1);
    lcd.print("MQTT Connected ");
  } else {
    Serial.print("MQTT: FAILED rc=");
    Serial.println(client.state());
    if (client.state() == 2) {
      makeClientId(clientId, sizeof(clientId));
      printClientIdDebug(clientId);
      if (client.connect(clientId)) {
        Serial.println("MQTT: CONNECTED");
        lcd.setCursor(0, 1);
        lcd.print("MQTT Connected ");
      } else {
        Serial.print("MQTT: FAILED rc=");
        Serial.println(client.state());
      }
    }
  }
}

static void startWiFi(bool force) {
  unsigned long now = millis();
  if (!force && (now - lastWiFiAttempt < wifiReconnectInterval))
    return;
  lastWiFiAttempt = now;

  WiFi.mode(WIFI_STA);
  WiFi.persistent(false);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.disconnect(true);
  delay(100);
  WiFi.begin(ssid, password);

  Serial.print("Connecting WiFi...");
  Serial.println(ssid);
  lcd.setCursor(0, 1);
  lcd.print("Connecting WiFi ");
}

bool isWaitingData = false;

/* =======================
   PROCESS DATA
   ======================= */
void processData(String incoming, int gateway_rssi) {
  isWaitingData = false;
  incoming.trim();
  Serial.println("RAW: " + incoming);

  int startIdx = incoming.indexOf('#');
  if (startIdx == -1) {
    Serial.println("NO START FRAME");
    return;
  }

  incoming = incoming.substring(startIdx + 1);
  Serial.println("CLEAN: " + incoming);

  String parts[30];
  int index = 0;

  int start = 0;
  for (int i = 0; i < incoming.length(); i++) {
    if (incoming[i] == ',' || i == incoming.length() - 1) {
      int end = (i == incoming.length() - 1) ? i + 1 : i;
      if (index < 30) {
        parts[index++] = incoming.substring(start, end);
      } else {
        break; // Mencegah buffer overflow jika data melebihi batas array
      }
      start = i + 1;
    }
  }

  if (index < 8) {
    Serial.println("FORMAT SALAH");
    return;
  }

  // Sanitasi nodeID dengan validasi numerik terhadap noise LoRa
  int nodeNum = parts[0].toInt();
  if (nodeNum <= 0 || nodeNum > 200) {
    Serial.println("❌ INVALID NODE ID (Corrupted packet or out of range)");
    return;
  }
  String node = String(nodeNum);

  float mq2 = parts[2].toFloat();
  float mq4 = parts[3].toFloat();
  float mq7 = parts[4].toFloat();
  float mq135 = parts[5].toFloat();
  float mq136 = parts[6].toFloat();
  int sos = parts[7].toInt();

  // Cek jika sensor error dan mereturn "nan"
  if (isnan(mq2))
    mq2 = 0.0;
  if (isnan(mq4))
    mq4 = 0.0;
  if (isnan(mq7))
    mq7 = 0.0;
  if (isnan(mq135))
    mq135 = 0.0;
  if (isnan(mq136))
    mq136 = 0.0;

  int vib = 0;
  int rssi = 0;
  String loc = "";
  String firstReceiver = "";
  unsigned long msgCounter = 0;
  lastLoraTime = millis();

  // Variabel penampung nilai Tegangan (Volt)
  float volt2 = 0.0;
  float volt4 = 0.0;
  float volt7 = 0.0;
  float volt135 = 0.0;
  float volt136 = 0.0;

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
    if (parts[i].startsWith("MSG:")) {
      msgCounter = parts[i].substring(4).toInt();
    }
    if (parts[i].startsWith("A2:")) {
      volt2 = parts[i].substring(3).toFloat();
    }
    if (parts[i].startsWith("A4:")) {
      volt4 = parts[i].substring(3).toFloat();
    }
    if (parts[i].startsWith("A7:")) {
      volt7 = parts[i].substring(3).toFloat();
    }
    if (parts[i].startsWith("A135:")) {
      volt135 = parts[i].substring(5).toFloat();
    }
    if (parts[i].startsWith("A136:")) {
      volt136 = parts[i].substring(5).toFloat();
    }
  }

  lastRSSI = rssi;

  // ======================
  // 🛡️ LOGIKA DEDUPLIKASI PER-NODE
  // ======================
  if (msgCounter > 0) {
    if (lastMsgCounters[nodeNum] == msgCounter) {
      Serial.println("❌ DUPLIKASI DATA DICEGAH! (Pesan MSG:" +
                     String(msgCounter) + " dari " + node + " sudah diproses)");
      return;
    }
    lastMsgCounters[nodeNum] = msgCounter;
  }

  // Bersihkan karakter aneh pada string lokasi
  String location = firstReceiver.length() > 0 ? firstReceiver : loc;
  location.trim();
  if (location == "") {
    location = "Direct-GW";
  }

  // Filter hanya karakter alphanumeric yang boleh masuk ke JSON (mencegah
  // karakter sampah masuk ke string JSON)
  String cleanLocation = "";
  for (int i = 0; i < location.length(); i++) {
    char c = location[i];
    if (isAlphaNumeric(c) || c == '-' || c == '_' || c == ' ') {
      cleanLocation += c;
    }
  }

  String payload = "{";
  payload += "\"gateway\":\"GW01\",";
  payload += "\"node\":\"" + node + "\",";
  payload += "\"mq2_ppm\":" + String(mq2, 2) + ",";
  payload += "\"mq4_ppm\":" + String(mq4, 2) + ",";
  payload += "\"mq7_ppm\":" + String(mq7, 2) + ",";
  payload += "\"mq135_ppm\":" + String(mq135, 2) + ",";
  payload += "\"mq136_ppm\":" + String(mq136, 2) + ",";
  payload += "\"mq2_raw\":" + String(volt2, 2) + ",";
  payload += "\"mq4_raw\":" + String(volt4, 2) + ",";
  payload += "\"mq7_raw\":" + String(volt7, 2) + ",";
  payload += "\"mq135_raw\":" + String(volt135, 2) + ",";
  payload += "\"mq136_raw\":" + String(volt136, 2) + ",";
  payload += "\"vibration\":" + String(vib) + ",";
  payload += "\"sos\":" + String(sos) + ",";
  payload += "\"rssi_node\":" + String(rssi) + ",";
  payload += "\"rssi_gateway\":" + String(gateway_rssi) + ",";
  payload += "\"location\":\"" + cleanLocation + "\",";
  payload += "\"first_receiver_node\":\"" + cleanLocation + "\",";
  payload += "\"timestamp\":" + String(millis());
  payload += "}";

  String topic = "minersafe/helmet/" + node;

  Serial.println("MQTT → " + topic);
  Serial.println(payload);

  client.publish(topic.c_str(), payload.c_str());

  // 🔥 UPDATE LCD SAAT DATA MASUK
  lcd.setCursor(0, 1);
  lcd.print("RSSI:");
  lcd.print(gateway_rssi);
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
  lcd.print("GATEWAY MS-1.3");
  lcd.setCursor(0, 1);
  lcd.print("Init Hardware...");

  // LoRa
  mySerial.begin(9600, SERIAL_8N1, LORA_RX, LORA_TX);
  e22ttl.begin();

  Serial.println("LoRa Success");
  lcd.setCursor(0, 1);
  lcd.print("LoRa Success    ");
  delay(1500);

  // WiFi (bounded 15s wait di setup agar tidak hang permanen)
  startWiFi(true);
  unsigned long wifiWaitStart = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - wifiWaitStart < 15000)) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi: CONNECTED");
  lcd.setCursor(0, 1);
  lcd.print("WiFi Connected  ");
  delay(1000);

  // UDP Auto-Discovery Server IP
  udp.begin(udpPort);
  Serial.println("Listening for server UDP broadcast...");
  lcd.setCursor(0, 1);
  lcd.print("Locating Server ");
  unsigned long startLocate = millis();
  bool resolved = false;
  while (millis() - startLocate < 10000) { // max 10 detik
    int packetSize = udp.parsePacket();
    if (packetSize) {
      char packetBuffer[255];
      int len = udp.read(packetBuffer, 255);
      if (len > 0)
        packetBuffer[len] = 0;

      String packetStr = String(packetBuffer);
      if (packetStr.startsWith("MINERSAFE_SERVER_IP:")) {
        String ipStr = packetStr.substring(20);
        ipStr.trim();
        if (ipStr.length() > 0 && ipStr.length() < sizeof(mqtt_server)) {
          strcpy(mqtt_server, ipStr.c_str());
          resolved = true;
          Serial.print("Server IP resolved: ");
          Serial.println(mqtt_server);
          lcd.setCursor(0, 1);
          lcd.print("Server Found!   ");
          delay(1000);
          break;
        }
      }
    }
    delay(100);
  }
  if (!resolved) {
    Serial.print("Auto-discovery timed out. Fallback IP: ");
    Serial.println(mqtt_server);
    lcd.setCursor(0, 1);
    lcd.print("Using Fallback  ");
    delay(1000);
  }
  udp.stop();

  // MQTT
  client.setServer(mqtt_server, mqtt_port);
  client.setBufferSize(512);

  if (!clientIdReady) {
    makeClientId(clientId, sizeof(clientId));
    clientIdReady = true;
  }

  if (WiFi.status() == WL_CONNECTED) {
    for (int attempt = 0; attempt < 3 && !client.connected(); attempt++) {
      Serial.print("Connecting MQTT...");
      Serial.println(mqtt_server);
      lcd.setCursor(0, 1);
      lcd.print("Connecting MQTT ");

      if (client.connect(clientId)) {
        Serial.println("MQTT: CONNECTED");
        lcd.setCursor(0, 1);
        lcd.print("MQTT Connected  ");
      } else {
        Serial.print("FAILED rc=");
        Serial.println(client.state());
        lcd.setCursor(0, 1);
        lcd.print("MQTT Retry...   ");
        delay(1500);
      }
    }
  }

  delay(1000);
  Serial.println("Waiting data...");
  lcd.setCursor(0, 1);
  lcd.print("Waiting data... ");
  isWaitingData = true;
  lastLoraTime = millis(); // Reset timer agar tidak langsung timeout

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
    if (!isWaitingData) {
      Serial.println("Waiting data...");
      isWaitingData = true;
    }
    lcd.setCursor(0, 1);
    lcd.print("Waiting data... ");
  }

  // ======================
  // BACA DATA LORA (E22)
  // ======================
  if (e22ttl.available() > 1) {

    ResponseContainer rc = e22ttl.receiveMessageRSSI();
    if (rc.status.code == 1) {

      String incoming = rc.data;
      incoming.trim();

      int rssi_dbm = -256 + rc.rssi;
      if (rc.rssi == 10)
        rssi_dbm = 0; // Failsafe jika hardware tidak disetting mengirim RSSI

      if (incoming.indexOf("RSSI:") == -1) {
        incoming += ",RSSI:" + String(rssi_dbm);
      }

      processData(incoming, rssi_dbm);
    } else {
      Serial.print("LORA RX ERROR CODE: ");
      Serial.println(rc.status.code);
    }
  }
}
