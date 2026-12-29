import React, { useState, useEffect, useMemo } from "react";
import Icon from "./Icon";
import ActionMenu from "./ActionMenu";
import api from "../api";
import FloatingLoadingHUD from "./FloatingLoadingHUD";
import { useToast } from "./ConfirmProvider";
import "./SimulatorPage.css";

const VIRTUAL_MINER_NAMES = [
  "Budi Santoso", "Agus Prasetyo", "Dedi Kurniawan", "Rian Hidayat",
  "Eko Saputra", "Fajar Nugroho", "Hendra Wijaya", "Ilham Ramadhan",
  "Joko Susilo", "Lukman Hakim", "M. Yusuf", "Nur Hidayat",
  "Panji Surya", "Rizky Pratama", "Sigit Purnomo", "Taufik Hidayat",
  "Wahyu Setiawan", "Yudi Pratama", "Zainal Arifin", "Bambang Irawan",
];

const QUICK_COUNTS = [5, 10, 20];

const SCENARIOS = [
  { key: "normal", label: "Normal", tone: "safe" },
  { key: "waspada", label: "Waspada", tone: "warn" },
  { key: "bahaya", label: "Bahaya", tone: "danger" },
  { key: "incident_single", label: "1 Insiden", tone: "danger" },
];

export default function SimulatorPage({
  userRole,
  currentUsername,
  simulationStatus,
  refreshSimulationStatus,
}) {
  const toast = useToast();

  // Simplified 2-Tab Navigation: 'virtual' | 'hardware'
  const [activeTab, setActiveTab] = useState("virtual");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Virtual Fleet settings (Node #03 s/d #N)
  const [virtualCountInput, setVirtualCountInput] = useState(
    simulationStatus?.helmCount ? String(simulationStatus.helmCount) : "10"
  );
  const [activeMode, setActiveMode] = useState(simulationStatus?.mode || "controlled");
  const [activeScenario, setActiveScenario] = useState(simulationStatus?.scenario || "normal");
  const [targetNodeInput, setTargetNodeInput] = useState(
    simulationStatus?.targetNode ? String(simulationStatus.targetNode) : "3"
  );

  // Live Users & Sensor Telemetry for Real Nodes (#01 & #02)
  const [liveUsers, setLiveUsers] = useState([]);
  const [deviceOverrides, setDeviceOverrides] = useState({});
  const [telemetryLogs, setTelemetryLogs] = useState([]);
  const [telemetryPaused, setTelemetryPaused] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [hudState, setHudState] = useState({
    isOpen: false,
    title: "",
    subtitle: "",
    stage: "",
    type: "info",
  });

  // Replica USB Serial Bridge State (Node #02)
  const [replicaBridge, setReplicaBridge] = useState({
    running: false,
    port: null,
    baud: 9600,
    node: 2,
    pid: null,
    startedAt: null,
    lastLog: null,
  });
  const [availablePorts, setAvailablePorts] = useState([]);
  const [selectedPort, setSelectedPort] = useState("COM7");
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [scanningPorts, setScanningPorts] = useState(false);

  const effectiveUsername =
    currentUsername ||
    (typeof window !== "undefined" ? localStorage.getItem("minersafe_username") : null) ||
    "admin";

  useEffect(() => {
    if (simulationStatus?.helmCount) setVirtualCountInput(String(simulationStatus.helmCount));
    if (simulationStatus?.mode) setActiveMode(simulationStatus.mode);
    if (simulationStatus?.scenario) setActiveScenario(simulationStatus.scenario);
    if (simulationStatus?.targetNode) setTargetNodeInput(String(simulationStatus.targetNode));
  }, [simulationStatus]);

  useEffect(() => {
    let mounted = true;
    const fetchLiveUsers = async () => {
      try {
        const res = await api.get("/api/users");
        if (mounted && Array.isArray(res.data)) setLiveUsers(res.data);
      } catch (err) {}
    };
    fetchLiveUsers();
    const id = setInterval(fetchLiveUsers, 2000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!simulationStatus?.running || telemetryPaused) return;
    const fetchTelemetry = async () => {
      try {
        const res = await api.get("/api/simulation/telemetry");
        if (res.data?.success && Array.isArray(res.data.messages)) {
          setTelemetryLogs(res.data.messages);
        }
      } catch (err) {}
    };
    fetchTelemetry();
    const id = setInterval(fetchTelemetry, 1500);
    return () => clearInterval(id);
  }, [simulationStatus?.running, telemetryPaused]);

  useEffect(() => {
    refreshSimulationStatus?.();
    const id = setInterval(() => refreshSimulationStatus?.(), 3000);
    return () => clearInterval(id);
  }, []);

  const fetchReplicaStatus = async () => {
    try {
      const res = await api.get("/api/replica-bridge/status");
      if (res.data) {
        setReplicaBridge(res.data);
        if (res.data.port) setSelectedPort(res.data.port);
      }
    } catch (err) {}
  };

  const fetchAvailablePorts = async (silent = false) => {
    if (!silent) setScanningPorts(true);
    try {
      const res = await api.get("/api/replica-bridge/ports");
      if (res.data?.success && Array.isArray(res.data.ports)) {
        setAvailablePorts(res.data.ports);
        if (res.data.ports.length > 0) {
          const arduino = res.data.ports.find((p) => p.isArduino);
          setSelectedPort((prev) => {
            if (prev && res.data.ports.some((p) => p.port === prev)) return prev;
            return arduino ? arduino.port : res.data.ports[0].port;
          });
        }
      }
    } catch (err) {
    } finally {
      if (!silent) setScanningPorts(false);
    }
  };

  useEffect(() => {
    fetchReplicaStatus();
    fetchAvailablePorts(true);
    const id = setInterval(fetchReplicaStatus, 2500);
    return () => clearInterval(id);
  }, []);

  const virtualHelmsCount = Math.max(1, Math.min(50, Number(virtualCountInput) || 10));

  const node1Data = useMemo(
    () => liveUsers.find((u) => Number(u.node) === 1) || null,
    [liveUsers]
  );

  const node2Data = useMemo(
    () => liveUsers.find((u) => Number(u.node) === 2) || null,
    [liveUsers]
  );

  const isNode1Live = useMemo(() => {
    if (!node1Data?.last_data_time) return false;
    return (Date.now() - new Date(node1Data.last_data_time).getTime()) / 1000 < 45;
  }, [node1Data]);

  const handleStartSimulation = async (scenarioOverride = null) => {
    setBusyAction(true);
    const scenarioToUse = scenarioOverride || activeScenario;
    const countToUse = virtualHelmsCount;

    setHudState({
      isOpen: true,
      title: "Menjalankan Simulator",
      subtitle: `Menyiapkan ${countToUse} helm virtual (Node #03 s/d #${countToUse + 2})...`,
      stage: "Menghubungkan ke broker MQTT",
      type: "info",
    });

    try {
      const res = await api.post("/api/simulation/start", {
        helmCount: countToUse,
        mode: activeMode,
        scenario: scenarioToUse,
        targetNode: Number(targetNodeInput) || 3,
        requestedBy: effectiveUsername,
        excludeNodes: "1,2",
        startNode: 3,
      });

      setHudState((prev) => ({ ...prev, isOpen: false }));
      if (res.data?.success) {
        toast.success(`Simulasi berjalan untuk ${countToUse} helm (Node #03–#${countToUse + 2}).`);
        refreshSimulationStatus?.();
        setDeviceOverrides({});
      }
    } catch (err) {
      setHudState((prev) => ({ ...prev, isOpen: false }));
      toast.error(err.response?.data?.error || err.message || "Gagal memulai simulasi.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleStopSimulation = async () => {
    setBusyAction(true);
    setHudState({
      isOpen: true,
      title: "Menghentikan Simulator",
      subtitle: "Menghentikan pengiriman data telemetri virtual...",
      stage: "Menutup proses simulator",
      type: "warning",
    });

    try {
      const res = await api.post("/api/simulation/stop", { requestedBy: effectiveUsername });
      setHudState((prev) => ({ ...prev, isOpen: false }));
      if (res.data?.success) {
        toast.info("Simulator berhasil dihentikan.");
        refreshSimulationStatus?.();
        setDeviceOverrides({});
      }
    } catch (err) {
      setHudState((prev) => ({ ...prev, isOpen: false }));
      toast.error(err.response?.data?.error || err.message || "Gagal menghentikan simulasi.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleApplyPreset = async (scenarioKey) => {
    setActiveScenario(scenarioKey);
    if (!simulationStatus?.running) {
      return;
    }

    setBusyAction(true);
    try {
      await api.post("/api/simulation/command", {
        requestedBy: effectiveUsername,
        command: { action: "set_scenario", scenario: scenarioKey },
      });
      toast.info(`Skenario diubah ke ${scenarioKey.toUpperCase()}.`);
      refreshSimulationStatus?.();
    } catch (err) {
      toast.error(err.response?.data?.error || "Gagal menerapkan skenario.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleOverrideDevice = async (deviceId, status, sosVal = null, vibVal = null) => {
    const current = deviceOverrides[deviceId] || { status: "normal", sos: 0, vib: 0 };
    const newStatus = status !== null ? status : current.status;
    const newSos = sosVal !== null ? sosVal : current.sos;
    const newVib = vibVal !== null ? vibVal : current.vib;

    setDeviceOverrides((prev) => ({
      ...prev,
      [deviceId]: { status: newStatus, sos: newSos, vib: newVib },
    }));

    try {
      await api.post("/api/simulation/command", {
        requestedBy: effectiveUsername,
        command: {
          action: "override_device",
          device_id: deviceId,
          status: newStatus,
          sos: newSos,
          vib: newVib,
        },
      });
      const label = deviceId === 2 ? "Helm Replika #02" : `Helm #${deviceId}`;
      const msg = `${label}: ${newStatus.toUpperCase()}${newSos ? " + SOS" : ""}${newVib ? " + Getar" : ""}`;
      if (newStatus === "bahaya" || newSos) toast.error(msg);
      else if (newStatus === "waspada") toast.warning(msg);
      else toast.success(msg);
    } catch (err) {
      toast.error(err.response?.data?.error || "Gagal mengirim perintah ke perangkat.");
    }
  };

  const handleResetAllOverrides = async () => {
    setDeviceOverrides({});
    try {
      await api.post("/api/simulation/command", {
        requestedBy: effectiveUsername,
        command: { action: "reset_all" },
      });
      toast.success("Semua helm dikembalikan ke kondisi normal.");
    } catch (err) {
      toast.error("Gagal mereset status helm.");
    }
  };

  const handleToggleReplicaBridge = async () => {
    setBridgeLoading(true);
    if (replicaBridge.running) {
      try {
        const res = await api.post("/api/replica-bridge/stop", { requestedBy: effectiveUsername });
        if (res.data?.success) {
          toast.info("Koneksi USB Helm Replika diputus.");
          await fetchReplicaStatus();
        }
      } catch (err) {
        toast.error(err.response?.data?.error || "Gagal memutus koneksi USB.");
      } finally {
        setBridgeLoading(false);
      }
      return;
    }

    const portToUse = selectedPort || "COM7";
    setHudState({
      isOpen: true,
      title: "Menghubungkan Helm Replika",
      subtitle: `Membuka serial USB ${portToUse} (9600 baud) untuk Node #02...`,
      stage: "Menjalankan USB bridge",
      type: "info",
    });

    try {
      const res = await api.post("/api/replica-bridge/start", {
        port: portToUse,
        baud: 9600,
        node: 2,
        requestedBy: effectiveUsername,
      });
      setHudState((p) => ({ ...p, isOpen: false }));
      if (res.data?.success) {
        toast.success(`Helm Replika terhubung di ${portToUse}.`);
        await fetchReplicaStatus();
      }
    } catch (err) {
      setHudState((p) => ({ ...p, isOpen: false }));
      toast.error(err.response?.data?.error || "Gagal menghubungkan Helm Replika.");
    } finally {
      setBridgeLoading(false);
    }
  };

  if (userRole !== "admin") {
    return (
      <div className="ms-access-denied">
        Halaman Simulator hanya dapat diakses oleh Administrator.
      </div>
    );
  }

  const node2CurrentStatus = deviceOverrides[2]?.status || (node2Data?.sos === 1 ? "bahaya" : "normal");
  const node2CurrentSos = Boolean(deviceOverrides[2]?.sos || node2Data?.sos === 1);

  return (
    <div className="ms-page sim-page">
      <FloatingLoadingHUD
        isOpen={hudState.isOpen}
        title={hudState.title}
        subtitle={hudState.subtitle}
        stage={hudState.stage}
        type={hudState.type}
        onCancel={() => {
          setHudState((p) => ({ ...p, isOpen: false }));
          setBusyAction(false);
        }}
      />

      {/* Compact Page Bar with 1 Primary Start/Stop Action */}
      <header className="ms-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Simulator & Uji Perangkat</h1>
            <span className={`sim-state-badge ${simulationStatus?.running ? "live" : "idle"}`}>
              <span className="dot" />
              <span>{simulationStatus?.running ? `LIVE · ${virtualHelmsCount} Helm` : "IDLE"}</span>
            </span>
          </div>
          <p className="ms-page-sub">
            Uji alur telemetri dengan helm virtual (#03+) atau pantau langsung perangkat fisik (#01 & #02).
          </p>
        </div>

        <div className="ms-page-bar-actions">
          {simulationStatus?.running ? (
            <button
              type="button"
              className="ms-btn ms-btn-danger"
              onClick={handleStopSimulation}
              disabled={busyAction}
            >
              <Icon name="stop" size={14} />
              <span>Hentikan Simulasi</span>
            </button>
          ) : (
            <button
              type="button"
              className="ms-btn ms-btn-primary"
              onClick={() => handleStartSimulation()}
              disabled={busyAction}
            >
              <Icon name="play" size={14} />
              <span>Mulai Simulasi</span>
            </button>
          )}

          <ActionMenu
            label="Opsi simulator"
            items={[
              {
                label: "Reset Semua ke Normal",
                icon: "refresh",
                disabled: busyAction,
                onClick: handleResetAllOverrides,
              },
              activeTab === "virtual" && {
                label: showAdvanced ? "Tutup Pengaturan Lanjutan" : "Pengaturan Lanjutan",
                icon: "settings",
                active: showAdvanced,
                dividerBefore: true,
                onClick: () => setShowAdvanced((v) => !v),
              },
            ]}
          />
        </div>
      </header>

      {/* Focused 2-Tab Navigation */}
      <div className="sim-tabs-row" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "virtual"}
          className={`sim-tab-btn ${activeTab === "virtual" ? "active" : ""}`}
          onClick={() => setActiveTab("virtual")}
        >
          <Icon name="users" size={15} />
          <span>Simulasi Virtual</span>
          {simulationStatus?.running && <span className="sim-tab-dot live" />}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "hardware"}
          className={`sim-tab-btn ${activeTab === "hardware" ? "active" : ""}`}
          onClick={() => setActiveTab("hardware")}
        >
          <Icon name="radio" size={15} />
          <span>Perangkat Fisik (#01 & Replika #02)</span>
          {(isNode1Live || replicaBridge.running) && <span className="sim-tab-dot live" />}
        </button>
      </div>

      {/* =================================================================
          TAB 1: SIMULASI VIRTUAL (Quick Bar + 2-Col Controls & Live Log)
          ================================================================= */}
      {activeTab === "virtual" && (
        <div className="sim-virtual-wrap">
          {/* 1-Row Quick Preset Bar */}
          <div className="sim-quick-bar">
            <div className="sim-qb-group">
              <span className="sim-qb-label">Jumlah Helm</span>
              <div className="sim-count-pills">
                {QUICK_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={Number(virtualCountInput) === n ? "active" : ""}
                    onClick={() => setVirtualCountInput(String(n))}
                    disabled={simulationStatus?.running}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={virtualCountInput}
                  onChange={(e) => setVirtualCountInput(e.target.value)}
                  disabled={simulationStatus?.running}
                  className="sim-count-input ms-tabular"
                  aria-label="Jumlah helm custom"
                />
              </div>
            </div>

            <div className="sim-qb-divider" />

            <div className="sim-qb-group">
              <span className="sim-qb-label">Skenario</span>
              <div className="sim-scenario-pills">
                {SCENARIOS.map((sc) => (
                  <button
                    key={sc.key}
                    type="button"
                    className={`sim-sc-pill tone-${sc.tone} ${activeScenario === sc.key ? "active" : ""}`}
                    onClick={() => handleApplyPreset(sc.key)}
                    disabled={busyAction}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Collapsible Advanced Drawer */}
          {showAdvanced && (
            <div className="sim-advanced-panel">
              <div className="sim-adv-item">
                <label>Pola Data</label>
                <div className="sim-adv-seg">
                  <button
                    type="button"
                    className={activeMode === "controlled" ? "active" : ""}
                    onClick={() => setActiveMode("controlled")}
                    disabled={simulationStatus?.running}
                  >
                    Terkontrol
                  </button>
                  <button
                    type="button"
                    className={activeMode === "random" ? "active" : ""}
                    onClick={() => setActiveMode("random")}
                    disabled={simulationStatus?.running}
                  >
                    Acak (Stress Test)
                  </button>
                </div>
              </div>

              <div className="sim-adv-item">
                <label htmlFor="sim-target-node">Target Node (1 Insiden)</label>
                <input
                  id="sim-target-node"
                  type="number"
                  min="3"
                  max={virtualHelmsCount + 2}
                  value={targetNodeInput}
                  onChange={(e) => setTargetNodeInput(e.target.value)}
                  disabled={simulationStatus?.running}
                  className="sim-adv-input ms-tabular"
                />
              </div>

              <div className="sim-adv-note">
                <Icon name="shield-check" size={14} />
                <span>Node #01 (Asli) dan #02 (Replika) otomatis dikecualikan agar tidak bertabrakan dengan simulator.</span>
              </div>
            </div>
          )}

          {/* 2-Column Main Split: Left Compact Helmet Rows (7fr) + Right Live MQTT Log (5fr) */}
          <div className="sim-split-grid">
            <section className="sim-panel">
              <div className="sim-panel-head">
                <h3>Kontrol Per Helm ({virtualHelmsCount})</h3>
                <span className="sim-panel-meta ms-tabular">Node #03 – #{virtualHelmsCount + 2}</span>
              </div>

              <div className="sim-helmet-rows">
                {Array.from({ length: virtualHelmsCount }, (_, idx) => {
                  const deviceId = idx + 3;
                  const minerName = VIRTUAL_MINER_NAMES[idx % VIRTUAL_MINER_NAMES.length];
                  const isTarget = activeScenario === "incident_single" && deviceId === (Number(targetNodeInput) || 3);

                  const ov = deviceOverrides[deviceId] || {
                    status: isTarget
                      ? "bahaya"
                      : activeScenario === "bahaya"
                        ? "bahaya"
                        : activeScenario === "waspada"
                          ? "waspada"
                          : "normal",
                    sos: isTarget ? 1 : 0,
                    vib: isTarget ? 1 : 0,
                  };

                  const isDanger = ov.status === "bahaya";
                  const isWarn = ov.status === "waspada";
                  const isNormal = ov.status === "normal";

                  return (
                    <div
                      key={deviceId}
                      className={`sim-h-row state-${isDanger || ov.sos ? "danger" : isWarn ? "warn" : "safe"}`}
                    >
                      <div className="sim-h-info">
                        <span className="sim-h-id ms-tabular">#{String(deviceId).padStart(2, "0")}</span>
                        <span className="sim-h-name">{minerName}</span>
                        <span className={`sim-h-pill ${isDanger || ov.sos ? "danger" : isWarn ? "warn" : "safe"}`}>
                          {ov.sos ? "SOS" : isDanger ? "Bahaya" : isWarn ? "Waspada" : "Aman"}
                        </span>
                      </div>

                      <div className="sim-h-actions">
                        <button
                          type="button"
                          className={`sh-btn ${isNormal && !ov.sos ? "active-safe" : ""}`}
                          onClick={() => handleOverrideDevice(deviceId, "normal", 0, 0)}
                        >
                          Normal
                        </button>
                        <button
                          type="button"
                          className={`sh-btn ${isWarn && !ov.sos ? "active-warn" : ""}`}
                          onClick={() => handleOverrideDevice(deviceId, "waspada", 0, 0)}
                        >
                          Waspada
                        </button>
                        <button
                          type="button"
                          className={`sh-btn ${isDanger && !ov.sos ? "active-danger" : ""}`}
                          onClick={() => handleOverrideDevice(deviceId, "bahaya", null, null)}
                        >
                          Bahaya
                        </button>
                        <ActionMenu
                          size="xs"
                          label={`Aksi darurat Helm #${deviceId}`}
                          items={[
                            {
                              label: ov.sos ? "Matikan SOS Darurat" : "Picu SOS Darurat",
                              icon: "alert-triangle",
                              variant: "danger",
                              active: Boolean(ov.sos),
                              onClick: () => handleOverrideDevice(deviceId, null, ov.sos ? 0 : 1, null),
                            },
                            {
                              label: ov.vib ? "Matikan Getaran" : "Picu Getaran (SW-420)",
                              icon: "activity",
                              variant: "warning",
                              active: Boolean(ov.vib),
                              onClick: () => handleOverrideDevice(deviceId, null, null, ov.vib ? 0 : 1),
                            },
                          ]}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="sim-panel">
              <div className="sim-panel-head">
                <h3>Live Log MQTT</h3>
                <div className="sim-log-controls">
                  <button
                    type="button"
                    className="ms-btn ms-btn-sm"
                    onClick={() => setTelemetryPaused((v) => !v)}
                  >
                    <Icon name={telemetryPaused ? "play" : "pause"} size={12} />
                    <span>{telemetryPaused ? "Lanjut" : "Jeda"}</span>
                  </button>
                  <ActionMenu
                    size="sm"
                    label="Opsi log MQTT"
                    items={[
                      {
                        label: "Bersihkan Log",
                        icon: "trash",
                        variant: "danger",
                        disabled: telemetryLogs.length === 0,
                        onClick: () => setTelemetryLogs([]),
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="sim-log-stream">
                {telemetryLogs.length === 0 ? (
                  <div className="sim-log-empty">
                    {simulationStatus?.running
                      ? "Menunggu paket MQTT masuk..."
                      : "Klik Mulai Simulasi di kanan atas untuk melihat aliran data MQTT."}
                  </div>
                ) : (
                  telemetryLogs.map((log, index) => {
                    const isSOS = log.sos === 1;
                    const isDanger = isSOS || (log.mq7_ppm && log.mq7_ppm >= 50) || (log.mq4_ppm && log.mq4_ppm >= 15000);
                    const isWarn = !isDanger && ((log.mq7_ppm && log.mq7_ppm >= 25) || (log.mq4_ppm && log.mq4_ppm >= 5000));
                    return (
                      <div key={index} className={`sim-log-line ms-tabular ${isDanger ? "danger" : isWarn ? "warn" : ""}`}>
                        <span className="sl-time">
                          {new Date(log.timestamp || Date.now()).toLocaleTimeString("id-ID", { hour12: false })}
                        </span>
                        <span className="sl-node">#{String(log.node).padStart(2, "0")}</span>
                        <span className="sl-vals">
                          CO {Number(log.mq7_ppm || 0).toFixed(1)} · CH₄ {Number(log.mq4_ppm || 0).toFixed(0)} · H₂S {Number(log.mq136_ppm || 0).toFixed(1)}
                        </span>
                        {isSOS && <span className="sl-flag danger">SOS</span>}
                        {log.vib === 1 && <span className="sl-flag warn">VIB</span>}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 2: PERANGKAT FISIK (#01 ASLI & #02 REPLIKA USB)
          ================================================================= */}
      {activeTab === "hardware" && (
        <div className="sim-hw-grid">
          {/* Left Card: Real Helm #01 */}
          <section className="sim-hw-card">
            <div className="sim-hw-head">
              <div>
                <h3>Helm Asli (Node #01)</h3>
                <p>Pembacaan sensor fisik langsung via radio LoRa ke Gateway.</p>
              </div>
              <span className={`sim-state-badge ${isNode1Live ? "live" : "idle"}`}>
                <span className="dot" />
                <span>{isNode1Live ? "Aktif" : "Menunggu"}</span>
              </span>
            </div>

            <div className="sim-hw-sensors">
              {[
                { label: "CO (MQ-7)", ppm: node1Data?.mq7_ppm, raw: node1Data?.mq7_raw, dec: 1 },
                { label: "CH₄ (MQ-4)", ppm: node1Data?.mq4_ppm, raw: node1Data?.mq4_raw, dec: 0 },
                { label: "LPG (MQ-2)", ppm: node1Data?.mq2_ppm, raw: node1Data?.mq2_raw, dec: 0 },
                { label: "H₂S (MQ-136)", ppm: node1Data?.mq136_ppm, raw: node1Data?.mq136_raw, dec: 1 },
                { label: "CO₂ (MQ-135)", ppm: node1Data?.mq135_ppm, raw: node1Data?.mq135_raw, dec: 0 },
              ].map((g) => (
                <div key={g.label} className="sim-hw-sensor-tile">
                  <span className="shs-label">{g.label}</span>
                  <strong className="shs-val ms-tabular">
                    {g.ppm != null ? Number(g.ppm).toFixed(g.dec) : "0"} <small>ppm</small>
                  </strong>
                  <span className="shs-volt ms-tabular">
                    {g.raw != null ? `${Number(g.raw).toFixed(2)} V` : "-"}
                  </span>
                </div>
              ))}

              <div className="sim-hw-sensor-tile">
                <span className="shs-label">Sinyal RSSI</span>
                <strong className="shs-val ms-tabular">
                  {node1Data?.rssi_node != null ? `${node1Data.rssi_node} dBm` : "-"}
                </strong>
                <span className="shs-volt ms-tabular">
                  {node1Data?.total_packets || 0} paket
                </span>
              </div>
            </div>

            <div className="sim-hw-foot ms-tabular">
              <span>Update terakhir: {node1Data?.last_data_time ? new Date(node1Data.last_data_time).toLocaleTimeString("id-ID", { hour12: false }) : "Belum ada data"}</span>
            </div>
          </section>

          {/* Right Card: Replica Helm USB #02 */}
          <section className="sim-hw-card">
            <div className="sim-hw-head">
              <div>
                <h3>Helm Replika USB (Node #02)</h3>
                <p>Kontrol langsung LED & buzzer pada perangkat peraga via kabel serial.</p>
              </div>
              <div className="sim-led-preview" title="Indikator Status Aktif">
                <span className={`led-dot green ${node2CurrentStatus === "normal" && !node2CurrentSos ? "on" : ""}`} />
                <span className={`led-dot yellow ${node2CurrentStatus === "waspada" && !node2CurrentSos ? "on" : ""}`} />
                <span className={`led-dot red ${node2CurrentStatus === "bahaya" || node2CurrentSos ? "on" : ""}`} />
              </div>
            </div>

            <div className="sim-usb-row">
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                disabled={replicaBridge.running || bridgeLoading}
                className="sim-port-select"
                aria-label="Pilih Port COM"
              >
                {availablePorts.length > 0 ? (
                  availablePorts.map((p) => (
                    <option key={p.port} value={p.port}>
                      {p.port} {p.isArduino ? "(Arduino)" : `(${p.description.slice(0, 22)})`}
                    </option>
                  ))
                ) : (
                  <option value="COM7">COM7 (Default)</option>
                )}
              </select>

              <button
                type="button"
                className={`ms-btn ${replicaBridge.running ? "ms-btn-danger" : "ms-btn-safety"}`}
                onClick={handleToggleReplicaBridge}
                disabled={bridgeLoading}
              >
                <Icon name={replicaBridge.running ? "stop" : "play"} size={14} />
                <span>{bridgeLoading ? "Proses..." : replicaBridge.running ? "Putuskan" : "Hubungkan"}</span>
              </button>

              <ActionMenu
                label="Opsi port USB"
                items={[
                  {
                    label: scanningPorts ? "Memindai Port..." : "Pindai Ulang Port COM",
                    icon: "refresh",
                    disabled: scanningPorts || replicaBridge.running,
                    onClick: () => fetchAvailablePorts(false),
                  },
                  {
                    label: "Reset Replika ke Normal",
                    icon: "shield-check",
                    dividerBefore: true,
                    onClick: () => handleOverrideDevice(2, "normal", 0, 0),
                  },
                ]}
              />
            </div>

            <div className={`sim-usb-status ${replicaBridge.running ? "connected" : ""}`}>
              {replicaBridge.running
                ? `Terhubung di ${replicaBridge.port || selectedPort} (9600 baud · PID ${replicaBridge.pid || "-"})`
                : replicaBridge.lastLog
                  ? replicaBridge.lastLog.replace(/\[ERROR\]|\[ARDUINO\]/g, "").trim()
                  : "Belum terhubung. Colokkan kabel USB lalu klik Hubungkan."}
            </div>

            <div className="sim-replica-grid">
              <button
                type="button"
                className={`sim-rep-btn tone-safe ${node2CurrentStatus === "normal" && !node2CurrentSos ? "active" : ""}`}
                onClick={() => handleOverrideDevice(2, "normal", 0, 0)}
              >
                <strong>Normal</strong>
                <span>LED Hijau</span>
              </button>
              <button
                type="button"
                className={`sim-rep-btn tone-warn ${node2CurrentStatus === "waspada" && !node2CurrentSos ? "active" : ""}`}
                onClick={() => handleOverrideDevice(2, "waspada", 0, 0)}
              >
                <strong>Waspada</strong>
                <span>LED Kuning</span>
              </button>
              <button
                type="button"
                className={`sim-rep-btn tone-danger ${node2CurrentStatus === "bahaya" && !node2CurrentSos ? "active" : ""}`}
                onClick={() => handleOverrideDevice(2, "bahaya", 0, 0)}
              >
                <strong>Bahaya Gas</strong>
                <span>LED Merah + Buzzer</span>
              </button>
              <button
                type="button"
                className={`sim-rep-btn tone-sos ${node2CurrentSos ? "active" : ""}`}
                onClick={() => handleOverrideDevice(2, "bahaya", node2CurrentSos ? 0 : 1, 0)}
              >
                <strong>{node2CurrentSos ? "Matikan SOS" : "Uji SOS"}</strong>
                <span>Sirine & Alert</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
