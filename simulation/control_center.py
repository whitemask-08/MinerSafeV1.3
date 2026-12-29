import paho.mqtt.client as mqtt
import time
import threading
import json
from datetime import datetime, timedelta
import os

# Konfigurasi
BROKER = "localhost"
PORT = 1883
TOPIC = "minersafe/data"
OFFLINE_THRESHOLD_SEC = 10

# State Tracking
device_status = {}  # {id: {'last_seen': timestamp, 'status': 'AMAN'|'BAHAYA'|'OFFLINE', 'data': {...}}}
lock = threading.Lock()

def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        print(f"✅ Connected to Broker ({BROKER}:{PORT})")
        client.subscribe(TOPIC)
        print(f"✅ Subscribed to {TOPIC}")
    else:
        print(f"❌ Connection failed with code {rc}")

def on_message(client, userdata, msg):
    try:
        # Format Payload: JSON
        payload_data = json.loads(msg.payload.decode())
        
        dev_id = payload_data.get("node_id")
        # Mapping: CO -> mq7_ppm, CH4 -> mq4_ppm
        co = payload_data.get("mq7_ppm", 0.0)
        ch4 = payload_data.get("mq4_ppm", 0.0)
        vib = payload_data.get("vib", 0.0)
        sos = payload_data.get("sos", 0)
        
        status = "AMAN"
        if co > 50 or ch4 > 20 or sos == 1:
            status = "BAHAYA"
            
        with lock:
            device_status[dev_id] = {
                'last_seen': datetime.now(),
                'status': status,
                'data': {
                    'CO': co,
                    'CH4': ch4,
                    'VIB': vib,
                    'SOS': sos
                }
            }
            
        # Real-time log for danger only to avoid spam
        if status == "BAHAYA":
            print(f"🚨 ALERT [ID:{dev_id}] CO:{co} CH4:{ch4} SOS:{sos}")
            
    except Exception as e:
        print(f"❌ Error parsing: {e}")

def monitor_offline():
    while True:
        now = datetime.now()
        with lock:
            for dev_id, info in list(device_status.items()):
                time_diff = (now - info['last_seen']).total_seconds()
                if time_diff > OFFLINE_THRESHOLD_SEC and info['status'] != 'OFFLINE':
                    info['status'] = 'OFFLINE'
                    print(f"⚠️ [ID:{dev_id}] is OFFLINE (No data for {int(time_diff)}s)")
        
        # Simple Dashboard Refresh
        refresh_dashboard()
        time.sleep(1)

def refresh_dashboard():
    # Clear screen (simulated)
    # os.system('cls' if os.name == 'nt' else 'clear') 
    # Use simple print block instead of cls to keep history in IDE terminal
    
    print("\n" + "="*50)
    print(f"   MINERSAFE CONTROL CENTER - {datetime.now().strftime('%H:%M:%S')}")
    print("="*50)
    print(f"{'ID':<5} | {'STATUS':<10} | {'CO':<6} | {'CH4':<6} | {'SOS':<4} | {'SEEN (s)':<8}")
    print("-" * 50)
    
    with lock:
        sorted_ids = sorted(device_status.keys())
        for dev_id in sorted_ids:
            info = device_status[dev_id]
            data = info['data']
            seen = (datetime.now() - info['last_seen']).total_seconds()
            
            status_color = ""
            if info['status'] == "BAHAYA": status_color = "🔴"
            elif info['status'] == "OFFLINE": status_color = "⚫"
            else: status_color = "jq"
            
            print(f"{dev_id:<5} | {info['status']:<10} | {data['CO']:<6} | {data['CH4']:<6} | {data['SOS']:<4} | {seen:.1f}")
    print("="*50)

def main():
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="control_center_01")
    client.on_connect = on_connect
    client.on_message = on_message
    
    try:
        client.connect(BROKER, PORT, 60)
        client.loop_start()
        
        # Start monitoring thread
        monitor_thread = threading.Thread(target=monitor_offline, daemon=True)
        monitor_thread.start()
        
        # Keep main thread alive
        while True:
            time.sleep(1)
            
    except KeyboardInterrupt:
        print("\n🛑 Control Center Stopped")
        client.loop_stop()
        client.disconnect()

if __name__ == "__main__":
    main()
