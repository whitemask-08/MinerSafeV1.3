"""
=====================================================================
MINERSAFE SYSTEM (Ver 1.3) - HELM REPLIKA SERIAL-TO-MQTT BRIDGE
=====================================================================
Deskripsi:
Menghubungkan hardware Helm Replika (Arduino Nano via USB) dengan
Web Dashboard dan Simulator MinerSafe secara 2 Arah (Bidirectional).

Fungsi 2 Arah:
1. WEB DASHBOARD / SIMULATOR -> HELM REPLIKA FISIK:
   - Tombol Normal     -> Kirim '1' / 'N' -> LED Hijau Fisik ON
   - Tombol Waspada    -> Kirim '2' / 'W' -> LED Kuning Fisik ON
   - Tombol Bahaya     -> Kirim '3' / 'D' -> LED Merah Fisik ON + Buzzer Alarm
   - Tombol Test SOS   -> Kirim 'S'       -> Sirine SOS Darurat 10 Detik
   - Reset Normal      -> Kirim '0' / 'R' -> Reset ke Normal

2. HELM REPLIKA FISIK -> WEB DASHBOARD:
   - Ketika tombol fisik SOS (Pin 7) pada helm ditekan, script mendeteksi
     event serial dari Arduino dan seketika mem-publish status SOS ke MQTT
     (minersafe/helmet/2), membunyikan alarm di seluruh Dashboard Web!
   - Mengirim paket telemetri berkala (Heartbeat 3s) agar Node #02 selalu
     tampil AKTIF / ONLINE di Dashboard MinerSafe.
=====================================================================
"""

import argparse
import io
import json
import os
import sys
import threading
import time

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

try:
    import serial
    import serial.tools.list_ports
except ImportError:
    print("Library 'pyserial' belum terinstall. Install dengan: pip install pyserial", flush=True)
    sys.exit(1)

try:
    import paho.mqtt.client as mqtt
except ImportError:
    print("Library 'paho-mqtt' belum terinstall. Install dengan: pip install paho-mqtt", flush=True)
    sys.exit(1)


def find_arduino_port():
    """Mencari COM Port Arduino / CH340 / USB Serial secara otomatis."""
    ports = list(serial.tools.list_ports.comports())
    for p in ports:
        desc = (p.description or "").lower()
        hwid = (p.hwid or "").lower()
        if "ch340" in desc or "arduino" in desc or "ch340" in hwid or "usb-serial" in desc or "ftdi" in desc:
            return p.device
    if ports:
        return ports[0].device
    return None


class HelmReplikaBridge:
    def __init__(self, port, baud, node_id, broker, mqtt_port):
        self.port = port
        self.baud = baud
        self.node_id = node_id
        self.broker = broker
        self.mqtt_port = mqtt_port

        self.ser = None
        self.mqtt_client = None
        self.running = False
        self.current_state = "1"  # 1=Normal, 2=Warning, 3=Danger, S=SOS

    def start(self):
        print("\n" + "=" * 60, flush=True)
        print("    MINERSAFE - HELM REPLIKA SERIAL-TO-MQTT BRIDGE    ", flush=True)
        print("=" * 60, flush=True)
        print(f"Target Node ID : #{self.node_id}", flush=True)
        print(f"Serial Port    : {self.port} @ {self.baud} bps", flush=True)
        print(f"MQTT Broker    : {self.broker}:{self.mqtt_port}", flush=True)
        print("=" * 60, flush=True)

        # 1. Buka Serial Port dengan Auto-Recovery jika port terkunci (misal oleh serial-monitor.exe)
        try:
            self.ser = serial.Serial(self.port, self.baud, timeout=1)
        except Exception as e:
            err_str = str(e)
            if ("PermissionError" in err_str or "Access is denied" in err_str) and sys.platform == "win32":
                print(f"[RECOVERY] Port {self.port} terkunci oleh Serial Monitor. Mencoba membebaskan port...", flush=True)
                try:
                    import subprocess
                    subprocess.run(["taskkill", "/F", "/IM", "serial-monitor.exe"], capture_output=True, timeout=3)
                    time.sleep(1.0)
                    self.ser = serial.Serial(self.port, self.baud, timeout=1)
                    print(f"✅ Port {self.port} berhasil dibebaskan dan terhubung!", flush=True)
                except Exception as e2:
                    print(f"[ERROR] Port {self.port} sedang digunakan oleh aplikasi lain (Serial Monitor Arduino IDE). Harap tutup Serial Monitor terlebih dahulu.", flush=True)
                    sys.exit(1)
            else:
                if "FileNotFoundError" in err_str or "could not open port" in err_str:
                    msg = f"Port {self.port} tidak terdeteksi. Periksa kembali colokan kabel USB."
                else:
                    msg = f"Gagal membuka Serial Port {self.port}: {err_str}"
                print(f"[ERROR] {msg}", flush=True)
                sys.exit(1)

        time.sleep(1.5)  # Tunggu reset Arduino Nano
        print(f"✅ Serial Port {self.port} Terhubung!", flush=True)

        # 2. Hubungkan ke MQTT Broker
        self.mqtt_client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2 if hasattr(mqtt, "CallbackAPIVersion") else None,
            client_id=f"helm_replika_bridge_node_{self.node_id}"
        )
        self.mqtt_client.on_connect = self.on_mqtt_connect
        self.mqtt_client.on_message = self.on_mqtt_message

        try:
            self.mqtt_client.connect(self.broker, self.mqtt_port, 60)
            self.mqtt_client.loop_start()
            print(f"✅ Terhubung ke Broker MQTT ({self.broker}:{self.mqtt_port})", flush=True)
        except Exception as e:
            print(f"❌ Gagal menghubungkan ke MQTT Broker: {e}", flush=True)
            if self.ser and self.ser.is_open:
                self.ser.close()
            sys.exit(1)

        self.running = True

        # Kirim status awal Normal ke Arduino
        self.send_serial_command("1")

        # Thread pembaca serial dari Arduino (Event Tombol SOS Pin 7)
        serial_thread = threading.Thread(target=self.read_serial_loop, daemon=True)
        serial_thread.start()

        # Thread pengirim telemetri rutin (Heartbeat 3s) agar Dashboard selalu update
        telemetry_thread = threading.Thread(target=self.heartbeat_loop, daemon=True)
        telemetry_thread.start()

        print("\n[SIAP] Helm Replika aktif & sinkron dengan Dashboard MinerSafe!", flush=True)
        print("Kendalikan melalui tombol di Simulator atau Dashboard Web.\n", flush=True)

        try:
            while self.running:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\n🛑 Menghentikan bridge...", flush=True)
        finally:
            self.stop()

    def stop(self):
        self.running = False
        if self.mqtt_client:
            self.mqtt_client.loop_stop()
            self.mqtt_client.disconnect()
        if self.ser and self.ser.is_open:
            try:
                self.ser.close()
            except Exception:
                pass
        print("Bridge ditutup.", flush=True)

    def on_mqtt_connect(self, client, userdata, flags, rc, properties=None):
        if rc == 0:
            topics = [
                "minersafe/simulation/command",
                f"minersafe/command/node/{self.node_id}",
                f"minersafe/control/{self.node_id}"
            ]
            for t in topics:
                client.subscribe(t)
            print(f"✅ Subscribed ke Kontrol Web: minersafe/simulation/command", flush=True)
        else:
            print(f"❌ MQTT Connect Gagal, code: {rc}", flush=True)

    def apply_state(self, target_cmd, reason=""):
        self.current_state = target_cmd
        self.send_serial_command(target_cmd)
        state_label = {
            "1": "NORMAL (LED Hijau)",
            "2": "WASPADA (LED Kuning)",
            "3": "BAHAYA (LED Merah + Buzzer)",
            "S": "SOS EMERGENCY (Alarm 10s)",
            "0": "RESET NORMAL"
        }.get(target_cmd, target_cmd)
        print(f"📡 [KONTROL -> HELM REPLIKA] Node #{self.node_id} -> {state_label} {f'({reason})' if reason else ''}", flush=True)
        # Segera kirim update telemetri ke MQTT agar Dashboard langsung sinkron seketika!
        self.publish_current_telemetry()

    def on_mqtt_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode("utf-8", errors="replace"))
        except Exception:
            return

        # Perintah Override Langsung dari Web Simulator / Dashboard
        if msg.topic in ("minersafe/simulation/command", f"minersafe/command/node/{self.node_id}", f"minersafe/control/{self.node_id}"):
            action = payload.get("action")
            if action in ("override_device", "control_device"):
                d_id = int(payload.get("device_id", payload.get("node", self.node_id)))
                if d_id == self.node_id:
                    st = str(payload.get("status", "normal")).lower()
                    sos_val = int(payload.get("sos", 0) or 0)
                    if sos_val == 1:
                        cmd = "S"
                    elif st in ("bahaya", "danger", "critical"):
                        cmd = "3"
                    elif st in ("waspada", "warning"):
                        cmd = "2"
                    else:
                        cmd = "1"
                    self.apply_state(cmd, f"Perintah Web: {st.upper()}")
            elif action == "reset_all":
                self.apply_state("1", "Reset Normal Web")
            elif action == "set_scenario":
                sc = str(payload.get("scenario", "")).lower()
                if sc == "bahaya":
                    self.apply_state("3", "Skenario Bahaya Global")
                elif sc == "waspada":
                    self.apply_state("2", "Skenario Waspada Global")
                elif sc == "normal":
                    self.apply_state("1", "Skenario Normal Global")

    def send_serial_command(self, cmd_char):
        if self.ser and self.ser.is_open:
            try:
                self.ser.write(f"{cmd_char}\n".encode("utf-8"))
                self.ser.flush()
                print(f"[SERIAL OUT] Kirim '{cmd_char}' ke Arduino", flush=True)
            except Exception as e:
                print(f"[ERROR] Gagal mengirim serial ke Arduino: {e}", flush=True)
                self.running = False

    def read_serial_loop(self):
        """Membaca pesan dari Arduino Nano (Event Tombol SOS Fisik Pin 7)."""
        while self.running and self.ser and self.ser.is_open:
            try:
                line = self.ser.readline().decode("utf-8", errors="replace").strip()
                if not line:
                    continue

                print(f"[ARDUINO] {line}", flush=True)

                # Deteksi jika tombol fisik SOS di Arduino ditekan
                if "TOMBOL SOS FISIK" in line or "Alarm SOS Aktif" in line:
                    print(f"🚨 [HELM -> DASHBOARD] Tombol SOS Fisik Ditekan! Mengirim Alert ke Dashboard...", flush=True)
                    self.current_state = "S"
                    self.publish_current_telemetry()
                elif "Alarm SOS Dimatikan" in line or "Kembali Normal" in line:
                    print(f"🟢 [HELM -> DASHBOARD] Alarm SOS Dimatikan. Update status normal ke Dashboard...", flush=True)
                    self.current_state = "1"
                    self.publish_current_telemetry()
            except Exception as e:
                if self.running:
                    print(f"[ERROR] Koneksi serial terputus (Kabel USB terlepas): {e}", flush=True)
                    self.running = False
                break

    def heartbeat_loop(self):
        """Mengirim telemetri status Node #2 ke MQTT setiap 3 detik secara berkala."""
        while self.running:
            try:
                self.publish_current_telemetry()
            except Exception as e:
                pass
            time.sleep(3)

    def publish_current_telemetry(self):
        """Membuat payload telemetri realistis sesuai state saat ini (1=Normal, 2=Warning, 3=Danger, S=SOS)."""
        if not self.mqtt_client or not self.running:
            return

        is_sos = 1 if self.current_state == "S" else 0
        is_danger = self.current_state in ("3", "S")
        is_warn = self.current_state == "2"

        # Nilai PPM sensor simulasi yang proporsional sesuai status
        if is_danger or is_sos:
            mq7 = 62.4
            mq4 = 17500.0
            mq2 = 2850.0
            mq136 = 12.8
            mq135 = 2200.0
        elif is_warn:
            mq7 = 32.1
            mq4 = 6500.0
            mq2 = 1250.0
            mq136 = 6.4
            mq135 = 1200.0
        else:
            mq7 = 8.5
            mq4 = 1100.0
            mq2 = 240.0
            mq136 = 1.2
            mq135 = 350.0

        payload = {
            "gateway": "GW01",
            "node": self.node_id,
            "node_id": self.node_id,
            "mq2_ppm": round(mq2, 1),
            "mq4_ppm": round(mq4, 1),
            "mq7_ppm": round(mq7, 1),
            "mq135_ppm": round(mq135, 1),
            "mq136_ppm": round(mq136, 1),
            "mq2_raw": 2.5 if not is_danger else 3.8,
            "mq4_raw": 2.4 if not is_danger else 3.9,
            "mq7_raw": 2.3 if not is_danger else 3.7,
            "mq135_raw": 2.2 if not is_danger else 3.6,
            "mq136_raw": 2.4 if not is_danger else 3.8,
            "location": "posB",
            "first_receiver_node": None,
            "vib": 1 if is_sos else 0,
            "vibration": 1 if is_sos else 0,
            "sos": is_sos,
            "rssi_node": -62,
            "rssi_gateway": -71,
            "battery": 95,
            "timestamp": int(time.time() * 1000),
            "source": "helm_replika_usb"
        }

        json_str = json.dumps(payload)
        topic_helmet = f"minersafe/helmet/{self.node_id}"
        self.mqtt_client.publish(topic_helmet, json_str, qos=0)
        self.mqtt_client.publish("minersafe/data", json_str, qos=0)


def main():
    parser = argparse.ArgumentParser(description="MinerSafe Helm Replika Serial Bridge")
    parser.add_argument("--port", type=str, default=None, help="Port COM Arduino (contoh: COM7)")
    parser.add_argument("--baud", type=int, default=9600, help="Baud rate Serial Arduino (default: 9600)")
    parser.add_argument("--node", type=int, default=2, help="Target Node ID helm (default: 2)")
    parser.add_argument("--broker", type=str, default="127.0.0.1", help="Alamat MQTT Broker (default: 127.0.0.1)")
    parser.add_argument("--mqtt-port", type=int, default=1883, help="Port MQTT Broker (default: 1883)")

    args = parser.parse_args()

    port = args.port
    if not port:
        port = find_arduino_port()
        if not port:
            print("⚠️ Tidak dapat mendeteksi port Arduino secara otomatis.", flush=True)
            print("Silakan tentukan manual dengan argumen: --port COM7", flush=True)
            sys.exit(1)
        print(f"🔍 Terdeteksi port Arduino: {port}", flush=True)

    bridge = HelmReplikaBridge(
        port=port,
        baud=args.baud,
        node_id=args.node,
        broker=args.broker,
        mqtt_port=args.mqtt_port
    )
    bridge.start()


if __name__ == "__main__":
    main()
