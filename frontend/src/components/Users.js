import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import './Users.css';
import api from '../api';
import Icon from './Icon';
import ActionMenu from './ActionMenu';
import { useConfirm, useToast } from './ConfirmProvider';

const HELM_SOS_ACTIVE_MS = 12000;

const GAS_THRESHOLDS = {
  mq4: {
    label: 'Metana (CH₄)',
    short: 'MQ-4',
    ppm: { warn: 5000, danger: 15000, unit: 'ppm' },
    raw: { warn: 3.52, danger: 4.15, unit: 'V' },
  },
  mq7: {
    label: 'Karbon Monoksida (CO)',
    short: 'MQ-7',
    ppm: { warn: 25, danger: 50, unit: 'ppm' },
    raw: { warn: 2.93, danger: 3.67, unit: 'V' },
  },
  mq136: {
    label: 'Hidrogen Sulfida (H₂S)',
    short: 'MQ-136',
    ppm: { warn: 5, danger: 10, unit: 'ppm' },
    raw: { warn: 2.69, danger: 3.42, unit: 'V' },
  },
  mq2: {
    label: 'LPG / Asap',
    short: 'MQ-2',
    ppm: { warn: 1000, danger: 2500, unit: 'ppm' },
    raw: { warn: 3.18, danger: 3.91, unit: 'V' },
  },
  mq135: {
    label: 'Karbon Dioksida (CO₂)',
    short: 'MQ-135',
    ppm: { warn: 1000, danger: 2000, unit: 'ppm' },
    raw: { warn: 2.93, danger: 3.67, unit: 'V' },
  },
};

const Users = ({ userRole }) => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [activeMinerDetail, setActiveMinerDetail] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connected');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'online' | 'warn' | 'sos' | 'offline'
  const [isRawMode, setIsRawMode] = useState(false);

  const isPlaceholderText = (value) => {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return true;
    if (/^unknown$/i.test(raw)) return true;
    if (/^user$/i.test(raw)) return true;
    if (/^helmet\s+\d+$/i.test(raw)) return true;
    return false;
  };

  const getDisplayName = (user) => {
    const candidates = [user?.displayName, user?.name, user?.username];
    const validName = candidates.find((value) => !isPlaceholderText(value));
    if (validName) return String(validName).trim();
    const safeNode = user?.node != null ? user.node : user?.node_id;
    if (safeNode != null) return `Helmet ${safeNode}`;
    return 'Belum terdaftar';
  };

  const getDisplayLocation = (user) => {
    if (isPlaceholderText(user?.location)) return 'Belum diterima';
    return user.location;
  };

  const getDisplayGasVal = (ppmVal, rawVal, isRaw) => {
    const numeric = Number(isRaw ? rawVal : ppmVal);
    if (!Number.isFinite(numeric)) return '-';
    return `${numeric.toFixed(isRaw ? 2 : 1)} ${isRaw ? 'V' : 'ppm'}`;
  };

  const getGasSeverity = (sensorKey, ppmVal, rawVal, isRaw) => {
    const cfg = GAS_THRESHOLDS[sensorKey];
    if (!cfg) return { status: 'safe', label: 'Aman', colorClass: 'gas-safe', thresholdInfo: '' };

    const numVal = Number(isRaw ? rawVal : ppmVal);
    const th = isRaw ? cfg.raw : cfg.ppm;
    const unit = isRaw ? 'V' : 'ppm';
    const thresholdInfo = `Aman < ${th.warn} ${unit} | Waspada ≥ ${th.warn} ${unit} | Bahaya ≥ ${th.danger} ${unit}`;

    if (!Number.isFinite(numVal)) {
      return { status: 'safe', label: 'Aman', colorClass: 'gas-safe', thresholdInfo };
    }
    if (numVal >= th.danger) {
      return { status: 'danger', label: 'Bahaya', colorClass: 'gas-danger', thresholdInfo };
    }
    if (numVal >= th.warn) {
      return { status: 'warn', label: 'Waspada', colorClass: 'gas-warn', thresholdInfo };
    }
    return { status: 'safe', label: 'Aman', colorClass: 'gas-safe', thresholdInfo };
  };

  const getVibSeverity = (vibVal) => {
    const isVib = vibVal === 1 || vibVal === '1' || vibVal === true;
    if (isVib) {
      return { status: 'danger', label: 'Bahaya', colorClass: 'gas-danger', text: 'Getaran Terdeteksi' };
    }
    return { status: 'safe', label: 'Aman', colorClass: 'gas-safe', text: 'Normal' };
  };

  const getDisplayRssi = (val) => {
    const rssi = Number(val);
    if (!Number.isFinite(rssi)) return '-';
    return `${rssi} dBm`;
  };

  const getDisplayPacketTotal = (user) => {
    const total = Number(user?.total_packets);
    if (!Number.isFinite(total)) return '-';
    return String(total);
  };

  const hasTruthyFlag = (value) => value === true || value === 1 || value === '1';

  const isRecentEvent = (timestamp, maxAgeMs, now = new Date()) => {
    const eventTime = timestamp ? new Date(timestamp).getTime() : null;
    const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
    if (eventTime == null || !Number.isFinite(eventTime) || !Number.isFinite(nowTime)) return false;
    return (nowTime - eventTime) <= maxAgeMs;
  };

  const isSosActive = (user, now = new Date()) => {
    if (!hasTruthyFlag(user?.sos)) return false;
    return isRecentEvent(user?.last_data_time, HELM_SOS_ACTIVE_MS, now);
  };

  const hasGasAlert = (u) => (
    (Number(u?.mq4_ppm) >= 5000) ||
    (Number(u?.mq7_ppm) >= 25) ||
    (Number(u?.mq136_ppm) >= 5) ||
    (Number(u?.mq2_ppm) >= 1000) ||
    (Number(u?.mq135_ppm) >= 1000) ||
    (u?.vib === 1 || u?.vib === '1')
  );

  const getDisplayStatus = (user) => {
    const now = new Date();
    if (!user?.last_data_time) return 'OFFLINE';
    const last = new Date(user.last_data_time);
    const diff = now - last;
    if (!Number.isFinite(last.getTime()) || diff >= 180000) return 'OFFLINE';
    if (isSosActive(user, now)) return 'SOS AKTIF';
    if (hasGasAlert(user)) return 'WASPADA';
    return 'ONLINE';
  };

  const getStatusClassName = (statusLabel) => {
    const normalized = String(statusLabel || '').trim().toLowerCase();
    if (normalized === 'sos aktif') return 'sos-active';
    if (normalized === 'waspada') return 'waspada';
    return normalized;
  };

  const getHighestGasSummary = (user) => {
    const checks = [
      { key: 'mq4', label: 'CH₄', val: Number(user?.mq4_ppm) || 0, ratio: (Number(user?.mq4_ppm) || 0) / 15000 },
      { key: 'mq7', label: 'CO', val: Number(user?.mq7_ppm) || 0, ratio: (Number(user?.mq7_ppm) || 0) / 50 },
      { key: 'mq136', label: 'H₂S', val: Number(user?.mq136_ppm) || 0, ratio: (Number(user?.mq136_ppm) || 0) / 10 },
      { key: 'mq2', label: 'LPG', val: Number(user?.mq2_ppm) || 0, ratio: (Number(user?.mq2_ppm) || 0) / 2500 },
      { key: 'mq135', label: 'CO₂', val: Number(user?.mq135_ppm) || 0, ratio: (Number(user?.mq135_ppm) || 0) / 2000 },
    ];
    checks.sort((a, b) => b.ratio - a.ratio);
    const top = checks[0];
    const sev = getGasSeverity(top.key, top.val, null, false);
    return { ...top, sev };
  };

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const usersResponse = await api.get('/api/users');
        setUsers(usersResponse.data || []);
      } catch (error) {
        console.error('Error fetching users:', error);
      }
    };

    fetchUsers();
    const intervalId = setInterval(fetchUsers, 3000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!activeMinerDetail) return;
    const updatedUser = users.find((u) => u.id === activeMinerDetail.id);
    if (updatedUser) {
      setActiveMinerDetail(updatedUser);
    }
  }, [users, activeMinerDetail]);

  const userStats = useMemo(() => {
    let online = 0;
    let sos = 0;
    let warn = 0;
    let offline = 0;

    (users || []).forEach((u) => {
      const st = getDisplayStatus(u);
      if (st === 'OFFLINE') {
        offline++;
      } else if (st === 'SOS AKTIF') {
        sos++;
        online++;
      } else if (st === 'WASPADA') {
        warn++;
        online++;
      } else {
        online++;
      }
    });

    return { total: users.length, online, sos, warn, offline };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();

    return (users || []).filter((user) => {
      const st = getDisplayStatus(user);
      if (statusFilter === 'online' && st === 'OFFLINE') return false;
      if (statusFilter === 'warn' && st !== 'WASPADA') return false;
      if (statusFilter === 'sos' && st !== 'SOS AKTIF') return false;
      if (statusFilter === 'offline' && st !== 'OFFLINE') return false;

      if (!keyword) return true;
      const haystack = [
        getDisplayName(user),
        user?.name,
        user?.username,
        user?.location,
        user?.node != null ? String(user.node) : (user?.node_id != null ? String(user.node_id) : ''),
        st,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(keyword);
    });
  }, [users, searchTerm, statusFilter]);

  const handleOpenDetail = (user) => {
    setActiveMinerDetail(user);
    setConnectionStatus(getDisplayStatus(user) === 'OFFLINE' ? 'disconnected' : 'connected');
    setShowDetailModal(true);
  };

  const closeDetailModal = () => {
    setShowDetailModal(false);
    setActiveMinerDetail(null);
    setConnectionStatus('connected');
  };

  const handleDisconnect = async () => {
    if (!activeMinerDetail?.id) return;
    const ok = await confirm({
      title: 'Putuskan Koneksi Perangkat',
      message: `Tandai perangkat "${getDisplayName(activeMinerDetail)}" sebagai OFFLINE?`,
      confirmText: 'Putuskan',
      cancelText: 'Batal',
      variant: 'warning',
    });
    if (!ok) return;

    setConnectionStatus('disconnecting');
    try {
      await api.post(`/api/users/${activeMinerDetail.id}/disconnect`);
      setActiveMinerDetail((prev) => ({ ...prev, status: 'OFFLINE' }));
      setConnectionStatus('disconnected');
      setUsers((prev) => prev.map((u) => (
        u.id === activeMinerDetail.id ? { ...u, status: 'OFFLINE' } : u
      )));
      toast.info(`Perangkat ${getDisplayName(activeMinerDetail)} ditandai offline.`);
    } catch (error) {
      console.error('Error disconnecting:', error);
      setConnectionStatus('connected');
      toast.error(error.response?.data?.error || 'Gagal memutuskan perangkat.');
    }
  };

  const handleDeleteUser = async () => {
    if (userRole === 'viewer') {
      toast.warning('Hanya Admin atau Editor yang dapat menghapus data pekerja.');
      return;
    }
    if (!activeMinerDetail?.id) return;

    const ok = await confirm({
      title: 'Hapus Pekerja & Helm',
      message: `Yakin ingin menghapus "${getDisplayName(activeMinerDetail)}" dari daftar?`,
      detail: 'Data pekerja akan dihapus dari tabel aktif. Jika helm kembali mengirim data, data baru akan otomatis dibuat.',
      confirmText: 'Hapus',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await api.delete(`/api/users/${activeMinerDetail.id}`);
      setUsers((prev) => prev.filter((u) => u.id !== activeMinerDetail.id));
      toast.success(`"${getDisplayName(activeMinerDetail)}" berhasil dihapus.`);
      closeDetailModal();
    } catch (error) {
      console.error('Error deleting user:', error);
      toast.error('Gagal menghapus data pekerja.');
    }
  };

  return (
    <div className="ms-page users-page-container">
      {/* Compact Page Bar */}
      <header className="ms-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Pekerja & Helm</h1>
            <span className="users-count-pill ms-tabular">{users.length} Terdaftar</span>
          </div>
          <p className="ms-page-sub">Pantau status tiap helm, nilai gas tertinggi, lokasi checkpoint, dan sinyal RSSI.</p>
        </div>
        <div className="ms-page-bar-actions">
          <ActionMenu
            label="Menu lainnya"
            items={[
              {
                label: 'Standar Ambang Batas Gas',
                icon: 'shield-check',
                onClick: () => navigate('/standards'),
              },
              {
                label: 'Info Koneksi Jaringan',
                icon: 'globe',
                onClick: () => navigate('/connection'),
              },
            ]}
          />
        </div>
      </header>

      {/* Compact 1-Row KPI Summary Strip */}
      <div className="users-kpi-strip">
        <button
          type="button"
          className={`users-kpi-chip ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          <span className="k">Total</span>
          <strong className="v ms-tabular">{userStats.total}</strong>
        </button>
        <button
          type="button"
          className={`users-kpi-chip tone-safe ${statusFilter === 'online' ? 'active' : ''}`}
          onClick={() => setStatusFilter('online')}
        >
          <span className="k">Online</span>
          <strong className="v ms-tabular">{userStats.online}</strong>
        </button>
        <button
          type="button"
          className={`users-kpi-chip tone-warn ${statusFilter === 'warn' ? 'active' : ''}`}
          onClick={() => setStatusFilter('warn')}
        >
          <span className="k">Waspada</span>
          <strong className="v ms-tabular">{userStats.warn}</strong>
        </button>
        <button
          type="button"
          className={`users-kpi-chip tone-danger ${statusFilter === 'sos' ? 'active' : ''}`}
          onClick={() => setStatusFilter('sos')}
        >
          <span className="k">SOS Aktif</span>
          <strong className="v ms-tabular">{userStats.sos}</strong>
        </button>
        <button
          type="button"
          className={`users-kpi-chip tone-muted ${statusFilter === 'offline' ? 'active' : ''}`}
          onClick={() => setStatusFilter('offline')}
        >
          <span className="k">Offline</span>
          <strong className="v ms-tabular">{userStats.offline}</strong>
        </button>
      </div>

      {/* Unified Search + Filter Toolbar */}
      <div className="users-toolbar-card">
        <div className="users-search-box">
          <Icon name="search" size={15} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama pekerja, nomor helm, atau lokasi pos..."
            aria-label="Cari pekerja"
          />
          {searchTerm && (
            <button type="button" className="search-clear-btn" onClick={() => setSearchTerm('')} aria-label="Hapus pencarian">
              <Icon name="x" size={13} />
            </button>
          )}
        </div>
        <div className="users-toolbar-meta ms-tabular">
          Menampilkan <strong>{filteredUsers.length}</strong> dari {users.length} helm
        </div>
      </div>

      {/* Main Table Card */}
      <div className="users-table-card">
        <div className="table-responsive">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: 78 }}>Helm</th>
                <th>Nama Pekerja</th>
                <th>Lokasi</th>
                <th>Status</th>
                <th>Gas Tertinggi</th>
                <th>RSSI Node</th>
                <th>Update</th>
                <th style={{ width: 92, textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => {
                const displayStatus = getDisplayStatus(user);
                const isOffline = displayStatus === 'OFFLINE';
                const isSelected = showDetailModal && activeMinerDetail?.id === user.id;
                const lastDate = user.last_data_time ? new Date(user.last_data_time) : null;
                const topGas = getHighestGasSummary(user);

                return (
                  <tr
                    key={user.id}
                    className={`${isOffline ? 'user-offline' : ''} ${isSelected ? 'row-selected' : ''}`.trim()}
                    onClick={() => handleOpenDetail(user)}
                  >
                    <td>
                      <span className="user-id-badge ms-tabular">#{user.node || user.node_id || '-'}</span>
                    </td>
                    <td>
                      <div className="user-info-cell">
                        <div className="user-avatar-sm">{getDisplayName(user).charAt(0).toUpperCase()}</div>
                        <span className="user-name-txt">{getDisplayName(user)}</span>
                      </div>
                    </td>
                    <td>
                      <div className="location-cell">
                        <Icon name="map-pin" size={13} />
                        <span>{getDisplayLocation(user)}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${getStatusClassName(displayStatus)}`}>
                        {displayStatus}
                      </span>
                    </td>
                    <td>
                      <span className={`gas-peak-pill status-${topGas.sev.status} ms-tabular`}>
                        {topGas.label} {topGas.val.toFixed(1)} ppm
                      </span>
                    </td>
                    <td className="ms-tabular">{getDisplayRssi(user.rssi_node)}</td>
                    <td className="ms-tabular time-cell-txt">
                      {lastDate ? lastDate.toLocaleTimeString('id-ID', { hour12: false }) : '-'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenDetail(user);
                        }}
                        className="ms-btn ms-btn-sm"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan="8" className="users-empty-state">
                    {users.length === 0
                      ? 'Belum ada data helm yang masuk. Nyalakan perangkat atau Simulator untuk memulai.'
                      : 'Tidak ada pekerja yang cocok dengan filter pencarian.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Grid */}
        <div className="users-mobile-grid">
          {filteredUsers.map((user) => {
            const displayStatus = getDisplayStatus(user);
            const topGas = getHighestGasSummary(user);
            return (
              <div
                key={user.id}
                className={`user-mobile-card ${displayStatus === 'OFFLINE' ? 'offline' : ''}`}
                onClick={() => handleOpenDetail(user)}
              >
                <div className="umc-top">
                  <span className="user-id-badge ms-tabular">#{user.node || user.node_id || '-'}</span>
                  <span className={`status-badge ${getStatusClassName(displayStatus)}`}>{displayStatus}</span>
                </div>
                <div className="umc-name">{getDisplayName(user)}</div>
                <div className="umc-meta">
                  <span><Icon name="map-pin" size={12} /> {getDisplayLocation(user)}</span>
                  <span className="ms-tabular">{topGas.label}: {topGas.val.toFixed(1)} ppm</span>
                </div>
              </div>
            );
          })}
          {filteredUsers.length === 0 && (
            <div className="users-empty-state">Tidak ada data pekerja untuk ditampilkan.</div>
          )}
        </div>
      </div>

      {/* Right Side Slide-Over Detail Drawer (420px) */}
      {showDetailModal && activeMinerDetail && (
        <div className="users-drawer-backdrop" onClick={closeDetailModal}>
          <aside className="users-drawer-panel" onClick={(e) => e.stopPropagation()} aria-label="Detail Helm Pekerja">
            <div className="drawer-header">
              <div className="drawer-title-group">
                <div className="drawer-avatar">{getDisplayName(activeMinerDetail).charAt(0).toUpperCase()}</div>
                <div>
                  <h3>{getDisplayName(activeMinerDetail)}</h3>
                  <div className="drawer-sub-row">
                    <span className="ms-tabular">Helm #{activeMinerDetail.node || activeMinerDetail.node_id || '-'}</span>
                    <span className={`status-badge ${getStatusClassName(getDisplayStatus(activeMinerDetail))}`}>
                      {getDisplayStatus(activeMinerDetail)}
                    </span>
                  </div>
                </div>
              </div>
              <button type="button" className="drawer-close-btn" onClick={closeDetailModal} aria-label="Tutup panel detail">
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="drawer-body">
              {/* Gas Section with PPM / Volt Switcher */}
              <div className="drawer-section">
                <div className="drawer-section-head">
                  <h4>Pembacaan 5 Sensor Gas</h4>
                  <div className="gas-unit-toggle">
                    <button
                      type="button"
                      className={!isRawMode ? 'active' : ''}
                      onClick={() => setIsRawMode(false)}
                    >
                      PPM
                    </button>
                    <button
                      type="button"
                      className={isRawMode ? 'active' : ''}
                      onClick={() => setIsRawMode(true)}
                    >
                      Volt
                    </button>
                  </div>
                </div>

                <div className="drawer-sensor-list">
                  {[
                    { key: 'mq4', ppm: activeMinerDetail.mq4_ppm, raw: activeMinerDetail.mq4_raw },
                    { key: 'mq7', ppm: activeMinerDetail.mq7_ppm, raw: activeMinerDetail.mq7_raw },
                    { key: 'mq136', ppm: activeMinerDetail.mq136_ppm, raw: activeMinerDetail.mq136_raw },
                    { key: 'mq2', ppm: activeMinerDetail.mq2_ppm, raw: activeMinerDetail.mq2_raw },
                    { key: 'mq135', ppm: activeMinerDetail.mq135_ppm, raw: activeMinerDetail.mq135_raw },
                  ].map((s) => {
                    const cfg = GAS_THRESHOLDS[s.key];
                    const sev = getGasSeverity(s.key, s.ppm, s.raw, isRawMode);
                    return (
                      <div key={s.key} className={`drawer-sensor-row sev-${sev.status}`} title={sev.thresholdInfo}>
                        <div className="dsr-label">
                          <strong>{cfg.short}</strong>
                          <span>{cfg.label}</span>
                        </div>
                        <div className="dsr-val">
                          <span className={`ms-tabular ${sev.colorClass}-text`}>
                            {getDisplayGasVal(s.ppm, s.raw, isRawMode)}
                          </span>
                          <span className={`dsr-tag sev-${sev.status}`}>{sev.label}</span>
                        </div>
                      </div>
                    );
                  })}

                  {(() => {
                    const vibSev = getVibSeverity(activeMinerDetail.vib);
                    return (
                      <div className={`drawer-sensor-row sev-${vibSev.status}`}>
                        <div className="dsr-label">
                          <strong>SW-420</strong>
                          <span>Sensor Getaran</span>
                        </div>
                        <div className="dsr-val">
                          <span className={`${vibSev.colorClass}-text`}>{vibSev.text}</span>
                          <span className={`dsr-tag sev-${vibSev.status}`}>{vibSev.label}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Device Info Grid */}
              <div className="drawer-section">
                <div className="drawer-section-head">
                  <h4>Status Perangkat & Jaringan</h4>
                </div>
                <div className="drawer-info-grid">
                  <div className="drawer-info-box">
                    <span>Lokasi Terakhir</span>
                    <strong>{getDisplayLocation(activeMinerDetail)}</strong>
                  </div>
                  <div className="drawer-info-box">
                    <span>Sinyal SOS</span>
                    <strong className={isSosActive(activeMinerDetail) ? 'gas-danger-text' : 'gas-safe-text'}>
                      {isSosActive(activeMinerDetail) ? 'AKTIF' : 'Normal'}
                    </strong>
                  </div>
                  <div className="drawer-info-box">
                    <span>RSSI Node</span>
                    <strong className="ms-tabular">{getDisplayRssi(activeMinerDetail.rssi_node)}</strong>
                  </div>
                  <div className="drawer-info-box">
                    <span>RSSI Gateway</span>
                    <strong className="ms-tabular">{getDisplayRssi(activeMinerDetail.rssi_gateway)}</strong>
                  </div>
                  <div className="drawer-info-box">
                    <span>Total Paket</span>
                    <strong className="ms-tabular">{getDisplayPacketTotal(activeMinerDetail)}</strong>
                  </div>
                  <div className="drawer-info-box">
                    <span>Update Terakhir</span>
                    <strong className="ms-tabular">
                      {activeMinerDetail.last_data_time
                        ? new Date(activeMinerDetail.last_data_time).toLocaleTimeString('id-ID', { hour12: false })
                        : '-'}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="drawer-footer">
              <button type="button" className="ms-btn ms-btn-primary" style={{ flex: 1 }} onClick={closeDetailModal}>
                Tutup
              </button>
              {(userRole === 'admin' || userRole === 'editor') && (
                <ActionMenu
                  label="Aksi pekerja"
                  direction="up"
                  items={[
                    {
                      label: connectionStatus === 'disconnecting' ? 'Memutuskan...' : 'Tandai Offline',
                      icon: 'wifi-off',
                      disabled: connectionStatus === 'disconnecting' || connectionStatus === 'disconnected',
                      onClick: handleDisconnect,
                    },
                    {
                      label: 'Hapus Pekerja',
                      icon: 'trash',
                      variant: 'danger',
                      dividerBefore: true,
                      onClick: handleDeleteUser,
                    },
                  ]}
                />
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default Users;
