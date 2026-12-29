import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import 'leaflet/dist/leaflet.css';
import './Dashboard.css';
import Card from './Card';
import GasTrendLineChart from './GasTrendLineChart';
import MobileMapFullscreenModal from './MobileMapFullscreenModal';
import api from '../api';
import Icon, { iconMarkup } from './Icon';
import ActionMenu from './ActionMenu';

const HELM_SOS_ACTIVE_MS = 12000;

const normalizeLocation = (loc) => {
  const raw = loc == null ? '' : String(loc).trim();
  if (!raw) return { raw: '', numeric: null, canon: '' };
  
  // Match patterns like "node 1", "node_1", "node-1", "stasiun 1", "stasiun_1", "station 1", "helm 1"
  const m = raw.match(/^(?:node|stasiun|station|helm|st)[\s_-]?(\d+)$/i);
  if (m) {
    const n = Number.parseInt(m[1], 10);
    return { 
      raw, 
      numeric: Number.isFinite(n) ? n : null, 
      canon: `node${m[1]}`.toLowerCase() 
    };
  }
  
  // Try to find any number in the string if it doesn't match the prefix pattern
  const mAny = raw.match(/(\d+)/);
  if (mAny) {
    const n = Number.parseInt(mAny[1], 10);
    return { 
      raw, 
      numeric: Number.isFinite(n) ? n : null, 
      canon: `node${mAny[1]}`.toLowerCase() 
    };
  }
  
  const n = Number.parseInt(raw, 10);
  if (String(n) === raw && Number.isFinite(n)) return { raw, numeric: n, canon: raw };
  return { raw, numeric: null, canon: raw.toLowerCase() };
};

const CustomSelect = ({ value, onChange, options, placeholder, style }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = options.find(opt => String(opt.value) === String(value));

  return (
    <div ref={dropdownRef} style={{ position: 'relative', flex: style?.flex, width: style?.width || '100%', minWidth: style?.minWidth, zIndex: isOpen ? 10010 : 1000 }}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: '100%',
          padding: style?.padding || '8px 32px 8px 12px',
          background: 'var(--bg-card)',
          border: isOpen ? '1px solid var(--amber)' : '1px solid var(--border-color)',
          borderRadius: '6px',
          color: selectedOption ? 'var(--ink)' : 'var(--ink-dim)',
          fontSize: style?.fontSize || '13px',
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: isOpen ? '0 0 0 2px rgba(217, 167, 27, 0.25)' : 'none',
          transition: 'all 0.2s ease',
          outline: 'none',
          ...style
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span style={{ 
          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', 
          transition: 'transform 0.2s ease',
          color: 'var(--amber)',
          fontSize: '10px',
          lineHeight: 1,
          marginLeft: '8px'
        }}>
          ▼
        </span>
      </button>

      {isOpen && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 4px)',
          left: 0,
          right: 0,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border-color)',
          borderRadius: '6px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          zIndex: 99999,
          maxHeight: '200px',
          overflowY: 'auto',
          padding: '4px'
        }}>
          {options.map(opt => (
            <div
              key={opt.value}
              onClick={() => {
                onChange(opt.value);
                setIsOpen(false);
              }}
              style={{
                padding: '8px 12px',
                fontSize: style?.fontSize || '13px',
                color: String(opt.value) === String(value) ? 'var(--amber)' : 'var(--ink)',
                background: String(opt.value) === String(value) ? 'rgba(255, 179, 0, 0.08)' : 'transparent',
                borderRadius: '4px',
                cursor: 'pointer',
                transition: 'background 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
              onMouseEnter={(e) => {
                if (String(opt.value) !== String(value)) {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                }
              }}
              onMouseLeave={(e) => {
                if (String(opt.value) !== String(value)) {
                  e.currentTarget.style.background = 'transparent';
                }
              }}
            >
              <span>{opt.label}</span>
              {String(opt.value) === String(value) && <span style={{ color: 'var(--amber)', display: 'inline-flex' }}><Icon name="check" size={12} /></span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const Dashboard = ({
  uiBrightness = 100,
  uiSound = 100,
  onSosActiveCountChange,
  userRole = 'viewer',
  currentUsername = '',
  currentAccount = null,
  onLogout,
  onResetData,
  timerActive,
  setTimerActive,
  timerRemaining,
  setTimerRemaining,
  timerTarget,
  setTimerTarget,
  timerRunning,
  setTimerRunning,
  timerBeeping,
  setTimerBeeping,
  timerInputMin,
  setTimerInputMin,
  timerInputSec,
  setTimerInputSec
}) => {
  const [safetyData, setSafetyData] = useState({});
  const [sensorData, setSensorData] = useState([]);
  const [isRawMode, setIsRawMode] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(null);
  const [showAllGas, setShowAllGas] = useState(false);
  const [mapData, setMapData] = useState([]);
  const [mapImage, setMapImage] = useState(null);
  const [mapBounds, setMapBounds] = useState(null);
  const [terminalMessages, setTerminalMessages] = useState([]);
  const [gasChartSensorKey, setGasChartSensorKey] = useState('mq4_ppm');
  const [gasChartRangeId, setGasChartRangeId] = useState('rt');
  const [gasChartNodeId, setGasChartNodeId] = useState('all');
  const [pauseAutoRefresh, setPauseAutoRefresh] = useState(false);
  const [feedAutoScroll, setFeedAutoScroll] = useState(true);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const [historyActiveSub, setHistoryActiveSub] = useState('summary');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historySnapshots, setHistorySnapshots] = useState([]);
  const [historySelectedId, setHistorySelectedId] = useState('');
  const [historySortOrder, setHistorySortOrder] = useState('desc');
  const [historySearch, setHistorySearch] = useState('');
  const [historyMobileDrawerOpen, setHistoryMobileDrawerOpen] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState('csv'); // 'csv', 'json', 'pdf'
  const [exportRange, setExportRange] = useState({
    from: '',
    to: ''
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportPeriodType, setExportPeriodType] = useState('all'); // 'all', 'today', '24h', 'this_month', 'custom'
  const [exportIncludeCharts, setExportIncludeCharts] = useState(true);
  const [exportIncludeSignatures, setExportIncludeSignatures] = useState(true);
  const [exportNodeFilter, setExportNodeFilter] = useState('all');
  const [exportUnitMode, setExportUnitMode] = useState('ppm'); // 'ppm' | 'volt'
  const [sensorSortOrder, setSensorSortOrder] = useState('desc');
  const [sensorFrom, setSensorFrom] = useState('');
  const [sensorTo, setSensorTo] = useState('');
  const [dbSensorData, setDbSensorData] = useState(null);
  const [historyClearArmed, setHistoryClearArmed] = useState(false);
  const historyClearTimerRef = useRef(null);
  const [simulationHelmCount, setSimulationHelmCount] = useState('10');
  const [simulationMode, setSimulationMode] = useState('controlled');
  const [simulationScenario, setSimulationScenario] = useState('incident_single');
  const [simulationTargetNode, setSimulationTargetNode] = useState('1');
  const [simulationConfirmOpen, setSimulationConfirmOpen] = useState(false);
  const [simulationConfirmMode, setSimulationConfirmMode] = useState('start');
  const [simulationSubmitting, setSimulationSubmitting] = useState(false);
  const [simulationError, setSimulationError] = useState('');
  const [simulationStatus, setSimulationStatus] = useState({
    running: false,
    pid: null,
    helmCount: null,
    mode: null,
    scenario: null,
    targetNode: null,
    startedAt: null
  });
  const [selectedNodeDetail, setSelectedNodeDetail] = useState(null);

  // Custom Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Ya',
    confirmBtnClass: 'danger',
    onConfirm: null
  });

  const showConfirm = (title, message, confirmText, confirmBtnClass, onConfirm) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmText,
      confirmBtnClass,
      onConfirm: () => {
        onConfirm();
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  // Recap LoRa States
  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [recapSelectedRow, setRecapSelectedRow] = useState(null);
  const [recapCategories, setRecapCategories] = useState([]);
  const [recapSelectedCatId, setRecapSelectedCatId] = useState('');
  const [recapTitle, setRecapTitle] = useState('');
  const [recapDistance, setRecapDistance] = useState('');
  const [recapDescription, setRecapDescription] = useState('');
  const [recapNewCatName, setRecapNewCatName] = useState('');
  const [recapShowAddCat, setRecapShowAddCat] = useState(false);
  const [recapSaving, setRecapSaving] = useState(false);
  const [recapError, setRecapError] = useState('');

  // History Tab LoRa Recap States
  const [historyMode, setHistoryMode] = useState('snapshots'); // 'snapshots' atau 'recap'
  const [historyRecapCats, setHistoryRecapCats] = useState([]);
  const [historySelectedCatId, setHistorySelectedCatId] = useState('');
  const [historyRecapRecords, setHistoryRecapRecords] = useState([]);
  const [historyRecapLoading, setHistoryRecapLoading] = useState(false);
  const [historyRecapError, setHistoryRecapError] = useState('');
  const [historyNewCatName, setHistoryNewCatName] = useState('');
  const [historyShowAddCat, setHistoryShowAddCat] = useState(false);
  const [recapSearchQuery, setRecapSearchQuery] = useState('');
  const [recapFilterTrial, setRecapFilterTrial] = useState('');

  // Stopwatch / Trial Timer UI States (Position & Dragging)
  const [timerPos, setTimerPos] = useState({ x: 0, y: 0 });
  const [timerIsDragging, setTimerIsDragging] = useState(false);
  const timerDragStart = useRef({ x: 0, y: 0 });
  const [timerMinFocused, setTimerMinFocused] = useState(false);
  const [timerSecFocused, setTimerSecFocused] = useState(false);

  const [isMobileMapFullscreen, setIsMobileMapFullscreen] = useState(false);
  const [showFloatingFeedOnMap, setShowFloatingFeedOnMap] = useState(true);

  const [globalDanger, setGlobalDanger] = useState(false);
  const [globalWarning, setGlobalWarning] = useState(false);
  const [isAlarmMuted, setIsAlarmMuted] = useState(false);
  const [showMuteConfirm, setShowMuteConfirm] = useState(false);

  const mapRef = useRef(null);
  const mapSectionRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const overlayRef = useRef(null);
  const markersRef = useRef([]);
  const terminalRef = useRef(null);
  const isUserScrolling = useRef(false);
  const lastProcessedTimeRef = useRef({}); // Track last processed timestamp for each user
  const sosEventStateRef = useRef({});

  const toggleMapFullscreen = async () => {
    const nextState = !isMobileMapFullscreen;
    setIsMobileMapFullscreen(nextState);

    if (nextState) {
      if (mapSectionRef.current) {
        try {
          mapSectionRef.current.scrollIntoView({ behavior: 'auto', block: 'center' });
        } catch (err) {}
      }

      try {
        if (mapSectionRef.current?.requestFullscreen) {
          await mapSectionRef.current.requestFullscreen();
        } else if (mapSectionRef.current?.webkitRequestFullscreen) {
          await mapSectionRef.current.webkitRequestFullscreen();
        }
      } catch (err) {}

      try {
        if (window.screen?.orientation?.lock) {
          await window.screen.orientation.lock('landscape');
        } else if (window.screen?.lockOrientation) {
          window.screen.lockOrientation('landscape');
        }
      } catch (err) {}
    } else {
      try {
        if (document.exitFullscreen && document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch (err) {}

      try {
        if (window.screen?.orientation?.unlock) {
          window.screen.orientation.unlock();
        }
      } catch (err) {}
    }

    [50, 150, 300, 500].forEach(delay => {
      setTimeout(() => {
        const cur = mapInstanceRef.current;
        if (cur && cur._loaded && cur._mapPane && cur.getContainer()) {
          try { cur.invalidateSize({ animate: false }); } catch (e) {}
        }
      }, delay);
    });
  };

  useEffect(() => {
    if (isMobileMapFullscreen) {
      document.body.classList.add('map-fullscreen-active-body');
    } else {
      document.body.classList.remove('map-fullscreen-active-body');
    }
    if (mapInstanceRef.current) {
      const timer = setTimeout(() => {
        const cur = mapInstanceRef.current;
        if (cur && cur._loaded && cur._mapPane && cur.getContainer()) {
          try { cur.invalidateSize({ animate: false }); } catch (e) {}
        }
      }, 150);
      return () => {
        clearTimeout(timer);
        document.body.classList.remove('map-fullscreen-active-body');
      };
    }
    return () => {
      document.body.classList.remove('map-fullscreen-active-body');
    };
  }, [isMobileMapFullscreen]);

  // Audio refs
  const audioCtxRef = useRef(null);
  const sirenOscRef = useRef(null);
  const sirenGainRef = useRef(null);
  const sirenIntervalRef = useRef(null);
  const lastWarningTimeRef = useRef(0);

  const [users, setUsers] = useState([]);
  const canManageSimulation = userRole === 'admin';
  const canClearHistory = userRole === 'admin' || userRole === 'editor';
  const welcomeName = [currentAccount?.first_name, currentAccount?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim() || currentUsername || 'Miner';

  const isPlaceholderIdentity = (value) => {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return true;
    if (/^unknown$/i.test(raw)) return true;
    if (/^user$/i.test(raw)) return true;
    if (/^helmet\s+\d+$/i.test(raw)) return true;
    return false;
  };

  const getUserDisplayName = (user) => {
    const candidates = [user?.name, user?.username];
    const valid = candidates.find((value) => !isPlaceholderIdentity(value));
    if (valid) return String(valid).trim();
    const safeNode = user?.node != null ? user.node : user?.node_id;
    if (safeNode != null) return `Helmet ${safeNode}`;
    if (user?.id != null) return `Helmet ${user.id}`;
    return 'Belum teridentifikasi';
  };

  const formatPpmValue = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 'N/A';
    return numeric.toFixed(2);
  };

  const formatVoltValue = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 'N/A';
    return numeric.toFixed(2);
  };

  const formatDbmValue = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 'N/A';
    return `${numeric} dBm`;
  };



  const formatPacketCount = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 'N/A';
    return String(numeric);
  };

  const hasTruthyFlag = (value) => value === true || value === 1 || value === '1';

  const isRecentEvent = (timestamp, maxAgeMs, now = new Date()) => {
    const eventTime = timestamp ? new Date(timestamp).getTime() : null;
    const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
    if (eventTime == null || !Number.isFinite(eventTime) || !Number.isFinite(nowTime)) return false;
    return (nowTime - eventTime) <= maxAgeMs;
  };

  useEffect(() => {
    if (typeof onSosActiveCountChange !== 'function') return;
    const now = new Date();
    
    let hasDanger = false;
    let hasWarning = false;
    
    const count = (users || []).reduce((acc, u) => {
      if (isUserOffline(u, now)) return acc;
      
      if (isSosActive(u, now) || isSensorAlertActive(u)) hasDanger = true;
      else if (isSensorWarnActive(u)) hasWarning = true;
      
      return acc + (isSosActive(u, now) ? 1 : 0);
    }, 0);
    
    setGlobalDanger(hasDanger);
    setGlobalWarning(hasWarning);
    
    // Auto-reset mute if situation returns to normal
    if (!hasDanger && !hasWarning) {
      setIsAlarmMuted(false);
      setShowMuteConfirm(false);
    }
    
    onSosActiveCountChange(count);
  }, [users, onSosActiveCountChange]);

  // Audio Alarm Logic
  useEffect(() => {
    if (uiSound === 0 || isAlarmMuted) {
      stopSiren();
      return;
    }

    if (globalDanger) {
      // If already playing, just update volume
      if (sirenGainRef.current) {
        sirenGainRef.current.gain.value = (uiSound / 100) * 0.3;
      } else {
        startSiren();
      }
    } else {
      stopSiren();
      if (globalWarning) {
        const now = Date.now();
        // Play warning beeps at most once every 10 seconds to avoid spam
        if (now - lastWarningTimeRef.current > 10000) {
          lastWarningTimeRef.current = now;
          playWarningBeeps();
        }
      }
    }
  }, [globalDanger, globalWarning, isAlarmMuted, uiSound]);

  const initAudioCtx = () => {
    if (!audioCtxRef.current) {
      // Use standard AudioContext with a fallback for older browsers
      const SelectedContext = window.AudioContext || (window).webkitAudioContext;
      if (SelectedContext) {
        audioCtxRef.current = new SelectedContext();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const stopSiren = () => {
    if (sirenIntervalRef.current) {
      clearTimeout(sirenIntervalRef.current);
      clearInterval(sirenIntervalRef.current);
    }
    if (sirenOscRef.current) {
      try { sirenOscRef.current.stop(); } catch (e) {}
      try { sirenOscRef.current.disconnect(); } catch (e) {}
    }
    if (sirenGainRef.current) {
      try { sirenGainRef.current.disconnect(); } catch (e) {}
    }
    sirenIntervalRef.current = null;
    sirenOscRef.current = null;
    sirenGainRef.current = null;
  };

  const startSiren = () => {
    const ctx = initAudioCtx();
    if (!ctx || sirenIntervalRef.current) return; // already playing or no support
    
    const vol = (uiSound / 100) * 0.3;
    let step = 0;
    
    // Pola interval: lambat -> sedang -> cepat -> tertahan di sangat cepat
    const pattern = [
      800, 800, 800, 800,
      400, 400, 400, 400,
      200, 200, 200, 200,
      120 // Nilai terakhir akan diulang terus menerus
    ];

    const playUrgentBeep = () => {
      if (ctx.state === 'suspended') ctx.resume();

      // Buat oscillator baru untuk SETIAP beep agar tidak ada tabrakan suara
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      // Frekuensi 2500Hz menghasilkan suara melengking/menusuk khas piezo buzzer
      osc.type = 'square';
      osc.frequency.value = 2500;

      const now = ctx.currentTime;
      const beepDuration = 0.08; // 80ms (sangat singkat, memastikan tidak overlap bahkan di interval 120ms)

      // Envelope suara (Attack/Release) untuk mencegah bunyi klik (popping)
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.setValueAtTime(vol, now + beepDuration - 0.02);
      gain.gain.linearRampToValueAtTime(0.00001, now + beepDuration);

      osc.start(now);
      osc.stop(now + beepDuration);

      // Ambil interval saat ini. Jika sudah di ujung array, gunakan nilai terakhir terus menerus.
      const currentInterval = step < pattern.length ? pattern[step] : pattern[pattern.length - 1];
      step++;
      
      sirenIntervalRef.current = setTimeout(playUrgentBeep, currentInterval);
    };

    playUrgentBeep();
  };

  const playWarningBeeps = () => {
    const ctx = initAudioCtx();
    if (!ctx) return;

    const playBeep = (timeOffset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'square'; // Menggunakan gelombang square agar lebih kasar/nyaring
      osc.frequency.value = 900;
      
      const vol = (uiSound / 100) * 0.3;
      // Start time
      const startTime = ctx.currentTime + timeOffset;
      
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(vol, startTime + 0.05);
      
      osc.start(startTime);
      
      // Stop time
      gain.gain.setValueAtTime(vol, startTime + 0.15);
      gain.gain.linearRampToValueAtTime(0.00001, startTime + 0.2);
      osc.stop(startTime + 0.25);
    };

    playBeep(0);
    playBeep(0.3);
    playBeep(0.6);
  };

  useEffect(() => {
    // Auto-resume audio context on any user interaction
    const handleInteraction = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
    };
    
    document.addEventListener('click', handleInteraction);
    document.addEventListener('keydown', handleInteraction);

    return () => {
      document.removeEventListener('click', handleInteraction);
      document.removeEventListener('keydown', handleInteraction);
      stopSiren();
    };
  }, []);

  const dashboardStyle = useMemo(() => {
    const v = Number(uiBrightness);
    const safe = Number.isFinite(v) ? v : 100;
    return { filter: `brightness(${Math.max(50, Math.min(150, safe)) / 100})` };
  }, [uiBrightness]);

  const refreshSimulationStatus = async () => {
    try {
      const res = await api.get('/api/simulation/status');
      const d = res?.data || {};
      setSimulationStatus({
        running: Boolean(d.running),
        pid: d.pid ?? null,
        helmCount: d.helmCount ?? null,
        mode: d.mode ?? null,
        scenario: d.scenario ?? null,
        targetNode: d.targetNode ?? null,
        startedAt: d.startedAt ?? null,
      });
    } catch (e) {
    }
  };

  useEffect(() => {
    if (activeTab === 'settings') {
      refreshSimulationStatus();
    }
  }, [activeTab]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('minersafe_history_snapshots');
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) {
        setHistorySnapshots(list);
        if (list.length > 0 && list[0]?.id) setHistorySelectedId(String(list[0].id));
      }
    } catch (e) {
    }
  }, []);

  useEffect(() => {
    setDbSensorData(null);
  }, [historySelectedId]);

  const handleTimerMouseDown = (e) => {
    if (e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
    setTimerIsDragging(true);
    timerDragStart.current = {
      x: e.clientX - timerPos.x,
      y: e.clientY - timerPos.y
    };
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!timerIsDragging) return;
      setTimerPos({
        x: e.clientX - timerDragStart.current.x,
        y: e.clientY - timerDragStart.current.y
      });
    };

    const handleMouseUp = () => {
      setTimerIsDragging(false);
    };

    if (timerIsDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [timerIsDragging, timerPos]);




  const saveHistorySnapshots = (next) => {
    setHistorySnapshots(next);
    try {
      window.localStorage.setItem('minersafe_history_snapshots', JSON.stringify(next));
    } catch (e) {
    }
  };

  const handleHistorySearchDb = async () => {
    if (!sensorFrom && !sensorTo) {
      pushNotification('Tentukan waktu Dari atau Sampai terlebih dahulu!', 'waspada');
      return;
    }
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const fromParam = sensorFrom ? `&from=${encodeURIComponent(sensorFrom)}` : '';
      const toParam = sensorTo ? `&to=${encodeURIComponent(sensorTo)}` : '';
      const nodeParam = gasChartNodeId != null && gasChartNodeId !== 'all' && gasChartNodeId !== 'avg'
        ? `&node_id=${encodeURIComponent(String(gasChartNodeId))}`
        : '';
      const res = await api.get(`/api/sensor-data?limit=500${fromParam}${toParam}${nodeParam}`);
      setDbSensorData(res.data);
      pushNotification(`Berhasil memuat ${res.data.length} data sensor dari database!`, 'aman');
    } catch (err) {
      setHistoryError('Gagal memuat data sensor kustom dari database.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const fmtFullTs = (t) => {
    try {
      const d = new Date(t);
      if (!Number.isFinite(d.getTime())) return String(t ?? '');
      return d.toLocaleString([], { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      return String(t ?? '');
    }
  };

  const downloadJson = (filename, payload) => {
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const csvEscape = (v) => {
    if (v == null) return '';
    const s = String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const buildCsv = (columns, rows) => {
    const header = columns.map(c => csvEscape(c.label)).join(',');
    const lines = (rows || []).map(r => columns.map(c => csvEscape(c.get(r))).join(','));
    return `${header}\n${lines.join('\n')}\n`;
  };

  const downloadCsv = (filename, csvText) => {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };


  const getExportFilterInfo = (type, customFrom, customTo) => {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();

    if (type === 'today') {
      const startOfDay = new Date(y, m, d, 0, 0, 0).getTime();
      return {
        type: 'today',
        fromMs: startOfDay,
        toMs: now.getTime(),
        label: `Shift Berjalan / Hari Ini (${pad(d)}/${pad(m + 1)}/${y})`
      };
    }
    if (type === '24h') {
      const fromMs = now.getTime() - 24 * 3600 * 1000;
      return {
        type: '24h',
        fromMs,
        toMs: now.getTime(),
        label: `24 Jam Terakhir (${new Date(fromMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
      };
    }
    if (type === 'this_month') {
      const startOfMonth = new Date(y, m, 1, 0, 0, 0).getTime();
      const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      return {
        type: 'this_month',
        fromMs: startOfMonth,
        toMs: now.getTime(),
        label: `Bulan Ini (${monthNames[m]} ${y})`
      };
    }
    if (type === 'custom') {
      const fromMs = customFrom ? new Date(customFrom).getTime() : 0;
      const toMs = customTo ? new Date(customTo).getTime() : now.getTime();
      return {
        type: 'custom',
        fromMs: Number.isFinite(fromMs) ? fromMs : 0,
        toMs: Number.isFinite(toMs) ? toMs : now.getTime(),
        label: `Periode Kustom (${customFrom ? customFrom.replace('T', ' ') : 'Awal'} s/d ${customTo ? customTo.replace('T', ' ') : 'Sekarang'})`
      };
    }
    return {
      type: 'all',
      fromMs: 0,
      toMs: Infinity,
      label: 'Seluruh Riwayat Data (All Time)'
    };
  };

  const renderReportToWindow = (win, htmlContent, autoPrint = false) => {
    try {
      win.document.open();
      const docHtml = [
        '<!DOCTYPE html>',
        '<html lang="id">',
        '<head>',
        '  <meta charset="UTF-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
        '  <title>Laporan Keselamatan Tambang MinerSafe Enterprise</title>',
        '  <link rel="preconnect" href="https://fonts.googleapis.com">',
        '  <link rel="preconnect" href="https://fonts.gstatic.com">',
        '  <link href="https://fonts.googleapis.com/css2?family=Oswald:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">',
        '  <style>',
        '    * { box-sizing: border-box; margin: 0; padding: 0; }',
        '    body { background: #525659; color: #221109; font-family: \'Plus Jakarta Sans\', sans-serif; padding: 20px 0; }',
        '    .report-page-container { width: 210mm; min-height: 297mm; margin: 0 auto 20px auto; background: #ffffff; padding: 14mm 12mm 16mm 12mm; box-shadow: 0 4px 20px rgba(0,0,0,0.25); border-radius: 4px; }',
        '    @media print {',
        '      body { background: #ffffff; padding: 0; }',
        '      @page { size: A4 portrait; margin: 10mm 8mm 12mm 8mm; }',
        '      .no-print { display: none !important; }',
        '      .report-page-container { width: 100%; min-height: auto; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }',
        '    }',
        '    .report-avoid-break { break-inside: avoid; page-break-inside: avoid; }',
        '    .report-page-break { break-before: page; page-break-before: always; }',
        '  </style>',
        '</head>',
        '<body>',
        '  <div class="no-print" style="position:sticky;top:0;background:#12150f;color:#e8e6dc;padding:12px 24px;display:flex;justify-content:space-between;align-items:center;z-index:9999;box-shadow:0 3px 12px rgba(0,0,0,0.5);border-bottom:2px solid #f5c518;">',
        '    <div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:8px;">',
        '      <svg style="width:16px;height:16px;color:#f5c518" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>',
        '      <span>Laporan Keselamatan MinerSafe Enterprise — Siap Cetak / Simpan ke PDF</span>',
        '    </div>',
        '    <div style="display:flex;gap:10px;">',
        '      <button onclick="window.print()" style="background:linear-gradient(135deg, #f5c518, #d9a71b);color:#0b0d0a;border:none;padding:8px 18px;border-radius:6px;font-weight:800;cursor:pointer;font-size:12px;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 8px rgba(0,0,0,0.3);">',
        '        <svg style="width:13px;height:13px" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> Cetak / Simpan ke PDF',
        '      </button>',
        '      <button onclick="window.close()" style="background:rgba(255,255,255,0.15);color:#ffffff;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:12px;display:inline-flex;align-items:center;gap:5px"><svg style="width:12px;height:12px" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> Tutup</button>',
        '    </div>',
        '  </div>',
        '  <div class="report-page-container">',
        htmlContent,
        '  </div>',
        autoPrint ? '  <script>setTimeout(function(){ try { window.print(); } catch(e){} }, 450);</script>' : '',
        '</body>',
        '</html>'
      ].join('\n');
      win.document.write(docHtml);
      win.document.close();
    } catch (e) {
      console.error('renderReportToWindow error:', e);
    }
  };

  const buildMiningSafetyReportHtml = ({
    rows = [],
    filterInfo = { label: 'Seluruh Riwayat Data', type: 'all' },
    options = {},
    isRawMode = false,
    welcomeName = 'Operator Dispatcher',
    safeStamp = '',
    nodeSelection = 'Seluruh Node'
  }) => {
    const now = new Date();
    const printDateStr = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }) + ' WIB';

    const unit = isRawMode ? 'V' : 'ppm';
    const totalSamples = rows.length;

    let normalCount = 0;
    let warnCount = 0;
    let dangerCount = 0;
    let sosCount = 0;
    let maxCo = 0;
    let maxCh4 = 0;
    let maxH2s = 0;
    let maxCo2 = 0;
    let maxLpg = 0;
    let sumCo = 0;
    let sumCh4 = 0;
    let sumH2s = 0;
    let sumCo2 = 0;
    let sumLpg = 0;

    rows.forEach(r => {
      const co = Number((isRawMode ? r.mq7_raw : r.mq7_ppm) || 0);
      const h2s = Number((isRawMode ? r.mq136_raw : r.mq136_ppm) || 0);
      const ch4 = Number((isRawMode ? r.mq4_raw : r.mq4_ppm) || 0);
      const lpg = Number((isRawMode ? r.mq2_raw : r.mq2_ppm) || 0);
      const co2 = Number((isRawMode ? r.mq135_raw : r.mq135_ppm) || 0);
      const isSos = r.sos === 1 || r.sos === '1';
      const isVib = r.vib === 1 || r.vib === true;

      sumCo += co; sumH2s += h2s; sumCh4 += ch4; sumCo2 += co2; sumLpg += lpg;
      if (co > maxCo) maxCo = co;
      if (ch4 > maxCh4) maxCh4 = ch4;
      if (h2s > maxH2s) maxH2s = h2s;
      if (co2 > maxCo2) maxCo2 = co2;
      if (lpg > maxLpg) maxLpg = lpg;
      if (isSos) sosCount++;

      // Evaluation threshold Permenaker & ESDM
      const coPpm = Number(r.mq7_ppm || 0);
      const h2sPpm = Number(r.mq136_ppm || 0);
      const ch4Ppm = Number(r.mq4_ppm || 0);
      const lpgPpm = Number(r.mq2_ppm || 0);
      const co2Ppm = Number(r.mq135_ppm || 0);

      const isDanger = isSos || coPpm >= 50 || h2sPpm >= 10 || ch4Ppm >= 15000 || lpgPpm >= 2500 || co2Ppm >= 5000;
      const isWarn = !isDanger && (isVib || coPpm >= 25 || h2sPpm >= 5 || ch4Ppm >= 5000 || lpgPpm >= 1000 || co2Ppm >= 1000);

      if (isDanger) dangerCount++;
      else if (isWarn) warnCount++;
      else normalCount++;
    });

    const activeHelms = new Set(rows.map(r => r.node ?? r.node_id).filter(Boolean)).size;
    const complianceRate = totalSamples > 0 ? ((normalCount / totalSamples) * 100).toFixed(1) : '100';

    // SVG Chart Generator function for each sensor
    const generateSvgCardChart = (sensorKey, label, color, warnLimit, dangerLimit) => {
      if (!rows.length) return '<div style="padding:30px 10px;text-align:center;color:#8A5A3C;font-size:11px;">Tidak ada data sensor pada periode ini</div>';
      
      const values = rows.map(r => Number(r[sensorKey]) || 0);
      const maxVal = Math.max(...values, 0.1);
      const minVal = Math.min(...values, 0);
      const avgVal = (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1);
      const peakVal = maxVal.toFixed(1);

      const w = 420;
      const h = 135;
      const pad = { top: 16, bottom: 24, left: 45, right: 16 };
      const cw = w - pad.left - pad.right;
      const ch = h - pad.top - pad.bottom;
      const span = (maxVal - minVal) || 1;

      // Sample points for smooth vector path
      const step = Math.max(1, Math.floor(values.length / 50));
      const sampled = [];
      for (let i = 0; i < values.length; i += step) {
        sampled.push({ i, v: values[i] });
      }
      if (sampled[sampled.length - 1]?.i !== values.length - 1) {
        sampled.push({ i: values.length - 1, v: values[values.length - 1] });
      }

      const pts = sampled.map((p, idx) => {
        const x = pad.left + (idx / (sampled.length - 1 || 1)) * cw;
        const y = pad.top + ch - ((p.v - minVal) / span) * ch;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });

      const linePath = pts.join(' L ');
      const areaPath = `M ${pad.left},${pad.top + ch} L ${pts.join(' L ')} L ${pad.left + cw},${pad.top + ch} Z`;

      const startTime = rows[0]?.timestamp ? new Date(rows[0].timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      const endTime = rows[rows.length - 1]?.timestamp ? new Date(rows[rows.length - 1].timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

      return `
        <div style="background:#ffffff;border:1px solid #ECD9BB;border-radius:8px;padding:12px;box-shadow:0 2px 6px rgba(46,24,16,0.04);">
          <div style="font-weight:700;color:#2E1810;font-size:11.5px;margin-bottom:6px;border-bottom:1px solid #ECD9BB;padding-bottom:5px;display:flex;justify-content:space-between;align-items:center;">
            <span><strong style="color:${color};">●</strong> ${label}</span>
            <span style="font-size:10px;font-family:'JetBrains Mono',monospace;color:#5A4335;">Avg: <strong>${avgVal}</strong> | Max: <strong style="color:#B91C1C;">${peakVal}</strong> ${unit}</span>
          </div>
          <svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;overflow:visible;">
            <defs>
              <linearGradient id="grad-${sensorKey}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${color}" stop-opacity="0.22"/>
                <stop offset="100%" stop-color="${color}" stop-opacity="0.01"/>
              </linearGradient>
            </defs>
            <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left + cw}" y2="${pad.top}" stroke="#F0EDE8" stroke-width="1"/>
            <line x1="${pad.left}" y1="${pad.top + ch/2}" x2="${pad.left + cw}" y2="${pad.top + ch/2}" stroke="#F0EDE8" stroke-width="1" stroke-dasharray="3"/>
            <line x1="${pad.left}" y1="${pad.top + ch}" x2="${pad.left + cw}" y2="${pad.top + ch}" stroke="#F0EDE8" stroke-width="1"/>
            <path d="${areaPath}" fill="url(#grad-${sensorKey})"/>
            <path d="M ${linePath}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
            <text x="${pad.left - 6}" y="${pad.top + 4}" text-anchor="end" font-size="9" fill="#8A5A3C" font-family="'JetBrains Mono',monospace">${maxVal.toFixed(1)}</text>
            <text x="${pad.left - 6}" y="${pad.top + ch + 3}" text-anchor="end" font-size="9" fill="#8A5A3C" font-family="'JetBrains Mono',monospace">${minVal.toFixed(1)}</text>
            <text x="${pad.left}" y="${h - 6}" text-anchor="start" font-size="8.5" fill="#8A5A3C" font-weight="600">${startTime}</text>
            <text x="${pad.left + cw}" y="${h - 6}" text-anchor="end" font-size="8.5" fill="#8A5A3C" font-weight="600">${endTime}</text>
          </svg>
          <div style="font-size:9px;color:#8A5A3C;margin-top:2px;display:flex;justify-content:space-between;">
            <span>Standar NAB: <strong>${warnLimit}</strong></span>
            <span style="color:#B91C1C;">Batas Bahaya: <strong>${dangerLimit}</strong></span>
          </div>
        </div>
      `;
    };

    // Table rows
    const displayRows = rows.slice(-250).reverse();
    const tableRowsHtml = displayRows.length ? displayRows.map((r, i) => {
      const coVal = Number((isRawMode ? r.mq7_raw : r.mq7_ppm) || 0).toFixed(1);
      const h2sVal = Number((isRawMode ? r.mq136_raw : r.mq136_ppm) || 0).toFixed(1);
      const ch4Val = Number((isRawMode ? r.mq4_raw : r.mq4_ppm) || 0).toFixed(isRawMode ? 2 : 0);
      const co2Val = Number((isRawMode ? r.mq135_raw : r.mq135_ppm) || 0).toFixed(isRawMode ? 2 : 0);
      const lpgVal = Number((isRawMode ? r.mq2_raw : r.mq2_ppm) || 0).toFixed(isRawMode ? 2 : 0);

      const coPpm = Number(r.mq7_ppm || 0);
      const h2sPpm = Number(r.mq136_ppm || 0);
      const ch4Ppm = Number(r.mq4_ppm || 0);
      const lpgPpm = Number(r.mq2_ppm || 0);
      const co2Ppm = Number(r.mq135_ppm || 0);
      const isSos = r.sos === 1 || r.sos === '1';
      const isVib = r.vib === 1 || r.vib === true;

      const isDanger = isSos || coPpm >= 50 || h2sPpm >= 10 || ch4Ppm >= 15000 || lpgPpm >= 2500 || co2Ppm >= 5000;
      const isWarn = !isDanger && (isVib || coPpm >= 25 || h2sPpm >= 5 || ch4Ppm >= 5000 || lpgPpm >= 1000 || co2Ppm >= 1000);

      let statusBadge = `<span style="background:#F0FDF4;color:#166534;border:1px solid #BBF7D0;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:700;">NORMAL</span>`;
      if (isSos) {
        statusBadge = `<span style="background:#FEF2F2;color:#991B1B;border:1px solid #FECACA;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:800;">S.O.S!</span>`;
      } else if (isDanger) {
        statusBadge = `<span style="background:#FEF2F2;color:#991B1B;border:1px solid #FECACA;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:700;">BAHAYA</span>`;
      } else if (isWarn) {
        statusBadge = `<span style="background:#FFFBEB;color:#92400E;border:1px solid #FDE68A;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:700;">WASPADA</span>`;
      }

      const timeStr = r.timestamp ? new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
      const nodeLabel = r.node != null ? `Helmet ${r.node}` : (r.node_id != null ? `Helmet ${r.node_id}` : 'Node');

      return `
        <tr style="background:${i % 2 === 1 ? '#FBF8F5' : '#ffffff'};">
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:center;font-size:10px;">${i + 1}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;white-space:nowrap;font-family:'JetBrains Mono',monospace;font-size:10px;">${timeStr}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;font-weight:700;font-size:10.5px;color:#2E1810;">${nodeLabel}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;font-weight:${ch4Ppm >= 5000 ? '700' : '500'};color:${ch4Ppm >= 15000 ? '#B91C1C' : (ch4Ppm >= 5000 ? '#B45309' : '#2E1810')};">${ch4Val}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;font-weight:${coPpm >= 25 ? '700' : '500'};color:${coPpm >= 50 ? '#B91C1C' : (coPpm >= 25 ? '#B45309' : '#2E1810')};">${coVal}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;font-weight:${h2sPpm >= 5 ? '700' : '500'};color:${h2sPpm >= 10 ? '#B91C1C' : (h2sPpm >= 5 ? '#B45309' : '#2E1810')};">${h2sVal}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${co2Val}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${lpgVal}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:center;font-size:9.5px;">${isVib ? '<span style="color:#B45309;font-weight:700;">Getaran!</span>' : '<span style="color:#166534;">Aman</span>'}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:center;font-size:9.5px;">${isSos ? '<span style="color:#B91C1C;font-weight:800;">SOS!</span>' : '<span style="color:#166534;">OK</span>'}</td>
          <td style="padding:6px 6px;border:1px solid #ECD9BB;text-align:center;">${statusBadge}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="11" style="text-align:center;padding:16px;color:#8A5A3C;font-style:italic;border:1px solid #ECD9BB;">Tidak ada catatan data sensor pada periode ini</td></tr>`;

    return `
      <div class="financial-pdf-doc" style="background:#ffffff;color:#221109;font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;line-height:1.45;padding:20px;max-width:980px;margin:0 auto;">
        
        <!-- HEADER DOKUMEN RESMI K3 PERTAMBANGAN -->
        <div style="border-bottom:2.5px solid #D9B375;padding-bottom:16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-start;gap:20px;">
          <div style="flex:1;">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">
              <div style="background:#2E1810;color:#FBF3E7;padding:5px 12px;border-radius:6px;font-size:13px;font-weight:800;letter-spacing:0.5px;border:1px solid #D9B375;display:inline-flex;align-items:center;gap:6px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FBF3E7" stroke-width="2.5"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                MINERSAFE ENTERPRISE
              </div>
              <div style="font-size:12px;font-weight:700;color:#E0870A;letter-spacing:0.5px;">UNDERGROUND MINE SAFETY TELEMETRY</div>
            </div>
            <h1 style="font-family:'Fraunces',serif;font-size:21px;font-weight:800;color:#2E1810;margin:0 0 4px 0;line-height:1.2;">LAPORAN INSPEKSI KESELAMATAN KERJA & TELEMETRI GAS KONSOLIDASI</h1>
            <div style="font-size:12px;color:#5A4335;font-weight:600;">PT MinerSafe Teknologi Nusantara — Divisi K3 & Teknik Tambang Bawah Tanah</div>
            <div style="display:inline-block;background:#F4E6D2;color:#2E1810;border:1px solid #D9B375;border-radius:4px;padding:4px 10px;font-size:11px;font-weight:700;margin-top:8px;">
              <span style="display:inline-flex;align-items:center;gap:5px"><svg style="width:12px;height:12px" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> ${filterInfo.label} (${nodeSelection})</span>
            </div>
          </div>
          <div style="background:#FBF8F5;border:1px solid #ECD9BB;border-radius:8px;padding:12px 14px;min-width:260px;font-size:10.5px;line-height:1.6;">
            <div style="font-weight:700;color:#2E1810;border-bottom:1px solid #ECD9BB;padding-bottom:4px;margin-bottom:6px;font-size:11px;">METADATA DOKUMEN</div>
            <div><span style="color:#8A5A3C;">No. Dokumen:</span> <strong style="font-family:'JetBrains Mono',monospace;">DOC/MSR-K3/${safeStamp || now.toISOString().slice(0, 10).replace(/-/g, '')}</strong></div>
            <div><span style="color:#8A5A3C;">Tanggal Cetak:</span> <strong>${printDateStr}</strong></div>
            <div><span style="color:#8A5A3C;">Petugas Pelapor:</span> <strong>${welcomeName}</strong> (Dispatcher K3)</div>
            <div><span style="color:#8A5A3C;">Standar Regulasi:</span> <strong>Permenaker 5/2018 & ESDM 1827/2018</strong></div>
            <div><span style="color:#8A5A3C;">Status Otorisasi:</span> <strong style="color:#15803d;">Sistem Terverifikasi (K3 Valid)</strong></div>
          </div>
        </div>

        <!-- I. RINGKASAN EKSEKUTIF K3 & KESELAMATAN TAMBANG -->
        <div class="report-avoid-break" style="margin-bottom:24px;">
          <div style="font-family:'Fraunces',serif;font-size:15px;font-weight:700;color:#2E1810;margin-bottom:12px;display:flex;align-items:center;gap:8px;">
            <span style="display:inline-block;width:4px;height:16px;background:#E0870A;border-radius:2px;"></span>
            I. RINGKASAN EKSEKUTIF KESELAMATAN KERJA TAMBANG (EXECUTIVE SUMMARY)
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px;">
            <div style="background:#FBF8F5;border:1.5px solid #ECD9BB;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:#8A5A3C;text-transform:uppercase;">Total Sampel Telemetri</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;color:#2E1810;margin:4px 0;">${totalSamples} <span style="font-size:11px;font-weight:600;">Paket Data</span></div>
              <div style="font-size:10px;color:#5A4335;">Transmisi LoRa Bawah Tanah</div>
            </div>
            <div style="background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:#166534;text-transform:uppercase;">Tingkat Kepatuhan K3 (Normal)</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;color:#15803d;margin:4px 0;">${complianceRate}%</div>
              <div style="font-size:10px;color:#166534;">${normalCount} Sampel Sesuai NAB Permenaker</div>
            </div>
            <div style="background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:#92400E;text-transform:uppercase;">Peringatan Ambang Waspada</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;color:#B45309;margin:4px 0;">${warnCount} <span style="font-size:11px;font-weight:600;">Kejadian</span></div>
              <div style="font-size:10px;color:#92400E;">Evaluasi Ventilasi Sekunder Diperlukan</div>
            </div>
            <div style="background:${dangerCount > 0 ? '#FEF2F2' : '#FBF8F5'};border:1.5px solid ${dangerCount > 0 ? '#FCA5A5' : '#ECD9BB'};border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:#991B1B;text-transform:uppercase;">Pelanggaran Ambang Bahaya K3</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;color:#B91C1C;margin:4px 0;">${dangerCount} <span style="font-size:11px;font-weight:600;">Pelanggaran</span></div>
              <div style="font-size:10px;color:#991B1B;">Kondisi Kritis Terdeteksi Sensor</div>
            </div>
            <div style="background:${sosCount > 0 ? '#FEF2F2' : '#F0FDF4'};border:1.5px solid ${sosCount > 0 ? '#FCA5A5' : '#86EFAC'};border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:${sosCount > 0 ? '#991B1B' : '#166534'};text-transform:uppercase;">Panggilan Darurat (SOS Pekerja)</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;color:${sosCount > 0 ? '#B91C1C' : '#15803d'};margin:4px 0;">${sosCount} <span style="font-size:11px;font-weight:600;">Panggilan</span></div>
              <div style="font-size:10px;color:${sosCount > 0 ? '#991B1B' : '#166534'};">${sosCount > 0 ? 'Respon Darurat Aktif' : 'Nihil Insiden Darurat Manusia'}</div>
            </div>
            <div style="background:#EFF6FF;border:1.5px solid #93C5FD;border-radius:8px;padding:12px;">
              <div style="font-size:10px;font-weight:700;color:#1E40AF;text-transform:uppercase;">Puncak Gas Terdeteksi (Peak)</div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:15px;font-weight:800;color:#1D4ED8;margin:6px 0;">CO: ${maxCo.toFixed(1)} | CH₄: ${maxCh4.toFixed(0)}</div>
              <div style="font-size:10px;color:#1E40AF;">H₂S: ${maxH2s.toFixed(1)} ${unit} (${activeHelms} Node Terpantau)</div>
            </div>
          </div>
          <div style="background:#FBF3E7;border-left:3px solid #E0870A;padding:8px 12px;font-size:10px;color:#5A4335;border-radius:0 6px 6px 0;">
            <span style="display:inline-flex;align-items:center;gap:5px;vertical-align:middle"><svg style="width:13px;height:13px;color:#E0870A" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg> <em>Catatan Standar Regulasi:</em></span> Pemantauan konsentrasi gas mengacu pada Nilai Ambang Batas (NAB) Permenaker No. 5 Tahun 2018 tentang Keselamatan dan Kesehatan Kerja Lingkungan Kerja serta Kepmen ESDM No. 1827 K/30/MEM/2018 untuk Tambang Bawah Tanah. Seluruh unit sensor (MQ-2, MQ-4, MQ-7, MQ-135, MQ-136) telah tervalidasi dan dikalibrasi secara kontinu melalui node LoRa telemetri.
          </div>
        </div>

        <!-- II. GRAFIK ANALISIS TREN MULTI-GAS & AMBANG BATAS K3 -->
        ${options.includeCharts !== false ? `
        <div class="report-avoid-break" style="margin-bottom:24px;">
          <div style="font-family:'Fraunces',serif;font-size:15px;font-weight:700;color:#2E1810;margin-bottom:12px;display:flex;align-items:center;gap:8px;">
            <span style="display:inline-block;width:4px;height:16px;background:#E0870A;border-radius:2px;"></span>
            II. GRAFIK ANALISIS TREN SENSOR GAS & AMBANG BATAS REGULASI
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px;">
            ${generateSvgCardChart(isRawMode ? 'mq4_raw' : 'mq4_ppm', 'Gas Metana (CH₄) — MQ-4', '#D97706', isRawMode ? '3.52 V' : '5.000 ppm', isRawMode ? '4.15 V' : '15.000 ppm')}
            ${generateSvgCardChart(isRawMode ? 'mq7_raw' : 'mq7_ppm', 'Karbon Monoksida (CO) — MQ-7', '#2563EB', isRawMode ? '2.93 V' : '25 ppm', isRawMode ? '3.67 V' : '50 ppm')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
            ${generateSvgCardChart(isRawMode ? 'mq136_raw' : 'mq136_ppm', 'Hidrogen Sulfida (H₂S)', '#DC2626', isRawMode ? '2.69 V' : '5 ppm', isRawMode ? '3.42 V' : '10 ppm')}
            ${generateSvgCardChart(isRawMode ? 'mq135_raw' : 'mq135_ppm', 'Karbon Dioksida (CO₂)', '#059669', isRawMode ? '2.80 V' : '1.000 ppm', isRawMode ? '3.80 V' : '5.000 ppm')}
            ${generateSvgCardChart(isRawMode ? 'mq2_raw' : 'mq2_ppm', 'LPG / Asap Kebakaran', '#7C3AED', isRawMode ? '3.18 V' : '1.000 ppm', isRawMode ? '3.91 V' : '2.500 ppm')}
          </div>
        </div>` : ''}

        <!-- III. LOG RINCIAN TELEMETRI SENSOR & AMBANG BATAS K3 -->
        <div class="report-avoid-break" style="margin-bottom:24px;">
          <div style="font-family:'Fraunces',serif;font-size:14px;font-weight:700;color:#2E1810;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="display:inline-block;width:4px;height:16px;background:#4D9078;border-radius:2px;"></span>
              III. LOG RINCIAN TELEMETRI SENSOR & EVALUASI K3
            </div>
            <span style="font-size:11px;font-weight:600;color:#15803d;">Total Sampel: ${totalSamples} Data (${complianceRate}% Kepatuhan Normal)</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:10px;">
            <thead>
              <tr style="background:#2E1810;color:#FBF3E7;text-align:left;">
                <th style="padding:6px 6px;border:1px solid #48291B;width:30px;text-align:center;">No</th>
                <th style="padding:6px 6px;border:1px solid #48291B;width:75px;">Waktu (WIB)</th>
                <th style="padding:6px 6px;border:1px solid #48291B;width:70px;">Node ID</th>
                <th style="padding:6px 6px;border:1px solid #48291B;text-align:right;">CH₄ (${unit})</th>
                <th style="padding:6px 6px;border:1px solid #48291B;text-align:right;">CO (${unit})</th>
                <th style="padding:6px 6px;border:1px solid #48291B;text-align:right;">H₂S (${unit})</th>
                <th style="padding:6px 6px;border:1px solid #48291B;text-align:right;">CO₂ (${unit})</th>
                <th style="padding:6px 6px;border:1px solid #48291B;text-align:right;">LPG (${unit})</th>
                <th style="padding:6px 6px;border:1px solid #48291B;width:55px;text-align:center;">Getaran</th>
                <th style="padding:6px 6px;border:1px solid #48291B;width:50px;text-align:center;">SOS</th>
                <th style="padding:6px 6px;border:1px solid #48291B;width:75px;text-align:center;">Evaluasi K3</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
            <tfoot>
              <tr style="background:#F4E6D2;font-weight:700;border-top:2px solid #D9B375;">
                <td colspan="3" style="padding:7px;border:1px solid #ECD9BB;text-align:right;color:#2E1810;">RATA-RATA EVALUASI:</td>
                <td style="padding:7px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${totalSamples ? (sumCh4 / totalSamples).toFixed(isRawMode ? 2 : 0) : '0'}</td>
                <td style="padding:7px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${totalSamples ? (sumCo / totalSamples).toFixed(1) : '0.0'}</td>
                <td style="padding:7px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${totalSamples ? (sumH2s / totalSamples).toFixed(1) : '0.0'}</td>
                <td style="padding:7px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${totalSamples ? (sumCo2 / totalSamples).toFixed(isRawMode ? 2 : 0) : '0'}</td>
                <td style="padding:7px;border:1px solid #ECD9BB;text-align:right;font-family:'JetBrains Mono',monospace;">${totalSamples ? (sumLpg / totalSamples).toFixed(isRawMode ? 2 : 0) : '0'}</td>
                <td colspan="3" style="padding:7px;border:1px solid #ECD9BB;font-size:9.5px;color:#5A4335;text-align:center;">${normalCount} Normal | ${warnCount} Waspada | ${dangerCount} Bahaya</td>
              </tr>
            </tfoot>
          </table>
          ${rows.length > 250 ? `<div style="margin-top:6px;font-size:9.5px;color:#8A5A3C;font-style:italic;">* Menampilkan 250 data telemetri terbaru dari total ${rows.length} catatan log. Seluruh data komprehensif tersedia pada file unduhan CSV (Excel).</div>` : ''}
        </div>

        <!-- IV. LEMBAR PENGESAHAN & OTORISASI DOKUMEN K3 -->
        ${options.includeSignatures !== false ? `
        <div class="report-avoid-break" style="margin-top:28px;padding-top:16px;border-top:2px solid #ECD9BB;">
          <div style="font-family:'Fraunces',serif;font-size:14px;font-weight:700;color:#2E1810;margin-bottom:14px;display:flex;align-items:center;gap:8px;">
            <span style="display:inline-block;width:4px;height:16px;background:#E0870A;border-radius:2px;"></span>
            IV. LEMBAR PENGESAHAN & OTORISASI DOKUMEN KESELAMATAN TAMBANG (K3)
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;text-align:center;">
            <div style="background:#FBF8F5;border:1px solid #ECD9BB;border-radius:8px;padding:14px 16px;">
              <div style="font-size:10.5px;color:#8A5A3C;font-weight:700;margin-bottom:50px;">Dilaporkan Oleh (Operator Dispatcher K3)</div>
              <div style="font-weight:800;color:#2E1810;font-size:12px;border-bottom:1px solid #D9B375;padding-bottom:4px;display:inline-block;min-width:140px;">${welcomeName}</div>
              <div style="font-size:10px;color:#5A4335;margin-top:4px;">Operator Dispatcher MinerSafe K3</div>
            </div>
            <div style="background:#FBF8F5;border:1px solid #ECD9BB;border-radius:8px;padding:14px 16px;">
              <div style="font-size:10.5px;color:#8A5A3C;font-weight:700;margin-bottom:50px;">Diperiksa Oleh (Pengawas K3 Lapangan)</div>
              <div style="font-weight:800;color:#2E1810;font-size:12px;border-bottom:1px solid #D9B375;padding-bottom:4px;min-height:18px;display:inline-block;min-width:140px;">&nbsp;</div>
              <div style="font-size:10px;color:#5A4335;margin-top:4px;">Safety Officer / Pengawas K3 Tambang</div>
            </div>
            <div style="background:#FBF8F5;border:1px solid #ECD9BB;border-radius:8px;padding:14px 16px;">
              <div style="font-size:10.5px;color:#8A5A3C;font-weight:700;margin-bottom:50px;">Disetujui Oleh (Kepala Teknik Tambang)</div>
              <div style="font-weight:800;color:#2E1810;font-size:12px;border-bottom:1px solid #D9B375;padding-bottom:4px;min-height:18px;display:inline-block;min-width:140px;">&nbsp;</div>
              <div style="font-size:10px;color:#5A4335;margin-top:4px;">Kepala Teknik Tambang (KTT) / Site GM</div>
            </div>
          </div>
          <div style="margin-top:20px;text-align:center;font-size:9.5px;color:#8A5A3C;border-top:1px dashed #D9B375;padding-top:10px;">
            Dokumen ini dicetak otomatis melalui sistem MinerSafe Enterprise Monitoring System dan sah sebagai rekonsiliasi laporan audit keselamatan kerja resmi internal perusahaan dan inspeksi ketenagakerjaan/ESDM.
          </div>
        </div>` : ''}

      </div>
    `;
  };


  const exportFullSnapshotDirect = async (format) => {
    if (!selectedHistory) return;
    setIsExporting(true);
    try {
      const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
      const rows = selectedHistory.data?.sensorData || [];
      
      if (format === 'json') {
        downloadJson(`minersafe-snapshot-${safeStamp}.json`, selectedHistory);
      } else if (format === 'csv') {
        const cols = [
          { label: 'Timestamp', get: r => r?.timestamp ? fmtFullTs(r.timestamp) : '' },
          { label: 'Node ID', get: r => r?.node ?? r?.node_id ?? '' },
          { label: `LPG (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq2_raw ?? '0') : (r?.mq2_ppm ?? '0') },
          { label: `CH4 (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq4_raw ?? '0') : (r?.mq4_ppm ?? '0') },
          { label: `CO (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq7_raw ?? '0') : (r?.mq7_ppm ?? '0') },
          { label: `CO2 (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq135_raw ?? '0') : (r?.mq135_ppm ?? '0') },
          { label: `H2S (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq136_raw ?? '0') : (r?.mq136_ppm ?? '0') },
          { label: 'Getaran', get: r => (r?.vib === 1 || r?.vib === true) ? 'AKTIF' : 'Aman' },
          { label: 'SOS', get: r => (r?.sos === 1 || r?.sos === '1') ? 'BAHAYA' : 'Aman' },
          { label: 'RSSI Node', get: r => r?.rssi_node ?? r?.rssi ?? '' },
          { label: 'Penerima', get: r => r?.first_receiver_node ?? r?.first_receiver_node_id ?? '-' },
        ];
        downloadCsv(`minersafe-snapshot-${safeStamp}.csv`, buildCsv(cols, rows));
      } else if (format === 'pdf') {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          pushNotification('Gagal membuka pratinjau cetak. Pastikan blokir pop-up dimatikan.', 'error');
          return;
        }
        const reportHtml = buildMiningSafetyReportHtml({
          rows,
          filterInfo: { label: `Snapshot Riwayat (${fmtFullTs(selectedHistory.createdAt)})`, type: 'snapshot' },
          options: { includeCharts: true, includeSignatures: true },
          isRawMode,
          welcomeName,
          safeStamp,
          nodeSelection: selectedHistory.selection?.nodeId || 'Seluruh Node'
        });
        renderReportToWindow(printWindow, reportHtml, true);
      }
      pushNotification(`Ekspor ${format.toUpperCase()} berhasil disiapkan.`, 'success');
    } catch (e) {
      console.error(e);
      pushNotification(`Ekspor gagal: ${e.message}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const exportUsersSnapshot = (format) => {
    if (!selectedHistory) return;
    const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
    const uList = selectedHistory.data?.users || [];
    
    if (format === 'json') {
      downloadJson(`smartmine-users-${safeStamp}.json`, uList);
    } else {
      const cols = [
        { label: 'Node ID', get: u => u?.node ?? u?.node_id ?? '' },
        { label: 'Nama Pekerja', get: u => getUserDisplayName(u) },
        { label: 'Terakhir Terlihat', get: u => u?.last_data_time ? fmtFullTs(u.last_data_time) : '-' },
        { label: 'RSSI Node', get: u => u?.rssi_node ?? u?.rssi ?? '' },
      ];
      downloadCsv(`smartmine-users-${safeStamp}.csv`, buildCsv(cols, uList));
    }
    pushNotification(`Ekspor Pekerja (${format.toUpperCase()}) berhasil disiapkan.`, 'success');
  };

  const exportSensorSnapshot = (format) => {
    if (!selectedHistory) return;
    const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
    const fromMs = sensorFrom ? new Date(sensorFrom).getTime() : null;
    const toMs = sensorTo ? new Date(sensorTo).getTime() : null;
    const rows = dbSensorData !== null ? dbSensorData : (selectedHistory?.data?.sensorData || []).slice();
    const filtered = rows.filter(r => {
      const ts = r?.timestamp ? new Date(r.timestamp).getTime() : NaN;
      if (!Number.isFinite(ts)) return false;
      if (fromMs != null && Number.isFinite(fromMs) && ts < fromMs) return false;
      if (toMs != null && Number.isFinite(toMs) && ts > toMs) return false;
      return true;
    });
    filtered.sort((a, b) => {
      const ta = new Date(a.timestamp).getTime();
      const tb = new Date(b.timestamp).getTime();
      return sensorSortOrder === 'asc' ? ta - tb : tb - ta;
    });

    if (format === 'json') {
      downloadJson(`smartmine-sensor-${safeStamp}.json`, filtered);
    } else {
      const cols = [
        { label: 'Timestamp', get: r => r?.timestamp ? fmtFullTs(r.timestamp) : '' },
        { label: 'Node ID', get: r => r?.node ?? r?.node_id ?? '' },
        { label: `LPG (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq2_raw ?? '0') : (r?.mq2_ppm ?? '0') },
        { label: `CH4 (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq4_raw ?? '0') : (r?.mq4_ppm ?? '0') },
        { label: `CO (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq7_raw ?? '0') : (r?.mq7_ppm ?? '0') },
        { label: `CO2 (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq135_raw ?? '0') : (r?.mq135_ppm ?? '0') },
        { label: `H2S (${isRawMode ? 'Volt' : 'ppm'})`, get: r => isRawMode ? (r?.mq136_raw ?? '0') : (r?.mq136_ppm ?? '0') },
        { label: 'Getaran', get: r => (r?.vib === 1 || r?.vib === true) ? 'AKTIF' : 'Aman' },
        { label: 'SOS', get: r => (r?.sos === 1 || r?.sos === '1') ? 'BAHAYA' : 'Aman' },
        { label: 'RSSI Node', get: r => r?.rssi_node ?? r?.rssi ?? '' },
        { label: 'RSSI Gateway', get: r => r?.rssi_gateway ?? '-' },
        { label: 'Penerima', get: r => r?.first_receiver_node ?? r?.first_receiver_node_id ?? '-' },
        { label: 'Lokasi', get: r => r?.location ?? '-' },
      ];
      downloadCsv(`smartmine-sensor-${safeStamp}.csv`, buildCsv(cols, filtered));
    }
    pushNotification(`Ekspor Sensor (${format.toUpperCase()}) berhasil disiapkan.`, 'success');
  };

  const exportNotificationsSnapshot = (format) => {
    if (!selectedHistory) return;
    const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
    const notifs = selectedHistory.data?.notifications || [];
    
    if (format === 'json') {
      downloadJson(`smartmine-notifications-${safeStamp}.json`, notifs);
    } else {
      const cols = [
        { label: 'Waktu', get: n => n?.time ?? '' },
        { label: 'Pesan Notifikasi', get: n => n?.message ?? '' },
        { label: 'Tipe', get: n => n?.type ?? 'info' },
      ];
      downloadCsv(`smartmine-notifications-${safeStamp}.csv`, buildCsv(cols, notifs));
    }
    pushNotification(`Ekspor Notifikasi (${format.toUpperCase()}) berhasil disiapkan.`, 'success');
  };

  const exportAlertsSnapshot = (format) => {
    if (!selectedHistory) return;
    const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
    const alerts = selectedHistory.data?.alerts || [];
    
    if (format === 'json') {
      downloadJson(`smartmine-alerts-${safeStamp}.json`, alerts);
    } else {
      const cols = [
        { label: 'Waktu', get: a => a?.time ?? '' },
        { label: 'Pesan Alert', get: a => a?.message ?? '' },
        { label: 'Tingkat Bahaya', get: a => a?.severity ?? 'info' },
      ];
      downloadCsv(`smartmine-alerts-${safeStamp}.csv`, buildCsv(cols, alerts));
    }
    pushNotification(`Ekspor Alert (${format.toUpperCase()}) berhasil disiapkan.`, 'success');
  };

  const exportMapSnapshot = (format) => {
    if (!selectedHistory) return;
    const safeStamp = String(selectedHistory.createdAt || '').replace(/[:.]/g, '-');
    const mapData = selectedHistory.data?.mapData || [];
    
    if (format === 'json') {
      downloadJson(`smartmine-map-${safeStamp}.json`, {
        mapImage: selectedHistory.data?.mapImage || null,
        mapBounds: selectedHistory.data?.mapBounds || null,
        stations: mapData
      });
    } else {
      const cols = [
        { label: 'Station Name', get: m => m?.name ?? '' },
        { label: 'Latitude', get: m => m?.lat ?? m?.y ?? '' },
        { label: 'Longitude', get: m => m?.lng ?? m?.x ?? '' },
        { label: 'Status', get: m => m?.status ?? '' },
      ];
      downloadCsv(`smartmine-map-${safeStamp}.csv`, buildCsv(cols, mapData));
    }
    pushNotification(`Ekspor Peta (${format.toUpperCase()}) berhasil disiapkan.`, 'success');
  };

    const performExport = async (targetMode = null) => {
    const mode = targetMode || exportFormat || 'pdf';
    const dataToExport = selectedHistory || {
      createdAt: new Date().toISOString(),
      selection: { rangeId: gasChartRangeId, nodeId: gasChartNodeId, sensorKey: gasChartSensorKey },
      data: { users, safetyData, sensorData, notifications, alerts, mapData, mapImage, mapBounds }
    };

    setIsExporting(true);
    try {
      const safeStamp = String(dataToExport.createdAt || '').replace(/[:.]/g, '-');
      const filterInfo = getExportFilterInfo(exportPeriodType, exportRange.from, exportRange.to);
      const rawRows = dataToExport?.data?.sensorData || dbSensorData || sensorData || [];

      // Filter rows based on time range and node
      const rows = rawRows.filter(r => {
        const ts = new Date(r.timestamp).getTime();
        if (Number.isFinite(ts)) {
          if (ts < filterInfo.fromMs || ts > filterInfo.toMs) return false;
        }
        if (exportNodeFilter !== 'all') {
          const n = String(r.node ?? r.node_id ?? '');
          if (n !== String(exportNodeFilter)) return false;
        }
        return true;
      });

      const effectiveRawMode = exportUnitMode === 'volt' || isRawMode;

      if (mode === 'csv') {
        const cols = [
          { label: 'Timestamp (WIB)', get: r => r?.timestamp ? fmtFullTs(r.timestamp) : '' },
          { label: 'Node ID', get: r => r?.node ?? r?.node_id ?? '' },
          { label: `CH4 (${effectiveRawMode ? 'Volt' : 'ppm'})`, get: r => effectiveRawMode ? (r?.mq4_raw ?? '0') : (r?.mq4_ppm ?? '0') },
          { label: `CO (${effectiveRawMode ? 'Volt' : 'ppm'})`, get: r => effectiveRawMode ? (r?.mq7_raw ?? '0') : (r?.mq7_ppm ?? '0') },
          { label: `H2S (${effectiveRawMode ? 'Volt' : 'ppm'})`, get: r => effectiveRawMode ? (r?.mq136_raw ?? '0') : (r?.mq136_ppm ?? '0') },
          { label: `CO2 (${effectiveRawMode ? 'Volt' : 'ppm'})`, get: r => effectiveRawMode ? (r?.mq135_raw ?? '0') : (r?.mq135_ppm ?? '0') },
          { label: `LPG (${effectiveRawMode ? 'Volt' : 'ppm'})`, get: r => effectiveRawMode ? (r?.mq2_raw ?? '0') : (r?.mq2_ppm ?? '0') },
          { label: 'Getaran / Seismik', get: r => (r?.vib === 1 || r?.vib === true) ? 'AKTIF' : 'Aman' },
          { label: 'Status SOS', get: r => (r?.sos === 1 || r?.sos === '1') ? 'BAHAYA' : 'Aman' },
          { label: 'RSSI Node', get: r => r?.rssi_node ?? r?.rssi ?? '' },
          { label: 'Penerima', get: r => r?.first_receiver_node ?? r?.first_receiver_node_id ?? '-' },
          { label: 'Evaluasi K3', get: r => {
            const coPpm = Number(r?.mq7_ppm || 0);
            const h2sPpm = Number(r?.mq136_ppm || 0);
            const ch4Ppm = Number(r?.mq4_ppm || 0);
            if (r?.sos === 1 || r?.sos === '1' || coPpm >= 50 || h2sPpm >= 10 || ch4Ppm >= 15000) return 'BAHAYA';
            if (r?.vib === 1 || coPpm >= 25 || h2sPpm >= 5 || ch4Ppm >= 5000) return 'WASPADA';
            return 'AMAN';
          }}
        ];
        downloadCsv(`Laporan_K3_MinerSafe_${safeStamp}.csv`, buildCsv(cols, rows));
        pushNotification(`Ekspor CSV (${rows.length} data) berhasil diunduh.`, 'success');
        setShowExportModal(false);

      } else if (mode === 'json') {
        const filteredData = {
          ...dataToExport,
          filterInfo,
          data: {
            ...dataToExport.data,
            sensorData: rows
          }
        };
        downloadJson(`minersafe-export-${safeStamp}.json`, filteredData);
        pushNotification('Ekspor JSON berhasil diunduh.', 'success');
        setShowExportModal(false);

      } else if (mode === 'print' || mode === 'pdf') {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          pushNotification('Gagal membuka pratinjau cetak. Pastikan blokir pop-up browser dinonaktifkan.', 'error');
          return;
        }

        const reportHtml = buildMiningSafetyReportHtml({
          rows,
          filterInfo,
          options: {
            includeCharts: exportIncludeCharts,
            includeSignatures: exportIncludeSignatures
          },
          isRawMode: effectiveRawMode,
          welcomeName,
          safeStamp,
          nodeSelection: exportNodeFilter === 'all' ? 'Seluruh Node Helm' : `Helmet ${exportNodeFilter}`
        });

        renderReportToWindow(printWindow, reportHtml, mode === 'pdf');
        pushNotification(`Laporan K3 siap dicetak (${rows.length} sampel telemetri).`, 'success');
        setShowExportModal(false);
      }
    } catch (e) {
      console.error('performExport error:', e);
      pushNotification(`Ekspor gagal: ${e.message}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const renderExportModal = () => {
    if (!showExportModal) return null;

    const dataToExport = selectedHistory || {
      createdAt: new Date().toISOString(),
      selection: { rangeId: gasChartRangeId, nodeId: gasChartNodeId, sensorKey: gasChartSensorKey },
      data: { users, safetyData, sensorData, notifications, alerts, mapData, mapImage, mapBounds }
    };

    const filterInfo = getExportFilterInfo(exportPeriodType, exportRange.from, exportRange.to);
    const rawRows = dataToExport?.data?.sensorData || dbSensorData || sensorData || [];

    const rows = rawRows.filter(r => {
      const ts = new Date(r.timestamp).getTime();
      if (Number.isFinite(ts)) {
        if (ts < filterInfo.fromMs || ts > filterInfo.toMs) return false;
      }
      if (exportNodeFilter !== 'all') {
        const n = String(r.node ?? r.node_id ?? '');
        if (n !== String(exportNodeFilter)) return false;
      }
      return true;
    });

    const total = rows.length;
    let normalCount = 0;
    let warnCount = 0;
    let dangerCount = 0;
    let sosCount = 0;
    let maxCo = 0;
    let maxCh4 = 0;

    rows.forEach(r => {
      const co = Number(r.mq7_ppm || 0);
      const ch4 = Number(r.mq4_ppm || 0);
      const h2s = Number(r.mq136_ppm || 0);
      const lpg = Number(r.mq2_ppm || 0);
      const co2 = Number(r.mq135_ppm || 0);
      const isSos = r.sos === 1 || r.sos === '1';
      const isVib = r.vib === 1 || r.vib === true;

      if (co > maxCo) maxCo = co;
      if (ch4 > maxCh4) maxCh4 = ch4;
      if (isSos) sosCount++;

      const isDanger = isSos || co >= 50 || h2s >= 10 || ch4 >= 15000 || lpg >= 2500 || co2 >= 5000;
      const isWarn = !isDanger && (isVib || co >= 25 || h2s >= 5 || ch4 >= 5000 || lpg >= 1000 || co2 >= 1000);

      if (isDanger) dangerCount++;
      else if (isWarn) warnCount++;
      else normalCount++;
    });

    const complianceRate = total > 0 ? ((normalCount / total) * 100).toFixed(1) : '100';

    // Unique node list from users and rows
    const availableNodes = Array.from(new Set([
      ...(users || []).map(u => u.node != null ? u.node : u.node_id),
      ...rows.map(r => r.node != null ? r.node : r.node_id)
    ].filter(n => n != null))).sort((a, b) => Number(a) - Number(b));

    const todayStr = new Date().toISOString().slice(0, 10);
    const firstDayMonthStr = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

    return createPortal(
      <div className="history-overlay" onClick={() => setShowExportModal(false)}>
        <div className="confirm-modal export-center" onClick={e => e.stopPropagation()}>
          <Card className="confirm-card">
            <div className="tab-header">
              <h3>
                <Icon name="download" size={18} />
                <span>Ekspor Laporan K3 & Telemetri Pertambangan</span>
              </h3>
              <button className="close-btn" onClick={() => setShowExportModal(false)} aria-label="Tutup"><Icon name="x" size={14} /></button>
            </div>
            
            <div className="export-body">
              {/* Periode Cepat */}
              <div>
                <label className="exp-label">Pilih Periode Laporan K3 & Evaluasi Ambang Batas</label>
                <div className="exp-period-grid">
                  <button 
                    type="button" 
                    className={`exp-period-btn ${exportPeriodType === 'all' ? 'active' : ''}`}
                    onClick={() => setExportPeriodType('all')}
                  >
                    Semua Data
                  </button>
                  <button 
                    type="button" 
                    className={`exp-period-btn ${exportPeriodType === 'today' ? 'active' : ''}`}
                    onClick={() => setExportPeriodType('today')}
                  >
                    Hari Ini / Shift
                  </button>
                  <button 
                    type="button" 
                    className={`exp-period-btn ${exportPeriodType === '24h' ? 'active' : ''}`}
                    onClick={() => setExportPeriodType('24h')}
                  >
                    24 Jam Terakhir
                  </button>
                  <button 
                    type="button" 
                    className={`exp-period-btn ${exportPeriodType === 'this_month' ? 'active' : ''}`}
                    onClick={() => setExportPeriodType('this_month')}
                  >
                    Bulan Ini
                  </button>
                  <button 
                    type="button" 
                    className={`exp-period-btn ${exportPeriodType === 'custom' ? 'active' : ''}`}
                    onClick={() => {
                      setExportPeriodType('custom');
                      if (!exportRange.from) {
                        setExportRange({
                          from: `${firstDayMonthStr}T00:00`,
                          to: `${todayStr}T23:59`
                        });
                      }
                    }}
                  >
                    Kustom Tanggal
                  </button>
                </div>
              </div>

              {/* Input Kustom Tanggal */}
              {exportPeriodType === 'custom' && (
                <div className="exp-custom-box">
                  <div className="exp-custom-grid">
                    <div className="exp-custom-field">
                      <label>Dari Tanggal & Waktu</label>
                      <input 
                        type="datetime-local" 
                        value={exportRange.from} 
                        onChange={e => setExportRange(prev => ({ ...prev, from: e.target.value }))} 
                      />
                    </div>
                    <div className="exp-custom-field">
                      <label>Sampai Tanggal & Waktu</label>
                      <input 
                        type="datetime-local" 
                        value={exportRange.to} 
                        onChange={e => setExportRange(prev => ({ ...prev, to: e.target.value }))} 
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Filter Node / Stasiun */}
              <div className="exp-filter-row">
                <div>
                  <label className="exp-label">Filter Helm / Node Pekerja</label>
                  <select 
                    className="exp-node-select"
                    value={exportNodeFilter}
                    onChange={e => setExportNodeFilter(e.target.value)}
                  >
                    <option value="all">Seluruh Helm / Node Tambang (Konsolidasi)</option>
                    {availableNodes.map(n => (
                      <option key={n} value={String(n)}>Helmet {n}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live Scope Summary Card (MoodSense style) */}
              <div className="exp-summary-box">
                <div className="exp-summary-header">
                  <span className="exp-summary-title">
                    <Icon name="activity" size={14} />
                    <span>Pratinjau Cakupan Data Terpilih</span>
                  </span>
                  <span className="exp-summary-badge">{filterInfo.label}</span>
                </div>
                <div className="exp-summary-grid">
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Sampel Telemetri</div>
                    <div className="exp-summary-val">{total} Data</div>
                  </div>
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Kepatuhan K3 (Aman)</div>
                    <div className="exp-summary-val" style={{ color: 'var(--safety)' }}>
                      {normalCount} ({complianceRate}%)
                    </div>
                  </div>
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Peringatan Waspada</div>
                    <div className="exp-summary-val" style={{ color: 'var(--amber)' }}>
                      {warnCount} Kejadian
                    </div>
                  </div>
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Ambang Bahaya K3</div>
                    <div className="exp-summary-val" style={{ color: dangerCount > 0 ? 'var(--danger)' : 'var(--ink)' }}>
                      {dangerCount} Kejadian
                    </div>
                  </div>
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Sinyal SOS Darurat</div>
                    <div className="exp-summary-val" style={{ color: sosCount > 0 ? 'var(--danger)' : 'var(--safety)' }}>
                      {sosCount} SOS
                    </div>
                  </div>
                  <div className="exp-summary-item">
                    <div className="exp-summary-lbl">Puncak CO / CH₄</div>
                    <div className="exp-summary-val">
                      {maxCo.toFixed(0)} / {maxCh4.toFixed(0)} ppm
                    </div>
                  </div>
                </div>
              </div>

              {/* Opsi Tambahan & Satuan */}
              <div className="exp-opt-section">
                <label className="exp-opt-row">
                  <input 
                    type="checkbox" 
                    checked={exportIncludeCharts} 
                    onChange={e => setExportIncludeCharts(e.target.checked)} 
                  />
                  <span>Sertakan <strong>Grafik Analisis Tren Multi-Gas</strong> (CH₄, CO, H₂S, CO₂, LPG)</span>
                </label>
                <label className="exp-opt-row">
                  <input 
                    type="checkbox" 
                    checked={exportIncludeSignatures} 
                    onChange={e => setExportIncludeSignatures(e.target.checked)} 
                  />
                  <span>Sertakan <strong>Lembar Otorisasi & Tanda Tangan Resmi K3</strong> (3 Kolom: Dispatcher, Pengawas K3, KTT)</span>
                </label>
                <div className="exp-unit-row">
                  <span style={{ fontSize: '11px', color: 'var(--ink-dim)' }}>Satuan Pengukuran Sensor:</span>
                  <div className="gas-type-switcher" style={{ margin: 0 }}>
                    <button 
                      type="button" 
                      className={`switcher-btn ${exportUnitMode === 'ppm' ? 'active' : ''}`}
                      onClick={() => setExportUnitMode('ppm')}
                      style={{ padding: '3px 12px', fontSize: '10px' }}
                    >
                      PPM (Standar K3)
                    </button>
                    <button 
                      type="button" 
                      className={`switcher-btn ${exportUnitMode === 'volt' ? 'active' : ''}`}
                      onClick={() => setExportUnitMode('volt')}
                      style={{ padding: '3px 12px', fontSize: '10px' }}
                    >
                      Volt (Raw ADC)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Modal Terpadu */}
            <div className="exp-modal-footer">
              <div className="exp-modal-sub-actions">
                <button type="button" className="exp-btn-cancel" onClick={() => setShowExportModal(false)}>
                  Batal
                </button>
                <button 
                  type="button" 
                  className="exp-btn-csv" 
                  onClick={() => performExport('csv')}
                  title="Unduh seluruh data terfilter ke format spreadsheet CSV / Excel"
                >
                  <Icon name="download" size={13} />
                  <span>Unduh CSV (Excel)</span>
                </button>
              </div>
              <div className="exp-modal-main-actions">
                <button 
                  type="button" 
                  className="exp-btn-preview" 
                  onClick={() => performExport('print')}
                  title="Buka pratinjau dokumen laporan A4 siap cetak"
                >
                  <Icon name="activity" size={13} />
                  <span>Pratinjau / Cetak</span>
                </button>
                <button 
                  type="button" 
                  className="exp-btn-download" 
                  onClick={() => performExport('pdf')}
                  title="Unduh / Cetak Dokumen Laporan K3 Resmi ke PDF"
                >
                  <Icon name="download" size={13} />
                  <span>Unduh File PDF</span>
                </button>
              </div>
            </div>
          </Card>
        </div>
      </div>,
      document.body
    );
  };

  const openHistory = async () => {
    setHistoryClearArmed(false);
    setActiveTab('history');
    setHistoryActiveSub('summary');
    setHistoryError('');
    setHistoryLoading(true);

    const createdAt = new Date().toISOString();
    const id = `${createdAt}-${Math.random().toString(16).slice(2)}`;
    const sensorLimit = getSensorLimitForRange(gasChartRangeId);
    const nodeParam = gasChartNodeId != null && gasChartNodeId !== 'all' && gasChartNodeId !== 'avg'
      ? `&node_id=${encodeURIComponent(String(gasChartNodeId))}`
      : '';

    try {
      const [usersRes, safetyRes, sensorRes] = await Promise.all([
        api.get('/api/users'),
        api.get('/api/safety-data'),
        api.get(`/api/sensor-data?range=${encodeURIComponent(String(gasChartRangeId))}&limit=${sensorLimit}${nodeParam}`),
      ]);

      const snapshot = {
        id,
        createdAt,
        selection: {
          rangeId: gasChartRangeId,
          nodeId: gasChartNodeId,
          sensorKey: gasChartSensorKey,
        },
        data: {
          users: usersRes.data,
          safetyData: safetyRes.data,
          sensorData: sensorRes.data,
          notifications,
          alerts,
          mapData,
          mapImage,
          mapBounds,
        },
      };

      const next = [snapshot, ...(historySnapshots || [])].slice(0, 12);
      saveHistorySnapshots(next);
      setHistorySelectedId(id);
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || 'Gagal memuat riwayat';
      setHistoryError(String(msg));
    } finally {
      setHistoryLoading(false);
    }
  };

  const selectedHistory = useMemo(() => {
    const id = historySelectedId || (historySnapshots && historySnapshots[0]?.id);
    if (!id) return null;
    return (historySnapshots || []).find(s => String(s.id) === String(id)) || null;
  }, [historySnapshots, historySelectedId]);

  const historyActiveId = historySelectedId || (historySnapshots && historySnapshots[0]?.id) || '';

  const sortedHistorySnapshots = useMemo(() => {
    const q = String(historySearch || '').trim().toLowerCase();
    const list = Array.isArray(historySnapshots) ? historySnapshots.slice() : [];
    const filtered = q
      ? list.filter(s => {
          const ts = fmtFullTs(s?.createdAt).toLowerCase();
          const r = String(s?.selection?.rangeId || '').toLowerCase();
          const n = String(s?.selection?.nodeId || '').toLowerCase();
          return ts.includes(q) || r.includes(q) || n.includes(q);
        })
      : list;
    filtered.sort((a, b) => {
      const ta = new Date(a?.createdAt || 0).getTime();
      const tb = new Date(b?.createdAt || 0).getTime();
      const da = Number.isFinite(ta) ? ta : 0;
      const db = Number.isFinite(tb) ? tb : 0;
      return historySortOrder === 'asc' ? da - db : db - da;
    });
    return filtered;
  }, [historySnapshots, historySortOrder, historySearch]);

  const filteredRecapRecords = useMemo(() => {
    return (historyRecapRecords || []).filter(r => {
      if (recapFilterTrial && String(r.title) !== String(recapFilterTrial)) {
        return false;
      }
      if (recapSearchQuery.trim()) {
        const q = recapSearchQuery.toLowerCase();
        const titleMatch = String(r.title || '').toLowerCase().includes(q);
        const distanceMatch = String(r.distance || '').toLowerCase().includes(q);
        const descMatch = String(r.description || '').toLowerCase().includes(q);
        const nodeMatch = String(r.node || '').toLowerCase().includes(q);
        const relayMatch = String(r.first_receiver_node || '').toLowerCase().includes(q);
        return titleMatch || distanceMatch || descMatch || nodeMatch || relayMatch;
      }
      return true;
    });
  }, [historyRecapRecords, recapSearchQuery, recapFilterTrial]);


  const gasUserOptions = useMemo(() => {
    const nodeUsers = (users || [])
      .filter(u => u?.node != null || u?.node_id != null)
      .map(u => {
        const nodeId = u?.node != null ? u.node : u?.node_id;
        return { nodeId: String(nodeId), displayName: getUserDisplayName(u) };
      });

    const counts = new Map();
    for (const nu of nodeUsers) {
      counts.set(nu.displayName, (counts.get(nu.displayName) || 0) + 1);
    }

    const list = nodeUsers
      .map(nu => ({
        value: nu.nodeId,
        label: (counts.get(nu.displayName) || 0) > 1 ? `${nu.displayName} • ${nu.nodeId}` : nu.displayName,
      }))
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return a.label.localeCompare(b.label);
      });

    return [
      { value: 'all', label: 'All Helmets' },
      { value: 'avg', label: 'AVG All Helm' },
      ...list,
    ];
  }, [users]);

  const gasRowsForChart = useMemo(() => {
    if (gasChartNodeId === 'all') return sensorData;
    if (gasChartNodeId === 'avg') return sensorData;

    return (sensorData || []).filter(r => String(r?.node != null ? r.node : r?.node_id) === String(gasChartNodeId));
  }, [sensorData, gasChartNodeId]);

  const getSensorLimitForRange = (rangeId) => {
    switch (rangeId) {
      case 'rt':
        return 1200;
      case '15m':
        return 4000;
      case '30m':
        return 6000;
      case '1h':
        return 9000;
      case '24h':
        return 30000;
      case '5d':
        return 60000;
      case '10d':
        return 80000;
      case '15d':
        return 90000;
      case '30d':
        return 100000;
      default:
        return 1200;
    }
  };

  const mergeSensorRows = (prevRows, nextRows, maxKeep) => {
    const map = new Map();
    for (const r of prevRows || []) {
      const k = r?.id ?? `${r?.node ?? r?.node_id ?? 'n'}-${r?.timestamp ?? ''}`;
      map.set(k, r);
    }
    for (const r of nextRows || []) {
      const k = r?.id ?? `${r?.node ?? r?.node_id ?? 'n'}-${r?.timestamp ?? ''}`;
      map.set(k, r);
    }
    const merged = Array.from(map.values()).sort((a, b) => {
      const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
      return ta - tb;
    });
    const keep = Number.isFinite(Number(maxKeep)) ? Math.max(1, Math.floor(maxKeep)) : 5000;
    return merged.slice(-keep);
  };

  const fetchData = async ({ silent = false } = {}) => {
    try {
      if (!silent) setIsLoading(true);
      
      const usersResponse = await api.get('/api/users');
      setUsers(usersResponse.data);

      const safetyResponse = await api.get('/api/safety-data');
      setSafetyData(safetyResponse.data);

      const sensorLimit = getSensorLimitForRange(gasChartRangeId);
      const nodeParam = gasChartNodeId != null && gasChartNodeId !== 'all' && gasChartNodeId !== 'avg'
        ? `&node_id=${encodeURIComponent(String(gasChartNodeId))}`
        : '';
      const sensorResponse = await api.get(`/api/sensor-data?range=${encodeURIComponent(String(gasChartRangeId))}&limit=${sensorLimit}${nodeParam}`);
      setSensorData(prev => mergeSensorRows(prev, sensorResponse.data, sensorLimit));

      // Fetch map data
      const mapResponse = await api.get('/api/map-data');
      setMapData(mapResponse.data.mapData || []);
      setMapImage(mapResponse.data.mapImage);
      setMapBounds(mapResponse.data.mapBounds);

      // Pastikan kategori rekap LoRa juga ikut ter-refresh
      fetchRecapCategories();

      if (!silent) {
        pushNotification('Data dasbor berhasil diperbarui!', 'aman');
      }

    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      if (!silent) {
        pushNotification('Gagal memperbarui data dasbor.', 'bahaya');
      }
    } finally {
      if (!silent) {
        if (typeof setIsLoading === 'function') setIsLoading(false);
      }
    }
  };

  // --- RECAP TELEMETRI LORA HANDLERS ---
  const fetchRecapCategories = async () => {
    try {
      const res = await api.get('/api/recap/categories');
      setRecapCategories(res.data || []);
      if (res.data && res.data.length > 0 && !recapSelectedCatId) {
        setRecapSelectedCatId(String(res.data[0].id));
      }
    } catch (e) {
      console.error('Error fetching recap categories:', e);
    }
  };

  const handleOpenRecap = (row) => {
    setRecapSelectedRow(row);
    setRecapTitle('');
    setRecapDistance('');
    setRecapDescription('');
    setRecapError('');
    setRecapShowAddCat(false);
    fetchRecapCategories();
    setRecapModalOpen(true);
  };

  const handleAddRecapCategory = async () => {
    if (!recapNewCatName.trim()) return;
    try {
      setRecapError('');
      const res = await api.post('/api/recap/categories', { name: recapNewCatName });
      pushNotification('Kategori baru berhasil ditambahkan!', 'aman');
      setRecapNewCatName('');
      setRecapShowAddCat(false);
      
      const updatedCats = await api.get('/api/recap/categories');
      setRecapCategories(updatedCats.data || []);
      setRecapSelectedCatId(String(res.data.id));
    } catch (e) {
      const msg = e?.response?.data?.error || 'Gagal menambahkan kategori';
      setRecapError(String(msg));
    }
  };

  const handleSaveRecap = async (e) => {
    if (e) e.preventDefault();
    const catExists = recapCategories.some(cat => String(cat.id) === String(recapSelectedCatId));
    if (!recapSelectedCatId || !catExists) {
      setRecapError('Pilih atau tambahkan kategori yang valid terlebih dahulu.');
      return;
    }
    if (!recapTitle.trim()) {
      setRecapError('Judul percobaan wajib diisi.');
      return;
    }
    if (!recapDistance.trim()) {
      setRecapError('Jarak wajib diisi.');
      return;
    }

    try {
      setRecapSaving(true);
      setRecapError('');
      
      const u = recapSelectedRow?.rawUser || {};
      
      const payload = {
        category_id: Number(recapSelectedCatId),
        node: Number(u.node ?? u.node_id ?? u.id),
        title: recapTitle,
        distance: recapDistance,
        description: recapDescription,
        mq2_ppm: u.mq2_ppm,
        mq4_ppm: u.mq4_ppm,
        mq7_ppm: u.mq7_ppm,
        mq135_ppm: u.mq135_ppm,
        mq136_ppm: u.mq136_ppm,
        sos: u.sos ? 1 : 0,
        vib: u.vib ? 1 : 0,
        rssi_node: recapSelectedRow?.rssi,
        rssi_gateway: recapSelectedRow?.rssi_gateway,
        first_receiver_node: u.first_receiver_node,
        packet_count: recapSelectedRow?.totalData ?? 0
      };

      await api.post('/api/recap/records', payload);
      pushNotification('Rekap telemetri LoRa berhasil disimpan!', 'aman');
      setRecapSelectedRow(null);
    } catch (err) {
      const msg = err?.response?.data?.error || 'Gagal menyimpan rekap';
      setRecapError(String(msg));
    } finally {
      setRecapSaving(false);
    }
  };

  const handleResetPackets = async (nodeId) => {
    showConfirm(
      'Reset Paket Helm',
      `Apakah Anda yakin ingin me-reset (menghapus) paket data untuk Helm #${nodeId}? Semua data sensor helm ini akan dihapus dari dashboard utama untuk memulai counter dari 0.`,
      'Reset Paket',
      'warning',
      async () => {
        try {
          await api.post(`/api/reset-packets/${nodeId}`);
          pushNotification(`Counter paket untuk Helm #${nodeId} berhasil di-reset ke 0!`, 'aman');
          fetchData();
        } catch (err) {
          pushNotification('Gagal me-reset counter paket.', 'bahaya');
        }
      }
    );
  };

  // --- HISTORY VIEW LORA RECAP HANDLERS ---
  const fetchHistoryRecapCats = async () => {
    try {
      setHistoryRecapLoading(true);
      setHistoryRecapError('');
      const res = await api.get('/api/recap/categories');
      setHistoryRecapCats(res.data || []);
      if (res.data && res.data.length > 0) {
        if (!historySelectedCatId) {
          setHistorySelectedCatId(String(res.data[0].id));
          fetchHistoryRecapRecords(res.data[0].id);
        } else {
          fetchHistoryRecapRecords(historySelectedCatId);
        }
      } else {
        setHistoryRecapRecords([]);
      }
    } catch (err) {
      setHistoryRecapError('Gagal mengambil daftar kategori rekap.');
    } finally {
      setHistoryRecapLoading(false);
    }
  };

  const fetchHistoryRecapRecords = async (catId) => {
    if (!catId) return;
    try {
      setHistoryRecapLoading(true);
      setHistoryRecapError('');
      const res = await api.get(`/api/recap/records?category_id=${catId}`);
      setHistoryRecapRecords(res.data || []);
    } catch (err) {
      setHistoryRecapError('Gagal mengambil rekor telemetri rekap.');
    } finally {
      setHistoryRecapLoading(false);
    }
  };

  const handleRefreshHistoryRecap = async () => {
    try {
      setHistoryRecapLoading(true);
      await fetchHistoryRecapCats();
      if (historySelectedCatId) {
        await fetchHistoryRecapRecords(historySelectedCatId);
      }
      pushNotification('Data Rekap Uji LoRa berhasil diperbarui!', 'aman');
    } catch (err) {
      setHistoryRecapError('Gagal memperbarui data.');
    } finally {
      setHistoryRecapLoading(false);
    }
  };

  const handleAddHistoryCategory = async () => {
    if (!historyNewCatName.trim()) return;
    try {
      setHistoryRecapError('');
      const res = await api.post('/api/recap/categories', { name: historyNewCatName });
      pushNotification('Kategori baru berhasil ditambahkan!', 'aman');
      setHistoryNewCatName('');
      setHistoryShowAddCat(false);
      
      const updatedCats = await api.get('/api/recap/categories');
      setHistoryRecapCats(updatedCats.data || []);
      setHistorySelectedCatId(String(res.data.id));
      fetchHistoryRecapRecords(res.data.id);
    } catch (e) {
      const msg = e?.response?.data?.error || 'Gagal menambahkan kategori';
      setHistoryRecapError(String(msg));
    }
  };

  const handleDeleteHistoryCategory = async (catId) => {
    showConfirm(
      'Hapus Kategori Rekap',
      'Apakah Anda yakin ingin menghapus kategori ini beserta seluruh data rekap di dalamnya? Semua data pengujian LoRa di bawah kategori ini akan terhapus secara permanen.',
      'Hapus Kategori',
      'danger',
      async () => {
        try {
          setHistoryRecapLoading(true);
          await api.delete(`/api/recap/categories/${catId}`);
          pushNotification('Kategori berhasil dihapus.', 'info');
          setHistorySelectedCatId('');
          
          const updatedCats = await api.get('/api/recap/categories');
          setHistoryRecapCats(updatedCats.data || []);
          if (updatedCats.data && updatedCats.data.length > 0) {
            setHistorySelectedCatId(String(updatedCats.data[0].id));
            fetchHistoryRecapRecords(updatedCats.data[0].id);
          } else {
            setHistoryRecapRecords([]);
          }
        } catch (err) {
          pushNotification('Gagal menghapus kategori.', 'bahaya');
        } finally {
          setHistoryRecapLoading(false);
        }
      }
    );
  };

  const handleDeleteHistoryRecord = async (recordId) => {
    showConfirm(
      'Hapus Data Rekap',
      'Apakah Anda yakin ingin menghapus data rekap ini dari riwayat?',
      'Hapus Data',
      'danger',
      async () => {
        try {
          await api.delete(`/api/recap/records/${recordId}`);
          pushNotification('Data rekap berhasil dihapus.', 'info');
          if (historySelectedCatId) {
            fetchHistoryRecapRecords(historySelectedCatId);
          }
        } catch (err) {
          pushNotification('Gagal menghapus data rekap.', 'bahaya');
        }
      }
    );
  };

  const handleExportRecapCSV = (catName) => {
    if (!historyRecapRecords || historyRecapRecords.length === 0) return;
    
    const headers = [
      "Judul Percobaan",
      "Jarak",
      "Deskripsi",
      "Waktu Simpan",
      "Node ID",
      "Jumlah Paket",
      "Relay / First Receiver",
      "RSSI Node (dBm)",
      "RSSI Gateway (dBm)",
      "MQ2 (LPG - PPM)",
      "MQ4 (CH4 - PPM)",
      "MQ7 (CO - PPM)",
      "MQ135 (CO2 - PPM)",
      "MQ136 (H2S - PPM)",
      "SOS Alert",
      "Vibration Alert"
    ];
    
    const rows = historyRecapRecords.map(r => [
      `"${String(r.title).replace(/"/g, '""')}"`,
      `"${String(r.distance).replace(/"/g, '""')}"`,
      `"${String(r.description || '').replace(/"/g, '""')}"`,
      new Date(r.timestamp).toLocaleString(),
      r.node,
      r.packet_count ?? 0,
      r.first_receiver_node || "-",
      r.rssi_node ?? "-",
      r.rssi_gateway ?? "-",
      r.mq2_ppm ?? "-",
      r.mq4_ppm ?? "-",
      r.mq7_ppm ?? "-",
      r.mq135_ppm ?? "-",
      r.mq136_ppm ?? "-",
      r.sos === 1 ? "BAHAYA" : "AMAN",
      r.vib === 1 ? "GETARAN" : "NORMAL"
    ]);
    
    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Rekap_Uji_LoRa_${String(catName).replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Calculate real-time stats
  const stats = React.useMemo(() => {
    const now = new Date();
    const activeUsers = users.filter(user => {
      const lastDataTime = user.last_data_time ? new Date(user.last_data_time) : null;
      // Increased timeout to 3 minutes (180000ms) to account for intermittent gateway data
      return lastDataTime && (now - lastDataTime) <= 180000;
    });

    const activeCount = activeUsers.length;
    const totalUsers = users.length;

    let newestDataAt = null;
    let newestNodeId = null;
    for (const u of users || []) {
      const t = u?.last_data_time ? new Date(u.last_data_time).getTime() : null;
      if (t == null || !Number.isFinite(t)) continue;
      if (newestDataAt == null || t > newestDataAt) {
        newestDataAt = t;
        newestNodeId = u?.node ?? u?.node_id ?? null;
      }
    }

    const offlineCount = Math.max(0, totalUsers - activeCount);
    
    // Calculate averages for active users
    const totals = activeUsers.reduce((acc, user) => ({
      co: acc.co + (user.mq7_ppm || 0),
      ch4: acc.ch4 + (user.mq4_ppm || 0),
      smoke: acc.smoke + (user.mq2_ppm || 0),
      airQuality: acc.airQuality + (user.mq135_ppm || 0),
      h2s: acc.h2s + (user.mq136_ppm || 0),
      co_raw: acc.co_raw + (user.mq7_raw || 0),
      ch4_raw: acc.ch4_raw + (user.mq4_raw || 0),
      smoke_raw: acc.smoke_raw + (user.mq2_raw || 0),
      airQuality_raw: acc.airQuality_raw + (user.mq135_raw || 0),
      h2s_raw: acc.h2s_raw + (user.mq136_raw || 0),
      vibration: acc.vibration + (user.vib || 0)
    }), { co: 0, ch4: 0, smoke: 0, airQuality: 0, h2s: 0, co_raw: 0, ch4_raw: 0, smoke_raw: 0, airQuality_raw: 0, h2s_raw: 0, vibration: 0 });

    const avgs = {
      co: activeCount > 0 ? (totals.co / activeCount).toFixed(2) : 0,
      ch4: activeCount > 0 ? (totals.ch4 / activeCount).toFixed(2) : 0,
      smoke: activeCount > 0 ? (totals.smoke / activeCount).toFixed(2) : 0,
      airQuality: activeCount > 0 ? (totals.airQuality / activeCount).toFixed(2) : 0,
      h2s: activeCount > 0 ? (totals.h2s / activeCount).toFixed(2) : 0,
      co_raw: activeCount > 0 ? (totals.co_raw / activeCount).toFixed(2) : 0,
      ch4_raw: activeCount > 0 ? (totals.ch4_raw / activeCount).toFixed(2) : 0,
      smoke_raw: activeCount > 0 ? (totals.smoke_raw / activeCount).toFixed(2) : 0,
      airQuality_raw: activeCount > 0 ? (totals.airQuality_raw / activeCount).toFixed(2) : 0,
      h2s_raw: activeCount > 0 ? (totals.h2s_raw / activeCount).toFixed(2) : 0,
      vibration: activeCount > 0 ? (totals.vibration / activeCount).toFixed(2) : 0
    };

    let vibrationMax = 0;
    let vibrationHelms = 0;
    for (const u of activeUsers) {
      const v = Number(u?.vib) || 0;
      if (v > 0) vibrationHelms += 1;
      if (v > vibrationMax) vibrationMax = v;
    }

    // Generate alerts based on thresholds
    const newAlerts = [];
    activeUsers.forEach(user => {
      const displayName = getUserDisplayName(user);
      if (user.mq7_ppm >= 50) newAlerts.push({ id: `co-${user.id}`, message: `BAHAYA CO: ${displayName} (${user.mq7_ppm} ppm)`, severity: 'critical', time: new Date().toLocaleTimeString() });
      if (user.mq4_ppm >= 15000) newAlerts.push({ id: `ch4-${user.id}`, message: `Metana Tinggi: ${displayName} (${user.mq4_ppm} ppm)`, severity: 'high', time: new Date().toLocaleTimeString() });
      if (user.mq136_ppm >= 10) newAlerts.push({ id: `h2s-${user.id}`, message: `BAHAYA H2S: ${displayName} (${user.mq136_ppm} ppm)`, severity: 'critical', time: new Date().toLocaleTimeString() });
      if (user.mq2_ppm >= 2500) newAlerts.push({ id: `smoke-${user.id}`, message: `LPG/Asap Tinggi: ${displayName} (${user.mq2_ppm} ppm)`, severity: 'high', time: new Date().toLocaleTimeString() });
      if (user.mq135_ppm >= 2000) newAlerts.push({ id: `air-${user.id}`, message: `CO₂ Berbahaya: ${displayName} (${user.mq135_ppm} ppm)`, severity: 'high', time: new Date().toLocaleTimeString() });
      if (user.vib) newAlerts.push({ id: `vib-${user.id}`, message: `WASPADA Getaran: ${displayName} (Risiko Longsor)`, severity: 'high', time: new Date().toLocaleTimeString() });
      if (isSosActive(user, now)) newAlerts.push({ id: `sos-${user.id}`, message: `BAHAYA SOS: ${displayName}`, severity: 'critical', time: new Date().toLocaleTimeString() });
    });

    const alertCounts = newAlerts.reduce(
      (acc, a) => {
        if (a?.severity === 'critical') acc.critical += 1;
        else if (a?.severity === 'high') acc.high += 1;
        else if (a?.severity === 'medium') acc.medium += 1;
        else acc.other += 1;
        return acc;
      },
      { critical: 0, high: 0, medium: 0, other: 0 }
    );

    const thresholds = {
      ch4: 15000,
      co: 50,
      h2s: 10,
      smoke: 2500,
      airQuality: 2000,
    };

    const rawThresholds = {
      ch4: 4.15,
      co: 3.67,
      h2s: 3.42,
      smoke: 3.91,
      airQuality: 3.67,
    };

    const gasDefsPpm = [
      { key: 'ch4', label: 'Metana (CH₄)', field: 'mq4_ppm', avgKey: 'ch4', threshold: thresholds.ch4 },
      { key: 'co', label: 'Karbon Monoksida (CO)', field: 'mq7_ppm', avgKey: 'co', threshold: thresholds.co },
      { key: 'h2s', label: 'Hidrogen Sulfida (H₂S)', field: 'mq136_ppm', avgKey: 'h2s', threshold: thresholds.h2s },
      { key: 'smoke', label: 'LPG', field: 'mq2_ppm', avgKey: 'smoke', threshold: thresholds.smoke },
      { key: 'airQuality', label: 'Karbon Dioksida (CO₂)', field: 'mq135_ppm', avgKey: 'airQuality', threshold: thresholds.airQuality },
    ];

    const gasDefsAdc = [
      { key: 'ch4', label: 'Metana (CH₄)', field: 'mq4_raw', avgKey: 'ch4_raw', threshold: rawThresholds.ch4 },
      { key: 'co', label: 'Karbon Monoksida (CO)', field: 'mq7_raw', avgKey: 'co_raw', threshold: rawThresholds.co },
      { key: 'h2s', label: 'Hidrogen Sulfida (H₂S)', field: 'mq136_raw', avgKey: 'h2s_raw', threshold: rawThresholds.h2s },
      { key: 'smoke', label: 'LPG', field: 'mq2_raw', avgKey: 'smoke_raw', threshold: rawThresholds.smoke },
      { key: 'airQuality', label: 'Karbon Dioksida (CO₂)', field: 'mq135_raw', avgKey: 'airQuality_raw', threshold: rawThresholds.airQuality },
    ];

    const calculateGasInfo = (gasDefsList) => {
      const perGas = gasDefsList.map(g => {
        let maxValue = 0;
        let maxNodeId = null;
        let maxName = null;
        let overCount = 0;

        for (const u of activeUsers) {
          const v = Number(u?.[g.field]) || 0;
          if (v > maxValue) {
            maxValue = v;
            maxNodeId = u?.node ?? u?.node_id ?? null;
            maxName = u?.name ?? u?.username ?? null;
          }
          if (v > g.threshold) overCount += 1;
        }

        const avgValue = Number(avgs[g.avgKey]) || 0;
        const ratio = g.threshold > 0 ? maxValue / g.threshold : 0;
        return {
          key: g.key,
          label: g.label,
          threshold: g.threshold,
          avg: avgValue,
          peak: maxValue,
          peakNodeId: maxNodeId,
          peakName: maxName,
          overCount,
          ratio,
        };
      });

      const worst = perGas.reduce((best, cur) => {
        if (!best) return cur;
        if (cur.ratio > best.ratio) return cur;
        return best;
      }, null);

      const status =
        worst && worst.ratio >= 1 ? 'critical' :
        worst && worst.ratio >= 0.6 ? 'warning' :
        'ok';

      const overallAvg = perGas.length ? perGas.reduce((sum, g) => sum + (Number(g.avg) || 0), 0) / perGas.length : 0;

      return { perGas, worst, status, overallAvg };
    };

    const gasInfoPpm = calculateGasInfo(gasDefsPpm);
    const gasInfoAdc = calculateGasInfo(gasDefsAdc);

    return {
      activeCount,
      totalUsers,
      offlineCount,
      newestDataAt,
      newestNodeId,
      avgs,
      vibrationMax,
      vibrationHelms,
      newAlerts,
      alertCounts,
      gasInfoPpm,
      gasInfoAdc
    };
  }, [users]);

  useEffect(() => {
    if (stats.newAlerts.length > 0) {
      setAlerts(stats.newAlerts);
    } else {
        setAlerts([]);
    }
  }, [stats.newAlerts]);


  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    fetchData({ silent: true });
  }, [gasChartRangeId]);

  useEffect(() => {
    fetchData({ silent: true });
  }, [gasChartNodeId]);

  useEffect(() => {
    if (pauseAutoRefresh) return;
    const interval = setInterval(() => {
      fetchData({ silent: true });
    }, 5000);

    return () => clearInterval(interval);
  }, [pauseAutoRefresh]);

  useEffect(() => {
    if (mapRef.current && !mapInstanceRef.current) {
      initializeMap();
    }

    const isAlive = (m) => Boolean(m && m._loaded && m._mapPane && m.getContainer());

    // Use ResizeObserver for more robust map resizing (fixes "grey box") and auto-fit map image
    const resizeObserver = new ResizeObserver(() => {
      const m = mapInstanceRef.current;
      if (isAlive(m)) {
        try {
          m.invalidateSize({ animate: false });
          const bounds = mapBounds || [[-2.7, 114.4], [-2.3, 115.6]];
          m.fitBounds(bounds, { animate: false, padding: [2, 2] });
        } catch (e) {}
      }
    });

    if (mapRef.current) {
      resizeObserver.observe(mapRef.current);
    }
    
    // Invalidate size after a short delay to ensure DOM is settled
    const timer = setTimeout(() => {
      const m = mapInstanceRef.current;
      if (isAlive(m)) {
        try { m.invalidateSize({ animate: false }); } catch (e) {}
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      if (mapRef.current) {
        resizeObserver.unobserve(mapRef.current);
      }
      resizeObserver.disconnect();
      const m = mapInstanceRef.current;
      if (m) {
        try {
          if (m.scrollWheelZoom) m.scrollWheelZoom.disable();
          if (m.doubleClickZoom) m.doubleClickZoom.disable();
          if (m.boxZoom) m.boxZoom.disable();
          if (m.touchZoom) m.touchZoom.disable();
          m.stop();
          m.off();
          m.remove();
        } catch (e) {}
        mapInstanceRef.current = null;
      }
    };
  }, []); // Only run once on mount

  useEffect(() => {
    updateOverlays();
  }, [mapImage, mapBounds]);

  useEffect(() => {
    updateMarkers();
  }, [mapData, users]);

  useEffect(() => {
    const m = mapInstanceRef.current;
    if (m && m._loaded && m._mapPane && m.getContainer()) {
      const id = setTimeout(() => {
        const cur = mapInstanceRef.current;
        if (cur && cur._loaded && cur._mapPane && cur.getContainer()) {
          try { cur.invalidateSize({ animate: false }); } catch (e) {}
        }
      }, 150);
      return () => clearTimeout(id);
    }
  }, [selectedNodeDetail]);

  useEffect(() => {
    // Generate notifications from active users data
    if (users.length === 0) return;

    const newNotifications = [];
    
    users.forEach(user => {
      if (!user.last_data_time) return;

      const dataTime = new Date(user.last_data_time).getTime();
      const lastProcessed = lastProcessedTimeRef.current[user.id] || 0;

      // Only process if this is new data we haven't seen before
      if (dataTime > lastProcessed) {
        lastProcessedTimeRef.current[user.id] = dataTime;
        const timeString = new Date(user.last_data_time).toLocaleTimeString();
        let isAlert = false;
        const displayName = getUserDisplayName(user);

        // SOS - Critical Priority
        const sosIsActive = isSosActive(user, new Date(user.last_data_time));
        const prevSosState = sosEventStateRef.current[user.id] === true;
        if (sosIsActive && !prevSosState) {
          newNotifications.push({
            id: `sos-${user.id}-${dataTime}`,
            message: `SOS AKTIF: Pekerja ${displayName} (ID #${user.node || user.node_id || user.id}) mengaktifkan tombol darurat SOS di ${user.location || 'Lokasi tidak diketahui'}.`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        }
        sosEventStateRef.current[user.id] = sosIsActive;

        // SW-420 Vibration - Landslide Warning
        if (user.vib) {
          newNotifications.push({
            id: `vib-${user.id}-${dataTime}`,
            message: `GETARAN TERDETEKSI: Guncangan keras pada helm ${displayName}. Periksa kondisi pekerja dan area sekitar.`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // MQ Gas Sensors
        // MQ7 CO (Unified: Warn >= 25, Danger >= 50)
        if (user.mq7_ppm >= 50) {
          newNotifications.push({
            id: `co-danger-${user.id}-${dataTime}`,
            message: `BAHAYA CO: Kadar Karbon Monoksida pada ${displayName} mencapai ${user.mq7_ppm} ppm.`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        } else if (user.mq7_ppm >= 25) {
          newNotifications.push({
            id: `co-warn-${user.id}-${dataTime}`,
            message: `WASPADA CO: Paparan gas CO pada ${displayName} meningkat (${user.mq7_ppm} ppm).`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // MQ4 CH4 (Metana) (Unified: Warn >= 5000, Danger >= 15000)
        if (user.mq4_ppm >= 15000) {
          newNotifications.push({
            id: `ch4-danger-${user.id}-${dataTime}`,
            message: `BAHAYA CH4: Kadar gas Metana pada ${displayName} tinggi (${user.mq4_ppm} ppm), risiko ledakan.`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        } else if (user.mq4_ppm >= 5000) {
          newNotifications.push({
            id: `ch4-warn-${user.id}-${dataTime}`,
            message: `WASPADA CH4: Gas metana terdeteksi pada ${displayName} (${user.mq4_ppm} ppm).`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // MQ136 H2S (Unified: Warn >= 5, Danger >= 10)
        if (user.mq136_ppm >= 10) {
          newNotifications.push({
            id: `h2s-danger-${user.id}-${dataTime}`,
            message: `BAHAYA H2S: Gas beracun H2S pada ${displayName} mencapai ${user.mq136_ppm} ppm.`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        } else if (user.mq136_ppm >= 5) {
          newNotifications.push({
            id: `h2s-warn-${user.id}-${dataTime}`,
            message: `WASPADA H2S: Gas H2S terdeteksi pada ${displayName} (${user.mq136_ppm} ppm).`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // MQ2 Smoke/Gas Leak (Unified: Warn >= 1000, Danger >= 2500)
        if (user.mq2_ppm >= 2500) {
          newNotifications.push({
            id: `smoke-danger-${user.id}-${dataTime}`,
            message: `BAHAYA LPG/ASAP: Sensor pada ${displayName} mendeteksi asap pekat atau kebocoran gas (${user.mq2_ppm} ppm).`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        } else if (user.mq2_ppm >= 1000) {
          newNotifications.push({
            id: `smoke-warn-${user.id}-${dataTime}`,
            message: `WASPADA LPG/ASAP: Deteksi gas/asap awal pada ${displayName} (${user.mq2_ppm} ppm).`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // MQ135 CO2/Air Quality (Unified: Warn >= 1000, Danger >= 2000)
        if (user.mq135_ppm >= 2000) {
          newNotifications.push({
            id: `co2-danger-${user.id}-${dataTime}`,
            message: `BAHAYA CO2: Kualitas udara buruk pada ${displayName} (${user.mq135_ppm} ppm).`,
            type: 'alert',
            time: timeString
          });
          isAlert = true;
        } else if (user.mq135_ppm >= 1000) {
          newNotifications.push({
            id: `co2-warn-${user.id}-${dataTime}`,
            message: `WASPADA CO2: Kualitas udara menurun pada ${displayName} (${user.mq135_ppm} ppm).`,
            type: 'warning',
            time: timeString
          });
          isAlert = true;
        }

        // Regular Status (Live Feed) - Show for every update if no critical alert
        if (!isAlert) {
          newNotifications.push({
            id: `status-${user.id}-${dataTime}`,
            message: `LIVE: Data diterima dari ${displayName} di ${user.location || 'Lokasi tidak diketahui'}. Semua sensor aman.`,
            type: 'aman',
            time: timeString
          });
        }
      }
    });

    if (newNotifications.length > 0) {
      setNotifications(prev => {
        const combined = [...newNotifications, ...prev];
        return combined.slice(0, 50); // Keep last 50 notifications
      });
    }
  }, [users]);

  useEffect(() => {
    // Update terminal messages from notifications
    const newTerminalMessages = notifications.map(n => ({
      id: n.id,
      message: n.message,
      time: n.time,
      type: n.type
    }));
    setTerminalMessages(newTerminalMessages);
  }, [notifications]);

  useEffect(() => {
    if (terminalRef.current) {
      if (feedAutoScroll) {
        if (!isUserScrolling.current) {
          // Auto-scroll to top since we use latest at top
          terminalRef.current.scrollTo({ top: 0, behavior: 'smooth' });
          setHasNewMessages(false);
        } else {
          // User is scrolling, so just indicate there are new messages
          setHasNewMessages(true);
        }
      }
    }
  }, [terminalMessages, feedAutoScroll]);

  const handleTerminalScroll = () => {
    if (!terminalRef.current) return;
    const atTop = terminalRef.current.scrollTop <= 10;
    isUserScrolling.current = !atTop;
    
    if (atTop) {
      setHasNewMessages(false);
    }
  };







  const getTabContent = (tab) => {
    switch (tab) {
      case 'refresh':
        return { title: 'Refresh', content: 'Data refreshed successfully at ' + new Date().toLocaleString() };
      case 'export':
        return { title: 'Export', content: 'Data exported successfully as smartmine-data.json' };
      case 'history':
        return { title: 'Riwayat', content: '' };
      case 'notifications':
        return { title: 'Notifications', content: notifications.map(n => `${n.message} (${n.time})`).join('\n') };
      case 'alerts':
        return { title: 'Alerts', content: alerts.map(a => `${a.message} (${a.time})`).join('\n') };
      case 'settings':
        return { title: 'Settings', content: 'Settings panel: Configure system preferences here.' };
      case 'help':
        return { title: 'Help', content: 'Help: Contact support or view documentation.' };
      case 'logs':
        return { title: 'Logs', content: 'System logs: View recent activities and errors.' };
      case 'reports':
        return { title: 'Reports', content: 'Reports: Generate and view safety reports.' };
      case 'system-status':
        return { title: 'System Status', content: 'System Status: All systems operational.' };
      default:
        return { title: '', content: '' };
    }
  };

  const pushNotification = (message, type = 'info') => {
    const timeString = new Date().toLocaleTimeString();
    setNotifications(prev => {
      const next = [
        { id: `ui-${Date.now()}-${Math.random().toString(16).slice(2)}`, message, type, time: timeString },
        ...prev,
      ];
      return next.slice(0, 50);
    });
  };

  const startSimulation = async (helmCount) => {
    if (!canManageSimulation) {
      setSimulationError('Fitur simulasi hanya untuk admin.');
      return;
    }
    const safeHelmCount = Number.parseInt(helmCount || simulationHelmCount, 10);
    if (!Number.isFinite(safeHelmCount) || safeHelmCount < 1 || safeHelmCount > 200) {
      setSimulationError('Jumlah helm harus angka 1-200.');
      return;
    }
    setSimulationError('');
    setSimulationSubmitting(true);
    try {
      const payload = {
        helmCount: safeHelmCount,
        mode: simulationMode,
        scenario: simulationScenario,
        targetNode: Number(simulationTargetNode) || 1,
        requestedBy: currentUsername
      };
      const res = await api.post('/api/simulation/start', payload);
      setSimulationStatus({
        running: true,
        pid: res?.data?.pid ?? null,
        helmCount: res?.data?.helmCount ?? safeHelmCount,
        mode: res?.data?.mode ?? simulationMode,
        scenario: res?.data?.scenario ?? simulationScenario,
        targetNode: res?.data?.targetNode ?? (Number(simulationTargetNode) || 1),
        startedAt: res?.data?.startedAt ?? Date.now(),
      });
      const modeLabel = simulationMode === 'controlled' ? `Terkontrol [${simulationScenario}]` : 'Random';
      pushNotification(`Simulation aktif: ${safeHelmCount} helm (${modeLabel}).`, 'info');
      setSimulationConfirmOpen(false);
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || 'Gagal mengaktifkan simulation.';
      setSimulationError(String(msg));
      pushNotification(`Simulation gagal: ${msg}`, 'warning');
    } finally {
      setSimulationSubmitting(false);
    }
  };

  const stopSimulation = async () => {
    if (!canManageSimulation) {
      setSimulationError('Fitur simulasi hanya untuk admin.');
      return;
    }
    setSimulationError('');
    setSimulationSubmitting(true);
    try {
      const res = await api.post('/api/simulation/stop', { requestedBy: currentUsername });
      const wasRunning = Boolean(res?.data?.wasRunning);
      if (!wasRunning) {
        pushNotification('Simulation tidak terdeteksi berjalan di server.', 'warning');
      } else {
        pushNotification('Simulation dimatikan: data dummy berhenti dikirim (miner_helmets.py dihentikan).', 'warning');
      }
      setSimulationStatus({ running: false, pid: null, helmCount: null, startedAt: null });
      setSimulationConfirmOpen(false);
      setSimulationConfirmMode('start');
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || 'Gagal mematikan simulation.';
      setSimulationError(String(msg));
      pushNotification(`Gagal mematikan simulation: ${msg}`, 'warning');
    } finally {
      setSimulationSubmitting(false);
    }
  };

  const closeTab = () => {
    setHistoryClearArmed(false);
    if (historyClearTimerRef.current) {
      clearTimeout(historyClearTimerRef.current);
      historyClearTimerRef.current = null;
    }
    setActiveTab(null);
  };

  const initializeMap = () => {
    if (mapInstanceRef.current || !mapRef.current) return;
    
    // Default view: Center of Indonesia/Borneo if no bounds
    const defaultCenter = [-2.5, 115];
    const defaultZoom = 13;

    const map = L.map(mapRef.current, {
      crs: L.CRS.EPSG3857,
      minZoom: 2,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    }).setView(defaultCenter, defaultZoom, { animate: false });
    
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    
    updateOverlays();
    updateMarkers();

    // Trigger a resize after a short delay to fix potential "grey box"
    setTimeout(() => {
      const cur = mapInstanceRef.current;
      if (cur && cur._loaded && cur._mapPane && cur.getContainer()) {
        try { cur.invalidateSize({ animate: false }); } catch (e) {}
      }
    }, 500);
  };

  const updateOverlays = () => {
    const map = mapInstanceRef.current;
    if (!map || !map._loaded || !map._mapPane || !map.getContainer()) return;

    if (overlayRef.current) {
      try { overlayRef.current.remove(); } catch (e) {}
      overlayRef.current = null;
    }

    const imageUrl = mapImage || '/map.png'; 
    const bounds = mapBounds || [[-2.7, 114.4], [-2.3, 115.6]];
    
    try {
      overlayRef.current = L.imageOverlay(imageUrl, bounds).addTo(map);
      if (map._loaded && map._mapPane && map.getContainer()) {
         map.fitBounds(bounds, { animate: false });
      }
    } catch (e) {
      console.warn("Map overlay failed:", e);
    }
  };

  function isSosActive(user, now = new Date()) {
    if (!hasTruthyFlag(user?.sos)) return false;
    return isRecentEvent(user?.last_data_time, HELM_SOS_ACTIVE_MS, now);
  }

  const isSensorAlertActive = (user) => {
    const mq7 = Number(user?.mq7_ppm);
    const mq4 = Number(user?.mq4_ppm);
    const mq136 = Number(user?.mq136_ppm);
    const mq2 = Number(user?.mq2_ppm);
    const mq135 = Number(user?.mq135_ppm);

    if (Number.isFinite(mq7) && mq7 >= 50) return true;
    if (Number.isFinite(mq4) && mq4 >= 15000) return true;
    if (Number.isFinite(mq136) && mq136 >= 10) return true;
    if (Number.isFinite(mq2) && mq2 >= 2500) return true;
    if (Number.isFinite(mq135) && mq135 >= 2000) return true;
    return false;
  };

  const toBatteryNumber = (u) => {
    return null;
  };

  const isBatteryLow = (u) => {
    return false;
  };

  const isSensorWarnActive = (u) => {
    if (u?.vib === true || u?.vib === 1 || u?.vib === '1') return true;
    const mq7 = Number(u?.mq7_ppm);
    const mq4 = Number(u?.mq4_ppm);
    const mq136 = Number(u?.mq136_ppm);
    const mq2 = Number(u?.mq2_ppm);
    const mq135 = Number(u?.mq135_ppm);

    if (Number.isFinite(mq7) && mq7 >= 25) return true;
    if (Number.isFinite(mq4) && mq4 >= 5000) return true;
    if (Number.isFinite(mq136) && mq136 >= 5) return true;
    if (Number.isFinite(mq2) && mq2 >= 1000) return true;
    if (Number.isFinite(mq135) && mq135 >= 1000) return true;
    return false;
  };

  const getUserSeverity = (u, now = new Date()) => {
    const s = String(u?.status || '').toUpperCase();
    if (s === 'BAHAYA') return 2;
    if (s === 'WASPADA') return 1;
    if (isSosActive(u, now)) return 2;
    if (isSensorAlertActive(u)) return 2;
    if (isBatteryLow(u)) return 1;
    if (isSensorWarnActive(u)) return 1;
    return 0;
  };

  const isUserOffline = (u, now = new Date()) => {
    const lastDataTime = u?.last_data_time ? new Date(u.last_data_time) : null;
    return !lastDataTime || (now - lastDataTime) > 480000 || String(u?.status || '').toUpperCase() === 'OFFLINE';
  };

  const toStatusLabel = (u, now = new Date()) => {
    if (isUserOffline(u, now)) return 'Offline';
    if (isSosActive(u, now)) return 'SOS Aktif';
    if (isSensorAlertActive(u)) return 'Sensor Alert';
    if (isBatteryLow(u)) return 'Baterai Rendah';
    if (isSensorWarnActive(u)) return 'Waspada Sensor';
    return 'Normal';
  };

  const toBatteryLabel = (u) => {
    return 'N/A';
  };

  const nodeToUsersMap = useMemo(() => {
    const getUserPrimaryLocation = (user) => {
      const fr = user?.first_receiver_node || user?.first_receiver_node_id;
      if (fr != null && fr !== '' && fr !== 0 && fr !== '0') return fr;
      if (user?.location != null && String(user.location).trim() && String(user.location).trim() !== '0') return user.location;
      const nodeVal = user?.node || user?.node_id;
      if (nodeVal != null && nodeVal !== '' && nodeVal !== 0 && nodeVal !== '0') return nodeVal;
      return 'UNKNOWN';
    };

    const usersByLocation = {};
    (users || []).forEach(user => {
      const loc = getUserPrimaryLocation(user);
      const norm = normalizeLocation(loc);
      
      const add = (k) => {
        if (!k) return;
        const ks = String(k).toLowerCase();
        if (!usersByLocation[ks]) usersByLocation[ks] = [];
        usersByLocation[ks].push(user);
      };

      add(loc);
      if (norm?.canon) {
        add(norm.canon);
        // Also add standard variations
        if (norm.numeric != null) {
          add(`node${norm.numeric}`);
          add(`node_${norm.numeric}`);
          add(`node ${norm.numeric}`);
          add(`stasiun${norm.numeric}`);
          add(`stasiun ${norm.numeric}`);
        }
      }
      if (norm?.numeric != null) {
        const n = String(norm.numeric);
        add(n);
      }
    });

    const result = {};
    (mapData || []).forEach(node => {
      const out = [];
      const seen = new Set();
      const idStr = String(node.id).toLowerCase();
      const devIdStr = String(node?.device_id || '').toLowerCase().trim();
      const nameStr = (node?.name || '').toLowerCase();
      const normNodeName = normalizeLocation(nameStr);
      
      const keys = new Set([
        idStr, 
        nameStr, 
        `node${idStr}`, 
        `node_${idStr}`, 
        `node-${idStr}`, 
        `node ${idStr}`,
        `stasiun${idStr}`,
        `stasiun_${idStr}`,
        `stasiun ${idStr}`
      ]);

      if (devIdStr) {
        keys.add(devIdStr);
        keys.add(`node${devIdStr}`);
        keys.add(`node_${devIdStr}`);
        keys.add(`node-${devIdStr}`);
        keys.add(`node ${devIdStr}`);
        keys.add(`stasiun${devIdStr}`);
        keys.add(`stasiun_${devIdStr}`);
        keys.add(`stasiun ${devIdStr}`);
      }
      
      if (normNodeName.numeric != null) {
        const n = String(normNodeName.numeric);
        keys.add(n);
        keys.add(`node${n}`);
        keys.add(`stasiun${n}`);
      }

      for (const k of keys) {
        const list = usersByLocation[k];
        for (const u of list || []) {
          const uid = String(u?.id ?? `${u?.node ?? u?.node_id ?? ''}-${u?.name ?? ''}`);
          if (seen.has(uid)) continue;
          seen.add(uid);
          out.push(u);
        }
      }
      result[node.id] = out;
    });
    return result;
  }, [users, mapData]);

  const updateMarkers = () => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;

    // Clear existing markers
    markersLayerRef.current.clearLayers();

    const escapeHtml = (value) => {
      const str = value == null ? '' : String(value);
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    };

    const now = new Date();

    (mapData || []).forEach(node => {
      if (!node || node.latitude == null || node.longitude == null) return;
      
      const usersAtNode = nodeToUsersMap[node.id] || [];
      const activeUsersAtNode = usersAtNode.filter(u => !isUserOffline(u, now));
      const activeCount = activeUsersAtNode.length;
      const urgentCount = activeUsersAtNode.reduce((acc, u) => acc + (getUserSeverity(u) >= 2 ? 1 : 0), 0);
      const warnCount = activeUsersAtNode.reduce((acc, u) => acc + (getUserSeverity(u) === 1 ? 1 : 0), 0);

      let nodeSeverity = -1;
      for (const u of activeUsersAtNode) {
        const sev = getUserSeverity(u);
        if (sev > nodeSeverity) nodeSeverity = sev;
        if (nodeSeverity >= 2) break;
      }

      const className = nodeSeverity >= 2
        ? 'node-helm-cluster node-helm-cluster-danger'
        : (nodeSeverity === 1 ? 'node-helm-cluster node-helm-cluster-warn' : (activeCount > 0 ? 'node-helm-cluster node-helm-cluster-ok' : 'node-helm-cluster node-helm-cluster-empty'));

      const coreIcon = nodeSeverity >= 2 ? 'alert-triangle' : (nodeSeverity === 1 ? 'alert-circle' : (activeCount > 0 ? 'activity' : 'shield'));

      const icon = L.divIcon({
        className: 'node-helm-cluster-marker',
        html: `
          <div class="${className}">
            <div class="node-helm-cluster-core">${iconMarkup(coreIcon, 16)}</div>
            <div class="node-helm-cluster-badge">${activeCount}</div>
          </div>
        `,
        iconSize: [44, 44],
        iconAnchor: [22, 22]
      });

      const safeNodeName = escapeHtml(node?.name ?? '');
      const safeNodeId = escapeHtml(node?.device_id || node?.station_id || node?.id || '');
      
      const tooltipItems = (activeUsersAtNode.length ? activeUsersAtNode : usersAtNode)
        .slice(0, 5) // Show up to 5 users in tooltip
        .map((u) => {
          const helmId = u?.node ?? u?.node_id ?? u?.id ?? '-';
          const name = getUserDisplayName(u);
          const status = toStatusLabel(u, now);
          const sev = getUserSeverity(u);
          const offline = isUserOffline(u, now);
          const pillClass = offline ? 'pill-offline' : (sev >= 2 ? 'pill-danger' : (sev === 1 ? 'pill-warn' : 'pill-ok'));
          
          return `
            <div class="node-helm-tooltip-item">
              <span class="node-helm-tooltip-user">${escapeHtml(name)} <span class="node-helm-tooltip-id">#${escapeHtml(helmId)}</span></span>
              <span class="node-helm-tooltip-pill ${pillClass}">${escapeHtml(status)}</span>
            </div>
          `;
        })
        .join('');

      const tooltipHtml = `
        <div class="node-helm-tooltip">
          <div class="node-helm-tooltip-title">${safeNodeName || `Node ${safeNodeId}`}</div>
          <div class="node-helm-tooltip-meta">
            <div>Helms: <span class="text-primary"><b>${activeCount}</b></span> aktif / <b>${usersAtNode.length}</b> total</div>
            ${urgentCount ? `<div class="text-danger" style="font-weight:bold;margin-top:2px;display:flex;align-items:center;gap:4px;">${iconMarkup('alert-triangle', 12)} ${urgentCount} Urgent Alert!</div>` : ''}
            ${!urgentCount && warnCount ? `<div class="text-warning" style="font-weight:bold;margin-top:2px;display:flex;align-items:center;gap:4px;">${iconMarkup('alert-circle', 12)} ${warnCount} Waspada</div>` : ''}
          </div>
          <div class="node-helm-tooltip-list">${tooltipItems || '<div class="node-helm-tooltip-item empty">Tidak ada helm terhubung.</div>'}</div>
          ${usersAtNode.length > 5 ? `<div class="node-helm-tooltip-more">+${usersAtNode.length - 5} helm lainnya...</div>` : ''}
          <div class="node-helm-tooltip-hint">Klik marker untuk panel detail</div>
        </div>
      `;

      const marker = L.marker([node.latitude, node.longitude], { icon })
        .addTo(markersLayerRef.current)
        .bindTooltip(tooltipHtml, { 
          direction: 'top', 
          sticky: true, 
          opacity: 0.98,
          className: 'custom-leaflet-tooltip'
        });

      marker.on('click', () => {
        setSelectedNodeDetail({
          nodeId: node.id,
          computedAt: Date.now()
        });
      });
    });
  };

  const selectedNodeSummary = useMemo(() => {
    if (!selectedNodeDetail?.nodeId) return null;
    const now = new Date();
    const node = (mapData || []).find(n => n.id === selectedNodeDetail.nodeId);
    if (!node) return null;

    const usersAtNode = nodeToUsersMap[node.id] || [];
    const rows = usersAtNode
      .map(u => {
        const offline = isUserOffline(u, now);
        const sev = offline ? -1 : getUserSeverity(u, now);
        const helmId = u?.node ?? u?.node_id ?? u?.id ?? '-';
        const name = getUserDisplayName(u);
        const statusLabel = toStatusLabel(u, now);
        const lastUpdate = u?.last_data_time ? new Date(u.last_data_time).toLocaleTimeString() : 'N/A';
        const battery = toBatteryLabel(u);
        const hasSos = isSosActive(u, now);
        const hasVib = u?.vib;
        
        let gasStatus = 'Normal';
        let gasClass = 'gas-ok';
        if (isSensorAlertActive(u)) { gasStatus = 'Urgent'; gasClass = 'gas-danger'; }
        else if (isSensorWarnActive(u)) { gasStatus = 'Waspada'; gasClass = 'gas-warn'; }
        
        const sosStatus = hasSos ? 'Aktif' : 'Aman';
        const sosClass = hasSos ? 'sos-danger' : 'sos-safe';

        const rssiVal = Number.isFinite(Number(u?.rssi_node)) ? Number(u.rssi_node) : (Number.isFinite(Number(u?.rssi)) ? Number(u.rssi) : null);
        const rssiGatewayVal = Number.isFinite(Number(u?.rssi_gateway)) ? Number(u.rssi_gateway) : null;
        const totalData = Number.isFinite(Number(u?.total_packets)) ? Number(u.total_packets) : null;

        const icons = (
          <>
            {hasSos && <Icon name="alert-triangle" size={14} style={{color: 'var(--danger)'}} />}
            {hasVib && <Icon name="activity" size={14} style={{color: 'var(--warning)'}} />}
          </>
        );
        const pillClass = offline ? 'pill-offline' : (sev >= 2 ? 'pill-danger' : (sev === 1 ? 'pill-warn' : 'pill-ok'));
        return { offline, sev, helmId, name, statusLabel, lastUpdate, battery, icons, pillClass, gasStatus, gasClass, sosStatus, sosClass, rssi: rssiVal, rssi_gateway: rssiGatewayVal, totalData, rawUser: u };
      })
      .sort((a, b) => {
        const aKey = a.offline ? -2 : a.sev;
        const bKey = b.offline ? -2 : b.sev;
        if (bKey !== aKey) return bKey - aKey;
        return String(a.name).localeCompare(String(b.name));
      });

    const activeRows = rows.filter(r => !r.offline);
    const counts = {
      total: rows.length,
      active: activeRows.length,
      offline: Math.max(0, rows.length - activeRows.length),
      urgent: activeRows.reduce((acc, r) => acc + (r.sev >= 2 ? 1 : 0), 0),
      warn: activeRows.reduce((acc, r) => acc + (r.sev === 1 ? 1 : 0), 0),
    };

    return { node, now, rows, counts };
  }, [selectedNodeDetail, nodeToUsersMap, mapData]);

  const activeGasInfo = isRawMode ? stats.gasInfoAdc : stats.gasInfoPpm;
  const activeUnit = isRawMode ? 'V' : 'ppm';
  const offlineCount = Math.max(0, (stats.totalUsers || 0) - (stats.activeCount || 0));
  const areaTone = globalDanger || activeGasInfo?.status === 'critical'
    ? 'danger'
    : activeGasInfo?.status === 'warning'
      ? 'warn'
      : 'ok';
  const areaLabel = areaTone === 'danger' ? 'BAHAYA' : areaTone === 'warn' ? 'WASPADA' : 'AMAN';

  return (
    <div className="dashboard-content ms-page" style={dashboardStyle}>
      {/* Compact Page Bar */}
      <header className="ms-page-bar dash-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Overview Operasional</h1>
            <span className={`dash-live-chip tone-${areaTone}`}>
              <span className="dot" />
              <span className="ms-tabular">{stats.activeCount}/{stats.totalUsers} Helm Aktif</span>
            </span>
          </div>
          <p className="ms-page-sub">
            Selamat datang, <strong>{welcomeName}</strong> — pantau posisi pekerja, tren gas, dan status darurat secara langsung.
          </p>
        </div>

        <div className="ms-page-bar-actions">
          <button
            type="button"
            className="ms-btn ms-btn-primary"
            onClick={(e) => {
              e.preventDefault();
              const now = new Date();
              const fromDate = new Date(now.getTime() - 3600000).toISOString().slice(0, 16);
              const toDate = now.toISOString().slice(0, 16);
              setExportRange({ from: fromDate, to: toDate });
              setShowExportModal(true);
            }}
            title="Ekspor Data Telemetri"
          >
            <Icon name="download" size={15} />
            <span>Ekspor</span>
          </button>

          <ActionMenu
            label="Opsi dashboard"
            items={[
              {
                label: 'Riwayat & Rekapitulasi',
                icon: 'history',
                onClick: openHistory,
              },
              {
                label: isLoading ? 'Memuat Data...' : 'Refresh Data Telemetri',
                icon: 'refresh',
                disabled: isLoading,
                dividerBefore: true,
                onClick: () => fetchData(),
              },
            ]}
          />
        </div>
      </header>

      <div className="dashboard-main dash-bento-main">
        {/* 4 Compact KPI Strip Cards */}
        <section className="dash-kpi-strip" aria-label="Ringkasan Operasional">
          <div className="dash-kpi-card">
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">Helm Online</span>
              <span className="dash-kpi-icon safe"><Icon name="radio" size={15} /></span>
            </div>
            <div className="dash-kpi-value ms-tabular">
              {stats.activeCount} <span className="dash-kpi-denom">/ {stats.totalUsers}</span>
            </div>
            <div className="dash-kpi-sub ms-tabular">{offlineCount} helm offline</div>
          </div>

          <div className={`dash-kpi-card tone-${areaTone}`}>
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">Status Area</span>
              <span className={`dash-kpi-icon ${areaTone}`}><Icon name="shield-check" size={15} /></span>
            </div>
            <div className={`dash-kpi-value tone-text-${areaTone}`}>{areaLabel}</div>
            <div className="dash-kpi-sub ms-tabular">
              Rata-rata gas {(Number(activeGasInfo?.overallAvg) || 0).toFixed(2)} {activeUnit}
            </div>
          </div>

          <div className={`dash-kpi-card ${stats.newAlerts.length > 0 ? 'tone-danger' : ''}`}>
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">Alert & SOS</span>
              <span className={`dash-kpi-icon ${stats.newAlerts.length > 0 ? 'danger' : 'warn'}`}>
                <Icon name="alert-triangle" size={15} />
              </span>
            </div>
            <div className={`dash-kpi-value ms-tabular ${stats.newAlerts.length > 0 ? 'tone-text-danger' : ''}`}>
              {stats.newAlerts.length} <span className="dash-kpi-denom">Aktif</span>
            </div>
            <div className="dash-kpi-sub ms-tabular">
              Kritis {stats.alertCounts?.critical ?? 0} · Tinggi {stats.alertCounts?.high ?? 0} · Sedang {stats.alertCounts?.medium ?? 0}
            </div>
          </div>

          <div className="dash-kpi-card">
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">Getaran (SW-420)</span>
              <span className="dash-kpi-icon warn"><Icon name="activity" size={15} /></span>
            </div>
            <div className="dash-kpi-value ms-tabular">
              {stats.vibrationHelms} <span className="dash-kpi-denom">Helm</span>
            </div>
            <div className="dash-kpi-sub ms-tabular">
              Avg {stats.avgs.vibration} · Max {Number(stats.vibrationMax).toFixed(0)}
            </div>
          </div>
        </section>

        <div className="map-terminal-container dash-bento-row">
          <Card className="map-section">
            <div className="stat-header with-actions">
              <h3><span className="card-icon"><Icon name="map" size={18} /></span> Live Map Tracking</h3>
              <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
                {globalDanger && !isAlarmMuted && (
                  <button 
                    type="button" 
                    className="action-btn danger" 
                    onClick={() => setShowMuteConfirm(true)}
                    style={{ padding: '4px 10px', fontSize: '0.8rem', animation: 'dashPulseDanger 1.8s infinite' }}
                  >
                    <Icon name="bell-off" size={14} /> Matikan Alarm
                  </button>
                )}
                <div className="map-status-badge" style={{background: 'rgba(62, 207, 110, 0.2)', padding: '4px 8px', borderRadius: '4px', fontSize: '0.8rem', color: '#3ecf6e'}}>Live</div>
                
                {/* Mobile Fullscreen Toggle Button */}
                <button
                  type="button"
                  className="action-btn map-fullscreen-btn"
                  onClick={() => setIsMobileMapFullscreen(true)}
                  title="Layar Penuh (Fullscreen)"
                >
                  <Icon name="maximize" size={14} />
                </button>
              </div>
            </div>
            <div ref={mapRef} className="map-live"></div>

            <div className="map-status">
              <div className="status-item">
                <span style={{color: 'var(--text-secondary)'}}>Total Stasiun:</span> <span style={{color: 'var(--ink)', fontWeight: 'bold'}}>{mapData.length}</span>
              </div>
              <div className="status-item">
                <span style={{color: 'var(--text-secondary)'}}>Zone Status:</span> <span style={{color: 'var(--success)', fontWeight: 'bold'}}>Secure</span>
              </div>
            </div>
          </Card>

          {/* Dedicated Fullscreen Map Portal Modal for Mobile Focus */}
          <MobileMapFullscreenModal
            isOpen={isMobileMapFullscreen}
            onClose={() => setIsMobileMapFullscreen(false)}
            mapImage={mapImage}
            mapBounds={mapBounds}
            mapData={mapData}
            nodeToUsersMap={nodeToUsersMap}
            terminalMessages={terminalMessages}
          />
          
          <Card className="terminal-section">
            <div className="stat-header with-actions">
              <h3><span className="card-icon"><Icon name="bell" size={18} /></span> Live Feed</h3>
              <button
                type="button"
                className={`feed-autoscroll-btn ${feedAutoScroll ? 'on' : ''}`}
                onClick={() => {
                  setFeedAutoScroll(v => {
                    const next = !v;
                    if (next && terminalRef.current) {
                      isUserScrolling.current = false;
                      terminalRef.current.scrollTop = 0;
                    }
                    return next;
                  });
                }}
                aria-pressed={feedAutoScroll}
                aria-label="Auto scroll live feed"
                title={`Auto scroll: ${feedAutoScroll ? 'On' : 'Off'}`}
              >
                <Icon name="arrow-down" size={16} className={feedAutoScroll ? 'rotate-icon' : ''} />
              </button>
            </div>
            <div className="notifications-container" ref={terminalRef} onScroll={handleTerminalScroll}>
              {hasNewMessages && (
                <button 
                  className="jump-to-latest-btn" 
                  onClick={() => {
                    terminalRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                    setHasNewMessages(false);
                    isUserScrolling.current = false;
                  }}
                >
                  <Icon name="arrow-down" size={14} /> Pesan Baru
                </button>
              )}
              {terminalMessages.map((msg) => {
                let iconElement = <Icon name="info" size={12} />;
                if (msg.type === 'alert' || msg.type === 'error') iconElement = <Icon name="alert-triangle" size={12} />;
                else if (msg.type === 'warning') iconElement = <Icon name="alert-circle" size={12} />;
                else if (msg.type === 'aman' || msg.type === 'ok') iconElement = <Icon name="check-circle" size={12} />;
                else if (msg.type === 'data' || msg.type === 'env' || msg.type === 'sensor') iconElement = <Icon name="activity" size={12} />;
                else if (msg.type === 'time') iconElement = <Icon name="clock" size={12} />;
                else if (msg.type === 'status') iconElement = <Icon name="user" size={12} />;

                return (
                  <div key={msg.id} className={`feed-notification-card ${msg.type}`}>
                    <div className="feed-notification-icon-wrapper">
                      {iconElement}
                    </div>
                    <div className="feed-notification-content">
                      <span className="feed-notification-message">{msg.message}</span>
                      <span className="feed-notification-time">{msg.time}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {selectedNodeDetail && selectedNodeSummary && (
          typeof document !== 'undefined' && createPortal(
            <div className="node-detail-overlay" role="dialog" aria-modal="true" onClick={() => { setSelectedNodeDetail(null); setRecapSelectedRow(null); }}>
              <div className="node-detail-modal" onClick={e => e.stopPropagation()}>
                <Card className="node-detail-panel" role="region" aria-label="Detail node" style={{maxHeight: '90vh', display: 'flex', flexDirection: 'column'}}>
                  {recapSelectedRow ? (
                    <div style={{display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden'}}>
                      <div className="node-detail-head">
                        <div className="node-detail-title" style={{color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px'}}>
                          <Icon name="edit" size={16} />
                          <span>Recap Uji LoRa</span>
                        </div>
                        <button type="button" className="node-detail-close" onClick={() => setRecapSelectedRow(null)} aria-label="Kembali ke detail node" style={{fontSize: '18px'}}>
                          ←
                        </button>
                      </div>
                      
                      <div className="node-detail-sub" style={{marginBottom: '12px'}}>
                        Merekam <b>{recapSelectedRow.name} (ID: #{recapSelectedRow.helmId})</b> pada Node #{recapSelectedRow.rawUser?.node ?? recapSelectedRow.rawUser?.node_id}.
                      </div>

                      <div className="scrollable-array" style={{flex: 1, overflowY: 'auto', paddingRight: '4px', marginBottom: '12px', fontSize: '13px'}}>
                        {recapError && (
                          <div style={{background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#ef4444', padding: '10px', borderRadius: '6px', fontSize: '13px', marginBottom: '14px'}}>
                            {recapError}
                          </div>
                        )}

                        {/* Kategori */}
                        <div style={{marginBottom: '14px'}}>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '6px', letterSpacing: '0.05em'}}>KATEGORI / GRUP</label>
                          <div style={{display: 'flex', gap: '8px'}}>
                            {!recapShowAddCat ? (
                              <>
                                <CustomSelect
                                  value={recapSelectedCatId}
                                  onChange={val => setRecapSelectedCatId(val)}
                                  options={recapCategories.map(cat => ({ value: String(cat.id), label: cat.name }))}
                                  placeholder="-- Pilih Kategori --"
                                  style={{ flex: 1 }}
                                />
                                <button
                                  type="button"
                                  onClick={() => setRecapShowAddCat(true)}
                                  style={{padding: '8px 12px', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--amber)', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', display: 'flex', alignItems: 'center'}}
                                  title="Tambah Kategori Baru"
                                >
                                  <Icon name="plus" size={14} />
                                </button>
                              </>
                            ) : (
                              <>
                                <input
                                  type="text"
                                  placeholder="Nama kategori baru..."
                                  value={recapNewCatName}
                                  onChange={e => setRecapNewCatName(e.target.value)}
                                  style={{flex: 1, padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', fontSize: '13px'}}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={handleAddRecapCategory}
                                  style={{padding: '8px 12px', background: 'var(--safety-dim)', border: '1px solid var(--safety-line)', color: 'var(--safety)', borderRadius: '6px', cursor: 'pointer', fontSize: '13px'}}
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setRecapShowAddCat(false); setRecapNewCatName(''); }}
                                  style={{padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink-dim)', cursor: 'pointer', fontSize: '13px'}}
                                >
                                  Batal
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Jarak */}
                        <div style={{marginBottom: '14px'}}>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '6px', letterSpacing: '0.05em'}}>JARAK TRANSMISI</label>
                          <input
                            type="text"
                            placeholder="Contoh: 100m, 50m, dll."
                            value={recapDistance}
                            onChange={e => setRecapDistance(e.target.value)}
                            style={{width: '100%', padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', fontSize: '13px'}}
                            required
                          />
                        </div>

                        {/* Judul Percobaan Dropdown */}
                        <div style={{marginBottom: '14px'}}>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '6px', letterSpacing: '0.05em'}}>JUDUL PERCOBAAN</label>
                          <CustomSelect
                            value={recapTitle}
                            onChange={val => setRecapTitle(val)}
                            options={Array.from({ length: 5 }, (_, i) => `Percobaan ${i + 1}`).map(opt => ({ value: opt, label: opt }))}
                            placeholder="-- Pilih Percobaan --"
                          />
                        </div>

                        {/* Deskripsi */}
                        <div style={{marginBottom: '14px'}}>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '6px', letterSpacing: '0.05em'}}>DESKRIPSI (OPSIONAL)</label>
                          <textarea
                            placeholder="Contoh: Repeater diletakkan pada jarak 50m"
                            value={recapDescription}
                            onChange={e => setRecapDescription(e.target.value)}
                            rows={2}
                            style={{width: '100%', padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', fontSize: '13px', fontFamily: 'var(--font-ui)', resize: 'vertical'}}
                          />
                        </div>

                        {/* Preview Telemetri */}
                        <div style={{background: 'var(--bg-void)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px'}}>
                          <div style={{fontSize: '10px', fontWeight: '600', color: 'var(--amber)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.05em'}}>Pratinjau Telemetri saat ini</div>
                          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: '12px', fontFamily: 'var(--font-mono)'}}>
                            <div>RSSI Node: <strong style={{color: 'var(--info)'}}>{formatDbmValue(recapSelectedRow.rssi)}</strong></div>
                            <div>RSSI GW: <strong style={{color: 'var(--info)'}}>{formatDbmValue(recapSelectedRow.rssi_gateway)}</strong></div>
                            <div>Gas CO: <strong>{recapSelectedRow.rawUser?.mq7_ppm ?? 0} ppm</strong></div>
                            <div>Gas CH₄: <strong>{recapSelectedRow.rawUser?.mq4_ppm ?? 0} ppm</strong></div>
                            <div>Gas LPG: <strong>{recapSelectedRow.rawUser?.mq2_ppm ?? 0} ppm</strong></div>
                            <div>Paket Data: <strong style={{color: 'var(--warning)'}}>{recapSelectedRow.totalData ?? 0}</strong></div>
                            <div>SOS Status: <strong style={{color: recapSelectedRow.rawUser?.sos ? 'var(--danger)' : 'var(--success)'}}>{recapSelectedRow.rawUser?.sos ? 'AKTIF' : 'AMAN'}</strong></div>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div style={{display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-color)', paddingTop: '12px'}}>
                        <button
                          type="button"
                          className="confirm-btn"
                          onClick={() => setRecapSelectedRow(null)}
                          disabled={recapSaving}
                          style={{padding: '8px 16px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', cursor: 'pointer', fontSize: '13px'}}
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          className="confirm-btn primary neon-btn"
                          onClick={handleSaveRecap}
                          disabled={recapSaving}
                          style={{padding: '8px 16px', background: 'var(--amber)', border: 'none', borderRadius: '6px', color: '#000', cursor: 'pointer', fontSize: '13px', fontWeight: '600'}}
                        >
                          {recapSaving ? 'Menyimpan...' : 'Simpan Rekap'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="node-detail-head">
                        <div className="node-detail-title"><Icon name="radio" size={16} /> {selectedNodeSummary.node?.name || `Node ${selectedNodeSummary.node?.id ?? ''}`}</div>
                        <button type="button" className="node-detail-close" onClick={() => setSelectedNodeDetail(null)} aria-label="Tutup detail node">
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                      <div className="node-detail-sub">
                        ID Node: <b>#{String(selectedNodeSummary.node?.id ?? '')}</b> • Update: <b>{selectedNodeSummary.now.toLocaleTimeString()}</b>
                      </div>
                      
                      <div className="node-detail-badges">
                        <div className="node-detail-kpi chip-total">
                          <span className="k">Total Helms</span>
                          <span className="v">{selectedNodeSummary.counts.total}</span>
                        </div>
                        <div className="node-detail-kpi chip-ok">
                          <span className="k">Active</span>
                          <span className="v">{selectedNodeSummary.counts.active}</span>
                        </div>
                        <div className="node-detail-kpi chip-off">
                          <span className="k">Offline</span>
                          <span className="v">{selectedNodeSummary.counts.offline}</span>
                        </div>
                        <div className="node-detail-kpi chip-warn">
                          <span className="k">Warning</span>
                          <span className="v">{selectedNodeSummary.counts.warn}</span>
                        </div>
                        <div className="node-detail-kpi chip-danger">
                          <span className="k">Urgent</span>
                          <span className="v">{selectedNodeSummary.counts.urgent}</span>
                        </div>
                      </div>

                      <div className="node-detail-list-wrapper">
                        <div className="node-detail-list">
                          {selectedNodeSummary.rows.length === 0 ? (
                            <div className="node-detail-empty">Tidak ada helm pada node ini.</div>
                          ) : (
                            selectedNodeSummary.rows.map(r => (
                              <div key={`${String(r.helmId)}-${String(r.name)}`} className="node-detail-row">
                                <div className="node-detail-row-main">
                                  <div className="node-detail-row-name">
                                    {r.name} <span className="node-detail-row-id">({String(r.helmId)})</span>
                                  </div>
                                  <div className="node-detail-row-meta">
                                    <span className={`node-detail-pill ${r.pillClass}`}>{r.statusLabel}</span>
                                    <span className="node-detail-sep">•</span>
                                    <span>Gas: <span className={r.gasClass}><b>{r.gasStatus}</b></span></span>
                                    <span className="node-detail-sep">•</span>
                                    <span>SOS: <span className={r.sosClass}><b>{r.sosStatus}</b></span></span>
                                    <span className="node-detail-sep">•</span>
                                    <span>RSSI A (Node): <b>{formatDbmValue(r.rssi)}</b></span>
                                    <span className="node-detail-sep">•</span>
                                    <span>RSSI B (GW): <b>{formatDbmValue(r.rssi_gateway)}</b></span>
                                    <span className="node-detail-sep">•</span>
                                    <span>
                                      Paket: <b>{formatPacketCount(r.totalData)}</b>
                                      {(userRole === 'admin' || userRole === 'editor') && (
                                        <button
                                          type="button"
                                          onClick={() => handleResetPackets(r.helmId)}
                                          style={{
                                            background: 'rgba(239, 68, 68, 0.1)',
                                            border: '1px solid rgba(239, 68, 68, 0.25)',
                                            color: '#ff4d4d',
                                            marginLeft: '8px',
                                            padding: '2px 8px',
                                            borderRadius: '4px',
                                            cursor: 'pointer',
                                            fontSize: '10px',
                                            fontWeight: '600',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.05em',
                                            transition: 'all 0.2s var(--ease)',
                                            verticalAlign: 'middle',
                                            lineHeight: '1.2'
                                          }}
                                          onMouseEnter={(e) => {
                                            e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)';
                                            e.currentTarget.style.border = '1px solid rgba(239, 68, 68, 0.4)';
                                            e.currentTarget.style.color = '#ff6666';
                                          }}
                                          onMouseLeave={(e) => {
                                            e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
                                            e.currentTarget.style.border = '1px solid rgba(239, 68, 68, 0.25)';
                                            e.currentTarget.style.color = '#ff4d4d';
                                          }}
                                          title="Reset counter paket helm ini ke 0"
                                        >
                                          <Icon name="refresh" size={10} />
                                          <span>Reset</span>
                                        </button>
                                      )}
                                    </span>
                                    <span className="node-detail-sep">•</span>
                                    <span><Icon name="clock" size={12} /> <b>{r.lastUpdate}</b></span>
                                  </div>
                                </div>
                                <div className="node-detail-row-icons" style={{display: 'flex', alignItems: 'center', gap: '12px'}}>
                                  {r.icons}
                                  {(userRole === 'admin' || userRole === 'editor') && (
                                    <button
                                      type="button"
                                      className="node-recap-action-btn"
                                      onClick={() => handleOpenRecap(r)}
                                      title="Rekap Telemetri Uji LoRa"
                                      style={{
                                        background: 'var(--amber-dim)',
                                        border: '1px solid var(--amber-line)',
                                        color: 'var(--amber)',
                                        padding: '3px 8px',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontSize: '11px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '3px',
                                        fontWeight: '500',
                                        transition: 'all 0.2s var(--ease)'
                                      }}
                                    >
                                      <Icon name="plus" size={10} />
                                      <span>Recap</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </Card>
              </div>
            </div>,
            document.body
          )
        )}



        <div className="bottom-section">
          <Card className="gas-trend-card">
            <GasTrendLineChart
              rows={gasRowsForChart}
              sensorKey={gasChartSensorKey}
              rangeId={gasChartRangeId}
              nodeId={gasChartNodeId}
              onSensorKeyChange={setGasChartSensorKey}
              onRangeIdChange={setGasChartRangeId}
              onNodeIdChange={setGasChartNodeId}
              onInteractingChange={setPauseAutoRefresh}
              userOptions={gasUserOptions}
              title="Tren Gas Real-Time"
              isRawMode={isRawMode}
            />
          </Card>
        </div>

        {/* Compact Horizontal 5-Sensor Summary Strip */}
        <section className="dash-gas-strip-card" aria-label="Rata-rata 5 Sensor Gas">
          <div className="dash-gas-strip-head">
            <div className="dash-gas-strip-title">
              <Icon name="activity" size={15} />
              <span>Rata-rata 5 Sensor Gas</span>
              <span className={`dash-gas-status-pill tone-${areaTone}`}>{areaLabel}</span>
            </div>
            <div className="gas-type-switcher">
              <button
                type="button"
                className={`switcher-btn ${!isRawMode ? 'active' : ''}`}
                onClick={() => setIsRawMode(false)}
              >
                PPM
              </button>
              <button
                type="button"
                className={`switcher-btn ${isRawMode ? 'active' : ''}`}
                onClick={() => setIsRawMode(true)}
              >
                Volt
              </button>
            </div>
          </div>

          <div className="dash-gas-strip-grid">
            {(activeGasInfo?.perGas || []).map((g) => {
              const tone = Number(g.ratio) >= 1 ? 'danger' : Number(g.ratio) >= 0.6 ? 'warn' : 'ok';
              return (
                <div key={g.key} className={`dash-gas-tile tone-${tone}`}>
                  <span className="dgt-name">{g.label}</span>
                  <strong className="dgt-val ms-tabular">
                    {(Number(g.avg) || 0).toFixed(2)} <span className="dgt-unit">{activeUnit}</span>
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="dashboard-panels">
        {activeTab === 'history' && (
          typeof document !== 'undefined' && createPortal(
            <div className="history-overlay" role="dialog" aria-modal="true" onClick={closeTab}>
              <div className="history-modal" onClick={e => e.stopPropagation()}>
                <div className="tab-header history-tab-header">
                  <div className="history-header-title-group">
                    <button
                      type="button"
                      className="history-mobile-close-btn"
                      onClick={closeTab}
                      title="Kembali ke Dasbor Utama"
                    >
                      <Icon name="arrow-down" size={12} style={{ transform: 'rotate(90deg)', marginRight: 4 }} />
                      <span>Dasbor</span>
                    </button>
                    <span className="history-header-icon"><Icon name="clock" size={18} /></span>
                    <div>
                      <h3 style={{margin: 0}}>Pusat Riwayat Telemetri</h3>
                      <span className="history-subtitle">Arsip & Snapshot Telemetri Tambang</span>
                  </div>
                  
                  {/* Mode Switcher */}
                  <div className="history-mode-switcher" style={{display: 'flex', background: 'var(--bg-void)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)', margin: '0 16px'}}>
                    <button
                      type="button"
                      onClick={() => setHistoryMode('snapshots')}
                      style={{
                        padding: '6px 16px',
                        background: historyMode === 'snapshots' ? 'var(--amber)' : 'transparent',
                        color: historyMode === 'snapshots' ? '#000' : 'var(--ink-dim)',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: '600',
                        transition: 'all 0.2s var(--ease)'
                      }}
                    >
                      Snapshot & Arsip
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryMode('recap');
                        fetchHistoryRecapCats();
                      }}
                      style={{
                        padding: '6px 16px',
                        background: historyMode === 'recap' ? 'var(--amber)' : 'transparent',
                        color: historyMode === 'recap' ? '#000' : 'var(--ink-dim)',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: '600',
                        transition: 'all 0.2s var(--ease)'
                      }}
                    >
                      Rekap Uji LoRa
                    </button>
                  </div>
                </div>

                <div className="history-actions">
                  {historyMode === 'snapshots' ? (
                    <>
                      <button
                        type="button"
                        className="history-btn primary neon-btn"
                        onClick={() => {
                          const newSnapshot = {
                            id: `snap-${Date.now()}`,
                            createdAt: new Date().toISOString(),
                            selection: {
                              rangeId: 'Live',
                              nodeId: 'all',
                              sensorKey: 'all'
                            },
                            data: {
                              users: (users || []).map(u => ({ ...u })),
                              sensorData: (sensorData || []).slice(0, 300),
                              notifications: (notifications || []).slice(0, 50),
                              alerts: (alerts || []).slice(0, 50),
                              mapData: (mapData || []).slice()
                            }
                          };
                          const updated = [newSnapshot, ...(historySnapshots || [])];
                          saveHistorySnapshots(updated);
                          setHistorySelectedId(newSnapshot.id);
                          setHistoryActiveSub('summary');
                          pushNotification('Snapshot telemetri baru berhasil disimpan!', 'aman');
                        }}
                        title="Ambil & simpan kondisi data telemetri saat ini ke arsip riwayat"
                      >
                        <Icon name="plus" size={14} /> <span>Simpan Snapshot</span>
                      </button>
                      <button
                        type="button"
                        className="history-btn secondary"
                        onClick={() => {
                          if (!selectedHistory) return;
                          // Set default range from snapshot metadata
                          const ts = selectedHistory.createdAt ? new Date(selectedHistory.createdAt) : new Date();
                          const fromDate = new Date(ts.getTime() - 3600000).toISOString().slice(0, 16); // 1h ago
                          const toDate = ts.toISOString().slice(0, 16);
                          setExportRange({ from: fromDate, to: toDate });
                          setShowExportModal(true);
                        }}
                        disabled={!selectedHistory || historyLoading}
                      >
                        <Icon name="download" size={14} /> <span>Ekspor Data</span>
                      </button>
                      <button
                        type="button"
                        className="history-btn danger"
                        onClick={() => {
                          if (!canClearHistory) {
                            pushNotification('Hanya admin atau editor yang dapat menghapus riwayat.', 'warning');
                            return;
                          }
                          if (!historySnapshots || historySnapshots.length === 0) {
                            pushNotification('Tidak ada riwayat untuk dihapus.', 'info');
                            return;
                          }
                          if (!historyClearArmed) {
                            setHistoryClearArmed(true);
                            if (historyClearTimerRef.current) clearTimeout(historyClearTimerRef.current);
                            historyClearTimerRef.current = setTimeout(() => {
                              setHistoryClearArmed(false);
                              historyClearTimerRef.current = null;
                            }, 6000);
                            return;
                          }
                          saveHistorySnapshots([]);
                          setHistorySelectedId('');
                          pushNotification('Riwayat berhasil dihapus.', 'info');
                          setHistoryClearArmed(false);
                          if (historyClearTimerRef.current) {
                            clearTimeout(historyClearTimerRef.current);
                            historyClearTimerRef.current = null;
                          }
                        }}
                        disabled={historyLoading || !canClearHistory}
                        title={canClearHistory ? 'Hapus seluruh riwayat' : 'Hanya admin atau editor yang dapat menghapus riwayat'}
                      >
                        Hapus Riwayat
                      </button>
                      <button
                        type="button"
                        className="history-mobile-drawer-toggle"
                        onClick={() => setHistoryMobileDrawerOpen(!historyMobileDrawerOpen)}
                        title="Buka Menu & Navigasi Kategori Riwayat"
                      >
                        <span>Menu</span>
                      </button>
                    </>
                  ) : (
                    <>
                      {/* No special history actions in header for recap mode */}
                    </>
                  )}
                  <button className="close-btn" onClick={closeTab} aria-label="Tutup"><Icon name="x" size={14} /></button>
                </div>
              </div>

              {/* Side Drawer Navigation Panel (Mobile < 768px) */}
              {historyMobileDrawerOpen && (
                <div className="history-drawer-overlay" onClick={() => setHistoryMobileDrawerOpen(false)}>
                  <div className="history-drawer-panel" onClick={e => e.stopPropagation()}>
                    <div className="history-drawer-header">
                      <div>
                        <div className="history-drawer-title">Navigasi Kategori</div>
                        <div className="history-drawer-sub">Riwayat Telemetri Tambang</div>
                      </div>
                      <button
                        type="button"
                        className="history-drawer-close-btn"
                        onClick={() => setHistoryMobileDrawerOpen(false)}
                        aria-label="Tutup drawer"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>

                    <div className="history-drawer-section">
                      <div className="history-drawer-section-title">KATEGORI SUBTAB</div>
                      <div className="history-drawer-nav-list">
                        {[
                          { id: 'summary', label: 'Ringkasan Telemetri' },
                          { id: 'users', label: 'Pekerja & Helm' },
                          { id: 'sensor', label: 'Data Sensor History' },
                          { id: 'notifications', label: 'Log Notifikasi' },
                          { id: 'alerts', label: 'Log Alert Keselamatan' },
                          { id: 'map', label: 'Tampilan Peta Tambang' },
                        ].map(t => (
                          <button
                            key={t.id}
                            type="button"
                            className={`history-drawer-nav-item ${historyActiveSub === t.id ? 'active' : ''}`}
                            onClick={() => {
                              setHistoryActiveSub(t.id);
                              setHistoryMobileDrawerOpen(false);
                            }}
                            disabled={!selectedHistory}
                          >
                            <span>{t.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="history-drawer-section">
                      <div className="history-drawer-section-title">AKSI TELEMETRI</div>
                      <div className="history-drawer-actions">
                        <button
                          type="button"
                          className="history-btn primary neon-btn"
                          onClick={() => {
                            const newSnapshot = {
                              id: `snap-${Date.now()}`,
                              createdAt: new Date().toISOString(),
                              selection: { rangeId: 'Live', nodeId: 'all', sensorKey: 'all' },
                              data: {
                                users: (users || []).map(u => ({ ...u })),
                                sensorData: (sensorData || []).slice(0, 300),
                                notifications: (notifications || []).slice(0, 50),
                                alerts: (alerts || []).slice(0, 50),
                                mapData: (mapData || []).slice()
                              }
                            };
                            const updated = [newSnapshot, ...(historySnapshots || [])];
                            saveHistorySnapshots(updated);
                            setHistorySelectedId(newSnapshot.id);
                            setHistoryActiveSub('summary');
                            setHistoryMobileDrawerOpen(false);
                            pushNotification('Snapshot telemetri baru berhasil disimpan!', 'aman');
                          }}
                        >
                          <Icon name="plus" size={14} /> <span>Simpan Snapshot Baru</span>
                        </button>
                        <button
                          type="button"
                          className="history-btn secondary"
                          onClick={() => {
                            if (!selectedHistory) return;
                            const ts = selectedHistory.createdAt ? new Date(selectedHistory.createdAt) : new Date();
                            const fromDate = new Date(ts.getTime() - 3600000).toISOString().slice(0, 16);
                            const toDate = ts.toISOString().slice(0, 16);
                            setExportRange({ from: fromDate, to: toDate });
                            setShowExportModal(true);
                            setHistoryMobileDrawerOpen(false);
                          }}
                          disabled={!selectedHistory || historyLoading}
                        >
                          <Icon name="download" size={14} /> <span>Ekspor Data</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {historyClearArmed && canClearHistory && (
                <div className="history-confirm-float" role="alertdialog" aria-modal="false" aria-label="Konfirmasi hapus riwayat">
                  <div className="history-confirm-title">Konfirmasi Hapus Riwayat</div>
                  <div className="history-confirm-text">Semua snapshot riwayat akan dihapus permanen.</div>
                  <div className="history-confirm-actions">
                    <button
                      type="button"
                      className="history-btn danger"
                      onClick={() => {
                        saveHistorySnapshots([]);
                        setHistorySelectedId('');
                        setHistoryClearArmed(false);
                        pushNotification('Riwayat berhasil dihapus.', 'info');
                        if (historyClearTimerRef.current) {
                          clearTimeout(historyClearTimerRef.current);
                          historyClearTimerRef.current = null;
                        }
                      }}
                    >
                      Hapus
                    </button>
                    <button
                      type="button"
                      className="history-btn"
                      onClick={() => {
                        setHistoryClearArmed(false);
                        if (historyClearTimerRef.current) {
                          clearTimeout(historyClearTimerRef.current);
                          historyClearTimerRef.current = null;
                        }
                      }}
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
  
              {historyMode === 'snapshots' && (
                <div className={`history-shell ${selectedHistory ? 'has-selected' : 'no-selected'}`}>
                <div className="history-list">
                  <div className="history-list-title">
                    <span>Daftar Snapshot</span>
                    <button
                      type="button"
                      className="history-sort"
                      onClick={() => setHistorySortOrder(v => (v === 'asc' ? 'desc' : 'asc'))}
                      title={`Urutkan: ${historySortOrder === 'asc' ? 'Terlama' : 'Terbaru'}`}
                    >
                      {historySortOrder === 'asc' ? '↑' : '↓'}
                    </button>
                  </div>
                  <div className="history-list-scroll">
                    <div className="history-search">
                      <input
                        value={historySearch}
                        onChange={e => setHistorySearch(e.target.value)}
                        placeholder="Cari timestamp / range / node"
                        aria-label="Cari riwayat"
                      />
                    </div>
  
                    <div className="history-timeline-container" style={{padding: '0 4px'}}>
                      {(sortedHistorySnapshots || []).map(s => (
                        <button
                          key={s.id}
                          type="button"
                          className={`history-item ${String(historyActiveId) === String(s.id) ? 'active' : ''}`}
                          onClick={() => {
                            setHistorySelectedId(String(s.id));
                            setHistoryActiveSub('summary');
                          }}
                          style={{width: '100%', marginBottom: '8px', marginLeft: 0}}
                        >
                          <div className="t">{fmtFullTs(s.createdAt)}</div>
                          <div className="m">
                            <span className="history-tag-pill">{s?.selection?.rangeId || 'Live'}</span>
                            <span>·</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="users" size={12} /> {(s?.data?.users || []).length}</span>
                            <span>·</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="activity" size={12} /> {(s?.data?.sensorData || []).length}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                    {(!sortedHistorySnapshots || sortedHistorySnapshots.length === 0) && (
                      <div className="history-empty">Belum ada snapshot riwayat. Tekan "Simpan Snapshot" untuk menyimpan kondisi telemetri saat ini.</div>
                    )}
                  </div>
                </div>
  
                <div className="history-main">
                  {selectedHistory && (
                    <div className="history-detail-topbar">
                      <button
                        type="button"
                        className="history-back-nav-btn"
                        onClick={() => {
                          if (historyActiveSub !== 'summary') {
                            setHistoryActiveSub('summary');
                          } else {
                            setHistorySelectedId('');
                          }
                        }}
                        title="Kembali ke bagian sebelumnya"
                      >
                        <Icon name="arrow-down" size={12} style={{ transform: 'rotate(90deg)', marginRight: 4 }} />
                        <span>{historyActiveSub !== 'summary' ? '← Kembali ke Ringkasan' : '← Kembali ke Daftar'}</span>
                      </button>
                      <div className="history-detail-title-pill">
                        ARSIP: <strong>{fmtFullTs(selectedHistory.createdAt)}</strong>
                      </div>
                    </div>
                  )}

                  <div className="history-subtabs">
                    {[
                      { id: 'summary', label: 'Ringkasan' },
                      { id: 'users', label: 'Pekerja & Helm' },
                      { id: 'sensor', label: 'Data Sensor' },
                      { id: 'notifications', label: 'Notifikasi' },
                      { id: 'alerts', label: 'Log Alert' },
                      { id: 'map', label: 'Tampilan Peta' },
                    ].map(t => (
                      <button
                        key={t.id}
                        type="button"
                        className={`history-subtab ${historyActiveSub === t.id ? 'active' : ''}`}
                        onClick={() => setHistoryActiveSub(t.id)}
                        disabled={!selectedHistory}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* Floating Action Button (FAB) for Quick Snapshot */}
                  <button
                    type="button"
                    className="history-fab-btn"
                    onClick={() => {
                      const newSnapshot = {
                        id: `snap-${Date.now()}`,
                        createdAt: new Date().toISOString(),
                        selection: { rangeId: 'Live', nodeId: 'all', sensorKey: 'all' },
                        data: {
                          users: (users || []).map(u => ({ ...u })),
                          sensorData: (sensorData || []).slice(0, 300),
                          notifications: (notifications || []).slice(0, 50),
                          alerts: (alerts || []).slice(0, 50),
                          mapData: (mapData || []).slice()
                        }
                      };
                      const updated = [newSnapshot, ...(historySnapshots || [])];
                      saveHistorySnapshots(updated);
                      setHistorySelectedId(newSnapshot.id);
                      setHistoryActiveSub('summary');
                      pushNotification('Snapshot telemetri baru berhasil disimpan!', 'aman');
                    }}
                    title="Simpan Snapshot Baru Instan"
                  >
                    <Icon name="plus" size={20} />
                  </button>
  
                  {historyError && <div className="history-error">{historyError}</div>}
  
                  {!selectedHistory && !historyLoading && (
                    <div className="history-placeholder">
                      <Icon name="clock" size={32} style={{ opacity: 0.4, marginBottom: 12 }} />
                      <div>Pilih salah satu snapshot dari daftar di sebelah kiri untuk melihat rincian arsip telemetri.</div>
                    </div>
                  )}
  
                  {selectedHistory && (
                    <div className="history-content">
                      {historyActiveSub === 'summary' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                          <div className="history-tab-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(232, 230, 220, 0.03)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(232, 230, 220, 0.08)' }}>
                            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="download" size={14} /> Ekspor Snapshot Lengkap
                            </span>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button 
                                className="history-mini" 
                                onClick={() => exportFullSnapshotDirect('pdf')}
                                style={{ background: 'var(--amber)', color: '#000', border: 'none', fontWeight: 'bold' }}
                                title="Unduh laporan lengkap dalam format PDF"
                              >
                                Unduh PDF
                              </button>
                              <button 
                                className="history-mini" 
                                onClick={() => exportFullSnapshotDirect('json')}
                                style={{ background: 'rgba(232,230,220,0.1)' }}
                                title="Unduh data snapshot lengkap dalam format JSON"
                              >
                                Ekspor JSON
                              </button>
                            </div>
                          </div>
                          <div className="history-grid">
                            <div className="history-card">
                              <div className="h">Timestamp</div>
                              <div className="v">{fmtFullTs(selectedHistory.createdAt)}</div>
                              <div className="s">Snapshot dibuat</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Range</div>
                              <div className="v">{selectedHistory?.selection?.rangeId || '-'}</div>
                              <div className="s">Dropdown waktu</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Helm</div>
                              <div className="v">{selectedHistory?.selection?.nodeId || 'all'}</div>
                              <div className="s">Dropdown helm</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Sensor</div>
                              <div className="v">{selectedHistory?.selection?.sensorKey || '-'}</div>
                              <div className="s">Dropdown gas</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Users</div>
                              <div className="v">{(selectedHistory?.data?.users || []).length}</div>
                              <div className="s">Total user tersimpan</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Sensor Rows</div>
                              <div className="v">{(selectedHistory?.data?.sensorData || []).length}</div>
                              <div className="s">Jumlah baris sensor</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Notif</div>
                              <div className="v">{(selectedHistory?.data?.notifications || []).length}</div>
                              <div className="s">Terakhir</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Alerts</div>
                              <div className="v">{(selectedHistory?.data?.alerts || []).length}</div>
                              <div className="s">Aktif</div>
                            </div>
                          </div>
                        </div>
                      )}
  
                      {historyActiveSub === 'users' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%' }}>
                          <div className="history-tab-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(232, 230, 220, 0.03)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(232, 230, 220, 0.08)' }}>
                            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="download" size={14} /> Ekspor Data Pekerja
                            </span>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="history-mini" onClick={() => exportUsersSnapshot('csv')}>Ekspor CSV</button>
                              <button className="history-mini" onClick={() => exportUsersSnapshot('json')}>Ekspor JSON</button>
                            </div>
                          </div>
                          <div className="history-table-wrapper scrollable-array" style={{ flex: 1 }}>
                            <div className="history-table">
                              <div className="history-table-head">
                                <span>Node</span>
                                <span>Nama</span>
                                <span>Last Data</span>
                                <span>RSSI</span>
                              </div>
                              <div className="history-table-body">
                                {(selectedHistory?.data?.users || []).map(u => (
                                  <div key={u.id ?? `${u.node || u.node_id}-${u.name}`} className="history-row">
                                    <span className="mono">{(u?.node || u?.node_id) ?? '-'}</span>
                                    <span>{getUserDisplayName(u)}</span>
                                    <span className="muted">{u?.last_data_time ? fmtFullTs(u.last_data_time) : '-'}</span>
                                    <span>{formatDbmValue(u?.rssi_node || u?.rssi)}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
  
                      {historyActiveSub === 'sensor' && (() => {
                        const fromMs = sensorFrom ? new Date(sensorFrom).getTime() : null;
                        const toMs = sensorTo ? new Date(sensorTo).getTime() : null;
                        const rows = dbSensorData !== null ? dbSensorData : (selectedHistory?.data?.sensorData || []).slice();
                        const filtered = rows.filter(r => {
                          const ts = r?.timestamp ? new Date(r.timestamp).getTime() : NaN;
                          if (!Number.isFinite(ts)) return false;
                          if (fromMs != null && Number.isFinite(fromMs) && ts < fromMs) return false;
                          if (toMs != null && Number.isFinite(toMs) && ts > toMs) return false;
                          return true;
                        });
                        filtered.sort((a, b) => {
                          const ta = new Date(a.timestamp).getTime();
                          const tb = new Date(b.timestamp).getTime();
                          return sensorSortOrder === 'asc' ? ta - tb : tb - ta;
                        });
                        const limited = filtered.slice(0, 300);
                        const hasReceiver = limited.some(r => r?.first_receiver_node || r?.first_receiver_node_id);
                        const tableGridStyle = !hasReceiver ? { gridTemplateColumns: '160px 60px repeat(5, 70px) 80px 80px 80px 100px', minWidth: '910px' } : undefined;

                        return (
                          <>
                            <div className="history-filterbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                                <div className="f">
                                  <span className="k">Dari</span>
                                  <input type="datetime-local" value={sensorFrom} onChange={e => setSensorFrom(e.target.value)} />
                                </div>
                                <div className="f">
                                  <span className="k">Sampai</span>
                                  <input type="datetime-local" value={sensorTo} onChange={e => setSensorTo(e.target.value)} />
                                </div>
                                <button
                                  type="button"
                                  className="history-mini"
                                  onClick={handleHistorySearchDb}
                                  style={{ background: 'var(--amber)', color: '#000', fontWeight: 'bold' }}
                                  title="Cari data sensor dari database sesuai rentang waktu"
                                >
                                  Cari Database
                                </button>
                                <button
                                  type="button"
                                  className="history-mini"
                                  onClick={() => setSensorSortOrder(v => (v === 'asc' ? 'desc' : 'asc'))}
                                  title={`Urutkan waktu: ${sensorSortOrder === 'asc' ? 'Naik' : 'Turun'}`}
                                >
                                  {sensorSortOrder === 'asc' ? '↑ Waktu' : '↓ Waktu'}
                                </button>
                                <button
                                  type="button"
                                  className="history-mini"
                                  onClick={() => {
                                    setSensorFrom('');
                                    setSensorTo('');
                                    setSensorSortOrder('desc');
                                    setDbSensorData(null);
                                  }}
                                >
                                  Reset
                                </button>
                                <span style={{ borderLeft: '1px solid rgba(232, 230, 220, 0.15)', height: '18px', margin: '0 4px' }} />
                                <button
                                  type="button"
                                  className="history-mini"
                                  onClick={() => exportSensorSnapshot('csv')}
                                  style={{ borderColor: 'rgba(62, 207, 110, 0.45)', color: 'rgba(62, 207, 110, 0.95)' }}
                                >
                                  Ekspor CSV
                                </button>
                                <button
                                  type="button"
                                  className="history-mini"
                                  onClick={() => exportSensorSnapshot('json')}
                                  style={{ borderColor: 'rgba(69, 156, 255, 0.45)', color: 'rgba(69, 156, 255, 0.95)' }}
                                >
                                  Ekspor JSON
                                </button>
                              </div>

                              <div className="gas-switcher" style={{ display: 'flex', background: 'var(--bg-void)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                                <button
                                  type="button"
                                  className={`switcher-btn ${!isRawMode ? 'active' : ''}`}
                                  onClick={() => setIsRawMode(false)}
                                  style={{ padding: '4px 10px', fontSize: '11px' }}
                                >
                                  PPM
                                </button>
                                <button
                                  type="button"
                                  className={`switcher-btn ${isRawMode ? 'active' : ''}`}
                                  onClick={() => setIsRawMode(true)}
                                  style={{ padding: '4px 10px', fontSize: '11px' }}
                                >
                                  Volt (Tegangan)
                                </button>
                              </div>
                            </div>
                            <div className="history-table-wrapper scrollable-array">
                              <div className="history-table">
                                <div className="history-table-head sensor" style={tableGridStyle}>
                                  <span>Waktu</span>
                                  <span>Node</span>
                                  <span title="LPG">LPG ({isRawMode ? 'V' : 'ppm'})</span>
                                  <span title="Metana (CH₄)">CH₄ ({isRawMode ? 'V' : 'ppm'})</span>
                                  <span title="Karbon Monoksida (CO)">CO ({isRawMode ? 'V' : 'ppm'})</span>
                                  <span title="Karbon Dioksida (CO₂)">CO₂ ({isRawMode ? 'V' : 'ppm'})</span>
                                  <span title="Hidrogen Sulfida (H₂S)">H₂S ({isRawMode ? 'V' : 'ppm'})</span>
                                  <span>Getaran</span>
                                  <span>SOS</span>
                                  <span>RSSI Node</span>
                                  <span>RSSI GW</span>
                                  {hasReceiver && <span>Penerima</span>}
                                </div>
                                <div className="history-table-body sensor">
                                  {limited.map(r => (
                                    <div key={r.id ?? `${r.node || r.node_id}-${r.timestamp}`} className="history-row sensor" style={tableGridStyle}>
                                      <span className="muted">{r?.timestamp ? fmtFullTs(r.timestamp) : '-'}</span>
                                      <span className="mono">{(r?.node || r?.node_id) ?? '-'}</span>
                                      <span className="mono">{isRawMode ? formatVoltValue(r?.mq2_raw) : formatPpmValue(r?.mq2_ppm)}</span>
                                      <span className="mono">{isRawMode ? formatVoltValue(r?.mq4_raw) : formatPpmValue(r?.mq4_ppm)}</span>
                                      <span className="mono">{isRawMode ? formatVoltValue(r?.mq7_raw) : formatPpmValue(r?.mq7_ppm)}</span>
                                      <span className="mono">{isRawMode ? formatVoltValue(r?.mq135_raw) : formatPpmValue(r?.mq135_ppm)}</span>
                                      <span className="mono">{isRawMode ? formatVoltValue(r?.mq136_raw) : formatPpmValue(r?.mq136_ppm)}</span>
                                      <span className="mono">{(r?.vib === 1 || r?.vib === true) ? <span className="sos-danger">GETARAN</span> : <span className="sos-safe">Aman</span>}</span>
                                      <span className="mono">{(r?.sos === 1 || r?.sos === '1') ? <span className="sos-danger">BAHAYA</span> : <span className="sos-safe">Aman</span>}</span>
                                      <span className="mono">{Number.isFinite(Number(r?.rssi_node)) ? formatDbmValue(r.rssi_node) : (Number.isFinite(Number(r?.rssi)) ? formatDbmValue(r.rssi) : 'N/A')}</span>
                                      <span className="mono">{r?.rssi_gateway != null ? formatDbmValue(r.rssi_gateway) : '-'}</span>
                                      {hasReceiver && <span className="mono">{r?.first_receiver_node || r?.first_receiver_node_id || '-'}</span>}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                            <div className="history-foot">Menampilkan {limited.length} data sensor (sesuai filter) dari snapshot.</div>
                          </>
                        );
                      })()}
  
                      {historyActiveSub === 'notifications' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%' }}>
                          <div className="history-tab-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(232, 230, 220, 0.03)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(232, 230, 220, 0.08)' }}>
                            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="download" size={14} /> Ekspor Log Notifikasi
                            </span>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="history-mini" onClick={() => exportNotificationsSnapshot('csv')}>Ekspor CSV</button>
                              <button className="history-mini" onClick={() => exportNotificationsSnapshot('json')}>Ekspor JSON</button>
                            </div>
                          </div>
                          <div className="history-listing" style={{ flex: 1, overflowY: 'auto' }}>
                            {(selectedHistory?.data?.notifications || []).map(n => (
                              <div key={n.id ?? `${n.time}-${n.message}`} className={`history-chip ${n.type || 'info'}`}>
                                <div className="a">{n.message}</div>
                                <div className="b">{n.time}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
  
                      {historyActiveSub === 'alerts' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%' }}>
                          <div className="history-tab-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(232, 230, 220, 0.03)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(232, 230, 220, 0.08)' }}>
                            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="download" size={14} /> Ekspor Log Alert
                            </span>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="history-mini" onClick={() => exportAlertsSnapshot('csv')}>Ekspor CSV</button>
                              <button className="history-mini" onClick={() => exportAlertsSnapshot('json')}>Ekspor JSON</button>
                            </div>
                          </div>
                          <div className="history-listing" style={{ flex: 1, overflowY: 'auto' }}>
                            {(selectedHistory?.data?.alerts || []).map(a => (
                              <div key={a.id ?? `${a.time}-${a.message}`} className={`history-chip ${a.severity || 'info'}`}>
                                <div className="a">{a.message}</div>
                                <div className="b">{a.time}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
  
                      {historyActiveSub === 'map' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                          <div className="history-tab-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(232, 230, 220, 0.03)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(232, 230, 220, 0.08)' }}>
                            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Icon name="download" size={14} /> Ekspor Informasi Peta
                            </span>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="history-mini" onClick={() => exportMapSnapshot('csv')}>Ekspor CSV</button>
                              <button className="history-mini" onClick={() => exportMapSnapshot('json')}>Ekspor JSON</button>
                            </div>
                          </div>
                          <div className="history-grid">
                            <div className="history-card">
                              <div className="h">Map Image</div>
                              <div className="v mono">{selectedHistory?.data?.mapImage || '-'}</div>
                              <div className="s">Path image overlay</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Map Bounds</div>
                              <div className="v mono">{selectedHistory?.data?.mapBounds ? JSON.stringify(selectedHistory.data.mapBounds) : '-'}</div>
                              <div className="s">Koordinat bounds</div>
                            </div>
                            <div className="history-card">
                              <div className="h">Stations</div>
                              <div className="v">{(selectedHistory?.data?.mapData || []).length}</div>
                              <div className="s">Total stasiun</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              )}

              {historyMode === 'recap' && (
                <div className="history-shell" style={{display: 'flex', flex: 1, overflow: 'hidden', height: 'calc(100% - 60px)', minHeight: 0}}>
                  {/* Sidebar: List of categories */}
                  <div className="history-list" style={{width: '260px', display: 'flex', flexDirection: 'column', background: 'rgba(0,0,0,0.1)'}}>
                    <div className="history-list-title" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border-color)', fontWeight: '600', color: 'var(--amber)'}}>
                      <span>Kategori Uji LoRa</span>
                    </div>
                    
                    <div className="history-list-scroll" style={{flex: 1, overflowY: 'auto', padding: '10px'}}>
                      {historyShowAddCat ? (
                        <div style={{background: 'var(--bg-card)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-color)', marginBottom: '12px'}}>
                          <input
                            type="text"
                            placeholder="Nama kategori..."
                            value={historyNewCatName}
                            onChange={e => setHistoryNewCatName(e.target.value)}
                            style={{width: '100%', padding: '6px 10px', background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: '4px', color: 'var(--ink)', fontSize: '12px', marginBottom: '8px'}}
                            autoFocus
                          />
                          <div style={{display: 'flex', gap: '6px', justifyContent: 'flex-end'}}>
                            <button
                              type="button"
                              onClick={() => { setHistoryShowAddCat(false); setHistoryNewCatName(''); }}
                              style={{padding: '4px 8px', background: 'transparent', border: 'none', color: 'var(--ink-dim)', cursor: 'pointer', fontSize: '11px'}}
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={handleAddHistoryCategory}
                              style={{padding: '4px 10px', background: 'var(--safety-dim)', border: '1px solid var(--safety-line)', color: 'var(--safety)', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: '600'}}
                            >
                              Tambah
                            </button>
                          </div>
                        </div>
                      ) : (
                        (userRole === 'admin' || userRole === 'editor') && (
                          <button
                            type="button"
                            onClick={() => setHistoryShowAddCat(true)}
                            style={{width: '100%', padding: '8px', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--amber)', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: '600', marginBottom: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'}}
                          >
                            <Icon name="plus" size={12} />
                            <span>Tambah Kategori</span>
                          </button>
                        )
                      )}

                      <div className="history-timeline-container" style={{display: 'flex', flexDirection: 'column', gap: '4px'}}>
                        {historyRecapCats.map(cat => (
                          <button
                            key={cat.id}
                            type="button"
                            className={`history-item ${String(historySelectedCatId) === String(cat.id) ? 'active' : ''}`}
                            onClick={() => {
                              setHistorySelectedCatId(String(cat.id));
                              fetchHistoryRecapRecords(cat.id);
                            }}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '10px 12px',
                              background: String(historySelectedCatId) === String(cat.id) ? 'var(--bg-card-hover)' : 'transparent',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              color: String(historySelectedCatId) === String(cat.id) ? 'var(--amber)' : 'var(--ink-dim)',
                              fontSize: '13px',
                              fontWeight: String(historySelectedCatId) === String(cat.id) ? '600' : '400',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              transition: 'all 0.2s var(--ease)',
                              marginBottom: '6px'
                            }}
                          >
                            <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '8px'}}>{cat.name}</span>
                            {(userRole === 'admin' || userRole === 'editor') && (
                              <span
                                onClick={(e) => { e.stopPropagation(); handleDeleteHistoryCategory(cat.id); }}
                                style={{
                                  color: 'var(--danger)',
                                  padding: '2px 6px',
                                  fontSize: '11px',
                                  fontWeight: 'bold',
                                  borderRadius: '4px',
                                  cursor: 'pointer',
                                  background: 'rgba(239, 68, 68, 0.1)',
                                  transition: 'all 0.2s ease',
                                  display: 'inline-block',
                                  lineHeight: '1'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)';
                                  e.currentTarget.style.color = '#ff6666';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
                                  e.currentTarget.style.color = 'var(--danger)';
                                }}
                                title="Hapus Kategori"
                              >
                                <Icon name="x" size={12} />
                              </span>
                            )}
                          </button>
                        ))}
                        {historyRecapCats.length === 0 && (
                          <div style={{color: 'var(--ink-faint)', fontSize: '12px', textAlign: 'center', padding: '20px 10px'}}>
                            Belum ada kategori. Silakan tambahkan kategori untuk merekap telemetri.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Main view: Table of recap records */}
                  <div className="history-main" style={{flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg-panel)', minHeight: 0}}>
                    {historySelectedCatId ? (
                      <>
                        <div className="history-detail-topbar" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border-color)'}}>
                          <div style={{fontSize: '14px', fontWeight: '600', color: 'var(--ink)'}}>
                            KATEGORI: <strong style={{color: 'var(--amber)'}}>{historyRecapCats.find(c => String(c.id) === String(historySelectedCatId))?.name || ''}</strong>
                          </div>
                          <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
                            <button
                              type="button"
                              className="history-btn secondary"
                              onClick={handleRefreshHistoryRecap}
                              style={{padding: '6px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', color: 'var(--ink)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px'}}
                              title="Perbarui Data"
                            >
                              <Icon name="refresh" size={12} />
                              <span>Refresh</span>
                            </button>
                            {historyRecapRecords.length > 0 && (
                              <button
                                type="button"
                                className="history-btn secondary"
                                onClick={() => handleExportRecapCSV(historyRecapCats.find(c => String(c.id) === String(historySelectedCatId))?.name || 'Recap')}
                                style={{padding: '6px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', color: 'var(--ink)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px'}}
                              >
                                <Icon name="download" size={12} />
                                <span>Ekspor CSV</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Search & Filter Bar */}
                        {historyRecapRecords.length > 0 && (
                          <div style={{display: 'flex', gap: '12px', padding: '10px 16px', background: 'rgba(0,0,0,0.15)', borderBottom: '1px solid var(--border-color)', alignItems: 'center'}}>
                            {/* Search Input */}
                            <div style={{position: 'relative', flex: 1}}>
                              <Icon name="search" size={14} style={{position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-dim)', opacity: 0.7}} />
                              <input
                                type="text"
                                value={recapSearchQuery}
                                onChange={e => setRecapSearchQuery(e.target.value)}
                                placeholder="Cari percobaan, jarak, catatan, atau ID node..."
                                style={{
                                  width: '100%',
                                  padding: '6px 12px 6px 32px',
                                  background: 'var(--bg-card)',
                                  border: '1px solid var(--border-color)',
                                  borderRadius: '6px',
                                  color: 'var(--ink)',
                                  fontSize: '12px',
                                  transition: 'border-color 0.2s ease'
                                }}
                              />
                            </div>

                            {/* Filter Percobaan */}
                            <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                              <span style={{fontSize: '11px', fontWeight: '600', color: 'var(--ink-dim)', textTransform: 'uppercase', letterSpacing: '0.05em'}}>Filter:</span>
                              <CustomSelect
                                value={recapFilterTrial}
                                onChange={val => setRecapFilterTrial(val)}
                                options={[
                                  { value: '', label: 'Semua Percobaan' },
                                  ...Array.from({ length: 5 }, (_, i) => `Percobaan ${i + 1}`).map(opt => ({ value: opt, label: opt }))
                                ]}
                                placeholder="Semua Percobaan"
                                style={{
                                  padding: '6px 32px 6px 12px',
                                  fontSize: '12px',
                                  minWidth: '150px'
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {historyRecapError && (
                          <div style={{margin: '16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#ef4444', borderRadius: '6px', fontSize: '13px'}}>
                            {historyRecapError}
                          </div>
                        )}

                        {historyRecapLoading ? (
                          <div style={{flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--ink-dim)', fontSize: '14px'}}>
                            Memuat data rekap...
                          </div>
                        ) : historyRecapRecords.length === 0 ? (
                          <div style={{flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'var(--ink-faint)', fontSize: '14px', padding: '40px'}}>
                            <Icon name="clock" size={32} style={{opacity: 0.3, marginBottom: '12px'}} />
                            <div style={{textAlign: 'center'}}>Belum ada data rekap tersimpan di bawah kategori ini.</div>
                            <div style={{fontSize: '12px', marginTop: '6px', color: 'var(--ink-faint)'}}>Klik node di peta dan gunakan tombol "Recap" pada helm pekerja untuk menyimpan.</div>
                          </div>
                        ) : filteredRecapRecords.length === 0 ? (
                          <div style={{flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'var(--ink-dim)', padding: '40px'}}>
                            <Icon name="search" size={32} style={{opacity: 0.3, marginBottom: '12px'}} />
                            <div>Tidak ada data rekapitulasi yang cocok dengan kriteria pencarian atau filter Anda.</div>
                          </div>
                        ) : (
                          <div className="history-table-wrapper scrollable-array" style={{flex: 1, overflowY: 'auto', padding: '16px'}}>
                            <table style={{width: '100%', borderCollapse: 'collapse', color: 'var(--ink)', fontSize: '13px', textAlign: 'left'}}>
                              <thead>
                                <tr style={{borderBottom: '2px solid var(--border-color)', color: 'var(--ink-dim)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em'}}>
                                  <th style={{padding: '8px 12px'}}>Percobaan</th>
                                  <th style={{padding: '8px 12px'}}>Jarak</th>
                                  <th style={{padding: '8px 12px'}}>Node ID</th>
                                  <th style={{padding: '8px 12px'}}>Paket</th>
                                  <th style={{padding: '8px 12px'}}>RSSI Node / GW</th>
                                  <th style={{padding: '8px 12px'}}>Gas Levels (PPM)</th>
                                  <th style={{padding: '8px 12px'}}>Relay</th>
                                  <th style={{padding: '8px 12px'}}>Waktu Rekap</th>
                                  <th style={{padding: '8px 12px'}}>Catatan</th>
                                  {(userRole === 'admin' || userRole === 'editor') && <th style={{padding: '8px 12px', textAlign: 'center'}}>Aksi</th>}
                                </tr>
                              </thead>
                              <tbody>
                                {filteredRecapRecords.map(r => (
                                  <tr key={r.id} style={{borderBottom: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.01)'}}>
                                    <td style={{padding: '10px 12px', fontWeight: '600', color: 'var(--amber)'}}>{r.title}</td>
                                    <td style={{padding: '10px 12px'}}>{r.distance}</td>
                                    <td style={{padding: '10px 12px', fontFamily: 'var(--font-mono)'}}>#{r.node}</td>
                                    <td style={{padding: '10px 12px', fontFamily: 'var(--font-mono)'}}>{r.packet_count ?? 0}</td>
                                    <td style={{padding: '10px 12px', fontFamily: 'var(--font-mono)'}}>
                                      <span style={{color: 'var(--info)'}}>{formatDbmValue(r.rssi_node)}</span>
                                      <span style={{color: 'var(--ink-faint)', margin: '0 4px'}}>/</span>
                                      <span>{formatDbmValue(r.rssi_gateway)}</span>
                                    </td>
                                    <td style={{padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '12px'}}>
                                      <div style={{display: 'grid', gridTemplateColumns: 'auto auto', gap: '2px 8px'}}>
                                        <span>CO: <strong>{r.mq7_ppm ?? 0}</strong></span>
                                        <span>CH₄: <strong>{r.mq4_ppm ?? 0}</strong></span>
                                        <span>LPG: <strong>{r.mq2_ppm ?? 0}</strong></span>
                                        <span>CO₂: <strong>{r.mq135_ppm ?? 0}</strong></span>
                                        <span>H₂S: <strong>{r.mq136_ppm ?? 0}</strong></span>
                                      </div>
                                    </td>
                                    <td style={{padding: '10px 12px', fontSize: '12px'}}>{r.first_receiver_node || "-"}</td>
                                    <td style={{padding: '10px 12px', fontSize: '12px', color: 'var(--ink-dim)'}}>{new Date(r.timestamp).toLocaleString()}</td>
                                    <td style={{padding: '10px 12px', fontSize: '12px', color: 'var(--ink-dim)', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} title={r.description}>{r.description || "-"}</td>
                                    {(userRole === 'admin' || userRole === 'editor') && (
                                      <td style={{padding: '10px 12px', textAlign: 'center'}}>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteHistoryRecord(r.id)}
                                          style={{
                                            background: 'rgba(239, 68, 68, 0.08)',
                                            border: '1px solid rgba(239, 68, 68, 0.2)',
                                            color: '#ff4d4d',
                                            padding: '4px 10px',
                                            borderRadius: '6px',
                                            cursor: 'pointer',
                                            fontSize: '11px',
                                            fontWeight: '600',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.05em',
                                            transition: 'all 0.2s var(--ease)',
                                            lineHeight: '1.2'
                                          }}
                                          onMouseEnter={(e) => {
                                            e.currentTarget.style.background = 'rgba(239, 68, 68, 0.2)';
                                            e.currentTarget.style.border = '1px solid rgba(239, 68, 68, 0.45)';
                                            e.currentTarget.style.color = '#ff6666';
                                          }}
                                          onMouseLeave={(e) => {
                                            e.currentTarget.style.background = 'rgba(239, 68, 68, 0.08)';
                                            e.currentTarget.style.border = '1px solid rgba(239, 68, 68, 0.2)';
                                            e.currentTarget.style.color = '#ff4d4d';
                                          }}
                                          title="Hapus Rekap dari Riwayat"
                                        >
                                          <Icon name="trash" size={11} />
                                          <span>Hapus</span>
                                        </button>
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    ) : (
                      <div style={{flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'var(--ink-dim)', padding: '40px'}}>
                        <Icon name="clock" size={32} style={{opacity: 0.3, marginBottom: '12px'}} />
                        <div>Silakan pilih atau buat kategori rekap telemetri dari menu di sebelah kiri.</div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      )}

        {activeTab && activeTab !== 'notifications' && activeTab !== 'alerts' && activeTab !== 'history' && (
          <Card className="tab-panel">
            <div className="tab-header">
              <h3>{getTabContent(activeTab).title}</h3>
              <button className="close-btn" onClick={closeTab} aria-label="Tutup"><Icon name="x" size={14} /></button>
            </div>
            <div className="tab-content">
              {activeTab === 'settings' ? (
                <div className="ovo-settings-container">
                  {/* Section 1: User Profile Hero Card (OVO Concept) */}
                  <div className="ovo-settings-hero">
                    <div className="ovo-hero-avatar">
                      {(currentUsername || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="ovo-hero-info">
                      <div className="ovo-hero-name">{currentAccount?.full_name || currentUsername || 'Operator Telemetri'}</div>
                      <div className="ovo-hero-sub">{currentAccount?.email || `@${currentUsername || 'operator'}`}</div>
                      <div className="ovo-hero-tags">
                        <span className={`ovo-role-tag ${userRole}`}>{userRole?.toUpperCase() || 'VIEWER'}</span>
                        <span className="ovo-status-tag">• Active System</span>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: System Settings */}
                  <div className="ovo-settings-group">
                    <div className="ovo-group-title">SISTEM & INTERFASE</div>
                    <div className="ovo-group-card">
                      <div className="ovo-group-item">
                        <div className="ovo-icon-box yellow"><Icon name="settings" size={16} /></div>
                        <div className="ovo-item-body">
                          <div className="label">Kecerahan Visual</div>
                          <div className="sub">Atur intensitas kecerahan UI</div>
                        </div>
                        <span className="ovo-item-badge">{uiBrightness}%</span>
                      </div>

                      <div className="ovo-group-item">
                        <div className="ovo-icon-box green"><Icon name="activity" size={16} /></div>
                        <div className="ovo-item-body">
                          <div className="label">Peringatan Suara</div>
                          <div className="sub">Sirene otomatis untuk bahaya gas</div>
                        </div>
                        <span className="ovo-item-badge">{uiSound}%</span>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Data Management & Simulation */}
                  <div className="ovo-settings-group">
                    <div className="ovo-group-title">MANAJEMEN DATA & OPERASIONAL</div>
                    <div className="ovo-group-card">
                      {userRole === 'admin' && (
                        <div
                          className="ovo-group-item clickable danger-item"
                          onClick={() => {
                            onResetData?.();
                            closeTab();
                          }}
                        >
                          <div className="ovo-icon-box red"><Icon name="trash" size={16} /></div>
                          <div className="ovo-item-body">
                            <div className="label text-danger">Bersihkan Data Telemetri</div>
                            <div className="sub">Hapus cache, riwayat & reset data</div>
                          </div>
                          <span className="ovo-item-chevron">›</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Section 4: Stopwatch Timer Configuration */}
                  <div className="ovo-settings-group">
                    <div className="ovo-group-title">STOPWATCH PENGUJIAN</div>
                    <div className="ovo-group-card" style={{padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px'}}>
                      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                        <div className="ovo-item-body">
                          <div className="label" style={{fontWeight: '600', color: 'var(--ink)'}}>Aktifkan Stopwatch</div>
                          <div className="sub" style={{fontSize: '11px', color: 'var(--ink-dim)'}}>Tampilkan widget timer melayang di pojok kanan bawah</div>
                        </div>
                        <label className="switch" style={{position: 'relative', display: 'inline-block', width: '40px', height: '20px'}}>
                          <input
                            type="checkbox"
                            checked={timerActive}
                            onChange={e => {
                              setTimerActive(e.target.checked);
                              if (e.target.checked) {
                                const secs = (Number(timerInputMin) * 60) + Number(timerInputSec);
                                setTimerRemaining(secs);
                                setTimerTarget(secs);
                                setTimerRunning(false);
                                setTimerBeeping(false);
                              } else {
                                setTimerRunning(false);
                                setTimerBeeping(false);
                              }
                            }}
                            style={{opacity: 0, width: 0, height: 0}}
                          />
                          <span style={{
                            position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                            backgroundColor: timerActive ? 'var(--amber)' : '#444',
                            transition: '.3s', borderRadius: '20px'
                          }}>
                            <span style={{
                              position: 'absolute', content: '""', height: '14px', width: '14px', left: timerActive ? '22px' : '4px', bottom: '3px',
                              backgroundColor: '#fff', transition: '.3s', borderRadius: '50%'
                            }} />
                          </span>
                        </label>
                      </div>

                      {timerActive && (
                        <div style={{display: 'flex', gap: '12px', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px'}}>
                          <div style={{flex: 1}}>
                            <label style={{display: 'block', fontSize: '10px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '4px'}}>MENIT</label>
                            <input
                              type="number"
                              min="0"
                              max="59"
                              value={timerInputMin}
                              onChange={e => {
                                const m = Math.max(0, Math.min(59, Number(e.target.value)));
                                setTimerInputMin(m);
                                const secs = (m * 60) + Number(timerInputSec);
                                setTimerRemaining(secs);
                                setTimerTarget(secs);
                              }}
                              style={{width: '100%', padding: '6px 10px', background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', fontSize: '13px'}}
                            />
                          </div>
                          <div style={{flex: 1}}>
                            <label style={{display: 'block', fontSize: '10px', fontWeight: '600', color: 'var(--ink-dim)', marginBottom: '4px'}}>DETIK</label>
                            <input
                              type="number"
                              min="0"
                              max="59"
                              value={timerInputSec}
                              onChange={e => {
                                const s = Math.max(0, Math.min(59, Number(e.target.value)));
                                setTimerInputSec(s);
                                const secs = (Number(timerInputMin) * 60) + s;
                                setTimerRemaining(secs);
                                setTimerTarget(secs);
                              }}
                              style={{width: '100%', padding: '6px 10px', background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', fontSize: '13px'}}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Section 5: Logout */}
                  <div className="ovo-settings-group">
                    <button
                      type="button"
                      className="ovo-logout-btn"
                      onClick={() => {
                        onLogout?.();
                        closeTab();
                      }}
                    >
                      <Icon name="logout" size={16} />
                      <span>Keluar Akun (Logout)</span>
                    </button>
                  </div>

                  {simulationError && <div className="settings-error">{simulationError}</div>}
                </div>
              ) : (
                <pre>{getTabContent(activeTab).content}</pre>
              )}
            </div>
          </Card>
        )}

        {showMuteConfirm && (
          typeof document !== 'undefined' && createPortal(
            <div
              className="history-overlay"
              role="dialog"
              aria-modal="true"
              onClick={() => setShowMuteConfirm(false)}
            >
              <div className="confirm-modal" onClick={e => e.stopPropagation()}>
                <Card className="confirm-card">
                  <div className="tab-header">
                    <h3 className="text-danger">Peringatan Keamanan</h3>
                    <button
                      type="button"
                      className="close-btn"
                      onClick={() => setShowMuteConfirm(false)}
                      aria-label="Tutup"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                  <div className="confirm-body">
                    Anda yakin mematikan alarm keselamatan?
                  </div>
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="action-btn danger"
                      onClick={() => {
                        setIsAlarmMuted(true);
                        setShowMuteConfirm(false);
                      }}
                    >
                      Konfirmasi
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => setShowMuteConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </Card>
              </div>
            </div>,
            document.body
          )
        )}

        {simulationConfirmOpen && (
          typeof document !== 'undefined' && createPortal(
            <div
              className="history-overlay"
              role="dialog"
              aria-modal="true"
              onClick={() => {
                if (!simulationSubmitting) setSimulationConfirmOpen(false);
              }}
            >
              <div className="confirm-modal" onClick={e => e.stopPropagation()}>
                <Card className="confirm-card">
                  <div className="tab-header">
                    <h3>{simulationConfirmMode === 'stop' ? 'Peringatan Simulasi' : 'Konfigurasi Simulasi Helm'}</h3>
                    <button
                      type="button"
                      className="close-btn"
                      onClick={() => {
                        if (!simulationSubmitting) setSimulationConfirmOpen(false);
                      }}
                      aria-label="Tutup"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                  <div className="confirm-body">
                    {simulationConfirmMode === 'stop' ? (
                      <div style={{color: 'var(--ink-dim)', fontSize: '13px', lineHeight: '1.5'}}>
                        Data dummy akan berhenti dikirim. Tekan <b>Matikan</b> untuk menghentikan proses <code>miner_helmets.py</code> di server.
                      </div>
                    ) : (
                      <div style={{display: 'flex', flexDirection: 'column', gap: '14px'}}>
                        <div>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--ink-dim)', marginBottom: '6px', textTransform: 'uppercase'}}>
                            Jumlah Helm (1 - 200)
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="200"
                            value={simulationHelmCount}
                            onChange={e => setSimulationHelmCount(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '8px 12px',
                              background: 'var(--bg-panel)',
                              border: '1px solid var(--border-color)',
                              borderRadius: '6px',
                              color: 'var(--ink)',
                              fontSize: '13px'
                            }}
                          />
                        </div>

                        <div>
                          <label style={{display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--ink-dim)', marginBottom: '6px', textTransform: 'uppercase'}}>
                            Mode Data
                          </label>
                          <div style={{display: 'flex', gap: '8px'}}>
                            <button
                              type="button"
                              onClick={() => setSimulationMode('controlled')}
                              style={{
                                flex: 1,
                                padding: '8px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                border: simulationMode === 'controlled' ? '2px solid #3b82f6' : '1px solid var(--border-color)',
                                background: simulationMode === 'controlled' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-panel)',
                                color: simulationMode === 'controlled' ? '#3b82f6' : 'var(--ink-dim)'
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                                <Icon name="shield" size={13} /> Terkontrol (Preset Demo)
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSimulationMode('random')}
                              style={{
                                flex: 1,
                                padding: '8px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                border: simulationMode === 'random' ? '2px solid #3b82f6' : '1px solid var(--border-color)',
                                background: simulationMode === 'random' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-panel)',
                                color: simulationMode === 'random' ? '#3b82f6' : 'var(--ink-dim)'
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                                <Icon name="activity" size={13} /> Acak Bebas (Random)
                              </span>
                            </button>
                          </div>
                        </div>

                        {simulationMode === 'controlled' ? (
                          <div style={{background: 'rgba(0,0,0,0.03)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px'}}>
                            <div>
                              <label style={{display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--ink-dim)', marginBottom: '6px', textTransform: 'uppercase'}}>
                                Skenario Terkontrol
                              </label>
                              <select
                                value={simulationScenario}
                                onChange={e => setSimulationScenario(e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '8px 10px',
                                  background: 'var(--bg-panel)',
                                  border: '1px solid var(--border-color)',
                                  borderRadius: '6px',
                                  color: 'var(--ink)',
                                  fontSize: '13px'
                                }}
                              >
                                <option value="incident_single">Insiden 1 Helm (Target Bahaya &amp; SOS, Helm Lain Aman)</option>
                                <option value="normal">Semua Helm Normal / Aman (Tanpa Alarm)</option>
                                <option value="waspada">Peringatan Dini Gas (Semua Helm Waspada)</option>
                                <option value="bahaya">Bahaya Gas Ekstrem (Semua Helm Bahaya)</option>
                                <option value="ramp_up">Eskalasi Bertahap (Aman - Waspada - Bahaya)</option>
                              </select>
                            </div>

                            {simulationScenario === 'incident_single' && (
                              <div>
                                <label style={{display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--ink-dim)', marginBottom: '6px', textTransform: 'uppercase'}}>
                                  Nomor Helm Target Insiden
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  max={Math.max(1, Number(simulationHelmCount) || 1)}
                                  value={simulationTargetNode}
                                  onChange={e => setSimulationTargetNode(e.target.value)}
                                  style={{
                                    width: '100%',
                                    padding: '6px 10px',
                                    background: 'var(--bg-panel)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: '6px',
                                    color: 'var(--ink)',
                                    fontSize: '13px'
                                  }}
                                />
                                <div style={{fontSize: '11px', color: 'var(--ink-dim)', marginTop: '4px'}}>
                                  Helm #{simulationTargetNode || 1} akan memancarkan bahaya gas, SOS darurat &amp; getaran. Helm lain tetap aman.
                                </div>
                              </div>
                            )}

                            <div style={{fontSize: '11px', color: 'var(--ink-dim)', lineHeight: '1.4', background: 'rgba(59, 130, 246, 0.06)', padding: '8px 10px', borderRadius: '6px', borderLeft: '3px solid #3b82f6', display: 'flex', gap: 6, alignItems: 'flex-start'}}>
                              <Icon name="info" size={13} />
                              <span><b>Data Dinamis:</b> Nilai sensor tetap berfluktuasi halus layaknya sensor fisik, namun terkunci di dalam rentang skenario yang dipilih.</span>
                            </div>
                          </div>
                        ) : (
                          <div style={{fontSize: '11px', color: 'var(--ink-dim)', lineHeight: '1.4', background: 'rgba(234, 179, 8, 0.08)', padding: '8px 10px', borderRadius: '6px', borderLeft: '3px solid #eab308', display: 'flex', gap: 6, alignItems: 'flex-start'}}>
                            <Icon name="activity" size={13} />
                            <span>Data sensor akan diacak secara alami dengan peluang spike darurat acak (cocok untuk uji beban jangka panjang).</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {simulationError && <div className="settings-error">{simulationError}</div>}
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="action-btn primary"
                      onClick={() => {
                        if (simulationConfirmMode === 'stop') {
                          stopSimulation();
                          return;
                        }
                        startSimulation(simulationHelmCount);
                      }}
                      disabled={simulationSubmitting}
                    >
                      {simulationSubmitting
                        ? (simulationConfirmMode === 'stop' ? 'Mematikan…' : 'Mengaktifkan…')
                        : (simulationConfirmMode === 'stop' ? 'Matikan' : 'Mulai Simulasi')}
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => setSimulationConfirmOpen(false)}
                      disabled={simulationSubmitting}
                    >
                      Batal
                    </button>
                  </div>
                </Card>
              </div>
            </div>,
            document.body
          )
        )}

        {activeTab === 'notifications' && (
          <Card className="notifications-panel">
            <h3>Notifications</h3>
            {notifications.map(notification => (
              <div key={notification.id} className={`notification ${notification.type}`}>
                <span>{notification.message}</span>
                <small>{notification.time}</small>
              </div>
            ))}
          </Card>
        )}

        {activeTab === 'alerts' && (
          <Card className="alerts-panel">
            <h3>Alerts</h3>
            {alerts.map(alert => (
              <div key={alert.id} className={`alert ${alert.severity}`}>
                <span>{alert.message}</span>
                <small>{alert.time}</small>
              </div>
            ))}
          </Card>
        )}
      </div>
      {renderExportModal()}

      {confirmModal.isOpen && (
        typeof document !== 'undefined' && createPortal(
          <div className="confirm-overlay" role="dialog" aria-modal="true" onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))} style={{zIndex: 99999}}>
            <div className="confirm-modal" onClick={e => e.stopPropagation()} style={{maxWidth: '380px', width: '90%', background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '24px'}}>
              <h3 style={{margin: '0 0 12px 0', fontSize: '16px', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '8px'}}>
                <Icon name="alert-triangle" size={18} style={{color: confirmModal.confirmBtnClass === 'danger' ? 'var(--danger)' : 'var(--amber)'}} />
                <span>{confirmModal.title}</span>
              </h3>
              <p style={{margin: '0 0 20px 0', fontSize: '13px', color: 'var(--ink-dim)', lineHeight: '1.5'}}>{confirmModal.message}</p>
              <div style={{display: 'flex', justifyContent: 'flex-end', gap: '10px'}}>
                <button
                  type="button"
                  className="confirm-btn"
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                  style={{padding: '8px 16px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--ink)', cursor: 'pointer', fontSize: '13px'}}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="confirm-btn primary neon-btn"
                  onClick={confirmModal.onConfirm}
                  style={{
                    padding: '8px 16px', 
                    background: confirmModal.confirmBtnClass === 'danger' ? 'var(--danger)' : 'var(--amber)', 
                    border: 'none', 
                    borderRadius: '6px', 
                    color: confirmModal.confirmBtnClass === 'danger' ? '#fff' : '#000', 
                    cursor: 'pointer', 
                    fontSize: '13px', 
                    fontWeight: '600'
                  }}
                >
                  {confirmModal.confirmText}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      )}

      {timerActive && (
        typeof document !== 'undefined' && createPortal(
          <div
            onMouseDown={handleTimerMouseDown}
            style={{
              position: 'fixed',
              right: '24px',
              bottom: '24px',
              width: '210px',
              background: timerBeeping ? 'rgba(239, 68, 68, 0.15)' : 'rgba(20, 28, 20, 0.85)',
              backdropFilter: 'blur(12px)',
              border: timerBeeping ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--border-color)',
              borderRadius: '20px',
              padding: '16px',
              boxShadow: timerBeeping ? '0 0 20px rgba(239, 68, 68, 0.3)' : '0 12px 32px rgba(0, 0, 0, 0.5)',
              zIndex: 99999,
              transform: `translate(${timerPos.x}px, ${timerPos.y}px)`,
              cursor: timerIsDragging ? 'grabbing' : 'grab',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              userSelect: 'none',
              animation: timerBeeping ? 'timerPulse 1.5s infinite alternate' : 'none'
            }}
          >
            {/* Top Row: Target Pill & Close Button */}
            <div style={{display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px'}}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.1)',
                color: 'var(--ink)',
                padding: '2px 8px',
                borderRadius: '10px',
                fontSize: '11px',
                fontWeight: '600',
                fontFamily: 'var(--font-mono)'
              }}>
                {Math.floor(timerTarget / 60)}:{(timerTarget % 60).toString().padStart(2, '0')}
              </div>
              
              {/* Top Amber Pusher Tab */}
              <div style={{
                width: '18px',
                height: '6px',
                background: 'var(--amber)',
                borderRadius: '3px',
                opacity: 0.8
              }} />

              <button
                type="button"
                onClick={() => {
                  setTimerActive(false);
                  setTimerRunning(false);
                  setTimerBeeping(false);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--ink-dim)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '2px 4px'
                }}
                aria-label="Tutup stopwatch"
              >
                <Icon name="x" size={14} />
              </button>
            </div>

            {/* Circle Face */}
            <div style={{
              width: '130px',
              height: '130px',
              borderRadius: '50%',
              background: '#040604',
              border: timerBeeping ? '2px solid var(--danger)' : '2px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              marginBottom: '12px',
              boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.8)'
            }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px',
                fontWeight: '700',
                color: timerBeeping ? 'var(--danger)' : 'var(--ink)',
                fontFamily: 'var(--font-mono)',
                letterSpacing: '0.02em'
              }}>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={timerMinFocused 
                    ? (timerInputMin === 0 ? '' : timerInputMin) 
                    : Math.floor(timerRemaining / 60).toString().padStart(2, '0')}
                  onFocus={() => {
                    if (!timerRunning) {
                      setTimerMinFocused(true);
                    }
                  }}
                  onBlur={() => {
                    setTimerMinFocused(false);
                  }}
                  onChange={(e) => {
                    if (timerRunning) return;
                    const val = e.target.value;
                    const num = val === '' ? 0 : Math.max(0, Math.min(999, parseInt(val.replace(/\D/g, ''), 10) || 0));
                    setTimerInputMin(num);
                    const secs = (num * 60) + (timerRemaining % 60);
                    setTimerRemaining(secs);
                    setTimerTarget(secs);
                  }}
                  disabled={timerRunning}
                  onMouseDown={(e) => {
                    if (!timerRunning) {
                      e.stopPropagation();
                    }
                  }}
                  style={{
                    width: '52px',
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    fontSize: '28px',
                    fontWeight: '700',
                    color: timerBeeping ? 'var(--danger)' : 'var(--ink)',
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'center',
                    padding: 0,
                    margin: 0,
                    cursor: timerRunning ? 'grab' : 'text'
                  }}
                />
                <span style={{ margin: '0 -2px', position: 'relative', top: '-1px' }}>:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={timerSecFocused 
                    ? (timerInputSec === 0 ? '' : timerInputSec) 
                    : (timerRemaining % 60).toString().padStart(2, '0')}
                  onFocus={() => {
                    if (!timerRunning) {
                      setTimerSecFocused(true);
                    }
                  }}
                  onBlur={() => {
                    setTimerSecFocused(false);
                  }}
                  onChange={(e) => {
                    if (timerRunning) return;
                    const val = e.target.value;
                    const num = val === '' ? 0 : Math.max(0, Math.min(59, parseInt(val.replace(/\D/g, ''), 10) || 0));
                    setTimerInputSec(num);
                    const secs = (Math.floor(timerRemaining / 60) * 60) + num;
                    setTimerRemaining(secs);
                    setTimerTarget(secs);
                  }}
                  disabled={timerRunning}
                  onMouseDown={(e) => {
                    if (!timerRunning) {
                      e.stopPropagation();
                    }
                  }}
                  style={{
                    width: '52px',
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    fontSize: '28px',
                    fontWeight: '700',
                    color: timerBeeping ? 'var(--danger)' : 'var(--ink)',
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'center',
                    padding: 0,
                    margin: 0,
                    cursor: timerRunning ? 'grab' : 'text'
                  }}
                />
              </div>
            </div>

            {/* Action Control Buttons */}
            <div style={{display: 'flex', gap: '8px', width: '100%', justifyContent: 'center'}}>
              {timerBeeping ? (
                <button
                  type="button"
                  onClick={() => {
                    setTimerBeeping(false);
                    setTimerRemaining(timerTarget);
                  }}
                  className="confirm-btn primary neon-btn"
                  style={{
                    width: '100%',
                    padding: '6px 12px',
                    background: 'var(--danger)',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  Selesai
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setTimerRunning(!timerRunning)}
                    style={{
                      flex: 1,
                      padding: '6px 12px',
                      background: timerRunning ? 'rgba(255, 179, 0, 0.1)' : 'var(--amber)',
                      border: timerRunning ? '1px solid var(--amber)' : 'none',
                      borderRadius: '8px',
                      color: timerRunning ? 'var(--amber)' : '#000',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    {timerRunning ? 'Pause' : 'Start'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerRemaining(timerTarget);
                    }}
                    style={{
                      padding: '6px 12px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      color: 'var(--ink)',
                      fontSize: '12px',
                      cursor: 'pointer'
                    }}
                  >
                    Reset
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body
        )
      )}
    </div>
  );
};

export default Dashboard;
