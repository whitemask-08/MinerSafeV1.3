import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

const Dropdown = ({
  value,
  options,
  onChange,
  icon,
  ariaLabel,
  onInteractingChange,
  className,
}) => {
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuCoords, setMenuCoords] = useState({ top: 0, left: 0, width: 200 });

  const normalizedOptions = useMemo(() => {
    return (options || []).map(o => ({ value: String(o.value), label: String(o.label) }));
  }, [options]);

  const selected = useMemo(() => {
    const v = value == null ? '' : String(value);
    return normalizedOptions.find(o => o.value === v) || normalizedOptions[0] || { value: v, label: v };
  }, [normalizedOptions, value]);

  const listboxId = useMemo(() => `dropdown-${Math.random().toString(16).slice(2)}`, []);

  const updateCoords = () => {
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      setMenuCoords({
        top: rect.bottom + 4,
        left: rect.left,
        width: Math.max(160, rect.width)
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    updateCoords();

    const onDocMouseDown = (e) => {
      const el = wrapRef.current;
      const menuEl = document.getElementById(listboxId);
      if (el && el.contains(e.target)) return;
      if (menuEl && menuEl.contains(e.target)) return;
      setOpen(false);
    };

    const onResizeOrScroll = () => {
      updateCoords();
    };

    document.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);

    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open, listboxId]);

  useEffect(() => {
    onInteractingChange?.(open);
  }, [open, onInteractingChange]);

  const openWithIndex = (idx) => {
    updateCoords();
    setOpen(true);
    setActiveIndex(clamp(idx, 0, Math.max(0, normalizedOptions.length - 1)));
  };

  const close = () => setOpen(false);

  const selectAt = (idx) => {
    const o = normalizedOptions[idx];
    if (!o) return;
    onChange?.(o.value);
    close();
    btnRef.current?.focus();
  };

  const onButtonKeyDown = (e) => {
    const key = e.key;
    const selectedIndex = normalizedOptions.findIndex(o => o.value === selected.value);

    if (key === 'ArrowDown') {
      e.preventDefault();
      if (!open) return openWithIndex(Math.max(0, selectedIndex));
      setActiveIndex(i => clamp(i + 1, 0, Math.max(0, normalizedOptions.length - 1)));
      return;
    }

    if (key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return openWithIndex(Math.max(0, selectedIndex));
      setActiveIndex(i => clamp(i - 1, 0, Math.max(0, normalizedOptions.length - 1)));
      return;
    }

    if (key === 'Enter' || key === ' ') {
      e.preventDefault();
      if (!open) {
        openWithIndex(Math.max(0, selectedIndex));
        return;
      }
      selectAt(activeIndex);
      return;
    }

    if (key === 'Escape') {
      if (open) {
        e.preventDefault();
        close();
      }
      return;
    }

    if (key === 'Home') {
      if (!open) return;
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (key === 'End') {
      if (!open) return;
      e.preventDefault();
      setActiveIndex(Math.max(0, normalizedOptions.length - 1));
    }
  };

  const selectedIndex = normalizedOptions.findIndex(o => o.value === selected.value);

  return (
    <div ref={wrapRef} className={`gas-trend-select-wrap ${className || ''}`.trim()} aria-label={ariaLabel}>
      {icon && <span className="gas-trend-select-icon">{icon}</span>}
      <button
        ref={btnRef}
        type="button"
        className="gas-trend-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (open) close();
          else openWithIndex(Math.max(0, selectedIndex));
        }}
        onKeyDown={onButtonKeyDown}
      >
        <span className="gas-trend-select-value">{selected.label}</span>
      </button>
      <span className={`gas-trend-select-chevron ${open ? 'open' : ''}`}>▾</span>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          className="gas-trend-menu portal-dropdown-menu"
          role="listbox"
          id={listboxId}
          aria-label={ariaLabel}
          style={{
            position: 'fixed',
            top: `${menuCoords.top}px`,
            left: `${menuCoords.left}px`,
            minWidth: `${menuCoords.width}px`,
            zIndex: 999999
          }}
        >
          {normalizedOptions.map((o, idx) => {
            const isSelected = idx === selectedIndex;
            const isActive = idx === activeIndex;
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`gas-trend-menu-item ${isSelected ? 'selected' : ''} ${isActive ? 'active' : ''}`.trim()}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => selectAt(idx)}
              >
                <span className="label">{o.label}</span>
                {isSelected && <span className="check"><Icon name="check" size={13} /></span>}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
};

export default Dropdown;
