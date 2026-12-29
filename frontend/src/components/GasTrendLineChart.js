import React, { useEffect, useMemo, useRef, useState } from 'react'
import Dropdown from './Dropdown'
import Icon from './Icon'

const RANGE_OPTIONS = [
  { id: 'rt', label: 'Real Time', ms: null },
  { id: '15m', label: '15m', ms: 15 * 60 * 1000 },
  { id: '30m', label: '30m', ms: 30 * 60 * 1000 },
  { id: '1h', label: '1h', ms: 60 * 60 * 1000 },
  { id: '24h', label: '24h', ms: 24 * 60 * 60 * 1000 },
  { id: '5d', label: '5d', ms: 5 * 24 * 60 * 60 * 1000 },
  { id: '10d', label: '10d', ms: 10 * 24 * 60 * 60 * 1000 },
  { id: '15d', label: '15d', ms: 15 * 24 * 60 * 60 * 1000 },
  { id: '30d', label: '30d', ms: 30 * 24 * 60 * 60 * 1000 },
]

const SENSOR_DEFS = [
  { key: 'mq4_ppm', label: 'Metana (CH₄)', shortLabel: 'CH₄', unit: 'ppm', warn: 5000, danger: 15000, maxSuggested: 25000 },
  { key: 'mq7_ppm', label: 'Karbon Monoksida (CO)', shortLabel: 'CO', unit: 'ppm', warn: 25, danger: 50, maxSuggested: 100 },
  { key: 'mq136_ppm', label: 'Hidrogen Sulfida (H₂S)', shortLabel: 'H₂S', unit: 'ppm', warn: 5, danger: 10, maxSuggested: 20 },
  { key: 'mq2_ppm', label: 'LPG', shortLabel: 'LPG', unit: 'ppm', warn: 1000, danger: 2500, maxSuggested: 4500 },
  { key: 'mq135_ppm', label: 'Karbon Dioksida (CO₂)', shortLabel: 'CO₂', unit: 'ppm', warn: 1000, danger: 2000, maxSuggested: 3500 },
]

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n))
}

function findNearestPoint(points, targetT) {
  if (!points || points.length === 0) return null
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (points[mid].t < targetT) lo = mid + 1
    else hi = mid
  }
  const a = points[lo]
  const b = lo > 0 ? points[lo - 1] : null
  if (!b) return a
  return Math.abs(a.t - targetT) <= Math.abs(b.t - targetT) ? a : b
}

function lowerBoundIndex(points, targetT) {
  if (!points || points.length === 0) return 0
  let lo = 0
  let hi = points.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (points[mid].t < targetT) lo = mid + 1
    else hi = mid
  }
  return lo
}

function distPointToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax
  const aby = by - ay
  const apx = px - ax
  const apy = py - ay
  const ab2 = abx * abx + aby * aby
  if (ab2 <= 1e-9) {
    const dx = px - ax
    const dy = py - ay
    return Math.sqrt(dx * dx + dy * dy)
  }
  let t = (apx * abx + apy * aby) / ab2
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * abx
  const cy = ay + t * aby
  const dx = px - cx
  const dy = py - cy
  return Math.sqrt(dx * dx + dy * dy)
}

function formatTime(t) {
  const d = new Date(t)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function formatDateTime(t) {
  const d = new Date(t)
  return d.toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatXAxisLabel(t, range) {
  const d = new Date(t)
  const isDayRange = range?.id && range.id.endsWith('d')
  if (!isDayRange) return { single: formatTime(t) }
  const date = d.toLocaleDateString([], { day: '2-digit', month: 'short' })
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return { top: date, bottom: time }
}

function niceDomain(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  if (min === max) {
    const pad = min === 0 ? 1 : Math.abs(min) * 0.15
    return [min - pad, max + pad]
  }
  const span = max - min
  const pad = span * 0.12
  return [min - pad, max + pad]
}

function niceStep(span, targetTicks) {
  const safeSpan = Number.isFinite(span) && span > 0 ? span : 1
  const rough = safeSpan / Math.max(2, targetTicks)
  const pow = Math.pow(10, Math.floor(Math.log10(rough)))
  const frac = rough / pow
  const mult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10
  return mult * pow
}

function roundUp(value, step) {
  if (!Number.isFinite(value)) return 1
  if (!Number.isFinite(step) || step <= 0) return value
  return Math.ceil(value / step) * step
}

function formatTick(v, step) {
  const absStep = Math.abs(step)
  const decimals = absStep >= 1 ? 0 : absStep >= 0.1 ? 1 : 2
  return Number(v).toFixed(decimals)
}

function buildPpmDomain(minV, maxV, sensorDef) {
  const hasThresholds = Number.isFinite(sensorDef?.warn) || Number.isFinite(sensorDef?.danger) || Number.isFinite(sensorDef?.maxSuggested)
  if (!hasThresholds) {
    const [lo, hi] = niceDomain(minV, maxV)
    const baseMax = Math.max(0, hi)
    const step = niceStep(baseMax, 5)
    const maxRounded = roundUp(baseMax, step)
    return { min: 0, max: Math.max(1, maxRounded), step }
  }

  const baseMax = Math.max(
    Number.isFinite(maxV) ? maxV : 0,
    Number.isFinite(sensorDef?.danger) ? sensorDef.danger : 0,
    Number.isFinite(sensorDef?.warn) ? sensorDef.warn : 0,
    Number.isFinite(sensorDef?.maxSuggested) ? sensorDef.maxSuggested : 0,
  )

  const padded = baseMax === 0 ? 1 : baseMax * 1.06
  let step = niceStep(padded, 5)
  let maxRounded = roundUp(padded, step)
  const minNeeded = Math.max(
    Number.isFinite(sensorDef?.danger) ? sensorDef.danger : 0,
    Number.isFinite(sensorDef?.warn) ? sensorDef.warn : 0,
  )
  if (maxRounded < minNeeded) {
    maxRounded = roundUp(minNeeded, step)
  }

  let ticks = Math.floor(maxRounded / step) + 1
  while (ticks > 8) {
    step *= 2
    maxRounded = roundUp(maxRounded, step)
    ticks = Math.floor(maxRounded / step) + 1
  }

  return { min: 0, max: maxRounded, step }
}

function getTimestampMs(row) {
  const tsRaw = row?.timestamp || row?.time || row?.created_at
  if (!tsRaw) return NaN
  const ms = new Date(tsRaw).getTime()
  return Number.isFinite(ms) ? ms : NaN
}

function getBucketMs(rangeMs) {
  if (rangeMs == null) return 10 * 1000
  if (rangeMs <= 15 * 60 * 1000) return 10 * 1000
  if (rangeMs <= 60 * 60 * 1000) return 30 * 1000
  if (rangeMs <= 24 * 60 * 60 * 1000) return 5 * 60 * 1000
  if (rangeMs <= 10 * 24 * 60 * 60 * 1000) return 30 * 60 * 1000
  return 2 * 60 * 60 * 1000
}

function buildSeries(rows, sensorKey, range) {
  const rangeMs = range?.ms ?? null
  const times = (rows || []).map(getTimestampMs).filter(Number.isFinite)
  const nowRef = times.length ? Math.max(...times) : Date.now()
  const from = rangeMs == null ? -Infinity : (nowRef - rangeMs)
  const bucketMs = getBucketMs(rangeMs)
  const realtimeMaxPoints = 260

  const buckets = new Map()
  for (const r of rows || []) {
    const ts = getTimestampMs(r)
    if (!Number.isFinite(ts)) continue
    if (ts < from) continue
    const v = Number(r[sensorKey])
    if (!Number.isFinite(v)) continue

    const bucketTs = Math.floor(ts / bucketMs) * bucketMs
    const key = String(bucketTs)
    const prev = buckets.get(key)
    if (prev) {
      prev.sum += v
      prev.count += 1
      if (v > prev.max) prev.max = v
      if (ts > prev.lastT) {
        prev.lastT = ts
        prev.lastV = v
      }
    } else {
      buckets.set(key, { t: bucketTs, sum: v, count: 1, max: v, lastT: ts, lastV: v })
    }
  }

  let points = Array.from(buckets.values())
    .sort((a, b) => a.t - b.t)
    .map(p => ({ t: p.t, v: p.max }))

  if (range?.id === 'rt' && points.length > realtimeMaxPoints) {
    points = points.slice(points.length - realtimeMaxPoints)
  }

  return points
}

function buildSeriesByNode(rows, sensorKey, range) {
  const rangeMs = range?.ms ?? null
  const times = (rows || []).map(getTimestampMs).filter(Number.isFinite)
  const nowRef = times.length ? Math.max(...times) : Date.now()
  const from = rangeMs == null ? -Infinity : (nowRef - rangeMs)
  const bucketMs = getBucketMs(rangeMs)
  const realtimeMaxPoints = 260

  const byNode = new Map()
  for (const r of rows || []) {
    const nodeId = r?.node != null ? r.node : r?.node_id;
    if (nodeId == null) continue;

    const ts = getTimestampMs(r)
    if (!Number.isFinite(ts)) continue
    if (ts < from) continue

    const v = Number(r[sensorKey])
    if (!Number.isFinite(v)) continue

    const bucketTs = Math.floor(ts / bucketMs) * bucketMs
    const nodeKey = String(nodeId)
    let buckets = byNode.get(nodeKey)
    if (!buckets) {
      buckets = new Map()
      byNode.set(nodeKey, buckets)
    }

    const key = String(bucketTs)
    const prev = buckets.get(key)
    if (prev) {
      if (v > prev.max) prev.max = v
    } else {
      buckets.set(key, { t: bucketTs, max: v })
    }
  }

  const out = new Map()
  for (const [nodeKey, buckets] of byNode.entries()) {
    let points = Array.from(buckets.values())
      .sort((a, b) => a.t - b.t)
      .map(p => ({ t: p.t, v: p.max }))

    if (range?.id === 'rt' && points.length > realtimeMaxPoints) {
      points = points.slice(points.length - realtimeMaxPoints)
    }

    out.set(nodeKey, points)
  }
  return out
}

function buildSeriesAvgAll(rows, sensorKey, range) {
  const rangeMs = range?.ms ?? null
  const times = (rows || []).map(getTimestampMs).filter(Number.isFinite)
  const nowRef = times.length ? Math.max(...times) : Date.now()
  const from = rangeMs == null ? -Infinity : (nowRef - rangeMs)
  const bucketMs = getBucketMs(rangeMs)
  const realtimeMaxPoints = 260

  const buckets = new Map()
  for (const r of rows || []) {
    const nodeId = r?.node != null ? r.node : r?.node_id;
    if (nodeId == null) continue;

    const ts = getTimestampMs(r)
    if (!Number.isFinite(ts)) continue
    if (ts < from) continue

    const v = Number(r[sensorKey])
    if (!Number.isFinite(v)) continue

    const bucketTs = Math.floor(ts / bucketMs) * bucketMs
    const key = String(bucketTs)
    let byNode = buckets.get(key)
    if (!byNode) {
      byNode = new Map()
      buckets.set(key, byNode)
    }
    const nKey = String(nodeId)
    const prev = byNode.get(nKey)
    if (prev) {
      prev.sum += v
      prev.count += 1
    } else {
      byNode.set(nKey, { sum: v, count: 1 })
    }
  }

  let points = Array.from(buckets.entries())
    .map(([bucketKey, byNode]) => {
      const t = Number(bucketKey)
      if (!Number.isFinite(t)) return null
      let sumAvg = 0
      let n = 0
      for (const st of byNode.values()) {
        if (!st || !Number.isFinite(st.sum) || !Number.isFinite(st.count) || st.count <= 0) continue
        sumAvg += st.sum / st.count
        n += 1
      }
      const v = n > 0 ? sumAvg / n : 0
      return { t, v }
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t)

  if (range?.id === 'rt' && points.length > realtimeMaxPoints) {
    points = points.slice(points.length - realtimeMaxPoints)
  }

  return points
}

function buildPath(points, x, y) {
  if (!points || points.length === 0) return ''
  return points
    .map((p, i) => {
      const xi = x(p.t)
      const yi = y(p.v)
      return `${i === 0 ? 'M' : 'L'} ${xi.toFixed(2)} ${yi.toFixed(2)}`
    })
    .join(' ')
}

function colorForNode(idx, total) {
  const n = Math.max(1, Number(total) || 1)
  const h = (idx * (360 / n)) % 360
  return `hsl(${h} 70% 62%)`
}

function getAvailableSensors(rows, sensorDefsList) {
  const available = []
  for (const def of sensorDefsList) {
    const has = (rows || []).some(r => Number.isFinite(Number(r?.[def.key])))
    if (has) available.push(def)
  }
  return available
}

export default function GasTrendLineChart({
  rows,
  sensorKey,
  rangeId,
  nodeId,
  onSensorKeyChange,
  onRangeIdChange,
  onNodeIdChange,
  onInteractingChange,
  userOptions,
  title = 'Gas Trends',
  isRawMode = false,
}) {
  const svgRef = useRef(null)
  const [hoverIndex, setHoverIndex] = useState(null)
  const [hoverMulti, setHoverMulti] = useState(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const [windowEnd, setWindowEnd] = useState(0)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  const sensorDefs = useMemo(() => {
    if (isRawMode) {
      return SENSOR_DEFS.map(def => ({
        ...def,
        key: def.key.replace('_ppm', '_raw'),
        unit: 'V',
        warn: def.key === 'mq4_ppm' ? 3.52 : (def.key === 'mq7_ppm' ? 2.93 : (def.key === 'mq136_ppm' ? 2.69 : (def.key === 'mq2_ppm' ? 3.18 : 2.93))),
        danger: def.key === 'mq4_ppm' ? 4.15 : (def.key === 'mq7_ppm' ? 3.67 : (def.key === 'mq136_ppm' ? 3.42 : (def.key === 'mq2_ppm' ? 3.91 : 3.67))),
        maxSuggested: 5.0
      }));
    }
    return SENSOR_DEFS;
  }, [isRawMode]);

  const availableSensors = useMemo(() => getAvailableSensors(rows, sensorDefs), [rows, sensorDefs])
  const selectedSensor = useMemo(() => {
    const cleanKey = isRawMode ? sensorKey.replace('_ppm', '_raw') : sensorKey.replace('_raw', '_ppm')
    const found = availableSensors.find(s => s.key === cleanKey || s.key === sensorKey)
    return found || availableSensors[0] || sensorDefs[0]
  }, [availableSensors, sensorKey, sensorDefs, isRawMode])

  const nodeLabelById = useMemo(() => {
    const m = new Map()
    for (const o of userOptions || []) {
      const key = o?.value
      if (key == null) continue
      const k = String(key)
      if (k === 'all' || k === 'avg') continue
      if (!m.has(k) && o?.label) m.set(k, String(o.label))
    }
    return m
  }, [userOptions])

  const mode = nodeId === 'all' ? 'multi' : nodeId === 'avg' ? 'avg' : 'single'

  const range = useMemo(() => RANGE_OPTIONS.find(r => r.id === rangeId) || RANGE_OPTIONS[0], [rangeId])
  const avgSeries = useMemo(() => buildSeriesAvgAll(rows, selectedSensor.key, range), [rows, selectedSensor.key, range])
  const seriesByNode = useMemo(() => {
    if (mode !== 'multi') return new Map()
    return buildSeriesByNode(rows, selectedSensor.key, range)
  }, [rows, selectedSensor.key, range, mode])
  const singleSeries = useMemo(() => buildSeries(rows, selectedSensor.key, range), [rows, selectedSensor.key, range])

  const series = mode === 'multi' || mode === 'avg' ? avgSeries : singleSeries

  const dims = useMemo(() => {
    const isDayRange = range.id.endsWith('d')
    return { w: 920, h: 320, padL: 14, padR: 54, padT: 16, padB: isDayRange ? 46 : 30 }
  }, [range.id])

  const visibleCount = useMemo(() => {
    if (range.id === 'rt') return 140
    if (range.id === '15m') return 120
    if (range.id === '30m') return 150
    if (range.id === '1h') return 180
    if (range.id === '24h') return 220
    return 240
  }, [range.id])

  useEffect(() => {
    if (autoScroll) {
      setWindowEnd(series.length)
      return
    }
    setWindowEnd(prev => Math.min(series.length, Math.max(0, prev || series.length)))
  }, [autoScroll, series.length])

  const windowSlice = useMemo(() => {
    const end = Math.min(series.length, Math.max(0, windowEnd || series.length))
    const start = Math.max(0, end - visibleCount)
    return { start, end, points: series.slice(start, end) }
  }, [series, windowEnd, visibleCount])

  const canPrev = windowSlice.start > 0
  const canNext = windowSlice.end < series.length

  const chart = useMemo(() => {
    let minT = null
    let maxT = null

    if (windowSlice.points && windowSlice.points.length > 0) {
      minT = windowSlice.points[0].t
      maxT = windowSlice.points[windowSlice.points.length - 1].t
    } else if (mode === 'multi') {
      for (const pts of seriesByNode.values()) {
        if (!pts || pts.length === 0) continue
        const lo = pts[0].t
        const hi = pts[pts.length - 1].t
        if (minT == null || lo < minT) minT = lo
        if (maxT == null || hi > maxT) maxT = hi
      }
    }

    if (minT == null || maxT == null) return null

    const values = []
    if (mode === 'multi') {
      for (const pts of seriesByNode.values()) {
        for (const p of pts || []) {
          if (p.t < minT || p.t > maxT) continue
          values.push(p.v)
        }
      }
      for (const p of windowSlice.points || []) values.push(p.v)
    } else {
      for (const p of windowSlice.points || []) values.push(p.v)
    }

    const minV = values.length ? Math.min(...values) : 0
    const maxV = values.length ? Math.max(...values) : 0
    const domain = buildPpmDomain(minV, maxV, selectedSensor)
    const dMinV = domain.min
    const dMaxV = domain.max
    const yStep = domain.step

    const innerW = dims.w - dims.padL - dims.padR
    const innerH = dims.h - dims.padT - dims.padB
    const x = t => {
      if (maxT === minT) return dims.padL + innerW * 0.5
      return dims.padL + ((t - minT) / (maxT - minT)) * innerW
    }
    const y = v => {
      if (dMaxV === dMinV) return dims.padT + innerH * 0.5
      return dims.padT + (1 - (v - dMinV) / (dMaxV - dMinV)) * innerH
    }

    const avgPath = buildPath(windowSlice.points, x, y)

    const pathsByNodeOut = []
    if (mode === 'multi') {
      const nodeKeys = Array.from(seriesByNode.keys()).sort((a, b) => {
        const na = Number(a)
        const nb = Number(b)
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
        return String(a).localeCompare(String(b))
      })

      const tmp = []
      for (const nodeKey of nodeKeys) {
        const pts = seriesByNode.get(nodeKey)
        const slice = (pts || []).filter(p => p.t >= minT && p.t <= maxT)
        const pth = buildPath(slice, x, y)
        if (!pth) continue
        tmp.push({ nodeKey, path: pth })
      }

      for (let idx = 0; idx < tmp.length; idx += 1) {
        const it = tmp[idx]
        pathsByNodeOut.push({ ...it, color: colorForNode(idx, tmp.length) })
      }
    }

    const yTicks = []
    for (let v = dMinV; v <= dMaxV + yStep * 0.5; v += yStep) {
      yTicks.push({ v, y: y(v) })
    }

    const xTicks = 4
    const xLabels = maxT === minT
      ? [{ t: minT, x: dims.padL + innerW * 0.5 }]
      : Array.from({ length: xTicks }, (_, i) => {
          const t = i / (xTicks - 1)
          const tt = minT + t * (maxT - minT)
          const xx = dims.padL + t * innerW
          return { t: tt, x: xx }
        })

    return { minT, maxT, dMinV, dMaxV, x, y, avgPath, pathsByNode: pathsByNodeOut, yTicks, yStep, xLabels }
  }, [windowSlice.points, selectedSensor, dims, mode, seriesByNode])

  const shiftWindow = direction => {
    const step = Math.max(20, Math.floor(visibleCount * 0.85))
    setAutoScroll(false)
    setWindowEnd(prev => {
      const currentEnd = prev || series.length
      if (direction < 0) {
        return Math.max(0, currentEnd - step)
      }
      return Math.min(series.length, currentEnd + step)
    })
  }

  const onMouseMove = e => {
    const pts = windowSlice.points
    if (!chart || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top
    const scaleX = rect.width > 0 ? (dims.w / rect.width) : 1
    const scaleY = rect.height > 0 ? (dims.h / rect.height) : 1
    const viewX = localX * scaleX
    const viewY = localY * scaleY
    const innerW = dims.w - dims.padL - dims.padR
    const t = clamp((viewX - dims.padL) / innerW, 0, 1)
    const targetT = chart.maxT === chart.minT
      ? chart.minT
      : chart.minT + t * (chart.maxT - chart.minT)

    if (mode === 'multi') {
      let best = null
      let bestD = Infinity
      let idx = 0
      for (const [nodeKey, seriesPts] of seriesByNode.entries()) {
        if (!seriesPts || seriesPts.length === 0) {
          idx += 1
          continue
        }

        const i = lowerBoundIndex(seriesPts, targetT)
        const a = seriesPts[Math.min(seriesPts.length - 1, Math.max(0, i))]
        const b = i > 0 ? seriesPts[i - 1] : null
        const c = i + 1 < seriesPts.length ? seriesPts[i + 1] : null

        let nearestPoint = a
        let dist = Infinity
        if (b) {
          const d1 = distPointToSegment(viewX, viewY, chart.x(b.t), chart.y(b.v), chart.x(a.t), chart.y(a.v))
          dist = d1
          nearestPoint = Math.abs(a.t - targetT) <= Math.abs(b.t - targetT) ? a : b
        } else {
          const dx = viewX - chart.x(a.t)
          const dy = viewY - chart.y(a.v)
          dist = Math.sqrt(dx * dx + dy * dy)
          nearestPoint = a
        }

        if (c) {
          const d2 = distPointToSegment(viewX, viewY, chart.x(a.t), chart.y(a.v), chart.x(c.t), chart.y(c.v))
          if (d2 < dist) {
            dist = d2
            nearestPoint = Math.abs(a.t - targetT) <= Math.abs(c.t - targetT) ? a : c
          }
        }

        const d = dist
        if (d < bestD) {
          bestD = d
          best = { nodeKey, point: nearestPoint, color: colorForNode(nodeKey, idx) }
        }
        idx += 1
      }

      const thresholdPx = 18
      const threshold = thresholdPx * Math.max(scaleX, scaleY)
      if (best && bestD <= threshold) {
        setHoverMulti({ ...best, cursor: { x: viewX, y: viewY } })
      } else {
        setHoverMulti(null)
      }
      setHoverIndex(null)
      return
    }

    if (!pts || pts.length === 0) return

    const nearest = findNearestPoint(pts, targetT)
    if (!nearest) return
    const nearestIdx = pts.findIndex(p => p === nearest)
    if (nearestIdx >= 0) setHoverIndex(nearestIdx)
    setHoverMulti(null)
  }

  const onMouseLeave = () => {
    setHoverIndex(null)
    setHoverMulti(null)
  }

  const empty = !rows || rows.length === 0
  const noDataInRange = !empty && (!windowSlice.points || windowSlice.points.length === 0)

  const hoverPoint = useMemo(() => {
    if (!chart) return null
    if (mode === 'multi') return hoverMulti?.point || null
    if (hoverIndex != null && windowSlice.points && windowSlice.points[hoverIndex]) return windowSlice.points[hoverIndex]
    return null
  }, [chart, mode, hoverMulti, hoverIndex, windowSlice.points])

  const hoverX = hoverPoint && chart ? chart.x(hoverPoint.t) : null
  const hoverY = hoverPoint && chart ? chart.y(hoverPoint.v) : null

  const hoverLabel = mode === 'multi'
    ? (hoverMulti?.nodeKey != null ? (nodeLabelById.get(String(hoverMulti.nodeKey)) || `Node ${hoverMulti.nodeKey}`) : '')
    : ''

  return (
    <div className="gas-trend">
      <div className="gas-trend-header">
        <div className="gas-trend-title">
          <h3>{title}</h3>
          <div className="gas-trend-subtitle">
            {isMobile ? (selectedSensor.shortLabel || selectedSensor.label) : selectedSensor.label} · {range.label}
          </div>
        </div>
        <div className="gas-trend-controls">
          <Dropdown
            className="kind-user"
            ariaLabel="Pilih user"
            icon={<Icon name="users" size={14} />}
            value={nodeId ?? 'all'}
            onChange={v => onNodeIdChange?.(v)}
            onInteractingChange={onInteractingChange}
            options={userOptions?.length ? userOptions : [{ value: 'all', label: 'All Helmets' }]}
          />

          <Dropdown
            className="kind-sensor"
            ariaLabel="Pilih sensor"
            icon={<Icon name="flask" size={14} />}
            value={selectedSensor.key}
            onChange={v => onSensorKeyChange?.(v)}
            onInteractingChange={onInteractingChange}
            options={(availableSensors.length ? availableSensors : sensorDefs).map(s => ({ value: s.key, label: isMobile ? (s.shortLabel || s.label) : s.label }))}
          />

          <Dropdown
            className="kind-range"
            ariaLabel="Pilih rentang waktu"
            icon={<Icon name="clock" size={14} />}
            value={range.id}
            onChange={v => onRangeIdChange?.(v)}
            onInteractingChange={onInteractingChange}
            options={RANGE_OPTIONS.map(r => ({ value: r.id, label: r.label }))}
          />
        </div>
      </div>

      <div className="gas-trend-body-scroll-container">
        <div className="gas-trend-body">
          {(empty || noDataInRange) && (
            <div className="gas-trend-empty">
              {empty ? 'Belum ada data sensor untuk ditampilkan.' : 'Data tidak cukup pada rentang waktu ini.'}
            </div>
          )}

          {chart && (
            <div className="gas-trend-carousel">
              <svg
                ref={svgRef}
                className="gas-trend-svg"
                viewBox={`0 0 ${dims.w} ${dims.h}`}
                preserveAspectRatio="none"
                onMouseMove={onMouseMove}
                onMouseLeave={onMouseLeave}
                role="img"
                aria-label="Grafik tren gas"
              >
                <defs>
                  <linearGradient id="gasLine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="rgba(62, 207, 110, 0.35)" />
                    <stop offset="50%" stopColor="rgba(62, 207, 110, 1)" />
                    <stop offset="100%" stopColor="rgba(62, 207, 110, 0.9)" />
                  </linearGradient>
                  <linearGradient id="gasFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(62, 207, 110, 0.18)" />
                    <stop offset="100%" stopColor="rgba(62, 207, 110, 0)" />
                  </linearGradient>
                </defs>

                {Number.isFinite(selectedSensor.warn) && (
                  <g>
                    <line
                      x1={dims.padL}
                      x2={dims.w - dims.padR}
                      y1={chart.y(selectedSensor.warn)}
                      y2={chart.y(selectedSensor.warn)}
                      stroke="rgba(245, 197, 24, 0.55)"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    <text
                      x={dims.w - dims.padR - 8}
                      y={chart.y(selectedSensor.warn) + 4}
                      textAnchor="end"
                      fill="rgba(245, 197, 24, 0.9)"
                      fontSize="11"
                      fontWeight="700"
                    >
                      WARN
                    </text>
                  </g>
                )}

                {Number.isFinite(selectedSensor.danger) && (
                  <g>
                    <line
                      x1={dims.padL}
                      x2={dims.w - dims.padR}
                      y1={chart.y(selectedSensor.danger)}
                      y2={chart.y(selectedSensor.danger)}
                      stroke="rgba(239, 68, 68, 0.55)"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    <text
                      x={dims.w - dims.padR - 8}
                      y={chart.y(selectedSensor.danger) + 4}
                      textAnchor="end"
                      fill="rgba(239, 68, 68, 0.9)"
                      fontSize="11"
                      fontWeight="700"
                    >
                      DANGER
                    </text>
                  </g>
                )}

                {chart.yTicks.map(t => (
                  <g key={String(t.v)}>
                    <line
                      x1={dims.padL}
                      x2={dims.w - dims.padR}
                      y1={t.y}
                      y2={t.y}
                      stroke="rgba(232, 230, 220, 0.05)"
                      strokeWidth="1"
                    />
                    <text
                      x={dims.w - dims.padR + 8}
                      y={t.y + 4}
                      fill="rgba(232, 230, 220, 0.45)"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {formatTick(t.v, chart.yStep)}
                    </text>
                  </g>
                ))}

                {chart.xLabels.map((lbl, idx) => {
                  const labelData = formatXAxisLabel(lbl.t, range)
                  const isDayRange = range.id.endsWith('d')
                  return (
                    <g key={String(lbl.t)}>
                      <line
                        x1={lbl.x}
                        x2={lbl.x}
                        y1={dims.padT}
                        y2={dims.h - dims.padB}
                        stroke="rgba(232, 230, 220, 0.03)"
                        strokeWidth="1"
                      />
                      {isDayRange ? (
                        <g>
                          <text
                            x={lbl.x}
                            y={dims.h - dims.padB + 16}
                            fill="rgba(232, 230, 220, 0.35)"
                            fontSize="10"
                            textAnchor="middle"
                          >
                            {labelData.top}
                          </text>
                          <text
                            x={lbl.x}
                            y={dims.h - dims.padB + 28}
                            fill="rgba(232, 230, 220, 0.2)"
                            fontSize="9"
                            fontFamily="var(--font-mono)"
                            textAnchor="middle"
                          >
                            {labelData.bottom}
                          </text>
                        </g>
                      ) : (
                        <text
                          x={lbl.x}
                          y={dims.h - dims.padB + 16}
                          fill="rgba(232, 230, 220, 0.35)"
                          fontSize="10"
                          fontFamily="var(--font-mono)"
                          textAnchor="middle"
                        >
                          {labelData.single}
                        </text>
                      )}
                    </g>
                  )
                })}

                {mode === 'multi' && chart.pathsByNode.map(s => (
                  <path
                    key={s.nodeKey}
                    d={s.path}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    opacity={hoverMulti?.nodeKey != null && String(hoverMulti.nodeKey) !== String(s.nodeKey) ? 0.25 : 1}
                  />
                ))}

                {mode === 'multi' && hoverPoint && hoverMulti?.color && hoverX != null && hoverY != null && (
                  <g>
                    <line
                      x1={hoverX}
                      x2={hoverX}
                      y1={dims.padT}
                      y2={dims.h - dims.padB}
                      stroke="rgba(232, 230, 220, 0.15)"
                      strokeWidth="1"
                    />
                    <circle cx={hoverX} cy={hoverY} r="5" fill="#e8e6dc" />
                    <circle cx={hoverX} cy={hoverY} r="8" fill={hoverMulti.color} opacity="0.4" />
                  </g>
                )}

                {mode !== 'multi' && windowSlice.points.length > 1 && (
                  <path
                    d={buildPath(windowSlice.points, chart.x, chart.y)}
                    fill="url(#gasFill)"
                    stroke="none"
                  />
                )}

                {mode !== 'multi' && chart.avgPath && (
                  <path
                    d={chart.avgPath}
                    fill="none"
                    stroke="url(#gasLine)"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    opacity="1"
                  />
                )}

                {mode !== 'multi' && windowSlice.points.length === 1 && (
                  <g>
                    <circle cx={chart.x(windowSlice.points[0].t)} cy={chart.y(windowSlice.points[0].v)} r="5" fill="#e8e6dc" />
                    <circle cx={chart.x(windowSlice.points[0].t)} cy={chart.y(windowSlice.points[0].v)} r="9" fill="rgba(62, 207, 110, 0.25)" />
                  </g>
                )}

                {mode !== 'multi' && hoverPoint && hoverX != null && hoverY != null && (
                  <g>
                    <line
                      x1={hoverX}
                      x2={hoverX}
                      y1={dims.padT}
                      y2={dims.h - dims.padB}
                      stroke="rgba(62, 207, 110, 0.25)"
                      strokeWidth="1"
                    />
                    <circle cx={hoverX} cy={hoverY} r="5" fill="#e8e6dc" />
                    <circle cx={hoverX} cy={hoverY} r="8" fill="rgba(62, 207, 110, 0.25)" />
                    <g transform={`translate(${clamp(hoverX + 10, 10, dims.w - 220)}, ${clamp(hoverY - 28, 10, dims.h - 56)})`}>
                      <rect width="210" height="42" rx="12" fill="rgba(10, 12, 9, 0.92)" stroke="rgba(232, 230, 220,0.10)" />
                      <text x="12" y="17" fill="#e8e6dc" fontSize="13" fontWeight="600">
                        {hoverPoint.v.toFixed(2)} {selectedSensor.unit}
                      </text>
                      <text x="12" y="34" fill="rgba(232, 230, 220,0.62)" fontSize="12">
                        {formatDateTime(hoverPoint.t)}
                      </text>
                    </g>
                  </g>
                )}

                {mode === 'multi' && hoverPoint && hoverMulti?.cursor && (
                  <g transform={`translate(${clamp(hoverMulti.cursor.x + 14, 10, dims.w - 240)}, ${clamp(hoverMulti.cursor.y - 46, 10, dims.h - 66)})`}>
                    <rect width="230" height="52" rx="12" fill="rgba(10, 12, 9, 0.92)" stroke="rgba(232, 230, 220,0.10)" />
                    <text x="12" y="20" fill="#e8e6dc" fontSize="13" fontWeight="650">
                      {hoverLabel ? `${hoverLabel} • ` : ''}{hoverPoint.v.toFixed(2)} {selectedSensor.unit}
                    </text>
                    <text x="12" y="40" fill="rgba(232, 230, 220,0.62)" fontSize="12">
                      {formatDateTime(hoverPoint.t)}
                    </text>
                  </g>
                )}
              </svg>
              <div className="gas-trend-carousel-meta">
                {windowSlice.points.length > 0 && (
                  <span>
                    {windowSlice.start + 1}–{windowSlice.end} / {series.length}
                  </span>
                )}
                <button
                  type="button"
                  className={`gas-trend-autoscroll-icon ${autoScroll ? 'on' : ''}`}
                  onClick={() => setAutoScroll(v => !v)}
                  onFocus={() => onInteractingChange?.(true)}
                  onBlur={() => onInteractingChange?.(false)}
                  aria-label="Auto scroll"
                  aria-pressed={autoScroll}
                  title={`Auto scroll: ${autoScroll ? 'On' : 'Off'}`}
                >
                  ⇲
                </button>
              </div>
              <div className="gas-trend-carousel-actions">
                <button
                  type="button"
                  className="gas-trend-nav left"
                  onClick={() => shiftWindow(-1)}
                  disabled={!canPrev}
                  aria-label="Lihat data sebelumnya"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="gas-trend-nav right"
                  onClick={() => shiftWindow(1)}
                  disabled={!canNext}
                  aria-label="Lihat data berikutnya"
                >
                  ›
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {mode === 'multi' && chart && chart.pathsByNode && chart.pathsByNode.length > 0 && (
        <div className="gas-trend-legend" aria-label="Legend helm">
          {chart.pathsByNode.map(s => (
            <div
              key={s.nodeKey}
              className={`gas-trend-legend-item ${hoverMulti?.nodeKey != null && String(hoverMulti.nodeKey) === String(s.nodeKey) ? 'active' : ''}`}
              title={nodeLabelById.get(String(s.nodeKey)) || `Node ${s.nodeKey}`}
            >
              <span className="swatch" style={{ background: s.color }} />
              <span className="label">{nodeLabelById.get(String(s.nodeKey)) || `Node ${s.nodeKey}`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
