import paho.mqtt.client as mqtt
import logging
import os

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

mqtt_broker = os.environ.get("MQTT_BROKER", "127.0.0.1")
mqtt_port = int(os.environ.get("MQTT_PORT", "1883"))
mqtt_username = os.environ.get("MQTT_USERNAME")
mqtt_password = os.environ.get("MQTT_PASSWORD")
mqtt_topic = os.environ.get("MQTT_TOPIC", "minersafe/#")

def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        logger.info("Connected to HiveMQ!")
        client.subscribe(mqtt_topic)
        logger.info(f"Subscribed to {mqtt_topic}")
    else:
        logger.error(f"Failed to connect: {rc}")

def on_message(client, userdata, msg):
    logger.info(f"RECEIVED TOPIC: {msg.topic}")
    logger.info(f"PAYLOAD: {msg.payload.decode()}")

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="monitor_script_01", transport="tcp")
if mqtt_username:
    client.username_pw_set(mqtt_username, mqtt_password)
if mqtt_port == 8883:
    client.tls_set()
client.on_connect = on_connect
client.on_message = on_message

logger.info("Connecting to broker...")
client.connect(mqtt_broker, mqtt_port, keepalive=60)
client.loop_forever()
