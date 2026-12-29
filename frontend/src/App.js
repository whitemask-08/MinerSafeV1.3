import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrowserRouter as Router, Routes, Route, NavLink } from "react-router-dom";
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";
import Users from "./components/Users";
import MapEditor from "./components/MapEditor";
import SimulatorPage from "./components/SimulatorPage";
import ThresholdStandardsPage from "./components/ThresholdStandardsPage";
import ConnectionPage from "./components/ConnectionPage";
import Icon from "./components/Icon";
import ActionMenu from "./components/ActionMenu";
import AdminPanel from "./components/AdminPanel";
import { useConfirm, useToast } from "./components/ConfirmProvider";
import api from "./api";
import "./App.css";

function resolveUserRole(role, username) {
  return username === "admin" ? "admin" : (role || "viewer");
}

function BlockedAccountScreen({ username, onLogout }) {
  return (
    <div className="blocked-screen">
      <div className="blocked-card">
        <div className="blocked-brand-badge">
          <img src="/brand/logo-vertical.png" alt="MinerSafe" />
        </div>
        <div className="blocked-kicker">Akses Dibatasi</div>
        <h1>Akun Anda diblokir</h1>
        <p>
          Akun <strong>{username || "ini"}</strong> tidak memiliki izin untuk membuka MinerSafe.
          Hubungi administrator untuk mengaktifkan kembali akses Anda.
        </p>
        <div className="blocked-actions">
          <button type="button" className="blocked-btn" onClick={onLogout}>
            Kembali ke Login
          </button>
        </div>
      </div>
    </div>
  );
}

function ProfileAccountPanel({ account, onClose, onLogout }) {
  const fullName = [account?.first_name, account?.last_name].filter(Boolean).join(" ").trim() || "Belum diisi";
  const roleLabel = account?.role === "admin"
    ? "Admin"
    : account?.role === "editor"
      ? "Editor"
      : account?.role === "blocked"
        ? "Diblokir"
        : "Viewer";

  return (
    <div className="profile-panel-overlay" onClick={onClose}>
      <div className="profile-panel-card" onClick={(e) => e.stopPropagation()}>
        <div className="profile-panel-header">
          <div>
            <h2>Profil Akun</h2>
            <p className="profile-panel-sub">Informasi operator yang sedang masuk</p>
          </div>
          <button type="button" className="profile-panel-close" onClick={onClose} aria-label="Tutup Profil">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="profile-panel-hero">
          <div className="profile-panel-avatar">
            {(account?.username || "U").charAt(0).toUpperCase()}
          </div>
          <div className="profile-panel-identity">
            <strong>{fullName}</strong>
            <span>@{account?.username || "-"}</span>
          </div>
          <span className={`profile-role-badge ${account?.role || "viewer"}`}>{roleLabel}</span>
        </div>

        <div className="profile-panel-grid">
          <div className="profile-info-item">
            <span>Nama Lengkap</span>
            <strong>{fullName}</strong>
          </div>
          <div className="profile-info-item">
            <span>Username</span>
            <strong>{account?.username || "-"}</strong>
          </div>
          <div className="profile-info-item">
            <span>Posisi</span>
            <strong>{account?.position_title || "Operator Lapangan"}</strong>
          </div>
          <div className="profile-info-item">
            <span>Hak Akses</span>
            <strong>{roleLabel}</strong>
          </div>
          <div className="profile-info-item">
            <span>Email</span>
            <strong>{account?.email || "-"}</strong>
          </div>
          <div className="profile-info-item">
            <span>Terdaftar</span>
            <strong>{account?.created_at ? new Date(account.created_at).toLocaleDateString("id-ID") : "-"}</strong>
          </div>
        </div>

        <div className="profile-panel-actions">
          <button type="button" className="ms-btn ms-btn-ghost" onClick={onClose}>
            Tutup
          </button>
          <button type="button" className="ms-btn ms-btn-danger" onClick={onLogout}>
            <Icon name="logout" size={14} /> Keluar
          </button>
        </div>
      </div>
    </div>
  );
}

function MobileSettingsPage({
  account,
  currentUsername,
  userRole,
  uiBrightness,
  uiSound,
  setUiBrightness,
  setUiSound,
  simulationStatus,
  canManageSimulation,
  onStartSim,
  onStopSim,
  onResetData,
  onLogout,
  setShowAdminPanel,
  setTimerActive,
}) {
  return (
    <div className="mobile-settings-dedicated-page">
      <div className="mobile-settings-topbar">
        <h2>Setelan</h2>
      </div>

      <div className="mobile-settings-page-content">
        <div className="ovo-settings-hero">
          <div className="ovo-hero-avatar">
            {(currentUsername || "U").charAt(0).toUpperCase()}
          </div>
          <div className="ovo-hero-info">
            <div className="ovo-hero-name">{account?.first_name || currentUsername || "Operator"}</div>
            <div className="ovo-hero-sub">{account?.email || `@${currentUsername || "operator"}`}</div>
            <div className="ovo-hero-tags">
              <span className={`ovo-role-tag ${userRole}`}>{userRole?.toUpperCase() || "VIEWER"}</span>
            </div>
          </div>
        </div>

        <div className="ovo-settings-group">
          <div className="ovo-group-title">Tampilan & Suara</div>
          <div className="ovo-group-card">
            <div className="ovo-group-item vertical">
              <div className="ovo-group-item-top">
                <div className="ovo-icon-box yellow"><Icon name="settings" size={16} /></div>
                <div className="ovo-item-body">
                  <div className="label">Kecerahan Layar</div>
                  <div className="sub">Intensitas tampilan dashboard</div>
                </div>
                <span className="ovo-item-badge ms-tabular">{uiBrightness}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={150}
                value={uiBrightness}
                onChange={(e) => setUiBrightness(Number(e.target.value))}
                className="ovo-range-slider"
              />
            </div>

            <div className="ovo-group-item vertical">
              <div className="ovo-group-item-top">
                <div className="ovo-icon-box green"><Icon name="bell" size={16} /></div>
                <div className="ovo-item-body">
                  <div className="label">Volume Alarm</div>
                  <div className="sub">Suara peringatan bahaya gas</div>
                </div>
                <span className="ovo-item-badge ms-tabular">{uiSound}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={uiSound}
                onChange={(e) => setUiSound(Number(e.target.value))}
                className="ovo-range-slider"
              />
            </div>
          </div>
        </div>

        <div className="ovo-settings-group">
          <div className="ovo-group-title">Operasional</div>
          <div className="ovo-group-card">
            {userRole === "admin" && (
              <div className="ovo-group-item clickable danger-item" onClick={() => onResetData?.()}>
                <div className="ovo-icon-box red"><Icon name="trash" size={16} /></div>
                <div className="ovo-item-body">
                  <div className="label text-danger">Bersihkan Data Telemetri</div>
                  <div className="sub">Hapus riwayat sensor & daftar helm</div>
                </div>
                <span className="ovo-item-chevron">›</span>
              </div>
            )}

            {canManageSimulation && (
              <div className="ovo-group-item">
                <div className="ovo-icon-box blue"><Icon name="python" size={16} /></div>
                <div className="ovo-item-body">
                  <div className="label">Simulasi Helm</div>
                  <div className="sub">
                    {simulationStatus?.running
                      ? `Aktif (PID: ${simulationStatus.pid || "-"})`
                      : "Tidak berjalan"}
                  </div>
                </div>
                <button
                  type="button"
                  className={`ovo-sim-btn ${simulationStatus?.running ? "stop" : "start"}`}
                  onClick={() => {
                    if (simulationStatus?.running) onStopSim?.();
                    else onStartSim?.();
                  }}
                >
                  {simulationStatus?.running ? "Hentikan" : "Mulai"}
                </button>
              </div>
            )}

            {userRole === "admin" && (
              <div className="ovo-group-item clickable" onClick={() => setShowAdminPanel?.(true)}>
                <div className="ovo-icon-box blue"><Icon name="shield" size={16} /></div>
                <div className="ovo-item-body">
                  <div className="label">Admin Panel</div>
                  <div className="sub">Kelola akun & hak akses</div>
                </div>
                <span className="ovo-item-chevron">›</span>
              </div>
            )}

            <div className="ovo-group-item">
              <div className="ovo-icon-box yellow"><Icon name="clock" size={16} /></div>
              <div className="ovo-item-body">
                <div className="label">Stopwatch Pengujian</div>
                <div className="sub">Timer mengambang di pojok kanan bawah</div>
              </div>
              <button
                type="button"
                className="ovo-sim-btn start"
                onClick={() => setTimerActive(true)}
              >
                Buka
              </button>
            </div>
          </div>
        </div>

        <div className="ovo-settings-group">
          <button type="button" className="ovo-logout-btn" onClick={() => onLogout?.()}>
            <Icon name="logout" size={16} />
            <span>Keluar Akun</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const confirm = useConfirm();
  const toast = useToast();

  const [isLoggedIn, setIsLoggedIn] = useState(() => (
    localStorage.getItem("minersafe_logged_in") === "true" &&
    Boolean(localStorage.getItem("minersafe_auth_token"))
  ));
  const [userRole, setUserRole] = useState(() => (
    resolveUserRole(
      localStorage.getItem("minersafe_user_role"),
      localStorage.getItem("minersafe_username") || ""
    )
  ));
  const [currentUsername, setCurrentUsername] = useState(() => (
    localStorage.getItem("minersafe_username") || ""
  ));
  const [resetBusy, setResetBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uiBrightness, setUiBrightness] = useState(100);
  const [uiSound, setUiSound] = useState(100);
  const [uiSimulationHelmCount, setUiSimulationHelmCount] = useState("10");
  const [simulationBusy, setSimulationBusy] = useState(false);
  const [simulationStatus, setSimulationStatus] = useState({
    running: false,
    pid: null,
    helmCount: null,
    startedAt: null,
  });
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [currentAccount, setCurrentAccount] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => (
    localStorage.getItem("minersafe_sidebar_collapsed") === "true"
  ));

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("minersafe_sidebar_collapsed", String(next));
      return next;
    });
  };

  const canManageSimulation = userRole === "admin";

  const settingsWrapRef = useRef(null);
  const settingsBtnRef = useRef(null);
  const settingsDropdownRef = useRef(null);

  const [settingsDropdownStyle, setSettingsDropdownStyle] = useState(null);
  const [clockNow, setClockNow] = useState(() => new Date());
  const [sosActiveCount, setSosActiveCount] = useState(0);

  // Stopwatch timer states
  const [timerActive, setTimerActive] = useState(false);
  const [timerRemaining, setTimerRemaining] = useState(300);
  const [timerTarget, setTimerTarget] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerBeeping, setTimerBeeping] = useState(false);
  const [timerInputMin, setTimerInputMin] = useState(5);
  const [timerInputSec, setTimerInputSec] = useState(0);

  const handleLogin = (user) => {
    const username = user?.username ? String(user.username) : "";
    const role = resolveUserRole(user?.role, username);
    setIsLoggedIn(true);
    setCurrentUsername(username);
    setUserRole(role);
    setCurrentAccount({
      username,
      role,
      first_name: user?.firstName || "",
      last_name: user?.lastName || "",
      email: user?.email || "",
      position_title: user?.positionTitle || "Operator Lapangan",
      created_at: user?.createdAt || null,
    });
    localStorage.setItem("minersafe_logged_in", "true");
    localStorage.setItem("minersafe_username", username);
    localStorage.setItem("minersafe_user_role", role);
    if (user?.token) {
      localStorage.setItem("minersafe_auth_token", user.token);
    }
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setCurrentUsername("");
    setUserRole("viewer");
    setCurrentAccount(null);
    setShowProfilePanel(false);
    setShowAdminPanel(false);
    setSettingsOpen(false);
    localStorage.removeItem("minersafe_logged_in");
    localStorage.removeItem("minersafe_user_role");
    localStorage.removeItem("minersafe_username");
    localStorage.removeItem("minersafe_auth_token");
  };

  useEffect(() => {
    const fetchCurrentAccount = async () => {
      if (!isLoggedIn || !currentUsername) return;
      try {
        const res = await api.get(`/api/web-accounts/by-username/${encodeURIComponent(currentUsername)}`);
        if (res?.data?.success) {
          setCurrentAccount(res.data.data);
        }
      } catch (e) {
        // silent fallback
      }
    };
    fetchCurrentAccount();
  }, [isLoggedIn, currentUsername]);

  const requestResetData = async () => {
    if (userRole !== "admin") {
      toast.error("Hanya administrator yang dapat membersihkan data.");
      return;
    }
    if (resetBusy) return;

    const ok = await confirm({
      title: "Bersihkan Data Telemetri",
      message: "Semua data sensor, riwayat, dan daftar pekerja/helm akan dihapus.",
      detail: "Peta tambang, stasiun node, dan akun login tetap dipertahankan. Tindakan ini tidak dapat dibatalkan.",
      confirmText: "Hapus Data",
      cancelText: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    setResetBusy(true);
    try {
      await api.post("/api/reset-data");
      localStorage.removeItem("minersafe_history_snapshots");
      toast.success("Data telemetri berhasil dibersihkan.");
      setTimeout(() => window.location.reload(), 450);
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || "Gagal membersihkan data.";
      toast.error(String(msg));
    } finally {
      setResetBusy(false);
    }
  };

  useEffect(() => {
    try {
      const b = Number(window.localStorage.getItem("minersafe_ui_brightness"));
      if (Number.isFinite(b)) setUiBrightness(Math.max(50, Math.min(150, b)));
      const s = Number(window.localStorage.getItem("minersafe_ui_sound"));
      if (Number.isFinite(s)) setUiSound(Math.max(0, Math.min(100, s)));
      const simCountRaw = window.localStorage.getItem("minersafe_ui_simulation_helm_count");
      if (simCountRaw != null && String(simCountRaw).trim() !== "") setUiSimulationHelmCount(String(simCountRaw));
    } catch (e) {
      // ignore storage read error
    }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem("minersafe_ui_brightness", String(uiBrightness)); } catch (e) {}
  }, [uiBrightness]);

  useEffect(() => {
    try { window.localStorage.setItem("minersafe_ui_sound", String(uiSound)); } catch (e) {}
  }, [uiSound]);

  useEffect(() => {
    try { window.localStorage.setItem("minersafe_ui_simulation_helm_count", String(uiSimulationHelmCount)); } catch (e) {}
  }, [uiSimulationHelmCount]);

  useEffect(() => {
    let interval = null;
    if (timerActive && timerRunning && timerRemaining > 0) {
      interval = setInterval(() => {
        setTimerRemaining((prev) => {
          if (prev <= 1) {
            setTimerRunning(false);
            setTimerBeeping(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [timerActive, timerRunning, timerRemaining]);

  useEffect(() => {
    let beepInterval = null;
    if (timerActive && timerBeeping) {
      const playTimerBeep = () => {
        try {
          const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const playSingleBeep = (delay) => {
            try {
              const osc = audioCtx.createOscillator();
              const gain = audioCtx.createGain();
              osc.connect(gain);
              gain.connect(audioCtx.destination);
              osc.frequency.value = 880;
              gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
              osc.start(audioCtx.currentTime + delay);
              osc.stop(audioCtx.currentTime + delay + 0.12);
            } catch (errInner) {}
          };
          playSingleBeep(0);
          playSingleBeep(0.2);
          playSingleBeep(0.4);
          setTimeout(() => { audioCtx.close(); }, 1000);
        } catch (errOuter) {}
      };
      playTimerBeep();
      beepInterval = setInterval(playTimerBeep, 1500);
    }
    return () => {
      if (beepInterval) clearInterval(beepInterval);
    };
  }, [timerActive, timerBeeping]);

  const refreshSimulationStatus = async () => {
    try {
      const res = await api.get("/api/simulation/status");
      const d = res?.data || {};
      setSimulationStatus({
        running: Boolean(d.running),
        pid: d.pid ?? null,
        helmCount: d.helmCount ?? null,
        startedAt: d.startedAt ?? null,
      });
    } catch (e) {}
  };

  useEffect(() => {
    if (!isLoggedIn || userRole !== "admin") return;
    refreshSimulationStatus();
  }, [isLoggedIn, userRole]);

  const requestStartSimulation = async (helmCountRaw) => {
    if (!canManageSimulation) {
      toast.error("Fitur simulasi hanya untuk administrator.");
      return;
    }
    const helmCount = Number.parseInt(helmCountRaw, 10);
    if (!Number.isFinite(helmCount) || helmCount < 1 || helmCount > 200) {
      toast.warning("Jumlah helm harus antara 1 sampai 200.");
      return;
    }
    if (simulationBusy) return;

    const ok = await confirm({
      title: "Mulai Simulasi Helm",
      message: `Jalankan simulasi data untuk ${helmCount} helm virtual?`,
      detail: "Data simulasi akan dikirim ke MQTT broker dan tampil secara real-time di dashboard.",
      confirmText: "Mulai Simulasi",
      cancelText: "Batal",
      variant: "primary",
    });
    if (!ok) return;

    setSimulationBusy(true);
    try {
      const res = await api.post("/api/simulation/start", { helmCount, requestedBy: currentUsername || "admin" });
      setSimulationStatus({
        running: true,
        pid: res?.data?.pid ?? null,
        helmCount: res?.data?.helmCount ?? helmCount,
        startedAt: res?.data?.startedAt ?? Date.now(),
      });
      toast.success(`Simulasi ${helmCount} helm dimulai.`);
      await refreshSimulationStatus();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || "Gagal menjalankan simulasi.");
    } finally {
      setSimulationBusy(false);
    }
  };

  const requestStopSimulation = async () => {
    if (!canManageSimulation || simulationBusy) return;
    const ok = await confirm({
      title: "Hentikan Simulasi",
      message: "Hentikan pengiriman data dari simulator helm sekarang?",
      confirmText: "Hentikan",
      cancelText: "Batal",
      variant: "warning",
    });
    if (!ok) return;

    setSimulationBusy(true);
    try {
      await api.post("/api/simulation/stop", { requestedBy: currentUsername || "admin" });
      setSimulationStatus({ running: false, pid: null, helmCount: null, startedAt: null });
      toast.info("Simulasi dihentikan.");
      await refreshSimulationStatus();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || "Gagal menghentikan simulasi.");
    } finally {
      setSimulationBusy(false);
    }
  };

  useEffect(() => {
    if (!settingsOpen) return;
    refreshSimulationStatus();
    const id = setInterval(refreshSimulationStatus, 2500);
    const onDocMouseDown = (e) => {
      const el = settingsWrapRef.current;
      const dd = settingsDropdownRef.current;
      if (el && el.contains(e.target)) return;
      if (dd && dd.contains(e.target)) return;
      setSettingsOpen(false);
    };
    const onDocKeyDown = (e) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onDocKeyDown);
    return () => {
      clearInterval(id);
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onDocKeyDown);
    };
  }, [settingsOpen]);

  const updateSettingsDropdownPosition = () => {
    const btn = settingsBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const dd = settingsDropdownRef.current;
    const ddW = dd?.offsetWidth || 320;
    const ddH = dd?.offsetHeight || 240;
    const margin = 12;

    let left = rect.right + 12;
    if (left + ddW > window.innerWidth - margin) left = rect.left - 12 - ddW;
    left = Math.max(margin, Math.min(left, window.innerWidth - ddW - margin));

    let top = rect.bottom - ddH;
    if (top < margin) top = rect.top;
    top = Math.max(margin, Math.min(top, window.innerHeight - ddH - margin));

    setSettingsDropdownStyle({ left, top });
  };

  useEffect(() => {
    if (!settingsOpen) {
      setSettingsDropdownStyle(null);
      return;
    }
    updateSettingsDropdownPosition();
    const onResize = () => updateSettingsDropdownPosition();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [settingsOpen]);

  useEffect(() => {
    const id = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const normalizedRole = resolveUserRole(userRole, currentUsername);
    if (normalizedRole !== userRole) {
      setUserRole(normalizedRole);
      localStorage.setItem("minersafe_user_role", normalizedRole);
    }
  }, [currentUsername, userRole]);

  if (!isLoggedIn) {
    return <Login onLogin={handleLogin} />;
  }

  if (userRole === "blocked") {
    return <BlockedAccountScreen username={currentUsername} onLogout={handleLogout} />;
  }

  return (
    <Router>
      <div className="app-container">
        <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : "expanded"}`} aria-label="Navigasi Utama">
          <button
            type="button"
            className="sidebar-border-toggle"
            onClick={toggleSidebarCollapse}
            title={sidebarCollapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
            aria-label={sidebarCollapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
          >
            <Icon name={sidebarCollapsed ? "chevron-right" : "chevron-left"} size={14} />
          </button>

          <div className="sidebar-header-section">
            <NavLink to="/" className="sidebar-brand-group" title="MinerSafe v1.3">
              {sidebarCollapsed ? (
                <div className="brand-badge-icon">
                  <img src="/brand/logo-icon.png" alt="MinerSafe" />
                </div>
              ) : (
                <div className="brand-badge-horizontal">
                  <img src="/brand/logo-horizontal.png" alt="MinerSafe" />
                </div>
              )}
            </NavLink>
          </div>

          <nav className="sidebar-menu" aria-label="Menu">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              title="Dashboard"
            >
              <span className="active-indicator"></span>
              <span className="nav-icon-box"><Icon name="grid" size={17} /></span>
              {!sidebarCollapsed && <span className="nav-text">Dashboard</span>}
              {sosActiveCount > 0 && <span className="nav-count-badge danger">{sosActiveCount}</span>}
            </NavLink>

            <NavLink
              to="/users"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              title="Pekerja & Helm"
            >
              <span className="active-indicator"></span>
              <span className="nav-icon-box"><Icon name="users" size={17} /></span>
              {!sidebarCollapsed && <span className="nav-text">Pekerja & Helm</span>}
            </NavLink>

            {(userRole === "admin" || userRole === "editor") && (
              <NavLink
                to="/map-editor"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                title="Map Editor"
              >
                <span className="active-indicator"></span>
                <span className="nav-icon-box"><Icon name="map" size={17} /></span>
                {!sidebarCollapsed && <span className="nav-text">Map Editor</span>}
              </NavLink>
            )}

            {userRole === "admin" && (
              <NavLink
                to="/simulator"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                title="Simulator Helm"
              >
                <span className="active-indicator"></span>
                <span className="nav-icon-box"><Icon name="activity" size={17} /></span>
                {!sidebarCollapsed && <span className="nav-text">Simulator</span>}
                {simulationStatus.running && <span className="nav-count-badge live">LIVE</span>}
              </NavLink>
            )}

            <NavLink
              to="/standards"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              title="Standar Ambang Batas"
            >
              <span className="active-indicator"></span>
              <span className="nav-icon-box"><Icon name="shield-check" size={17} /></span>
              {!sidebarCollapsed && <span className="nav-text">Standar Gas</span>}
            </NavLink>

            <NavLink
              to="/connection"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              title="Koneksi Jaringan"
            >
              <span className="active-indicator"></span>
              <span className="nav-icon-box"><Icon name="globe" size={17} /></span>
              {!sidebarCollapsed && <span className="nav-text">Koneksi</span>}
            </NavLink>
          </nav>

          <div className="sidebar-footer">
            {!sidebarCollapsed ? (
              <div className="sidebar-expanded-footer">
                <div className="sidebar-profile-card" onClick={() => setShowProfilePanel(true)}>
                  <div className="profile-avatar-circle">
                    {(currentUsername || "U").charAt(0).toUpperCase()}
                  </div>
                  <div className="profile-info-text">
                    <span className="profile-name">{currentUsername || "Operator"}</span>
                    <span className="profile-role">{userRole}</span>
                  </div>
                  <div className="profile-actions-inline">
                    <div className="sidebar-settings-wrap" ref={settingsWrapRef}>
                      <button
                        ref={settingsBtnRef}
                        type="button"
                        className={`sidebar-icon-btn mini ${settingsOpen ? "open" : ""}`.trim()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSettingsOpen((v) => !v);
                        }}
                        title="Setelan Cepat"
                      >
                        <Icon name="settings" size={15} />
                      </button>
                    </div>
                    <ActionMenu
                      size="xs"
                      align="left"
                      direction="up"
                      label="Menu akun"
                      items={[
                        {
                          label: "Profil Akun",
                          icon: "user",
                          onClick: () => setShowProfilePanel(true),
                        },
                        userRole === "admin" && {
                          label: "Admin Panel",
                          icon: "shield",
                          onClick: () => setShowAdminPanel(true),
                        },
                        userRole === "admin" && {
                          label: resetBusy ? "Menghapus Data..." : "Bersihkan Data Telemetri",
                          icon: "trash",
                          variant: "danger",
                          disabled: resetBusy,
                          dividerBefore: true,
                          onClick: requestResetData,
                        },
                        {
                          label: "Keluar (Logout)",
                          icon: "logout",
                          variant: "danger",
                          dividerBefore: userRole !== "admin",
                          onClick: handleLogout,
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="sidebar-collapsed-footer">
                <div className="sidebar-settings-wrap" ref={settingsWrapRef}>
                  <button
                    ref={settingsBtnRef}
                    type="button"
                    className={`sidebar-icon-btn ${settingsOpen ? "open" : ""}`.trim()}
                    onClick={() => setSettingsOpen((v) => !v)}
                    title="Setelan Cepat"
                  >
                    <Icon name="settings" size={16} />
                  </button>
                </div>
                <ActionMenu
                  size="sm"
                  align="left"
                  direction="up"
                  label="Menu akun"
                  items={[
                    {
                      label: "Profil Akun",
                      icon: "user",
                      onClick: () => setShowProfilePanel(true),
                    },
                    userRole === "admin" && {
                      label: "Admin Panel",
                      icon: "shield",
                      onClick: () => setShowAdminPanel(true),
                    },
                    userRole === "admin" && {
                      label: resetBusy ? "Menghapus Data..." : "Bersihkan Data Telemetri",
                      icon: "trash",
                      variant: "danger",
                      disabled: resetBusy,
                      dividerBefore: true,
                      onClick: requestResetData,
                    },
                    {
                      label: "Keluar (Logout)",
                      icon: "logout",
                      variant: "danger",
                      dividerBefore: userRole !== "admin",
                      onClick: handleLogout,
                    },
                  ]}
                />
              </div>
            )}

            {settingsOpen && createPortal(
              <>
                <div className="settings-mobile-overlay" onClick={() => setSettingsOpen(false)}></div>
                <div
                  ref={settingsDropdownRef}
                  className="sidebar-settings-dropdown"
                  style={settingsDropdownStyle || undefined}
                  role="menu"
                  aria-label="Setelan cepat"
                >
                  <div className="sidebar-settings-head">Setelan Cepat</div>

                  <div className="sidebar-settings-row" role="menuitem">
                    <div className="k">Kecerahan</div>
                    <input
                      className="r"
                      type="range"
                      min={50}
                      max={150}
                      step={1}
                      value={uiBrightness}
                      onChange={(e) => setUiBrightness(Number(e.target.value))}
                      aria-label="Kecerahan"
                    />
                    <div className="v ms-tabular">{uiBrightness}%</div>
                  </div>

                  <div className="sidebar-settings-row" role="menuitem">
                    <div className="k">Volume Alarm</div>
                    <input
                      className="r"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={uiSound}
                      onChange={(e) => setUiSound(Number(e.target.value))}
                      aria-label="Volume Alarm"
                    />
                    <div className="v ms-tabular">{uiSound}%</div>
                  </div>

                  <div className="sidebar-settings-row" role="menuitem">
                    <div className="k">Stopwatch</div>
                    <button
                      type="button"
                      className="ms-btn ms-btn-safety ms-btn-sm"
                      style={{ gridColumn: "2 / 4", justifySelf: "end" }}
                      onClick={() => {
                        setTimerActive(true);
                        setSettingsOpen(false);
                      }}
                    >
                      Buka Timer
                    </button>
                  </div>

                  {userRole === "admin" && (
                    <div className="sidebar-settings-admin" role="menuitem">
                      <button
                        type="button"
                        className="sidebar-settings-admin-btn"
                        onClick={() => {
                          setSettingsOpen(false);
                          setShowAdminPanel(true);
                        }}
                      >
                        <span className="sidebar-settings-admin-icon">
                          <Icon name="shield" size={15} />
                        </span>
                        <span className="sidebar-settings-admin-copy">
                          <strong>Admin Panel</strong>
                          <small>Kelola akun & hak akses operator</small>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </>,
              document.body
            )}
          </div>
        </aside>

        <div className={`main-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
          <header className="topbar" role="banner">
            <div className="topbar-left">
              <div className="topbar-brand">
                <span className="topbar-brand-icon">
                  <img src="/brand/logo-icon.png" alt="MinerSafe" />
                </span>
                <span className="topbar-brand-text">MINERSAFE</span>
              </div>
              <div className="topbar-env-tag">
                <span className="dot" />
                <span>v1.3</span>
              </div>
            </div>
            <div className="topbar-right">
              <div className="topbar-clock" aria-label="Jam Sistem">
                <Icon name="clock" size={15} />
                <span className="topbar-clock-text ms-tabular">
                  {clockNow.toLocaleTimeString("id-ID", { hour12: false })}
                </span>
              </div>
              <div className={`topbar-pill ${sosActiveCount > 0 ? "danger" : "ok"}`.trim()} aria-label="Status SOS">
                <span className="dot" aria-hidden="true"></span>
                <span className="ms-tabular">{sosActiveCount}</span>
                <span>SOS</span>
              </div>
            </div>
          </header>

          <main className="main-layout">
            <Routes>
              <Route
                path="/"
                element={
                  <Dashboard
                    uiBrightness={uiBrightness}
                    uiSound={uiSound}
                    uiSimulation={simulationStatus.running}
                    onSosActiveCountChange={setSosActiveCount}
                    userRole={userRole}
                    currentUsername={currentUsername}
                    currentAccount={currentAccount}
                    onLogout={handleLogout}
                    onResetData={requestResetData}
                    timerActive={timerActive}
                    setTimerActive={setTimerActive}
                    timerRemaining={timerRemaining}
                    setTimerRemaining={setTimerRemaining}
                    timerTarget={timerTarget}
                    setTimerTarget={setTimerTarget}
                    timerRunning={timerRunning}
                    setTimerRunning={setTimerRunning}
                    timerBeeping={timerBeeping}
                    setTimerBeeping={setTimerBeeping}
                    timerInputMin={timerInputMin}
                    setTimerInputMin={setTimerInputMin}
                    timerInputSec={timerInputSec}
                    setTimerInputSec={setTimerInputSec}
                  />
                }
              />
              <Route path="/users" element={<Users userRole={userRole} />} />
              <Route
                path="/map-editor"
                element={
                  (userRole === "admin" || userRole === "editor")
                    ? <MapEditor />
                    : <div className="ms-access-denied">Anda tidak memiliki akses ke halaman ini.</div>
                }
              />
              <Route
                path="/simulator"
                element={
                  userRole === "admin" ? (
                    <SimulatorPage
                      userRole={userRole}
                      currentUsername={currentUsername}
                      simulationStatus={simulationStatus}
                      refreshSimulationStatus={refreshSimulationStatus}
                    />
                  ) : (
                    <div className="ms-access-denied">Halaman ini khusus Administrator.</div>
                  )
                }
              />
              <Route path="/standards" element={<ThresholdStandardsPage />} />
              <Route path="/connection" element={<ConnectionPage />} />
              <Route
                path="/settings"
                element={
                  <MobileSettingsPage
                    account={currentAccount}
                    currentUsername={currentUsername}
                    userRole={userRole}
                    uiBrightness={uiBrightness}
                    uiSound={uiSound}
                    setUiBrightness={setUiBrightness}
                    setUiSound={setUiSound}
                    simulationStatus={simulationStatus}
                    canManageSimulation={canManageSimulation}
                    onStartSim={() => requestStartSimulation(uiSimulationHelmCount)}
                    onStopSim={requestStopSimulation}
                    onResetData={requestResetData}
                    onLogout={handleLogout}
                    setShowAdminPanel={setShowAdminPanel}
                    setTimerActive={setTimerActive}
                  />
                }
              />
            </Routes>

            <footer className="app-footer">
              <span>MinerSafe v1.3</span>
              <span className="footer-sep">·</span>
              <span>Adly Absyari | AernestLab Dev</span>
              <span className="footer-sep">·</span>
              <a href="https://instagram.com/adlyabsyari_" target="_blank" rel="noreferrer">@adlyabsyari_</a>
              <span className="footer-sep">·</span>
              <a href="https://profile.aernest.id/adlyabsyari" target="_blank" rel="noreferrer">profile.aernest.id/adlyabsyari</a>
            </footer>
          </main>
        </div>

        {userRole === "admin" && showAdminPanel && (
          <AdminPanel onClose={() => setShowAdminPanel(false)} />
        )}

        {showProfilePanel && (
          <ProfileAccountPanel
            account={currentAccount}
            onClose={() => setShowProfilePanel(false)}
            onLogout={handleLogout}
          />
        )}

        <nav className="mobile-bottom-nav" aria-label="Navigasi Mobile">
          <NavLink to="/" end className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
            <div className="mobile-item-icon-circle"><Icon name="grid" size={19} /></div>
            <span className="mobile-item-text">Dashboard</span>
          </NavLink>
          <NavLink to="/users" className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
            <div className="mobile-item-icon-circle"><Icon name="users" size={19} /></div>
            <span className="mobile-item-text">Pekerja</span>
          </NavLink>
          <NavLink to="/standards" className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
            <div className="mobile-item-icon-circle"><Icon name="shield-check" size={19} /></div>
            <span className="mobile-item-text">Standar</span>
          </NavLink>
          <NavLink to="/connection" className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
            <div className="mobile-item-icon-circle"><Icon name="globe" size={19} /></div>
            <span className="mobile-item-text">Koneksi</span>
          </NavLink>
          {(userRole === "admin" || userRole === "editor") && (
            <NavLink to="/map-editor" className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
              <div className="mobile-item-icon-circle"><Icon name="map" size={19} /></div>
              <span className="mobile-item-text">Peta</span>
            </NavLink>
          )}
          <NavLink to="/settings" className={({ isActive }) => `mobile-bottom-item ${isActive ? "active" : ""}`}>
            <div className="mobile-item-icon-circle"><Icon name="settings" size={19} /></div>
            <span className="mobile-item-text">Setelan</span>
          </NavLink>
        </nav>
      </div>
    </Router>
  );
}

export default App;
