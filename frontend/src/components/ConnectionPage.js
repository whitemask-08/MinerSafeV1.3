import React, { useState, useEffect } from "react";
import Icon from "./Icon";
import ActionMenu from "./ActionMenu";
import api from "../api";
import { useToast } from "./ConfirmProvider";
import "./ConnectionPage.css";

export default function ConnectionPage() {
  const toast = useToast();

  const [networkData, setNetworkData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState(null);
  const [activeTab, setActiveTab] = useState("interfaces"); // 'interfaces' | 'esp32'

  const [ipMode, setIpMode] = useState(() => localStorage.getItem("minersafe_ip_mode") || "auto");
  const [customPublicIp, setCustomPublicIp] = useState(() => localStorage.getItem("minersafe_custom_public_ip") || "");
  const [isEditingIp, setIsEditingIp] = useState(false);
  const [tempIpInput, setTempIpInput] = useState("");
  const [lastUpdatedTime, setLastUpdatedTime] = useState(new Date());

  const fetchNetworkInfo = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get("/api/system/network-info");
      if (res.data?.success) {
        setNetworkData(res.data);
        setLastUpdatedTime(new Date());
      }
    } catch (err) {
      console.error("Gagal memuat network info:", err);
      setNetworkData((prev) => prev || {
        primaryLanIp: "192.168.8.100",
        publicIp: "Tidak terdeteksi",
        interfaces: [],
        ports: { frontendWeb: 3000, backendApi: 5000, mqttBroker: 1883, mqttWs: 9001, udpDiscovery: 41234 },
        mqttStatus: "disconnected",
      });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchNetworkInfo();
    const id = setInterval(() => fetchNetworkInfo(true), 30000);
    return () => clearInterval(id);
  }, []);

  const handleCopy = (text, key, label = "Teks") => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`${label} disalin ke clipboard.`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSaveCustomIp = (e) => {
    e?.preventDefault();
    const cleanIp = tempIpInput.trim();
    if (!cleanIp) {
      toast.warning("Masukkan alamat IP atau domain DDNS terlebih dahulu.");
      return;
    }
    setCustomPublicIp(cleanIp);
    setIpMode("custom");
    localStorage.setItem("minersafe_custom_public_ip", cleanIp);
    localStorage.setItem("minersafe_ip_mode", "custom");
    setIsEditingIp(false);
    toast.success(`IP publik/domain dikunci ke ${cleanIp}.`);
  };

  const handleResetToAuto = () => {
    setIpMode("auto");
    localStorage.setItem("minersafe_ip_mode", "auto");
    setIsEditingIp(false);
    fetchNetworkInfo();
    toast.info("Kembali ke deteksi IP otomatis.");
  };

  const liveDetectedPublicIp = networkData?.publicIp || "-";
  const effectivePublicIp = ipMode === "custom" && customPublicIp ? customPublicIp : liveDetectedPublicIp;
  const effectiveLanIp = networkData?.primaryLanIp || "127.0.0.1";
  const mqttConnected = networkData?.mqttStatus === "connected";
  const ports = networkData?.ports || { frontendWeb: 3000, backendApi: 5000, mqttBroker: 1883, mqttWs: 9001, udpDiscovery: 41234 };
  const interfaces = Array.isArray(networkData?.interfaces) ? networkData.interfaces : [];

  const firmwareSnippet = `// Konfigurasi Jaringan Gateway / Helm ESP32
const char* WIFI_SSID   = "MinerSafe-WiFi";
const char* WIFI_PASS   = "PasswordWiFi";

// Pilih IP LAN lokal (atau domain DDNS untuk akses WAN)
const char* MQTT_SERVER = "${effectiveLanIp}";
const int   MQTT_PORT   = ${ports.mqttBroker || 1883};
// Gateway otomatis mendengarkan UDP Discovery pada port ${ports.udpDiscovery || 41234}`;

  const firewallScript = `New-NetFirewallRule -DisplayName "MinerSafe Web (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
New-NetFirewallRule -DisplayName "MinerSafe API (5000)" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow
New-NetFirewallRule -DisplayName "MinerSafe MQTT (1883)" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow
New-NetFirewallRule -DisplayName "MinerSafe WS (9001)" -Direction Inbound -Protocol TCP -LocalPort 9001 -Action Allow`;

  return (
    <div className="ms-page conn-page">
      {/* Compact Page Bar */}
      <header className="ms-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Koneksi & Jaringan</h1>
            <span className={`conn-mode-pill ${ipMode === "auto" ? "auto" : "custom"}`}>
              {ipMode === "auto" ? "Auto-Detect" : "IP Kustom"}
            </span>
          </div>
          <p className="ms-page-sub">
            Alamat endpoint LAN/Publik, status broker MQTT, dan konfigurasi koneksi perangkat ESP32.
            Sinkron terakhir: <span className="ms-tabular">{lastUpdatedTime.toLocaleTimeString("id-ID", { hour12: false })}</span>
          </p>
        </div>

        <div className="ms-page-bar-actions">
          <button
            type="button"
            className="ms-btn"
            onClick={() => fetchNetworkInfo(false)}
            disabled={loading}
          >
            <Icon name="refresh" size={14} />
            <span>{loading ? "Memeriksa..." : "Refresh Jaringan"}</span>
          </button>
        </div>
      </header>

      {/* 4-Column Compact Status Strip */}
      <section className="conn-status-strip">
        <div className="conn-stat-box">
          <span className="csb-label">IP LAN Aktif</span>
          <strong className="csb-val safe ms-tabular">{effectiveLanIp}</strong>
          <span className="csb-sub">Jaringan Lokal / Site</span>
        </div>

        <div className="conn-stat-box">
          <span className="csb-label">IP Publik</span>
          <strong className="csb-val amber ms-tabular">{effectivePublicIp}</strong>
          <span className="csb-sub">{ipMode === "custom" ? "Dikunci manual" : "Deteksi otomatis"}</span>
        </div>

        <div className="conn-stat-box">
          <span className="csb-label">MQTT Broker</span>
          <strong className={`csb-val ${mqttConnected ? "safe" : "warn"}`}>
            {mqttConnected ? "Terhubung" : "Standby"}
          </strong>
          <span className="csb-sub ms-tabular">Port {ports.mqttBroker || 1883} · WS {ports.mqttWs || 9001}</span>
        </div>

        <div className="conn-stat-box">
          <span className="csb-label">UDP Auto-Discovery</span>
          <strong className="csb-val ms-tabular">Port {ports.udpDiscovery || 41234}</strong>
          <span className="csb-sub">Broadcast IP ke Gateway</span>
        </div>
      </section>

      {/* 2 Side-by-Side Endpoint Cards */}
      <section className="conn-endpoint-grid">
        {/* Card 1: Lokal & LAN */}
        <div className="conn-card">
          <div className="conn-card-head">
            <div>
              <h3>Akses Lokal & LAN</h3>
              <p>Dipakai oleh komputer ruang kontrol dan perangkat ESP32 dalam satu jaringan.</p>
            </div>
            <button
              type="button"
              className="ms-btn ms-btn-sm"
              onClick={() => handleCopy(effectiveLanIp, "lan-ip", "IP LAN")}
            >
              <Icon name={copiedKey === "lan-ip" ? "check" : "copy"} size={13} />
              <span>Salin IP</span>
            </button>
          </div>

          <div className="conn-ep-list">
            {[
              { key: "lan-web", name: "Web Dashboard", val: `http://${effectiveLanIp}:${ports.frontendWeb || 3000}` },
              { key: "lan-api", name: "Backend API", val: `http://${effectiveLanIp}:${ports.backendApi || 5000}/api` },
              { key: "lan-mqtt", name: "MQTT Broker", val: `${effectiveLanIp}:${ports.mqttBroker || 1883}` },
              { key: "lan-udp", name: "UDP Discovery", val: `255.255.255.255:${ports.udpDiscovery || 41234}` },
            ].map((item) => (
              <div key={item.key} className="conn-ep-row">
                <span className="cer-name">{item.name}</span>
                <code className="cer-val ms-tabular">{item.val}</code>
                <button
                  type="button"
                  className="cer-copy"
                  onClick={() => handleCopy(item.val, item.key, item.name)}
                  title={`Salin ${item.name}`}
                >
                  <Icon name={copiedKey === item.key ? "check" : "copy"} size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Card 2: Publik / DDNS */}
        <div className="conn-card">
          <div className="conn-card-head">
            <div>
              <h3>Akses Publik / DDNS</h3>
              <p>Untuk pemantauan dari luar jaringan site (pastikan port forwarding aktif).</p>
            </div>
            <div className="conn-card-actions">
              <button
                type="button"
                className="ms-btn ms-btn-sm"
                onClick={() => handleCopy(effectivePublicIp, "pub-ip-btn", "IP Publik")}
              >
                <Icon name={copiedKey === "pub-ip-btn" ? "check" : "copy"} size={13} />
                <span>Salin IP</span>
              </button>
              <ActionMenu
                size="sm"
                label="Opsi IP publik"
                items={[
                  {
                    label: isEditingIp ? "Batal Ubah IP" : "Ubah IP / Domain DDNS",
                    icon: "edit-2",
                    onClick: () => {
                      setTempIpInput(effectivePublicIp === "-" ? "" : effectivePublicIp);
                      setIsEditingIp((v) => !v);
                    },
                  },
                  ipMode === "custom" && {
                    label: "Gunakan Deteksi Otomatis",
                    icon: "refresh",
                    dividerBefore: true,
                    onClick: handleResetToAuto,
                  },
                ]}
              />
            </div>
          </div>

          {isEditingIp && (
            <form className="conn-ip-form" onSubmit={handleSaveCustomIp}>
              <input
                type="text"
                value={tempIpInput}
                onChange={(e) => setTempIpInput(e.target.value)}
                placeholder="Contoh: 103.x.x.x atau domain.duckdns.org"
                autoFocus
              />
              <button type="submit" className="ms-btn ms-btn-sm ms-btn-primary">Simpan</button>
            </form>
          )}

          <div className="conn-ep-list">
            {[
              { key: "pub-ip", name: "IP / Domain", val: effectivePublicIp },
              { key: "pub-web", name: "Web Publik", val: `http://${effectivePublicIp}:${ports.frontendWeb || 3000}` },
              { key: "pub-api", name: "API Publik", val: `http://${effectivePublicIp}:${ports.backendApi || 5000}/api` },
              { key: "pub-mqtt", name: "MQTT Publik", val: `${effectivePublicIp}:${ports.mqttBroker || 1883}` },
            ].map((item) => (
              <div key={item.key} className="conn-ep-row">
                <span className="cer-name">{item.name}</span>
                <code className="cer-val ms-tabular">{item.val}</code>
                <button
                  type="button"
                  className="cer-copy"
                  onClick={() => handleCopy(item.val, item.key, item.name)}
                  title={`Salin ${item.name}`}
                >
                  <Icon name={copiedKey === item.key ? "check" : "copy"} size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Secondary Tabs: Interfaces & Ports vs ESP32 Guide */}
      <section className="conn-tabs-card">
        <div className="conn-tabs-head">
          <button
            type="button"
            className={activeTab === "interfaces" ? "active" : ""}
            onClick={() => setActiveTab("interfaces")}
          >
            Daftar Interface & Port
          </button>
          <button
            type="button"
            className={activeTab === "esp32" ? "active" : ""}
            onClick={() => setActiveTab("esp32")}
          >
            Panduan Koneksi ESP32 & IP Dinamis
          </button>
        </div>

        {activeTab === "interfaces" ? (
          <div className="conn-tab-body">
            <div className="conn-sub-grid">
              <div>
                <h4>Interface Jaringan Terdeteksi ({interfaces.length})</h4>
                {interfaces.length === 0 ? (
                  <p className="conn-muted">Tidak ada daftar interface tambahan dari server.</p>
                ) : (
                  <table className="conn-simple-table">
                    <thead>
                      <tr>
                        <th>Adapter</th>
                        <th>IPv4</th>
                        <th>Netmask</th>
                      </tr>
                    </thead>
                    <tbody>
                      {interfaces.map((iface, idx) => (
                        <tr key={idx}>
                          <td>{iface.name}</td>
                          <td className="ms-tabular">{iface.ip}</td>
                          <td className="ms-tabular">{iface.netmask || "255.255.255.0"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div>
                <h4>Alokasi Port Layanan</h4>
                <table className="conn-simple-table">
                  <thead>
                    <tr>
                      <th>Layanan</th>
                      <th>Port</th>
                      <th>Protokol</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td>Web Dashboard</td><td className="ms-tabular">{ports.frontendWeb || 3000}</td><td>TCP / HTTP</td></tr>
                    <tr><td>Backend REST API</td><td className="ms-tabular">{ports.backendApi || 5000}</td><td>TCP / HTTP</td></tr>
                    <tr><td>Mosquitto MQTT</td><td className="ms-tabular">{ports.mqttBroker || 1883}</td><td>TCP / MQTT</td></tr>
                    <tr><td>MQTT WebSockets</td><td className="ms-tabular">{ports.mqttWs || 9001}</td><td>TCP / WS</td></tr>
                    <tr><td>UDP Discovery</td><td className="ms-tabular">{ports.udpDiscovery || 41234}</td><td>UDP Broadcast</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="conn-code-block">
              <div className="ccb-head">
                <span>Buka Port Firewall Windows (PowerShell Admin)</span>
                <button
                  type="button"
                  className="ms-btn ms-btn-sm ms-btn-ghost"
                  onClick={() => handleCopy(firewallScript, "fw", "Script Firewall")}
                >
                  <Icon name={copiedKey === "fw" ? "check" : "copy"} size={12} /> Salin
                </button>
              </div>
              <pre>{firewallScript}</pre>
            </div>
          </div>
        ) : (
          <div className="conn-tab-body">
            <div className="conn-esp-notes">
              <div className="cen-box">
                <strong>1. Deteksi Otomatis di Jaringan Lokal (LAN)</strong>
                <p>
                  Backend memancarkan UDP broadcast di port <code>{ports.udpDiscovery || 41234}</code>.
                  Firmware Gateway ESP32 otomatis menangkap alamat IP server tanpa perlu flash ulang setiap pindah router.
                </p>
              </div>
              <div className="cen-box">
                <strong>2. Penanganan IP Publik Dinamis</strong>
                <p>
                  Untuk akses dari luar site dengan IP ISP yang berubah-ubah, gunakan domain DDNS gratis (seperti DuckDNS)
                  lalu simpan di tombol <strong>Ubah IP</strong> di atas dan di firmware gateway.
                </p>
              </div>
            </div>

            <div className="conn-code-block">
              <div className="ccb-head">
                <span>Contoh Konfigurasi Firmware ESP32 (Arduino / C++)</span>
                <button
                  type="button"
                  className="ms-btn ms-btn-sm ms-btn-ghost"
                  onClick={() => handleCopy(firmwareSnippet, "fw-esp", "Kode Firmware")}
                >
                  <Icon name={copiedKey === "fw-esp" ? "check" : "copy"} size={12} /> Salin Kode
                </button>
              </div>
              <pre>{firmwareSnippet}</pre>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
