import React, { useState, useMemo } from "react";
import Icon from "./Icon";
import "./ThresholdStandardsPage.css";

const GAS_DATA = [
  {
    id: "mq2",
    sensor: "MQ-2",
    pin: "Pin A0",
    formula: "LPG / Asap",
    name: "LPG & Asap Kebakaran",
    primaryRef: "NFPA 72 / OSHA",
    desc: "Mendeteksi propana, butana, hidrokarbon mudah terbakar, dan partikulat asap awal di lorong atau ruang peralatan.",
    healthImpact: "Asap pekat mengiritasi saluran napas, menurunkan jarak pandang evakuasi, dan menandakan potensi kebakaran peralatan listrik atau konveyor.",
    thresholds: {
      safe:   { ppm: "< 1.000 ppm",       volt: "< 3.18 V",       note: "Kondisi udara normal tanpa indikasi asap atau kebocoran gas bakar." },
      warn:   { ppm: "1.000 – 2.499 ppm", volt: "3.18 – 3.90 V",  note: "LED Kuning. Periksa instalasi listrik, konveyor, dan sumber asap." },
      danger: { ppm: "≥ 2.500 ppm",       volt: "≥ 3.91 V",       note: "LED Merah + Buzzer. Siapkan APAR dan evakuasi dari area asap." },
    },
    authorities: [
      { name: "NFPA 72", type: "Fire Safety", limit: "2.500 ppm eq.", desc: "Standar alarm kebakaran untuk ruang industri tertutup." },
      { name: "OSHA 29 CFR 1910.110", type: "TWA", limit: "1.000 ppm", desc: "Pengendalian paparan LPG di ruang kerja tertutup." },
    ],
  },
  {
    id: "mq4",
    sensor: "MQ-4",
    pin: "Pin A1",
    formula: "CH₄",
    name: "Gas Metana (Firedamp)",
    primaryRef: "Kepmen ESDM 1827/2018",
    desc: "Gas hidrokarbon utama tambang batubara yang mudah meledak jika mencapai Lower Explosive Limit (LEL 5% volume).",
    healthImpact: "Berisiko ledakan bawah tanah serta mendesak oksigen (simple asphyxiant) yang memicu sesak napas mendadak.",
    thresholds: {
      safe:   { ppm: "< 5.000 ppm",        volt: "< 3.52 V",       note: "Di bawah 10% LEL, aman untuk operasi rutin." },
      warn:   { ppm: "5.000 – 14.999 ppm", volt: "3.52 – 4.14 V",  note: "LED Kuning. Naikkan kapasitas blower ventilasi ke muka kerja." },
      danger: { ppm: "≥ 15.000 ppm",       volt: "≥ 4.15 V",       note: "LED Merah + Buzzer (1,5% vol). Putus daya listrik dan evakuasi segera." },
    },
    authorities: [
      { name: "Kepmen ESDM No. 1827/2018", type: "Kaidah Tambang", limit: "15.000 ppm (1,5%)", desc: "Wajib putus listrik dan evakuasi pekerja pada 1,5% volume." },
      { name: "MSHA 30 CFR § 75.323", type: "Mine Rule", limit: "15.000 ppm (1,5%)", desc: "Batas wajib pemutusan sirkuit daya di tambang bawah tanah AS." },
      { name: "Batas LEL Metana", type: "Fisika Gas", limit: "50.000 ppm (5,0%)", desc: "Rentang ledakan metana di udara (5% – 15% volume)." },
    ],
  },
  {
    id: "mq7",
    sensor: "MQ-7",
    pin: "Pin A2",
    formula: "CO",
    name: "Karbon Monoksida",
    primaryRef: "Permenaker 5/2018",
    desc: "Gas beracun tidak berwarna dan tidak berbau dari pembakaran mesin diesel atau batubara. Mengikat hemoglobin 200x lebih kuat dari oksigen.",
    healthImpact: "Paparan 25–50 ppm memicu pusing dan penurunan fokus dalam 1–2 jam; kadar > 200 ppm menyebabkan mual, pingsan, hingga fatal.",
    thresholds: {
      safe:   { ppm: "< 25 ppm",     volt: "< 2.93 V",       note: "Aman untuk shift kerja harian 8 jam." },
      warn:   { ppm: "25 – 49 ppm",  volt: "2.93 – 3.66 V",  note: "LED Kuning. Tingkatkan ventilasi udara sekunder di zona kerja." },
      danger: { ppm: "≥ 50 ppm",     volt: "≥ 3.67 V",       note: "LED Merah + Buzzer. Evakuasi ke terowongan utama / refuge chamber." },
    },
    authorities: [
      { name: "Permenaker No. 5/2018 (RI)", type: "NAB TWA", limit: "25 ppm", desc: "Nilai Ambang Batas rata-rata 8 jam kerja di Indonesia." },
      { name: "OSHA 29 CFR 1910.1000", type: "PEL", limit: "50 ppm", desc: "Batas paparan izin hukum tempat kerja AS." },
      { name: "NIOSH (CDC)", type: "REL / Ceiling", limit: "35 / 200 ppm", desc: "Rekomendasi paparan kerja aman dan batas atas mutlak." },
      { name: "ACGIH", type: "TLV-TWA", limit: "25 ppm", desc: "Konsensus higienis industri internasional." },
    ],
  },
  {
    id: "mq135",
    sensor: "MQ-135",
    pin: "Pin A3",
    formula: "CO₂ / Udara",
    name: "Kualitas Udara & CO₂",
    primaryRef: "ASHRAE 62.1 / ESDM",
    desc: "Indikator kualitas ventilasi dan akumulasi CO₂ (blackdamp) yang menurunkan kadar oksigen bebas di lorong kerja.",
    healthImpact: "Kadar > 1.000 ppm menimbulkan kantuk dan kelelahan; kadar > 2.000 ppm memicu napas cepat, pusing, dan defisiensi oksigen.",
    thresholds: {
      safe:   { ppm: "< 1.000 ppm",       volt: "< 2.93 V",       note: "Sirkulasi udara segar memadai untuk aktivitas kerja." },
      warn:   { ppm: "1.000 – 1.999 ppm", volt: "2.93 – 3.66 V",  note: "LED Kuning. Kualitas udara menurun, optimalkan blower ventilasi." },
      danger: { ppm: "≥ 2.000 ppm",       volt: "≥ 3.67 V",       note: "LED Merah. Udara pengap (blackdamp), kurangi paparan & periksa ventilasi." },
    },
    authorities: [
      { name: "Permenaker No. 5/2018 (RI)", type: "NAB TWA", limit: "5.000 ppm", desc: "Batas paparan harian maksimum CO₂ ruang kerja." },
      { name: "Kepmen ESDM No. 1827/2018", type: "Standar Tambang", limit: "5.000 ppm", desc: "CO₂ maksimal 0,5% volume dan O₂ minimal 19,5%." },
      { name: "ASHRAE 62.1", type: "Ventilasi", limit: "1.000 ppm", desc: "Batas ideal sirkulasi udara ruang tertutup." },
    ],
  },
  {
    id: "mq136",
    sensor: "MQ-136",
    pin: "Pin A6",
    formula: "H₂S",
    name: "Hidrogen Sulfida",
    primaryRef: "Permenaker / NIOSH",
    desc: "Gas beracun berbau telur busuk di kadar rendah, namun melumpuhkan penciuman pada konsentrasi tinggi sehingga tidak tercium.",
    healthImpact: "Di atas 10 ppm memicu kelelahan penciuman; di atas 50 ppm dapat menyebabkan edema paru dan kehilangan kesadaran mendadak.",
    thresholds: {
      safe:   { ppm: "< 5 ppm",    volt: "< 2.69 V",       note: "Area bebas akumulasi gas asam sulfida." },
      warn:   { ppm: "5 – 9 ppm",  volt: "2.69 – 3.41 V",  note: "LED Kuning. Gunakan respirator gas asam, batasi paparan maks. 15 menit." },
      danger: { ppm: "≥ 10 ppm",   volt: "≥ 3.42 V",       note: "LED Merah + Buzzer. Bahaya tinggi, pakai SCBA dan evakuasi segera." },
    },
    authorities: [
      { name: "Permenaker No. 5/2018 (RI)", type: "NAB STEL", limit: "5 ppm", desc: "Batas pemaparan singkat 15 menit di Indonesia." },
      { name: "ACGIH TLV", type: "STEL", limit: "5 ppm", desc: "Batas puncak untuk mencegah gangguan saraf napas." },
      { name: "NIOSH REL", type: "Ceiling (10m)", limit: "10 ppm", desc: "Batas atas 10 menit; IDLH pada 100 ppm." },
      { name: "OSHA PEL", type: "Ceiling", limit: "20 ppm", desc: "Batas puncak regulasi keselamatan industri AS." },
    ],
  },
];

const INSTITUTIONS = [
  { name: "Kemnaker RI", code: "Permenaker No. 5/2018", desc: "Nilai Ambang Batas (NAB) faktor kimia tempat kerja Indonesia (CO 25 ppm, H₂S 5 ppm STEL)." },
  { name: "Kementerian ESDM RI", code: "Kepmen ESDM 1827/2018", desc: "Pedoman kaidah tambang bawah tanah; wajib cut-off listrik & evakuasi pada CH₄ 1,5% (15.000 ppm)." },
  { name: "OSHA", code: "29 CFR 1910 Subpart Z", desc: "Permissible Exposure Limit (PEL) resmi Departemen Tenaga Kerja AS." },
  { name: "NIOSH (CDC)", code: "Chemical Hazards Guide", desc: "Rekomendasi paparan ilmiah (REL) serta batas bahaya langsung terhadap jiwa (IDLH)." },
  { name: "ACGIH", code: "TLV-TWA / TLV-STEL", desc: "Acuan konsensus higienis industri internasional yang diperbarui secara berkala." },
  { name: "MSHA", code: "30 CFR Part 75", desc: "Standar keselamatan tambang batubara bawah tanah federal AS." },
];

export default function ThresholdStandardsPage() {
  const [isRawMode, setIsRawMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [openIds, setOpenIds] = useState({ mq7: true, mq4: true });
  const [infoTab, setInfoTab] = useState("sop"); // 'sop' | 'institutions'

  const toggleCard = (id) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredGases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GAS_DATA;
    return GAS_DATA.filter((g) => (
      g.sensor.toLowerCase().includes(q) ||
      g.name.toLowerCase().includes(q) ||
      g.formula.toLowerCase().includes(q) ||
      g.primaryRef.toLowerCase().includes(q) ||
      g.authorities.some((a) => a.name.toLowerCase().includes(q) || a.limit.toLowerCase().includes(q))
    ));
  }, [searchQuery]);

  return (
    <div className="ms-page std-page">
      {/* Compact Page Bar */}
      <header className="ms-page-bar">
        <div className="ms-page-bar-left">
          <div className="ms-page-title-row">
            <h1>Standar Ambang Batas & Regulasi</h1>
            <span className="std-count-pill">5 Sensor Gas · 6 Acuan</span>
          </div>
          <p className="ms-page-sub">
            Referensi ambang batas Aman, Waspada, dan Bahaya yang diterapkan pada helm dan backend MinerSafe.
          </p>
        </div>

        <div className="ms-page-bar-actions">
          <div className="std-search-box">
            <Icon name="search" size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari sensor, gas, regulasi..."
              aria-label="Cari standar gas"
            />
            {searchQuery && (
              <button type="button" className="std-clear-btn" onClick={() => setSearchQuery("")}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

          <div className="std-unit-switch" role="group" aria-label="Pilih satuan">
            <button type="button" className={!isRawMode ? "active" : ""} onClick={() => setIsRawMode(false)}>
              PPM
            </button>
            <button type="button" className={isRawMode ? "active" : ""} onClick={() => setIsRawMode(true)}>
              Volt
            </button>
          </div>
        </div>
      </header>

      {/* 1-Glance Comparison Table */}
      <section className="std-table-card">
        <div className="std-section-head">
          <h2>Ringkasan 5 Sensor Gas</h2>
          <span className="std-unit-note ms-tabular">
            Satuan aktif: {isRawMode ? "Tegangan ADC (Volt)" : "Konsentrasi (PPM)"}
          </span>
        </div>

        <div className="table-responsive">
          <table className="std-compare-table">
            <thead>
              <tr>
                <th>Sensor</th>
                <th>Target Gas</th>
                <th>Normal</th>
                <th>Waspada</th>
                <th>Bahaya</th>
                <th>Acuan Utama</th>
              </tr>
            </thead>
            <tbody>
              {filteredGases.map((g) => (
                <tr key={g.id} onClick={() => toggleCard(g.id)} style={{ cursor: "pointer" }}>
                  <td>
                    <span className="std-sensor-tag ms-tabular">{g.sensor}</span>
                    <span className="std-pin-sub">{g.pin}</span>
                  </td>
                  <td>
                    <strong>{g.formula}</strong>
                    <span className="std-gas-sub">{g.name}</span>
                  </td>
                  <td>
                    <span className="std-val safe ms-tabular">
                      {isRawMode ? g.thresholds.safe.volt : g.thresholds.safe.ppm}
                    </span>
                  </td>
                  <td>
                    <span className="std-val warn ms-tabular">
                      {isRawMode ? g.thresholds.warn.volt : g.thresholds.warn.ppm}
                    </span>
                  </td>
                  <td>
                    <span className="std-val danger ms-tabular">
                      {isRawMode ? g.thresholds.danger.volt : g.thresholds.danger.ppm}
                    </span>
                  </td>
                  <td className="std-ref-cell">{g.primaryRef}</td>
                </tr>
              ))}
              {filteredGases.length === 0 && (
                <tr>
                  <td colSpan="6" className="std-empty">
                    Tidak ada sensor yang cocok dengan "{searchQuery}".
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2-Column Collapsible Regulation Detail Accordions */}
      <section className="std-accordion-section">
        <div className="std-section-head">
          <h2>Detail Regulasi & Dampak per Sensor</h2>
          <button
            type="button"
            className="ms-btn ms-btn-sm ms-btn-ghost"
            onClick={() => {
              const allOpen = filteredGases.every((g) => openIds[g.id]);
              const next = {};
              filteredGases.forEach((g) => { next[g.id] = !allOpen; });
              setOpenIds(next);
            }}
          >
            {filteredGases.every((g) => openIds[g.id]) ? "Tutup Semua" : "Buka Semua"}
          </button>
        </div>

        <div className="std-accordion-grid">
          {filteredGases.map((g) => {
            const isOpen = Boolean(openIds[g.id]);
            return (
              <div key={g.id} className={`std-acc-card ${isOpen ? "open" : ""}`}>
                <button
                  type="button"
                  className="std-acc-trigger"
                  onClick={() => toggleCard(g.id)}
                  aria-expanded={isOpen}
                >
                  <div className="std-acc-left">
                    <span className="std-sensor-tag ms-tabular">{g.sensor}</span>
                    <div className="std-acc-titles">
                      <strong>{g.name} ({g.formula})</strong>
                      <span>{g.primaryRef}</span>
                    </div>
                  </div>
                  <Icon name="chevron-down" size={16} className={`std-caret ${isOpen ? "rotated" : ""}`} />
                </button>

                {isOpen && (
                  <div className="std-acc-body">
                    <p className="std-acc-desc">{g.desc}</p>
                    <div className="std-impact-box">
                      <strong>Dampak Kesehatan:</strong> {g.healthImpact}
                    </div>

                    <div className="std-sop-mini">
                      <div className="ssm-row safe">
                        <span>Aman ({isRawMode ? g.thresholds.safe.volt : g.thresholds.safe.ppm})</span>
                        <p>{g.thresholds.safe.note}</p>
                      </div>
                      <div className="ssm-row warn">
                        <span>Waspada ({isRawMode ? g.thresholds.warn.volt : g.thresholds.warn.ppm})</span>
                        <p>{g.thresholds.warn.note}</p>
                      </div>
                      <div className="ssm-row danger">
                        <span>Bahaya ({isRawMode ? g.thresholds.danger.volt : g.thresholds.danger.ppm})</span>
                        <p>{g.thresholds.danger.note}</p>
                      </div>
                    </div>

                    <table className="std-auth-table">
                      <thead>
                        <tr>
                          <th>Lembaga</th>
                          <th>Jenis</th>
                          <th style={{ textAlign: "right" }}>Batas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.authorities.map((a, i) => (
                          <tr key={i}>
                            <td>
                              <strong>{a.name}</strong>
                              <small>{a.desc}</small>
                            </td>
                            <td><span className="std-type-chip">{a.type}</span></td>
                            <td style={{ textAlign: "right" }} className="ms-tabular">{a.limit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Secondary Bottom Tabs: SOP & Lembaga Acuan */}
      <section className="std-bottom-panel">
        <div className="std-tabs-bar">
          <button
            type="button"
            className={infoTab === "sop" ? "active" : ""}
            onClick={() => setInfoTab("sop")}
          >
            Protokol Respon K3 & Pemicu Darurat
          </button>
          <button
            type="button"
            className={infoTab === "institutions" ? "active" : ""}
            onClick={() => setInfoTab("institutions")}
          >
            6 Lembaga Acuan Resmi
          </button>
        </div>

        {infoTab === "sop" ? (
          <div className="std-sop-grid">
            <div className="std-sop-card tone-safe">
              <strong>Normal (LED Hijau)</strong>
              <p>Semua 5 parameter gas di bawah ambang waspada. Sirkulasi ventilasi berjalan normal dan pekerjaan dilanjutkan seperti biasa.</p>
            </div>
            <div className="std-sop-card tone-warn">
              <strong>Waspada (LED Kuning)</strong>
              <p>Minimal 1 sensor mencapai ambang waspada. Hubungi pengawas regu, pakai respirator, dan tingkatkan blower ventilasi.</p>
            </div>
            <div className="std-sop-card tone-danger">
              <strong>Bahaya / SOS / Getaran (LED Merah + Buzzer)</strong>
              <p>Hentikan pekerjaan seketika, aktifkan self-rescuer, putus daya listrik area (jika CH₄ ≥ 15.000 ppm), dan evakuasi ke jalur aman.</p>
            </div>
          </div>
        ) : (
          <div className="std-inst-grid">
            {INSTITUTIONS.map((inst) => (
              <div key={inst.name} className="std-inst-card">
                <div className="sic-head">
                  <strong>{inst.name}</strong>
                  <span className="std-type-chip">{inst.code}</span>
                </div>
                <p>{inst.desc}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
