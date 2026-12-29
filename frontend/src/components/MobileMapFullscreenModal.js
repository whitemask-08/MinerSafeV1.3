import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './MobileMapFullscreenModal.css';
import Icon from './Icon';

const MobileMapFullscreenModal = ({
  isOpen,
  onClose,
  mapImage,
  mapBounds,
  mapData = [],
  nodeToUsersMap = {},
  terminalMessages = []
}) => {
  const modalMapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const [showFloatingFeed, setShowFloatingFeed] = useState(true);

  // Helper to determine risk classification for a node
  const getNodeRiskInfo = (st) => {
    if (!st) return { label: 'STANDBY', color: '#f5c518', border: '#f5c518', shadow: 'rgba(245, 197, 24, 0.5)' };
    const stKey = st.device || st.id || '';
    const usersAtNode = nodeToUsersMap[stKey] || nodeToUsersMap[String(stKey).toLowerCase()] || [];
    const now = new Date();
    const activeUsers = usersAtNode.filter(u => {
      if (!u.last_data_time) return false;
      return (now - new Date(u.last_data_time)) <= 15000;
    });

    let maxSev = -1;
    for (const u of activeUsers) {
      let sev = 0;
      if (u.sos_status === 1 || u.danger_status === 1 || (u.ch4_val != null && u.ch4_val > 2.5) || (u.co_val != null && u.co_val > 50)) {
        sev = 2; // Bahaya
      } else if (u.warning_status === 1 || (u.ch4_val != null && u.ch4_val > 1.0) || (u.co_val != null && u.co_val > 25)) {
        sev = 1; // Waspada
      }
      if (sev > maxSev) maxSev = sev;
      if (maxSev >= 2) break;
    }

    if (maxSev >= 2) {
      return { label: 'BAHAYA', color: '#ef4444', border: '#ef4444', shadow: 'rgba(239, 68, 68, 0.8)' };
    } else if (maxSev === 1) {
      return { label: 'WASPADA', color: '#f59e0b', border: '#f59e0b', shadow: 'rgba(245, 158, 11, 0.8)' };
    } else if (activeUsers.length > 0) {
      return { label: 'AMAN', color: '#3ecf6e', border: '#3ecf6e', shadow: 'rgba(62, 207, 110, 0.7)' };
    } else {
      return { label: 'STANDBY', color: '#f5c518', border: '#f5c518', shadow: 'rgba(245, 197, 24, 0.5)' };
    }
  };

  // Disable body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('map-fullscreen-active-body');
    } else {
      document.body.classList.remove('map-fullscreen-active-body');
    }
    return () => {
      document.body.classList.remove('map-fullscreen-active-body');
    };
  }, [isOpen]);

  // Initialize isolated Leaflet Map instance for modal
  useEffect(() => {
    if (!isOpen || !modalMapRef.current) return;

    // Clean existing instance if any
    if (mapInstanceRef.current) {
      try {
        mapInstanceRef.current.remove();
      } catch (e) {}
      mapInstanceRef.current = null;
    }

    const defaultCenter = [-2.5, 115.0];
    const defaultZoom = 12;

    const map = L.map(modalMapRef.current, {
      zoomControl: false,
      attributionControl: false,
      maxZoom: 18,
      minZoom: 4,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    }).setView(defaultCenter, defaultZoom, { animate: false });

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    // Add Image Overlay
    const imageUrl = mapImage || '/map.png';
    const bounds = mapBounds || [[-2.7, 114.4], [-2.3, 115.6]];

    try {
      L.imageOverlay(imageUrl, bounds).addTo(map);
      map.fitBounds(bounds, { animate: false, padding: [2, 2] });
    } catch (e) {
      console.warn("Fullscreen modal map overlay error:", e);
    }

    const safeInvalidate = () => {
      const cur = mapInstanceRef.current;
      if (cur && cur._loaded && cur._mapPane && cur.getContainer()) {
        try { cur.invalidateSize({ animate: false }); } catch (e) {}
      }
    };

    // Invalidate size across multiple frames for clean layout
    const timer1 = setTimeout(safeInvalidate, 100);
    const timer2 = setTimeout(safeInvalidate, 300);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      const cur = mapInstanceRef.current;
      if (cur) {
        try {
          if (cur.scrollWheelZoom) cur.scrollWheelZoom.disable();
          if (cur.doubleClickZoom) cur.doubleClickZoom.disable();
          if (cur.boxZoom) cur.boxZoom.disable();
          if (cur.touchZoom) cur.touchZoom.disable();
          cur.stop();
          cur.off();
          cur.remove();
        } catch (e) {}
        mapInstanceRef.current = null;
      }
    };
  }, [isOpen, mapImage, mapBounds]);

  // Populate station markers when modal opens or mapData changes
  useEffect(() => {
    if (!isOpen || !mapInstanceRef.current || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();

    if (Array.isArray(mapData)) {
      mapData.forEach((st) => {
        const lat = Number(st?.latitude ?? st?.lat);
        const lng = Number(st?.longitude ?? st?.lng);

        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const stationId = st.device || st.id;
          const nodeName = st.name ? String(st.name).trim() : `Node ${stationId}`;
          const risk = getNodeRiskInfo(st);

          const customIcon = L.divIcon({
            className: 'fullscreen-modal-station-marker',
            html: `
              <div style="background: rgba(14, 18, 13, 0.94); border: 2px solid ${risk.border}; width: 36px; height: 36px; border-radius: 50%; box-shadow: 0 0 16px ${risk.shadow}, inset 0 0 8px ${risk.shadow}; display: flex; align-items: center; justify-content: center; color: ${risk.color}; font-weight: 800; backdrop-filter: blur(8px); cursor: pointer;">
                <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; text-align: center;">
                  <span style="font-size: 8px; opacity: 0.9; font-family: monospace; letter-spacing: -0.5px;">#${stationId}</span>
                  <span style="font-size: 9px; font-weight: 800; text-transform: uppercase;">${nodeName.slice(0, 4)}</span>
                </div>
              </div>
            `,
            iconSize: [36, 36],
            iconAnchor: [18, 18]
          });
          const m = L.marker([lat, lng], { icon: customIcon });
          const safeName = nodeName.replace(/</g, '&lt;').replace(/>/g, '&gt;');
          m.bindPopup(`
            <div style="color: #e8e6dc; background: #0e120d; padding: 10px 14px; border-radius: 8px; border: 1px solid ${risk.border}; font-family: sans-serif; min-width: 150px; box-shadow: 0 10px 25px rgba(0,0,0,0.8);">
              <strong style="color: ${risk.color}; font-size: 0.9rem; display: block; margin-bottom: 4px;">${safeName}</strong>
              <div style="font-size: 0.75rem; opacity: 0.85; display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                <span>ID Stasiun:</span> <span style="font-family: monospace; font-weight: bold; color: #ffffff;">#${stationId}</span>
              </div>
              <div style="font-size: 0.75rem; display: flex; justify-content: space-between; gap: 8px;">
                <span>Status Risiko:</span> <span style="font-weight: 800; color: ${risk.color};">${risk.label}</span>
              </div>
            </div>
          `);
          markersLayerRef.current.addLayer(m);
        }
      });
    }
  }, [isOpen, mapData, nodeToUsersMap]);

  if (!isOpen) return null;

  const latestMsg = terminalMessages.length > 0 ? terminalMessages[0] : null;

  return createPortal(
    <div className="mobile-map-modal-overlay">
      <div className="mobile-map-modal-content">
        {/* Floating Top Pill Header */}
        <div className="modal-floating-header-pill">
          <div className="header-left">
            <span className="header-icon"><Icon name="map" size={16} /></span>
            <span className="header-title">Live Map Tracking</span>
            <span className="header-live-badge">Live</span>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} title="Tutup">
            <Icon name="x" size={16} />
          </button>
        </div>

        {/* Dedicated Leaflet Map Canvas */}
        <div ref={modalMapRef} className="modal-map-canvas"></div>

        {/* Single Floating Live Feed Toast ("Muncul Satu-Satu") */}
        {showFloatingFeed && latestMsg && (
          <div className="modal-floating-feed-toast-wrapper">
            <div key={latestMsg.id || latestMsg.time} className={`modal-floating-feed-toast ${latestMsg.type || 'info'}`}>
              <div className="toast-main">
                <span className="toast-icon">
                  {latestMsg.type === 'alert' || latestMsg.type === 'error' ? <Icon name="alert-triangle" size={14} /> :
                   latestMsg.type === 'warning' ? <Icon name="alert-circle" size={14} /> :
                   latestMsg.type === 'aman' || latestMsg.type === 'ok' ? <Icon name="check-circle" size={14} /> :
                   <Icon name="activity" size={14} />}
                </span>
                <span className="toast-text">{latestMsg.message}</span>
              </div>
              <span className="toast-time">{latestMsg.time}</span>
            </div>
          </div>
        )}

        {/* Bottom Horizontal Floating Toolbar */}
        <div className="modal-floating-horizontal-toolbar">
          <button
            type="button"
            className={`floating-tool-btn ${showFloatingFeed ? 'active' : ''}`}
            onClick={() => setShowFloatingFeed(!showFloatingFeed)}
          >
            <Icon name="bell" size={15} />
            <span>{showFloatingFeed ? 'Live Feed: On' : 'Live Feed: Off'}</span>
          </button>

          <button
            type="button"
            className="floating-tool-btn danger"
            onClick={onClose}
          >
            <Icon name="x" size={15} />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MobileMapFullscreenModal;
