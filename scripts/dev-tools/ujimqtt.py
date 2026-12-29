import paho.mqtt.client as mqtt
import json
import time
import logging
import ssl
import random
import os

# Set up logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

mqtt_broker = os.environ.get("MQTT_BROKER", "127.0.0.1")
mqtt_port = int(os.environ.get("MQTT_PORT", "1883"))
mqtt_username = os.environ.get("MQTT_USERNAME")
mqtt_password = os.environ.get("MQTT_PASSWORD")
mqtt_topic = os.environ.get("MQTT_TOPIC", "minersafe/GW01/gas")

# Callback untuk koneksi
def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        logger.info("Connected to MQTT broker successfully")
    else:
        logger.error(f"Failed to connect with result code {rc}")

# Callback untuk disconnect
def on_disconnect(client, userdata, rc, properties=None, reason_codes=None):
    logger.warning(f"Disconnected from MQTT broker (rc={rc})")

# Callback log
def on_log(client, userdata, level, buf):
    logger.debug(f"MQTT LOG: {buf}")

# Callback untuk publish
def on_publish(client, userdata, mid, reason_codes=None, properties=None):
    logger.info(f"Message published (mid={mid})")

# Buat Client ID acak
client_id = f"python_sim_{random.randint(1000, 9999)}"

# Setup Client
client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=client_id, protocol=mqtt.MQTTv311)
if mqtt_username:
    client.username_pw_set(mqtt_username, mqtt_password)
client.on_log = on_log

if mqtt_port == 8883:
    client.tls_set(cert_reqs=ssl.CERT_NONE, tls_version=ssl.PROTOCOL_TLSv1_2)

client.on_connect = on_connect
client.on_disconnect = on_disconnect
client.on_publish = on_publish

# Koneksi
logger.info(f"Connecting to {mqtt_broker}:{mqtt_port}...")
try:
    client.connect(mqtt_broker, mqtt_port, keepalive=60)
except Exception as e:
    logger.error(f"Connection failed: {e}")
    exit(1)

client.loop_start()

# Loop publish
try:
    while True:
        payload = {
            "gateway_id": "GW01",
            "node_id": 1,
            "mq2_ppm": round(random.uniform(100, 110), 2),
            "mq4_ppm": round(random.uniform(5, 10), 2),
            "mq7_ppm": round(random.uniform(20, 30), 2),
            "mq135_ppm": round(random.uniform(10, 20), 2),
            "mq136_ppm": 0.00,
            "timestamp": int(time.time() * 1000)
        }
        
        json_payload = json.dumps(payload)
        info = client.publish(mqtt_topic, json_payload, qos=1)
        info.wait_for_publish()
        
        logger.info(f"Data sent: {json_payload}")
        time.sleep(5)

except KeyboardInterrupt:
    logger.info("Stopping...")
    client.loop_stop()
    client.disconnect()
