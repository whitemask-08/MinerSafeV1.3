import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import "./ActionMenu.css";

/**
 * ActionMenu — Tombol titik tiga (⋮) standar untuk aksi sekunder di samping Main Button.
 * items: [{ label, icon, onClick, variant: 'default'|'danger'|'warning'|'safety', active, disabled, dividerBefore, hint }]
 */
export default function ActionMenu({
  items = [],
  label = "Opsi lainnya",
  size = "md", // "md" (36px) | "sm" (30px) | "xs" (26px)
  align = "right", // "right" | "left"
  direction = "down", // "down" | "up"
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const visibleItems = (items || []).filter(Boolean);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuW = menuRef.current?.offsetWidth || 210;
    const menuH = menuRef.current?.offsetHeight || Math.min(300, visibleItems.length * 38 + 16);
    const margin = 10;

    let left = align === "right" ? rect.right - menuW : rect.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - menuW - margin));

    let top;
    if (direction === "up" || (rect.bottom + menuH + 8 > window.innerHeight - margin && rect.top - menuH - 8 > margin)) {
      top = rect.top - menuH - 6;
    } else {
      top = rect.bottom + 6;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - menuH - margin));

    setMenuStyle({ top, left });
  };

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();

    const rafId = requestAnimationFrame(updatePosition);
    const onMouseDown = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onReposition = () => updatePosition();

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, visibleItems.length]);

  if (visibleItems.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`ms-more-trigger size-${size} ${open ? "open" : ""}`.trim()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
      >
        <Icon name="more-vertical" size={size === "xs" ? 14 : 16} />
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          className="ms-more-dropdown"
          style={menuStyle || { visibility: "hidden", top: 0, left: 0 }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          {visibleItems.map((item, idx) => (
            <React.Fragment key={item.id || `${item.label}-${idx}`}>
              {item.dividerBefore && idx > 0 && <div className="ms-more-divider" />}
              <button
                type="button"
                role="menuitem"
                className={`ms-more-item variant-${item.variant || "default"} ${item.active ? "is-active" : ""}`.trim()}
                disabled={Boolean(item.disabled)}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onClick?.();
                }}
              >
                {item.icon && (
                  <span className="ms-more-icon">
                    <Icon name={item.icon} size={14} />
                  </span>
                )}
                <span className="ms-more-label">{item.label}</span>
                {item.hint && <span className="ms-more-hint">{item.hint}</span>}
              </button>
            </React.Fragment>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
