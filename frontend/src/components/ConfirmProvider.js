import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import "./ConfirmProvider.css";

const ConfirmContext = createContext(null);
const ToastContext = createContext(null);

let toastSeq = 1;

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [toasts, setToasts] = useState([]);
  const resolverRef = useRef(null);
  const timersRef = useRef(new Map());

  const closeDialog = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(Boolean(result));
  }, []);

  const confirm = useCallback((options = {}) => {
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setDialog({
        title: options.title || "Konfirmasi",
        message: options.message || "Apakah Anda yakin ingin melanjutkan?",
        detail: options.detail || "",
        confirmText: options.confirmText || "Lanjutkan",
        cancelText: options.cancelText || "Batal",
        variant: options.variant || "primary", // "danger" | "warning" | "primary"
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDialog(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dialog, closeDialog]);

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((type, message, options = {}) => {
    const text = String(message || "").trim();
    if (!text) return null;
    const id = toastSeq++;
    const duration = typeof options.duration === "number" ? options.duration : 3500;
    const title = options.title || "";

    setToasts((prev) => [...prev.slice(-3), { id, type, title, message: text }]);

    if (duration > 0) {
      const timer = setTimeout(() => {
        dismissToast(id);
      }, duration);
      timersRef.current.set(id, timer);
    }
    return id;
  }, [dismissToast]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const toastApi = useMemo(() => ({
    show: (message, type = "info", options = {}) => pushToast(type, message, options),
    success: (message, options = {}) => pushToast("success", message, options),
    error: (message, options = {}) => pushToast("error", message, options),
    warning: (message, options = {}) => pushToast("warning", message, options),
    info: (message, options = {}) => pushToast("info", message, options),
    dismiss: dismissToast,
  }), [pushToast, dismissToast]);

  const dialogIconName = dialog?.variant === "danger"
    ? "alert-triangle"
    : dialog?.variant === "warning"
      ? "alert-circle"
      : "shield-check";

  return (
    <ConfirmContext.Provider value={confirm}>
      <ToastContext.Provider value={toastApi}>
        {children}

        {dialog && createPortal(
          <div
            className="ms-dialog-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ms-dialog-title"
            onClick={() => closeDialog(false)}
          >
            <div
              className={`ms-dialog-card variant-${dialog.variant}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ms-dialog-head">
                <div className={`ms-dialog-icon variant-${dialog.variant}`}>
                  <Icon name={dialogIconName} size={18} />
                </div>
                <h3 id="ms-dialog-title" className="ms-dialog-title">
                  {dialog.title}
                </h3>
                <button
                  type="button"
                  className="ms-dialog-close"
                  onClick={() => closeDialog(false)}
                  aria-label="Tutup dialog"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>

              <div className="ms-dialog-body">
                <p className="ms-dialog-message">{dialog.message}</p>
                {dialog.detail ? <p className="ms-dialog-detail">{dialog.detail}</p> : null}
              </div>

              <div className="ms-dialog-actions">
                <button
                  type="button"
                  className="ms-dialog-btn cancel"
                  onClick={() => closeDialog(false)}
                >
                  {dialog.cancelText}
                </button>
                <button
                  type="button"
                  className={`ms-dialog-btn confirm variant-${dialog.variant}`}
                  onClick={() => closeDialog(true)}
                  autoFocus
                >
                  {dialog.confirmText}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {toasts.length > 0 && createPortal(
          <div className="ms-toast-stack" aria-live="polite" aria-atomic="true">
            {toasts.map((t) => {
              const iconName = t.type === "success"
                ? "check-circle"
                : t.type === "error"
                  ? "alert-triangle"
                  : t.type === "warning"
                    ? "alert-circle"
                    : "info";
              return (
                <div key={t.id} className={`ms-toast-item type-${t.type}`} role="status">
                  <span className={`ms-toast-icon type-${t.type}`}>
                    <Icon name={iconName} size={16} />
                  </span>
                  <div className="ms-toast-content">
                    {t.title ? <strong className="ms-toast-title">{t.title}</strong> : null}
                    <span className="ms-toast-msg">{t.message}</span>
                  </div>
                  <button
                    type="button"
                    className="ms-toast-close"
                    onClick={() => dismissToast(t.id)}
                    aria-label="Tutup notifikasi"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )}
      </ToastContext.Provider>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm harus dipakai di dalam ConfirmProvider");
  }
  return ctx;
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast harus dipakai di dalam ConfirmProvider");
  }
  return ctx;
}
