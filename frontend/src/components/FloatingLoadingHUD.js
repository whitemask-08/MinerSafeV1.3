import React, { useState, useEffect } from "react";
import Icon from "./Icon";
import "./FloatingLoadingHUD.css";

/**
 * FloatingLoadingHUD
 * Komponen overlay proses asynchronous agar operator tidak spam klik.
 */
export default function FloatingLoadingHUD({
  isOpen = false,
  title = "Memproses Permintaan...",
  subtitle = "Mohon tunggu sebentar, sistem sedang menyinkronkan data...",
  stage = null,
  type = "info", // "info" | "success" | "danger" | "warning"
  onCancel = null,
  showCancelAfterMs = 12000,
}) {
  const [canEmergencyCancel, setCanEmergencyCancel] = useState(false);

  useEffect(() => {
    let cancelTimer = null;
    if (isOpen) {
      setCanEmergencyCancel(false);
      cancelTimer = setTimeout(() => {
        setCanEmergencyCancel(true);
      }, showCancelAfterMs);
    } else {
      setCanEmergencyCancel(false);
    }

    return () => {
      if (cancelTimer) clearTimeout(cancelTimer);
    };
  }, [isOpen, showCancelAfterMs]);

  if (!isOpen) return null;

  return (
    <div
      className="floating-hud-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hud-title"
    >
      <div className={`floating-hud-card ${type}`}>
        <div className="hud-radar-wrap">
          <div className="hud-sonar-wave wave-1"></div>
          <div className="hud-sonar-wave wave-2"></div>
          <div className="hud-radar-icon">
            <svg
              className="hud-tech-spinner"
              viewBox="0 0 50 50"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle
                cx="25"
                cy="25"
                r="22"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray="34 104"
                strokeLinecap="round"
              />
            </svg>
            <div className="hud-brand-badge">
              <img src="/brand/logo-icon.png" alt="MinerSafe" />
            </div>
          </div>
        </div>

        <div className="hud-body">
          {stage && (
            <div className="hud-kicker">
              <span className="hud-stage-badge">{stage}</span>
            </div>
          )}

          <h3 id="hud-title" className="hud-title">
            {title}
          </h3>

          <p className="hud-subtitle">{subtitle}</p>

          <div className="hud-progress-track">
            <div className={`hud-progress-bar ${type}`}></div>
          </div>

          <div className="hud-footer-note">
            <span>Jangan tutup jendela browser sampai proses selesai.</span>
          </div>

          {canEmergencyCancel && onCancel && (
            <div className="hud-emergency-wrap">
              <button
                type="button"
                className="hud-emergency-btn"
                onClick={onCancel}
              >
                <Icon name="x" size={14} />
                <span>Batalkan</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
