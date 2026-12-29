import React from "react";

const ICONS = {
  menu: {
    viewBox: "0 0 24 24",
    d: "M3 12h18M3 6h18M3 18h18",
  },
  close: {
    viewBox: "0 0 24 24",
    d: "M18 6L6 18M6 6l12 12",
  },
  shield: {
    viewBox: "0 0 24 24",
    d: "M12 2l7 4v6c0 5-3 10-7 12C8 22 5 17 5 12V6l7-4z",
  },
  python: {
    viewBox: "0 0 24 24",
    d: "M11.9 2c-3.3 0-5.2 1.5-5.2 3.6v1.9h5.4c1.1 0 1.9.8 1.9 1.9v3.1h1.3c2.1 0 3.6-1.5 3.6-3.6V5.6C18.9 3.5 16.9 2 11.9 2zM9.8 4a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zm2.3 18c3.3 0 5.2-1.5 5.2-3.6v-1.9h-5.4c-1.1 0-1.9-.8-1.9-1.9v-3.1h-1.3c-2.1 0-3.6 1.5-3.6 3.6v3.3c0 2.1 2 3.6 7 3.6zm2.1-2a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8z",
  },
  grid: {
    viewBox: "0 0 24 24",
    d: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z",
  },
  users: {
    viewBox: "0 0 24 24",
    d: "M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m15 0v-2a4 4 0 0 0-3-3.87M20 21v-2a4 4 0 0 0-3-3.87M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm8 0a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7",
  },
  user: {
    viewBox: "0 0 24 24",
    d: "M20 21a8 8 0 0 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  },
  briefcase: {
    viewBox: "0 0 24 24",
    d: "M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m-13 3h18m-2 0v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8",
  },
  search: {
    viewBox: "0 0 24 24",
    d: "m21 21-4.35-4.35M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15z",
  },
  map: {
    viewBox: "0 0 24 24",
    d: "M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3zM9 3v15m6-12v15",
  },
  refresh: {
    viewBox: "0 0 24 24",
    d: "M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6",
  },
  download: {
    viewBox: "0 0 24 24",
    d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m4-5 5 5 5-5m-5 5V3",
  },
  bell: {
    viewBox: "0 0 24 24",
    d: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9m-7 13a2 2 0 0 0 4 0",
  },
  "bell-off": {
    viewBox: "0 0 24 24",
    d: "M13.7 21a2 2 0 0 1-3.4 0M18.6 18.6A6 6 0 0 1 21 14c0-7 3-9 3-9H8.1M3 3l18 18M5.2 5.2A6 6 0 0 0 6 8c0 7-3 9-3 9h11.8",
  },
  settings: {
    viewBox: "0 0 24 24",
    d: "M12 1l1.5 2.6 3-.2.9 2.9 2.6 1.5-1.1 2.8 1.1 2.8-2.6 1.5-.9 2.9-3-.2L12 23l-1.5-2.6-3 .2-.9-2.9-2.6-1.5 1.1-2.8L3 9.6l2.6-1.5.9-2.9 3 .2L12 1zm0 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  },
  lock: {
    viewBox: "0 0 24 24",
    d: "M7 11V7a5 5 0 0 1 10 0v4M8 21h8a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2z",
  },
  eye: {
    viewBox: "0 0 24 24",
    d: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  },
  "eye-off": {
    viewBox: "0 0 24 24",
    d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22M12 12a3 3 0 0 1-3-3",
  },
  mail: {
    viewBox: "0 0 24 24",
    d: "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zM22 6l-10 7L2 6",
  },
  "at-sign": {
    viewBox: "0 0 24 24",
    d: "M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0zm0 0v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.9 7.4",
  },
  "shield-check": {
    viewBox: "0 0 24 24",
    d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  },
  logout: {
    viewBox: "0 0 24 24",
    d: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9",
  },
  history: {
    viewBox: "0 0 24 24",
    d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5 M12 7v5l4 2",
  },
  clock: {
    viewBox: "0 0 24 24",
    d: "M12 8v5l3 2m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  },
  pin: {
    viewBox: "0 0 24 24",
    d: "M21 10c0 6-9 13-9 13S3 16 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  },
  "map-pin": {
    viewBox: "0 0 24 24",
    d: "M21 10c0 6-9 13-9 13S3 16 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  },
  trash: {
    viewBox: "0 0 24 24",
    d: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m-1 0v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6m3 4v8m4-8v8",
  },
  "chevron-down": {
    viewBox: "0 0 24 24",
    d: "m6 9 6 6 6-6",
  },
  "chevron-left": {
    viewBox: "0 0 24 24",
    d: "m15 18-6-6 6-6",
  },
  "chevron-right": {
    viewBox: "0 0 24 24",
    d: "m9 18 6-6-6-6",
  },
  info: {
    viewBox: "0 0 24 24",
    d: "M12 16h.01M12 8h.01M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20z",
  },
  "alert-triangle": {
    viewBox: "0 0 24 24",
    d: "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4m0 4h.01",
  },
  "alert-circle": {
    viewBox: "0 0 24 24",
    d: "M12 8v4m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z",
  },
  "check-circle": {
    viewBox: "0 0 24 24",
    d: "M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4L12 14.01l-3-3",
  },
  activity: {
    viewBox: "0 0 24 24",
    d: "M22 12h-4l-3 9L9 3l-3 9H2",
  },
  radio: {
    viewBox: "0 0 24 24",
    d: "M16.32 14.89a6 6 0 1 1-8.64 0M12 12v.01M19.07 12.12a10 10 0 1 1-14.14 0M12 8v.01",
  },
  "arrow-down": {
    viewBox: "0 0 24 24",
    d: "M12 5v14m7-7-7 7-7-7",
  },
  plus: {
    viewBox: "0 0 24 24",
    d: "M12 5v14m-7-7h14",
  },
  "plus-circle": {
    viewBox: "0 0 24 24",
    d: "M12 8v8m-4-4h8m-4 8a10 10 0 1 1 0-20 10 10 0 0 1 0 20z",
  },
  "upload-cloud": {
    viewBox: "0 0 24 24",
    d: "M16 16l-4-4-4 4m4-4v9m7-3a5 5 0 0 0-3-9.7 7 7 0 1 0-12 3",
  },
  folder: {
    viewBox: "0 0 24 24",
    d: "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z",
  },
  x: {
    viewBox: "0 0 24 24",
    d: "M18 6L6 18M6 6l12 12",
  },
  "wifi-off": {
    viewBox: "0 0 24 24",
    d: "M1 1l22 22M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.58 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01",
  },
  unlock: {
    viewBox: "0 0 24 24",
    d: "M7 11V7a5 5 0 0 1 9.9-1M8 21h8a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2z",
  },
  "edit-2": {
    viewBox: "0 0 24 24",
    d: "M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z",
  },
  flask: {
    viewBox: "0 0 24 24",
    d: "M9 3h6m-3 0v7.2a4 4 0 0 1 1.2 2.8v5A2 2 0 0 1 11 20H8a2 2 0 0 1-2-2v-5a4 4 0 0 1 1.2-2.8V3",
  },
  maximize: {
    viewBox: "0 0 24 24",
    d: "M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3",
  },
  minimize: {
    viewBox: "0 0 24 24",
    d: "M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3",
  },
  play: {
    viewBox: "0 0 24 24",
    d: "M5 3l14 9-14 9V3z",
  },
  pause: {
    viewBox: "0 0 24 24",
    d: "M6 4h4v16H6zM14 4h4v16h-4z",
  },
  stop: {
    viewBox: "0 0 24 24",
    d: "M4 4h16v16H4z",
  },
  copy: {
    viewBox: "0 0 24 24",
    d: "M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  },
  check: {
    viewBox: "0 0 24 24",
    d: "M20 6L9 17l-5-5",
  },
  wifi: {
    viewBox: "0 0 24 24",
    d: "M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01",
  },
  globe: {
    viewBox: "0 0 24 24",
    d: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm-7.93-9h15.86M12 4a15.3 15.3 0 0 0-4 8 15.3 15.3 0 0 0 4 8 15.3 15.3 0 0 0 4-8 15.3 15.3 0 0 0-4-8z",
  },
  server: {
    viewBox: "0 0 24 24",
    d: "M2 2h20v8H2zM2 14h20v8H2zM6 6h.01M6 18h.01",
  },
  terminal: {
    viewBox: "0 0 24 24",
    d: "m4 17 6-6-6-6m8 14h8",
  },
  "more-vertical": {
    viewBox: "0 0 24 24",
    d: "M12 5h.01M12 12h.01M12 19h.01",
  },
};

const Icon = ({ name, size = 18, className = "", title }) => {
  const icon = ICONS[name];
  if (!icon) return null;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={icon.viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : "presentation"}
    >
      {title ? <title>{title}</title> : null}
      <path d={icon.d} />
    </svg>
  );
};

export const iconMarkup = (name, size = 18, className = "") => {
  const icon = ICONS[name];
  if (!icon) return "";
  const safeClass = String(className || "").replace(/"/g, "");
  return `
    <svg class="${safeClass}" width="${size}" height="${size}" viewBox="${icon.viewBox}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="${icon.d}"></path>
    </svg>
  `.trim();
};

export default Icon;
