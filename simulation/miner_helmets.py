import argparse
import json
import random
import ssl
import sys
import threading
import time

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import paho.mqtt.client as mqtt

DEFAULT_BROKER = "127.0.0.1"
DEFAULT_PORT = 1883
DEFAULT_TOPIC_PREFIX = "minersafe/helmet"
DEFAULT_QOS = 1
DEFAULT_NUM_DEVICES = 10
DEFAULT_GATEWAY_ID = "GW01"
NORMAL_INTERVAL = (3, 5)
BAHAYA_INTERVAL = 0.3
WASPADA_INTERVAL = (0.8, 1.2)

WARNING_THRESHOLDS = {
    "mq2_ppm": 1000.0,
    "mq4_ppm": 5000.0,
    "mq7_ppm": 25.0,
    "mq135_ppm": 1000.0,
    "mq136_ppm": 5.0,
}

DANGER_THRESHOLDS = {
    "mq2_ppm": 2500.0,
    "mq4_ppm": 15000.0,
    "mq7_ppm": 50.0,
    "mq135_ppm": 2000.0,
    "mq136_ppm": 10.0,
}

LEVEL_AMAN = "aman"
LEVEL_WASPADA = "waspada"
LEVEL_BAHAYA = "bahaya"

SAFE_PROB_PROFILE = {
    "danger_spike": 0.0005,
    "warn_spike": 0.005,
    "sos": 0.0002,
    "vib": 0.005,
}

# Sensor definitions and bounded ranges for Controlled Mode (Fluctuating Bounded Dummy)
# Format: (min_ppm, max_ppm, jitter_step)
# Didesain dengan Guardrails (buffer margin 20-30%) sehingga tidak pernah melompat ke zona lain
SENSOR_BOUNDS = {
    "normal": {
        "mq2": (80.0, 600.0, 15.0),
        "mq4": (200.0, 3200.0, 60.0),
        "mq7": (2.0, 16.0, 0.5),
        "mq135": (120.0, 650.0, 15.0),
        "mq136": (0.1, 3.2, 0.1),
        "raw_range": (0.4, 1.6),
        "sos": 0,
        "vib": 0,
    },
    "waspada": {
        "mq2": (1250.0, 2100.0, 30.0),
        "mq4": (6500.0, 12500.0, 200.0),
        "mq7": (29.0, 44.0, 0.6),
        "mq135": (1200.0, 1750.0, 20.0),
        "mq136": (5.8, 8.8, 0.1),
        "raw_range": (1.9, 3.1),
        "sos": 0,
        "vib": 0,
    },
    "bahaya": {
        "mq2": (3200.0, 7500.0, 100.0),
        "mq4": (18000.0, 38000.0, 500.0),
        "mq7": (65.0, 150.0, 2.5),
        "mq135": (2400.0, 4800.0, 60.0),
        "mq136": (12.0, 28.0, 0.4),
        "raw_range": (3.4, 4.8),
        "sos": 1,
        "vib": 1,
    },
}


# Global in-memory overrides for live runtime control via MQTT
DEVICE_OVERRIDES = {}
GLOBAL_SCENARIO_OVERRIDE = None


def prompt_interactive():
    print("\n" + "=" * 54)
    print("      MINERSAFE HELMET SIMULATOR (Controlled Mode)     ")
    print("=" * 54)
    print("Pilih Mode Simulasi:")
    print("  [1] Acak Penuh / Random Alami (Realistic Stochastic)")
    print("  [2] Skenario Terkontrol (Controlled Bounded Dummy)")

    try:
        choice = input("\nPilihan Mode [1/2, default 1]: ").strip()
    except (EOFError, KeyboardInterrupt):
        choice = "1"

    mode = "controlled" if choice == "2" else "random"
    scenario = "normal"
    target_node = 1

    if mode == "controlled":
        print("\nPilih Skenario Terkontrol:")
        print("  [1] Semua Helm Normal / Aman (Green Zone)")
        print("  [2] Insiden Helm Tunggal (1 Helm Kritis Bahaya & SOS, Helm Lain Aman)")
        print("  [3] Peringatan Dini Gas (Semua Helm Waspada - Yellow Zone)")
        print("  [4] Bahaya Gas Ekstrem (Semua Helm Bahaya - Red Alert)")
        print("  [5] Eskalasi Bertahap (Ramp-up: Normal -> Waspada -> Bahaya)")

        try:
            sc_choice = input("Pilihan Skenario [1-5, default 2]: ").strip()
        except (EOFError, KeyboardInterrupt):
            sc_choice = "2"

        sc_map = {
            "1": "normal",
            "2": "incident_single",
            "3": "waspada",
            "4": "bahaya",
            "5": "ramp_up",
        }
        scenario = sc_map.get(sc_choice, "incident_single")

        if scenario == "incident_single":
            try:
                t_input = input("Nomor Helm Target Insiden [default 1]: ").strip()
            except (EOFError, KeyboardInterrupt):
                t_input = "1"
            if t_input.isdigit():
                target_node = int(t_input)

    try:
        dev_input = input(f"\nJumlah Helm yang Disimulasikan [default {DEFAULT_NUM_DEVICES}]: ").strip()
    except (EOFError, KeyboardInterrupt):
        dev_input = str(DEFAULT_NUM_DEVICES)

    devices = int(dev_input) if dev_input.isdigit() and int(dev_input) > 0 else DEFAULT_NUM_DEVICES

    print("-" * 54)
    return devices, mode, scenario, target_node


def parse_args():
    parser = argparse.ArgumentParser(description="MinerSafe Helmet Telemetry Simulator")
    parser.add_argument("devices", nargs="?", type=int, default=None, help="Jumlah helm yang disimulasikan")
    parser.add_argument("--start-node", type=int, default=1, help="ID node awal simulasi (default: 1)")
    parser.add_argument("--exclude-nodes", default="", help="Node ID yang diabaikan/dilewati (contoh: '1' atau '1,2')")
    parser.add_argument("--mode", choices=["random", "controlled"], default="random", help="Mode data (random / controlled)")
    parser.add_argument("--scenario", choices=["normal", "incident_single", "waspada", "bahaya", "ramp_up"], default="normal", help="Skenario preset untuk mode controlled")
    parser.add_argument("--target-node", type=int, default=1, help="ID helm target untuk skenario incident_single")
    parser.add_argument("--interactive", action="store_true", help="Jalankan wizard interaktif di terminal")
    parser.add_argument("--broker", default=DEFAULT_BROKER)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--topic-prefix", default=DEFAULT_TOPIC_PREFIX)
    parser.add_argument("--qos", type=int, default=DEFAULT_QOS, choices=[0, 1, 2])
    parser.add_argument("--gateway-id", default=DEFAULT_GATEWAY_ID)
    parser.add_argument("--username", default="")
    parser.add_argument("--password", default="")
    parser.add_argument("--tls", action="store_true")
    parser.add_argument("--duration", type=float, default=0)
    parser.add_argument("--max-messages", type=int, default=0)

    args = parser.parse_args()

    # Cek apakah dijalankan interaktif di terminal tanpa argumen
    is_interactive_cli = args.interactive or (args.devices is None and len(sys.argv) == 1 and sys.stdin.isatty())
    if is_interactive_cli:
        devices, mode, scenario, target_node = prompt_interactive()
        args.devices = devices
        args.mode = mode
        args.scenario = scenario
        args.target_node = target_node
    elif args.devices is None:
        args.devices = DEFAULT_NUM_DEVICES

    return args


def build_payload_random(device_id, gateway_id):
    sos = 1 if random.random() < SAFE_PROB_PROFILE["sos"] else 0
    vib = 1 if random.random() < SAFE_PROB_PROFILE["vib"] else 0
    danger_spike = random.random() < SAFE_PROB_PROFILE["danger_spike"]
    warn_spike = not danger_spike and random.random() < SAFE_PROB_PROFILE["warn_spike"]

    if danger_spike:
        mq2 = round(random.uniform(3200, 7500), 2)
        mq2_raw = round(random.randint(780, 990) * (5.0 / 1023.0), 2)
        mq4 = round(random.uniform(18000, 42000), 2)
        mq4_raw = round(random.randint(850, 990) * (5.0 / 1023.0), 2)
        mq7 = round(random.uniform(65, 180), 2)
        mq7_raw = round(random.randint(600, 950) * (5.0 / 1023.0), 2)
        mq135 = round(random.uniform(2400, 5000), 2)
        mq135_raw = round(random.randint(700, 950) * (5.0 / 1023.0), 2)
        mq136 = round(random.uniform(12, 35), 2)
        mq136_raw = round(random.randint(400, 850) * (5.0 / 1023.0), 2)
    elif warn_spike:
        mq2 = round(random.uniform(1250, 2100), 2)
        mq2_raw = round(random.randint(620, 770) * (5.0 / 1023.0), 2)
        mq4 = round(random.uniform(6500, 13000), 2)
        mq4_raw = round(random.randint(720, 840) * (5.0 / 1023.0), 2)
        mq7 = round(random.uniform(29, 45), 2)
        mq7_raw = round(random.randint(300, 580) * (5.0 / 1023.0), 2)
        mq135 = round(random.uniform(1200, 1800), 2)
        mq135_raw = round(random.randint(550, 690) * (5.0 / 1023.0), 2)
        mq136 = round(random.uniform(5.8, 9.0), 2)
        mq136_raw = round(random.randint(250, 380) * (5.0 / 1023.0), 2)
    else:
        mq2 = round(random.uniform(80, 600), 2)
        mq2_raw = round(random.randint(150, 600) * (5.0 / 1023.0), 2)
        mq4 = round(random.uniform(200, 3200), 2)
        mq4_raw = round(random.randint(150, 700) * (5.0 / 1023.0), 2)
        mq7 = round(random.uniform(2, 16), 2)
        mq7_raw = round(random.randint(50, 280) * (5.0 / 1023.0), 2)
        mq135 = round(random.uniform(120, 650), 2)
        mq135_raw = round(random.randint(100, 530) * (5.0 / 1023.0), 2)
        mq136 = round(random.uniform(0.1, 3.2), 2)
        mq136_raw = round(random.randint(50, 240) * (5.0 / 1023.0), 2)

    node_location = random.choice(["posA", "posB"])
    rssi = random.randint(-85, -40)
    rssi_gateway = random.randint(-95, -50)

    payload = {
        "gateway": gateway_id,
        "node": device_id,
        "mq2_ppm": mq2,
        "mq4_ppm": mq4,
        "mq7_ppm": mq7,
        "mq135_ppm": mq135,
        "mq136_ppm": mq136,
        "mq2_raw": mq2_raw,
        "mq4_raw": mq4_raw,
        "mq7_raw": mq7_raw,
        "mq135_raw": mq135_raw,
        "mq136_raw": mq136_raw,
        "location": node_location,
        "first_receiver_node": None,
        "vib": vib,
        "vibration": vib,
        "sos": sos,
        "rssi_node": rssi,
        "rssi_gateway": rssi_gateway,
        "timestamp": int(time.time() * 1000),
    }

    level = determine_level(payload, sos, vib)
    return payload, level


def determine_level(payload, sos, vib):
    is_danger = (
        sos == 1
        or payload["mq2_ppm"] >= DANGER_THRESHOLDS["mq2_ppm"]
        or payload["mq4_ppm"] >= DANGER_THRESHOLDS["mq4_ppm"]
        or payload["mq7_ppm"] >= DANGER_THRESHOLDS["mq7_ppm"]
        or payload["mq135_ppm"] >= DANGER_THRESHOLDS["mq135_ppm"]
        or payload["mq136_ppm"] >= DANGER_THRESHOLDS["mq136_ppm"]
    )
    is_warning = (
        vib == 1
        or payload["mq2_ppm"] >= WARNING_THRESHOLDS["mq2_ppm"]
        or payload["mq4_ppm"] >= WARNING_THRESHOLDS["mq4_ppm"]
        or payload["mq7_ppm"] >= WARNING_THRESHOLDS["mq7_ppm"]
        or payload["mq135_ppm"] >= WARNING_THRESHOLDS["mq135_ppm"]
        or payload["mq136_ppm"] >= WARNING_THRESHOLDS["mq136_ppm"]
    )

    if is_danger:
        return LEVEL_BAHAYA
    elif is_warning:
        return LEVEL_WASPADA
    return LEVEL_AMAN


class HelmetDevice(threading.Thread):
    def __init__(self, device_id, config, stop_event, start_time, end_time=None):
        super().__init__(daemon=True)
        self.device_id = device_id
        self.config = config
        self.stop_event = stop_event
        self.start_time = start_time
        self.end_time = end_time
        self.connected_event = threading.Event()
        self.failed_event = threading.Event()
        self.sent_count = 0
        self.topic = f"{self.config.topic_prefix}/{self.device_id}"

        # State sensor internal untuk pergerakan fluktuasi halus (smooth random walk)
        self.sensor_state = {}
        self.active_profile_name = None
        self.current_location = random.choice(["posA", "posB"])

        self.client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2,
            client_id=f"helmet_{self.device_id}_{random.randint(1000, 9999)}",
            protocol=mqtt.MQTTv311,
        )
        if self.config.username:
            self.client.username_pw_set(self.config.username, self.config.password)
        if self.config.tls:
            self.client.tls_set(cert_reqs=ssl.CERT_NONE, tls_version=ssl.PROTOCOL_TLSv1_2)
            self.client.tls_insecure_set(True)
        self.client.on_connect = self.on_connect
        self.client.on_disconnect = self.on_disconnect

    def on_connect(self, client, userdata, flags, reason_code, properties=None):
        if reason_code == 0:
            self.connected_event.set()
            print(f"[{self.device_id}] Connected to {self.config.broker}:{self.config.port} -> {self.topic}")
        else:
            self.failed_event.set()
            print(f"[{self.device_id}] Connection rejected: {reason_code}")

    def on_disconnect(self, client, userdata, disconnect_flags, reason_code, properties=None):
        if not self.stop_event.is_set():
            self.connected_event.clear()
            print(f"[{self.device_id}] Disconnected: {reason_code}")

    def connect(self):
        try:
            self.client.connect(self.config.broker, self.config.port, 60)
            self.client.loop_start()
            if self.connected_event.wait(timeout=10):
                return True
            if self.failed_event.is_set():
                return False
            print(f"[{self.device_id}] Connection timeout")
            return False
        except Exception as exc:
            print(f"[{self.device_id}] Connection failed: {exc}")
            return False

    def should_stop(self):
        if self.stop_event.is_set():
            return True
        if self.end_time is not None and time.time() >= self.end_time:
            return True
        if self.config.max_messages > 0 and self.sent_count >= self.config.max_messages:
            return True
        return False

    def _resolve_controlled_profile(self):
        # 1. Prioritas tertinggi: Override khusus device ini
        dev_override = DEVICE_OVERRIDES.get(self.device_id)
        if dev_override:
            status = dev_override.get("status", "normal")
            if status in SENSOR_BOUNDS:
                prof = dict(SENSOR_BOUNDS[status])
                if "sos" in dev_override and dev_override["sos"] is not None:
                    prof["sos"] = dev_override["sos"]
                if "vib" in dev_override and dev_override["vib"] is not None:
                    prof["vib"] = dev_override["vib"]
                return status, prof

        # 2. Prioritas kedua: Override skenario global runtime
        scenario = GLOBAL_SCENARIO_OVERRIDE or getattr(self.config, "scenario", "normal")
        target_node = getattr(self.config, "target_node", 1)

        if scenario == "incident_single":
            if self.device_id == target_node:
                return "bahaya", SENSOR_BOUNDS["bahaya"]
            return "normal", SENSOR_BOUNDS["normal"]

        if scenario == "ramp_up":
            elapsed = time.time() - self.start_time
            if elapsed < 20.0:
                return "normal", SENSOR_BOUNDS["normal"]
            elif elapsed < 45.0:
                return "waspada", SENSOR_BOUNDS["waspada"]
            else:
                return "bahaya", SENSOR_BOUNDS["bahaya"]

        if scenario in SENSOR_BOUNDS:
            return scenario, SENSOR_BOUNDS[scenario]

        return "normal", SENSOR_BOUNDS["normal"]

    def _walk_value(self, gas_key, min_v, max_v, step):
        prev = self.sensor_state.get(gas_key)
        # Jika baru atau nilai sebelumnya di luar rentang baru -> snap ke median yang aman
        if prev is None or prev < min_v or prev > max_v:
            val = round(random.uniform((min_v * 0.6 + max_v * 0.4), (min_v * 0.4 + max_v * 0.6)), 2)
        else:
            delta = random.uniform(-step, step)
            val = prev + delta
            # Rebound halus jika mendekati batas (pantulan ke dalam)
            if val < min_v:
                val = min_v + abs(delta) * 0.5
            elif val > max_v:
                val = max_v - abs(delta) * 0.5
        val = round(max(min_v, min(max_v, val)), 2)
        self.sensor_state[gas_key] = val
        return val

    def _calc_raw_voltage(self, ppm, min_ppm, max_ppm, raw_min, raw_max):
        ratio = (ppm - min_ppm) / max(0.001, (max_ppm - min_ppm))
        ratio = max(0.0, min(1.0, ratio))
        raw_val = raw_min + ratio * (raw_max - raw_min) + random.uniform(-0.04, 0.04)
        return round(max(0.1, min(5.0, raw_val)), 2)

    def build_payload_controlled(self):
        profile_name, profile = self._resolve_controlled_profile()

        # Deteksi perubahan status profil -> reset sensor state agar tidak terseret nilai lama
        if self.active_profile_name != profile_name:
            self.active_profile_name = profile_name
            self.sensor_state.clear()

        # Update sensor values with smooth organic drift (random walk) dengan safety guardrails
        mq2 = self._walk_value("mq2", profile["mq2"][0], profile["mq2"][1], profile["mq2"][2])
        mq4 = self._walk_value("mq4", profile["mq4"][0], profile["mq4"][1], profile["mq4"][2])
        mq7 = self._walk_value("mq7", profile["mq7"][0], profile["mq7"][1], profile["mq7"][2])
        mq135 = self._walk_value("mq135", profile["mq135"][0], profile["mq135"][1], profile["mq135"][2])
        mq136 = self._walk_value("mq136", profile["mq136"][0], profile["mq136"][1], profile["mq136"][2])

        raw_min, raw_max = profile["raw_range"]
        mq2_raw = self._calc_raw_voltage(mq2, profile["mq2"][0], profile["mq2"][1], raw_min, raw_max)
        mq4_raw = self._calc_raw_voltage(mq4, profile["mq4"][0], profile["mq4"][1], raw_min, raw_max)
        mq7_raw = self._calc_raw_voltage(mq7, profile["mq7"][0], profile["mq7"][1], raw_min, raw_max)
        mq135_raw = self._calc_raw_voltage(mq135, profile["mq135"][0], profile["mq135"][1], raw_min, raw_max)
        mq136_raw = self._calc_raw_voltage(mq136, profile["mq136"][0], profile["mq136"][1], raw_min, raw_max)

        sos = profile["sos"]
        vib = profile["vib"]

        # Jitter lokasi sesekali untuk realisme checkpoint
        if random.random() < 0.05:
            self.current_location = "posB" if self.current_location == "posA" else "posA"

        rssi = random.randint(-85, -45)
        rssi_gateway = random.randint(-92, -52)

        payload = {
            "gateway": self.config.gateway_id,
            "node": self.device_id,
            "mq2_ppm": mq2,
            "mq4_ppm": mq4,
            "mq7_ppm": mq7,
            "mq135_ppm": mq135,
            "mq136_ppm": mq136,
            "mq2_raw": mq2_raw,
            "mq4_raw": mq4_raw,
            "mq7_raw": mq7_raw,
            "mq135_raw": mq135_raw,
            "mq136_raw": mq136_raw,
            "location": self.current_location,
            "first_receiver_node": None,
            "vib": vib,
            "vibration": vib,
            "sos": sos,
            "rssi_node": rssi,
            "rssi_gateway": rssi_gateway,
            "timestamp": int(time.time() * 1000),
        }

        level = determine_level(payload, sos, vib)
        return payload, level

    def run(self):
        if not self.connect():
            return

        print(f"[{self.device_id}] Started simulation (Mode: {self.config.mode})")

        while not self.should_stop():
            time.sleep(random.uniform(0, 0.2))

            if self.config.mode == "controlled":
                payload_dict, level = self.build_payload_controlled()
            else:
                payload_dict, level = build_payload_random(self.device_id, self.config.gateway_id)

            payload = json.dumps(payload_dict)

            try:
                info = self.client.publish(self.topic, payload, qos=self.config.qos)
                info.wait_for_publish(timeout=5)
                if info.rc != mqtt.MQTT_ERR_SUCCESS:
                    print(f"[{self.device_id}] Publish failed: rc={info.rc}")
                    break
            except Exception as exc:
                print(f"[{self.device_id}] Publish failed: {exc}")
                break

            self.sent_count += 1

            if level == LEVEL_BAHAYA:
                print(f"[{self.device_id}] [BAHAYA]: {payload}")
                time.sleep(BAHAYA_INTERVAL)
            elif level == LEVEL_WASPADA:
                print(f"[{self.device_id}] [WASPADA]: {payload}")
                time.sleep(random.uniform(*WASPADA_INTERVAL))
            else:
                print(f"[{self.device_id}] [AMAN]: {payload}")
                time.sleep(random.uniform(*NORMAL_INTERVAL))

        self.stop()

    def stop(self):
        self.connected_event.clear()
        try:
            self.client.loop_stop()
        finally:
            try:
                self.client.disconnect()
            except Exception:
                pass


def main():
    args = parse_args()
    stop_event = threading.Event()
    start_time = time.time()
    end_time = start_time + args.duration if args.duration > 0 else None

    print(f"\nStarting MinerSafe Simulation with {args.devices} devices...")
    print(f"Mode: {args.mode.upper()}")
    if args.mode == "controlled":
        print(f"Scenario: {args.scenario} (Target Node: {args.target_node})")
    print(f"Target Broker: {args.broker}:{args.port}")
    print(f"Topic Prefix: {args.topic_prefix}/<node_id>")
    print(f"TLS: {'ON' if args.tls else 'OFF'}\n")

    devices = []
    exclude_set = set()
    if args.exclude_nodes:
        for x in str(args.exclude_nodes).split(","):
            if x.strip().isdigit():
                exclude_set.add(int(x.strip()))

    start_node = getattr(args, "start_node", 1) or 1
    current_node = start_node
    while len(devices) < args.devices:
        if current_node not in exclude_set:
            device = HelmetDevice(
                device_id=current_node,
                config=args,
                stop_event=stop_event,
                start_time=start_time,
                end_time=end_time,
            )
            devices.append(device)
            device.start()
            time.sleep(0.08)
        current_node += 1

    # MQTT Control Listener untuk menerima live command dari web dashboard
    ctrl_client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"helmet_sim_ctrl_{random.randint(1000, 9999)}",
        protocol=mqtt.MQTTv311,
    )
    if args.username:
        ctrl_client.username_pw_set(args.username, args.password)
    if args.tls:
        ctrl_client.tls_set(cert_reqs=ssl.CERT_NONE, tls_version=ssl.PROTOCOL_TLSv1_2)
        ctrl_client.tls_insecure_set(True)

    def on_ctrl_connect(c, ud, flags, rc, props=None):
        if rc == 0:
            c.subscribe("minersafe/simulation/command")
            print("[CONTROL] Terhubung & mendengarkan topik minersafe/simulation/command")

    def on_ctrl_message(c, ud, msg):
        global GLOBAL_SCENARIO_OVERRIDE
        try:
            cmd = json.loads(msg.payload.decode("utf-8"))
            action = cmd.get("action")
            if action == "set_scenario":
                sc = cmd.get("scenario")
                GLOBAL_SCENARIO_OVERRIDE = sc
                print(f"[CONTROL] Skenario simulasi diubah menjadi: {sc}")
            elif action == "override_device":
                d_id = int(cmd.get("device_id", 1))
                DEVICE_OVERRIDES[d_id] = {
                    "status": cmd.get("status", "bahaya"),
                    "sos": cmd.get("sos", 0),
                    "vib": cmd.get("vib", 0),
                }
                print(f"[CONTROL] Override Helm #{d_id}: status={cmd.get('status')} sos={cmd.get('sos')} vib={cmd.get('vib')}")
            elif action == "reset_all":
                DEVICE_OVERRIDES.clear()
                GLOBAL_SCENARIO_OVERRIDE = None
                print("[CONTROL] Semua override helm direset ke awal")
        except Exception as err:
            print(f"[CONTROL ERR] Gagal memproses perintah: {err}")

    ctrl_client.on_connect = on_ctrl_connect
    ctrl_client.on_message = on_ctrl_message
    try:
        ctrl_client.connect(args.broker, args.port, 60)
        ctrl_client.loop_start()
    except Exception as exc:
        print(f"[CONTROL] Peringatan: Tidak dapat menghubungkan listener kontrol: {exc}")

    try:
        while any(device.is_alive() for device in devices):
            time.sleep(0.5)
            if end_time is not None and time.time() >= end_time:
                stop_event.set()
                break
    except KeyboardInterrupt:
        print("\nStopping simulation...")
        stop_event.set()

    try:
        ctrl_client.loop_stop()
        ctrl_client.disconnect()
    except Exception:
        pass

    for device in devices:
        device.join()

    total_messages = sum(device.sent_count for device in devices)
    print(f"All devices stopped. Total messages sent: {total_messages}")


if __name__ == "__main__":
    main()
