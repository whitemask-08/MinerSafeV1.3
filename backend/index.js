// Import dependensi
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mqtt = require('mqtt');  // Import MQTT
const { spawn, exec } = require('child_process');
const dgram = require('dgram');
const os = require('os');

// Mengimpor koneksi MySQL dari file db.js
const connection = require('./db');

// UDP Auto-Discovery Server & Intelligent Local IP Resolver
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    let virtualCandidate = null;
    let fallbackCandidate = null;

    for (const name of Object.keys(interfaces)) {
        const isVirtual = /virtual|vbox|vmware|wsl|pseudo|teredo|hyper-v/i.test(name);
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                // Abaikan subnet VirtualBox default 192.168.56.x jika ada koneksi fisik
                if (iface.address.startsWith('192.168.56.')) {
                    if (!virtualCandidate) virtualCandidate = iface.address;
                    continue;
                }
                if (!isVirtual) {
                    return iface.address; // Prioritas utama: Interface fisik (Wi-Fi / Ethernet aktif)
                } else if (!fallbackCandidate) {
                    fallbackCandidate = iface.address;
                }
            }
        }
    }
    return fallbackCandidate || virtualCandidate || '127.0.0.1';
}

const udpBroadcastSocket = dgram.createSocket('udp4');
udpBroadcastSocket.bind(() => {
    udpBroadcastSocket.setBroadcast(true);
    console.log('[UDP] Auto-discovery broadcast server started on port 41234');
});

setInterval(() => {
    const ip = getLocalIP();
    const msg = `MINERSAFE_SERVER_IP:${ip}`;
    udpBroadcastSocket.send(msg, 0, msg.length, 41234, '255.255.255.255', (err) => {
        if (err) {
            // Silently ignore
        }
    });
}, 3000);

// Membuat instance aplikasi Express
const app = express();

// CORS setup
const cors = require('cors');
app.use(cors());

// Middleware untuk meng-handle JSON body pada request
app.use(express.json({ limit: '2mb' }));

// Ambang Batas Keselamatan Gas Terpadu (Single Source of Truth untuk seluruh Backend)
const GAS_THRESHOLDS = {
    WARNING: {
        mq2_ppm: 1000,
        mq4_ppm: 5000,
        mq7_ppm: 25,
        mq135_ppm: 1000,
        mq136_ppm: 5
    },
    DANGER: {
        mq2_ppm: 2500,
        mq4_ppm: 15000,
        mq7_ppm: 50,
        mq135_ppm: 2000,
        mq136_ppm: 10
    }
};

function evaluateSafetyStatus(sample) {
    const mq2 = Number(sample?.mq2_ppm) || 0;
    const mq4 = Number(sample?.mq4_ppm) || 0;
    const mq7 = Number(sample?.mq7_ppm) || 0;
    const mq135 = Number(sample?.mq135_ppm) || 0;
    const mq136 = Number(sample?.mq136_ppm) || 0;
    const sos = Number(sample?.sos) === 1;
    const vib = Number(sample?.vib ?? sample?.vibration) === 1;

    if (
        sos ||
        mq2 >= GAS_THRESHOLDS.DANGER.mq2_ppm ||
        mq4 >= GAS_THRESHOLDS.DANGER.mq4_ppm ||
        mq7 >= GAS_THRESHOLDS.DANGER.mq7_ppm ||
        mq135 >= GAS_THRESHOLDS.DANGER.mq135_ppm ||
        mq136 >= GAS_THRESHOLDS.DANGER.mq136_ppm
    ) {
        return 'BAHAYA';
    }
    if (
        vib ||
        mq2 >= GAS_THRESHOLDS.WARNING.mq2_ppm ||
        mq4 >= GAS_THRESHOLDS.WARNING.mq4_ppm ||
        mq7 >= GAS_THRESHOLDS.WARNING.mq7_ppm ||
        mq135 >= GAS_THRESHOLDS.WARNING.mq135_ppm ||
        mq136 >= GAS_THRESHOLDS.WARNING.mq136_ppm
    ) {
        return 'WASPADA';
    }
    return 'AMAN';
}

function safeJsonParse(raw, fallback = null) {
    if (raw == null || raw === '') return fallback;
    if (typeof raw !== 'string') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

let simulationProcess = null;
let simulationState = {
    helmCount: null,
    mode: null,
    scenario: null,
    targetNode: null,
    startedAt: null,
    pid: null,
    scriptPath: null
};

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPidAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

function taskkillTree(pid) {
    return new Promise((resolve) => {
        if (!pid || process.platform !== 'win32') return resolve({ ok: true });
        exec(`taskkill /PID ${pid} /T /F`, (err, stdout, stderr) => {
            if (err) {
                return resolve({
                    ok: false,
                    message: String(stderr || stdout || err?.message || err)
                });
            }
            return resolve({ ok: true });
        });
    });
}

function execAsync(cmd, timeoutMs = 4000) {
    return new Promise((resolve) => {
        exec(cmd, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
            resolve({
                ok: !err,
                stdout: String(stdout || ''),
                stderr: String(stderr || ''),
                message: String(stderr || stdout || err?.message || err || '')
            });
        });
    });
}

async function findPidsByScriptName(scriptName) {
    const target = scriptName && String(scriptName).trim() ? String(scriptName).trim() : '';
    if (!target) return [];

    if (process.platform === 'win32') {
        const escaped = target.replace(/'/g, "''");
        const filter = `(CommandLine LIKE '%${escaped}%') AND (Name='python.exe' OR Name='pythonw.exe' OR Name='py.exe')`;
        const ps = `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"${filter}\\" | Select-Object -Expand ProcessId"`;
        const parse = (out) => (out || '')
            .split(/\r?\n/g)
            .map(s => Number.parseInt(String(s).trim(), 10))
            .filter(n => Number.isFinite(n) && n > 0);

        const found = await execAsync(ps, 5000);
        let pids = parse(found.stdout);
        if (pids.length) return pids;

        const psWmi = `powershell -NoProfile -Command "Get-WmiObject Win32_Process -Filter \\"${filter}\\" | Select-Object -Expand ProcessId"`;
        const foundWmi = await execAsync(psWmi, 6000);
        pids = parse(foundWmi.stdout);
        if (pids.length) return pids;

        const wmic = `wmic process where "CommandLine like '%${escaped}%' and (Name='python.exe' or Name='pythonw.exe' or Name='py.exe')" get ProcessId`;
        const foundWmic = await execAsync(wmic, 6000);
        return parse(foundWmic.stdout);
    }

    const found = await execAsync(`pgrep -f "${target.replace(/"/g, '\\"')}"`);
    return (found.stdout || '')
        .split(/\r?\n/g)
        .map(s => Number.parseInt(String(s).trim(), 10))
        .filter(n => Number.isFinite(n) && n > 0);
}

async function killByScriptName(scriptName) {
    const target = scriptName && String(scriptName).trim() ? String(scriptName).trim() : 'miner_helmets.py';

    if (process.platform === 'win32') {
        const pids = await findPidsByScriptName(target);

        if (!pids.length) return { ok: true, killedPids: [] };

        const args = pids.map(p => `/PID ${p}`).join(' ');
        const killed = await execAsync(`taskkill /T /F ${args}`);
        return { ok: killed.ok, killedPids: pids, message: killed.message };
    }

    const killed = await execAsync(`pkill -f "${target.replace(/"/g, '\\"')}"`);
    return { ok: true, killedPids: [], message: killed.ok ? '' : killed.message };
}

async function getProcessInfos(pids) {
    const list = (pids || []).map(n => Number.parseInt(String(n), 10)).filter(n => Number.isFinite(n) && n > 0);
    if (!list.length || process.platform !== 'win32') return [];

    const filter = list.map(pid => `ProcessId=${pid}`).join(' OR ');
    const ps = `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"${filter}\\" | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Depth 3"`;
    const result = await execAsync(ps, 6000);
    if (!result.stdout.trim()) return [];

    try {
        const parsed = JSON.parse(result.stdout);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        return arr
            .map(p => ({
                pid: Number.parseInt(String(p?.ProcessId), 10),
                ppid: Number.parseInt(String(p?.ParentProcessId), 10),
                name: p?.Name ? String(p.Name) : '',
                cmd: p?.CommandLine ? String(p.CommandLine) : ''
            }))
            .filter(p => Number.isFinite(p.pid));
    } catch {
        return [];
    }
}

async function waitForPidExit(pid, timeoutMs = 4000) {
    if (!pid) return true;
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (!isPidAlive(pid)) return true;
        await sleep(150);
    }
    return !isPidAlive(pid);
}

async function stopSimulationProcess() {
    const rawPid = simulationProcess?.pid || simulationState?.pid;
    const pid = rawPid == null ? null : Number.parseInt(String(rawPid), 10);
    const scriptName = simulationState?.scriptPath ? path.basename(simulationState.scriptPath) : null;
    const killFallback = async () => {
        const attempts = [];
        if (scriptName) {
            const r = await killByScriptName(scriptName);
            attempts.push({ type: 'by_script', script: scriptName, ...r });
            let remaining = await findPidsByScriptName(scriptName);

            if (remaining.length && process.platform === 'win32') {
                const args = remaining.map(p => `/PID ${p}`).join(' ');
                const tk = await execAsync(`taskkill /T /F ${args}`, 6000);
                attempts.push({ type: 'taskkill_pids', ok: tk.ok, pids: remaining, message: tk.message });
                remaining = remaining.filter(p => isPidAlive(p));

                if (remaining.length) {
                    const psKill = `powershell -NoProfile -Command "Stop-Process -Id ${remaining.join(',')} -Force -ErrorAction SilentlyContinue"`;
                    const sp = await execAsync(psKill, 6000);
                    attempts.push({ type: 'stop_process', ok: sp.ok, pids: remaining, message: sp.message });
                    await sleep(200);
                    remaining = remaining.filter(p => isPidAlive(p));
                }
            }

            return { remaining, attempts };
        }
        const r1 = await killByScriptName('miner_helmets.py');
        attempts.push({ type: 'by_script', script: 'miner_helmets.py', ...r1 });
        const r2 = await killByScriptName('miner_helmtes.py');
        attempts.push({ type: 'by_script', script: 'miner_helmtes.py', ...r2 });

        let remaining = [
            ...(await findPidsByScriptName('miner_helmets.py')),
            ...(await findPidsByScriptName('miner_helmtes.py'))
        ];

        if (remaining.length && process.platform === 'win32') {
            const args = remaining.map(p => `/PID ${p}`).join(' ');
            const tk = await execAsync(`taskkill /T /F ${args}`, 6000);
            attempts.push({ type: 'taskkill_pids', ok: tk.ok, pids: remaining, message: tk.message });
            remaining = remaining.filter(p => isPidAlive(p));

            if (remaining.length) {
                const psKill = `powershell -NoProfile -Command "Stop-Process -Id ${remaining.join(',')} -Force -ErrorAction SilentlyContinue"`;
                const sp = await execAsync(psKill, 6000);
                attempts.push({ type: 'stop_process', ok: sp.ok, pids: remaining, message: sp.message });
                await sleep(200);
                remaining = remaining.filter(p => isPidAlive(p));
            }
        }

        return { remaining, attempts };
    };

    if (!Number.isFinite(pid)) {
        const { remaining, attempts } = await killFallback();
        if (remaining?.length) {
            const info = await getProcessInfos(remaining);
            const err = new Error(`Simulation masih berjalan (PID: ${remaining.join(', ')}).`);
            err.details = { remainingPids: remaining, processes: info, attempts };
            throw err;
        }
        simulationProcess = null;
        simulationState = { helmCount: null, startedAt: null, pid: null, scriptPath: null };
        return { stopped: true, pid: null };
    }

    const wasAliveAtStart = isPidAlive(pid);
    if (!wasAliveAtStart) {
        const { remaining, attempts } = await killFallback();
        if (remaining?.length) {
            const info = await getProcessInfos(remaining);
            const err = new Error(`Simulation masih berjalan (PID: ${remaining.join(', ')}).`);
            err.details = { remainingPids: remaining, processes: info, attempts };
            throw err;
        }
        simulationProcess = null;
        simulationState = { helmCount: null, startedAt: null, pid: null, scriptPath: null };
        return { stopped: true, pid };
    }

    if (simulationProcess && !simulationProcess.killed) {
        try {
            simulationProcess.kill('SIGINT');
        } catch {}
    }

    await sleep(250);

    if (isPidAlive(pid)) {
        try {
            if (simulationProcess && !simulationProcess.killed) {
                simulationProcess.kill('SIGTERM');
            } else {
                process.kill(pid);
            }
        } catch {}
    }

    await sleep(250);

    if (isPidAlive(pid)) {
        const result = await taskkillTree(pid);
        if (!result?.ok) {
            const exitedAfterTaskkill = await waitForPidExit(pid, 1000);
            if (!exitedAfterTaskkill) {
                throw new Error(`Gagal menghentikan simulation (PID ${pid}): ${result?.message || 'taskkill gagal'}`);
            }
        }
    }

    const exited = await waitForPidExit(pid, 4000);
    if (!exited) {
        await waitForPidExit(pid, 1500);
    }

    const { remaining, attempts } = await killFallback();
    if (remaining?.length) {
        const info = await getProcessInfos(remaining);
        const err = new Error(`Simulation masih berjalan (PID: ${remaining.join(', ')}).`);
        err.details = { remainingPids: remaining, processes: info, attempts };
        throw err;
    }

    simulationProcess = null;
    simulationState = { helmCount: null, startedAt: null, pid: null, scriptPath: null };
    return { stopped: true, pid };
}

function isDbConnectivityError(err) {
    const msg = String(err?.message || '');
    return (
        err?.code === 'ECONNREFUSED' ||
        err?.code === 'ETIMEDOUT' ||
        err?.code === 'ENOTFOUND' ||
        err?.code === 'EAI_AGAIN' ||
        err?.code === 'PROTOCOL_CONNECTION_LOST' ||
        err?.code === 'ER_ACCESS_DENIED_ERROR' ||
        /connect\s+ECONNREFUSED/i.test(msg) ||
        /connect\s+ETIMEDOUT/i.test(msg) ||
        /ETIMEDOUT/i.test(msg) ||
        /closed state/i.test(msg)
    );
}

function sendDbError(res, err) {
    if (isDbConnectivityError(err)) {
        const dbName = process.env.DB_NAME || 'minersafe';
        const dbHost = process.env.DB_HOST || 'localhost';
        const dbPort = process.env.DB_PORT || '3306';
        return res.status(503).json({
            error: `Database tidak terhubung. Pastikan MySQL berjalan di ${dbHost}:${dbPort} dan database "${dbName}" tersedia.`
        });
    }
    return res.status(500).json({ error: err?.message || 'Unknown database error' });
}

let lastDbConnectivityLogAt = 0;
function logDbConnectivityError(context, err) {
    const now = Date.now();
    if (now - lastDbConnectivityLogAt < 8000) return;
    lastDbConnectivityLogAt = now;

    const dbHost = process.env.DB_HOST || 'localhost';
    const dbPort = process.env.DB_PORT || '3306';
    const code = err?.code || (Array.isArray(err?.errors) ? err.errors[0]?.code : '') || '';
    const msg = err?.message ? String(err.message) : '';
    console.error(`[DB] koneksi gagal (${context}): ${code} ${msg}`.trim());
    if (Array.isArray(err?.errors) && err.errors.length) {
        const targets = err.errors
            .map((e) => `${e?.address ?? ''}:${e?.port ?? ''}`)
            .filter(Boolean);
        if (targets.length) console.error(`[DB] target: ${targets.join(', ')}`);
    } else {
        console.error(`[DB] target: ${dbHost}:${dbPort}`);
    }
}

app.get('/api/health/db', (req, res) => {
    connection.query('SELECT 1 as ok', (err) => {
        if (err) return sendDbError(res, err);
        return res.json({ ok: true });
    });
});

function safeTableName(name, fallback) {
    const raw = name == null ? '' : String(name).trim();
    if (!raw) return fallback;
    if (!/^[a-zA-Z0-9_]+$/.test(raw)) return fallback;
    return raw;
}

const USERS_TABLE = safeTableName(process.env.MINERSAFE_USERS_TABLE, 'users_v2');
const SENSOR_TABLE = safeTableName(process.env.MINERSAFE_SENSOR_TABLE, 'sensor_data_v2');

// Setup multer for file uploads (hanya gambar peta yang valid, maks 10 MB)
const ALLOWED_MAP_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_MAP_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'uploads', 'maps');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const safeExt = ALLOWED_MAP_EXT.has(ext) ? ext : '.png';
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + safeExt);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_MAP_MIME.has(mime) || !ALLOWED_MAP_EXT.has(ext)) {
      return cb(new Error('Format file peta tidak didukung. Gunakan PNG, JPG, JPEG, atau WEBP.'));
    }
    cb(null, true);
  }
});

// Serve static files from uploads directory with CORS & nosniff headers
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  setHeaders: (res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'GET');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('X-Content-Type-Options', 'nosniff');
  }
}));

function renameColumnIfExists(table, oldCol, newCol, definition, cb) {
    connection.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [oldCol], (err, results) => {
        if (err || !results || results.length === 0) {
            return cb();
        }
        console.log(`[DB] Mengubah nama kolom ${oldCol} menjadi ${newCol} di tabel ${table}...`);
        connection.query(`ALTER TABLE \`${table}\` RENAME COLUMN \`${oldCol}\` TO \`${newCol}\``, (alterErr) => {
            if (alterErr) {
                connection.query(`ALTER TABLE \`${table}\` CHANGE COLUMN \`${oldCol}\` \`${newCol}\` ${definition}`, (changeErr) => {
                    if (changeErr) {
                        console.error(`[DB] Gagal mengubah nama kolom ${oldCol} di tabel ${table}:`, changeErr.message);
                    } else {
                        console.log(`[DB] Kolom ${oldCol} berhasil diubah menjadi ${newCol}`);
                    }
                    cb();
                });
            } else {
                console.log(`[DB] Kolom ${oldCol} berhasil diubah menjadi ${newCol}`);
                if (definition) {
                    connection.query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${newCol}\` ${definition}`, () => {
                        cb();
                    });
                } else {
                    cb();
                }
            }
        });
    });
}

function runMigrations(cb) {
    renameColumnIfExists(SENSOR_TABLE, 'node_id', 'node', 'INT NOT NULL', () => {
        renameColumnIfExists(SENSOR_TABLE, 'first_receiver_node_id', 'first_receiver_node', 'VARCHAR(50) NULL', () => {
            renameColumnIfExists(SENSOR_TABLE, 'rssi', 'rssi_node', 'INT DEFAULT 0', () => {
                renameColumnIfExists(USERS_TABLE, 'node_id', 'node', 'INT NULL', () => {
                    cb();
                });
            });
        });
    });
}

function ensureSensorDataSchema() {
    const columnsToCheck = [
        { name: 'sos', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN sos TINYINT DEFAULT 0` },
        { name: 'vib', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN vib TINYINT DEFAULT 0` },
        { name: 'rssi_node', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN rssi_node INT DEFAULT 0` },
        { name: 'first_receiver_node', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN first_receiver_node VARCHAR(50) NULL` },
        { name: 'temperature_c', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN temperature_c FLOAT NULL` },
        { name: 'rssi_gateway', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN rssi_gateway INT NULL` },
        { name: 'mq2_raw', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN mq2_raw FLOAT DEFAULT NULL` },
        { name: 'mq4_raw', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN mq4_raw FLOAT DEFAULT NULL` },
        { name: 'mq7_raw', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN mq7_raw FLOAT DEFAULT NULL` },
        { name: 'mq135_raw', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN mq135_raw FLOAT DEFAULT NULL` },
        { name: 'mq136_raw', sql: `ALTER TABLE \`${SENSOR_TABLE}\` ADD COLUMN mq136_raw FLOAT DEFAULT NULL` }
    ];

    // Convert existing integer raw columns to float to support Voltage decimals
    const columnsToModifyFloat = ['mq2_raw', 'mq4_raw', 'mq7_raw', 'mq135_raw', 'mq136_raw'];
    columnsToModifyFloat.forEach(col => {
        connection.query(`ALTER TABLE \`${SENSOR_TABLE}\` MODIFY COLUMN \`${col}\` FLOAT DEFAULT NULL`, (err) => {
            if (err) {
                // Silently skip if type is already correct or table not initialized yet
            }
        });
    });

    columnsToCheck.forEach(col => {
        connection.query(`SHOW COLUMNS FROM \`${SENSOR_TABLE}\` LIKE ?`, [col.name], (err, results) => {
            if (err) {
                console.error(`[DB] Gagal memeriksa kolom ${col.name} di tabel ${SENSOR_TABLE}:`, err.message || err);
                return;
            }
            if (results && results.length === 0) {
                console.log(`[DB] Kolom "${col.name}" tidak ditemukan di ${SENSOR_TABLE}. Mencoba menambahkan...`);
                connection.query(col.sql, (alterErr) => {
                    if (alterErr) {
                        console.error(`[DB] Gagal menambahkan kolom "${col.name}" ke ${SENSOR_TABLE}:`, alterErr.message || alterErr);
                    } else {
                        console.log(`[DB] Kolom "${col.name}" berhasil ditambahkan ke tabel ${SENSOR_TABLE}.`);
                    }
                });
            }
        });
    });

    // Hapus kolom snr jika masih ada di database
    connection.query(`SHOW COLUMNS FROM \`${SENSOR_TABLE}\` LIKE 'snr'`, (err, results) => {
        if (!err && results && results.length > 0) {
            console.log(`[DB] Kolom "snr" terdeteksi di tabel ${SENSOR_TABLE}. Menghapus kolom...`);
            connection.query(`ALTER TABLE \`${SENSOR_TABLE}\` DROP COLUMN \`snr\``, (errDrop) => {
                if (errDrop) {
                    console.error(`[DB] Gagal menghapus kolom "snr" dari ${SENSOR_TABLE}:`, errDrop.message || errDrop);
                } else {
                    console.log(`[DB] Kolom "snr" berhasil dihapus dari tabel ${SENSOR_TABLE}.`);
                }
            });
        }
    });
}

function ensureSensorDataTable() {
    const createSql = `
        CREATE TABLE IF NOT EXISTS \`${SENSOR_TABLE}\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            node INT NOT NULL,
            first_receiver_node VARCHAR(50) NULL,
            mq2_ppm FLOAT DEFAULT 0,
            mq4_ppm FLOAT DEFAULT 0,
            mq7_ppm FLOAT DEFAULT 0,
            mq135_ppm FLOAT DEFAULT 0,
            mq136_ppm FLOAT DEFAULT 0,
            mq2_raw FLOAT DEFAULT NULL,
            mq4_raw FLOAT DEFAULT NULL,
            mq7_raw FLOAT DEFAULT NULL,
            mq135_raw FLOAT DEFAULT NULL,
            mq136_raw FLOAT DEFAULT NULL,
            sos TINYINT DEFAULT 0,
            vib TINYINT DEFAULT 0,
            rssi_node INT DEFAULT 0,
            rssi_gateway INT NULL,
            temperature_c FLOAT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `;

    connection.query(createSql, (err) => {
        if (err) {
            console.error('[DB] gagal memastikan tabel sensor_data:', err?.message || err);
            return;
        }

        connection.query(`SELECT 1 FROM \`${SENSOR_TABLE}\` LIMIT 1`, () => {
            ensureSensorDataSchema();
        });
    });
}

function ensureUsersSchema() {
    connection.query(
        `CREATE TABLE IF NOT EXISTS \`${USERS_TABLE}\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            location VARCHAR(255) NOT NULL,
            node INT,
            status ENUM('AMAN', 'WASPADA', 'BAHAYA', 'OFFLINE') DEFAULT 'AMAN',
            latitude FLOAT,
            longitude FLOAT,
            last_update TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )`,
        () => {}
    );

    connection.query(`SHOW COLUMNS FROM \`${USERS_TABLE}\` LIKE 'name'`, (err, results) => {
        if (err) return;
        if (results && results.length > 0) return;
        connection.query(`SHOW COLUMNS FROM \`${USERS_TABLE}\` LIKE 'username'`, (err2, results2) => {
            if (err2) return;
            if (!results2 || results2.length === 0) {
                connection.query(`ALTER TABLE \`${USERS_TABLE}\` ADD COLUMN name VARCHAR(255) NOT NULL DEFAULT 'Unknown'`, () => {});
                return;
            }
            connection.query(`ALTER TABLE \`${USERS_TABLE}\` ADD COLUMN name VARCHAR(255) NOT NULL DEFAULT 'Unknown'`, () => {
                connection.query(
                    `UPDATE \`${USERS_TABLE}\`
                     SET name = CASE
                         WHEN username IS NULL OR username = '' THEN name
                         ELSE username
                     END
                     WHERE name IS NULL OR name = '' OR name = 'Unknown'`,
                     () => {}
                );
            });
        });
    });

    connection.query(`UPDATE \`${USERS_TABLE}\` SET status = 'AMAN' WHERE status IS NULL OR status = ''`, () => {});
    connection.query(`UPDATE \`${USERS_TABLE}\` SET location = 'Unknown' WHERE location IS NULL OR location = ''`, () => {});
    connection.query(`UPDATE \`${USERS_TABLE}\` SET name = CONCAT('Helmet ', node) WHERE (name IS NULL OR name = '') AND node IS NOT NULL`, () => {});
}

function ensureRecapSchema() {
    const createCategoriesSql = `
        CREATE TABLE IF NOT EXISTS \`recap_categories\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL UNIQUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `;

    const createRecordsSql = `
        CREATE TABLE IF NOT EXISTS \`recap_records\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            category_id INT NOT NULL,
            node INT NOT NULL,
            title VARCHAR(255) NOT NULL,
            distance VARCHAR(100) NOT NULL,
            description TEXT NULL,
            mq2_ppm FLOAT NULL,
            mq4_ppm FLOAT NULL,
            mq7_ppm FLOAT NULL,
            mq135_ppm FLOAT NULL,
            mq136_ppm FLOAT NULL,
            sos TINYINT DEFAULT 0,
            vib TINYINT DEFAULT 0,
            rssi_node INT DEFAULT NULL,
            rssi_gateway INT DEFAULT NULL,
            first_receiver_node VARCHAR(50) NULL,
            packet_count INT DEFAULT 0,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (category_id) REFERENCES recap_categories(id) ON DELETE CASCADE
        )
    `;

    connection.query(createCategoriesSql, (err) => {
        if (err) {
            console.error('[DB] Gagal memastikan tabel recap_categories:', err.message || err);
            return;
        }
        connection.query(createRecordsSql, (err2) => {
            if (err2) {
                console.error('[DB] Gagal memastikan tabel recap_records:', err2.message || err2);
            } else {
                console.log('[DB] Tabel recap_categories & recap_records berhasil diverifikasi/dibuat.');
                
                // Drop battery column from users_v2 if it exists
                connection.query(`ALTER TABLE \`${USERS_TABLE}\` DROP COLUMN \`battery\``, () => {});
                
                // Drop battery_pct column from recap_records if it exists
                connection.query(`ALTER TABLE \`recap_records\` DROP COLUMN \`battery_pct\``, () => {});

                // Safely add column if it's an existing table
                connection.query(`ALTER TABLE \`recap_records\` ADD COLUMN \`packet_count\` INT DEFAULT 0`, (err3) => {
                    if (err3 && err3.code !== 'ER_DUP_FIELDNAME' && err3.errno !== 1060) {
                        console.error('[DB] Gagal menambahkan kolom packet_count ke recap_records:', err3.message || err3);
                    }
                });
            }
        });
    });
}

function runDbInit() {
    runMigrations(() => {
        ensureSensorDataTable();
        ensureUsersSchema();
        ensureRecapSchema();
    });
}
runDbInit();

let usersNameField = 'name';
function detectUsersNameField() {
    connection.query(`SHOW COLUMNS FROM \`${USERS_TABLE}\` LIKE 'username'`, (err, results) => {
        if (!err && results && results.length > 0) usersNameField = 'username';
    });
}
detectUsersNameField();

let suppressAutoUserEnsureUntil = 0;

function insertUserRowForNode(nodeNum, location, doneCb) {
    const finish = typeof doneCb === 'function' ? doneCb : () => {};
    const safeNode = Number.parseInt(nodeNum, 10);
    if (!Number.isFinite(safeNode)) return finish();

    const loc = location && String(location).trim() ? String(location).trim() : 'Unknown';
    const displayName = `Helmet ${safeNode}`;
    const tryInsert = (nameCol, done) => {
        const query = `
            INSERT INTO \`${USERS_TABLE}\` (${nameCol}, location, node, status)
            SELECT ?, ?, ?, 'AMAN'
            WHERE NOT EXISTS (
                SELECT 1 FROM \`${USERS_TABLE}\` WHERE node = ? LIMIT 1
            );
        `;
        connection.query(query, [displayName, loc, safeNode, safeNode], done);
    };

    const primary = usersNameField === 'username' ? 'username' : 'name';
    const fallback = primary === 'username' ? 'name' : 'username';
    tryInsert(primary, (err) => {
        if (!err) return finish();
        if (err && err.code === 'ER_BAD_FIELD_ERROR') {
            return tryInsert(fallback, () => finish());
        }
        console.error('Error memastikan user untuk node:', err);
        finish();
    });
}

function ensureUserRowForNode(nodeNum, location, doneCb) {
    insertUserRowForNode(nodeNum, location, doneCb);
}

function isBrokenTableError(err) {
    const msg = String(err?.message || '');
    return err?.errno === 1932 || /doesn\\'t exist in engine/i.test(msg);
}

function ensureMapSchema() {
    const createMapImagesSql = `
        CREATE TABLE IF NOT EXISTS \`map_images\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            image_path VARCHAR(255) NOT NULL,
            bounds TEXT,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `;

    const createNodesSql = `
        CREATE TABLE IF NOT EXISTS \`nodes\` (
            \`device\` VARCHAR(50) NOT NULL PRIMARY KEY,
            \`latitude\` DOUBLE NOT NULL DEFAULT 0,
            \`longitude\` DOUBLE NOT NULL DEFAULT 0,
            \`name\` VARCHAR(255) NOT NULL,
            \`map_id\` INT NULL
        )
    `;

    const ensureHealthy = (tableName, createSql, cb) => {
        connection.query(createSql, (err) => {
            if (err) {
                if (isBrokenTableError(err)) {
                    return connection.query(`DROP TABLE IF EXISTS \`${tableName}\``, () => ensureHealthy(tableName, createSql, cb));
                }
                return;
            }
            connection.query(`SELECT 1 FROM \`${tableName}\` LIMIT 1`, (err2) => {
                if (err2 && isBrokenTableError(err2)) {
                    return connection.query(`DROP TABLE IF EXISTS \`${tableName}\``, () => ensureHealthy(tableName, createSql, cb));
                }
                if (typeof cb === 'function') cb();
            });
        });
    };

    ensureHealthy('map_images', createMapImagesSql);
    ensureHealthy('nodes', createNodesSql, () => {
        const ensureCol = (col, sql) => {
            connection.query(`SHOW COLUMNS FROM \`nodes\` LIKE ?`, [col], (err, results) => {
                if (err) {
                    if (isBrokenTableError(err)) {
                        return connection.query('DROP TABLE IF EXISTS `nodes`', () => ensureHealthy('nodes', createNodesSql));
                    }
                    return;
                }
                if (results && results.length === 0) connection.query(sql, () => {});
            });
        };

        ensureCol('latitude', "ALTER TABLE `nodes` ADD COLUMN latitude DOUBLE NOT NULL DEFAULT 0");
        ensureCol('longitude', "ALTER TABLE `nodes` ADD COLUMN longitude DOUBLE NOT NULL DEFAULT 0");
        ensureCol('map_id', "ALTER TABLE `nodes` ADD COLUMN map_id INT NULL");

        // Hapus kolom legacy station_id jika masih ada di database
        connection.query(`SHOW COLUMNS FROM \`nodes\` LIKE 'station_id'`, (err, results) => {
            if (!err && results && results.length > 0) {
                console.log(`[DB] Kolom legacy "station_id" terdeteksi di nodes. Menghapus...`);
                connection.query(`ALTER TABLE \`nodes\` DROP COLUMN \`station_id\``, (errDrop) => {
                    if (errDrop) console.error('[DB] Gagal menghapus kolom station_id:', errDrop.message || errDrop);
                    else console.log('[DB] Kolom legacy "station_id" berhasil dihapus dari nodes.');
                });
            }
        });
    });
}
ensureMapSchema();

const crypto = require('crypto');

// Secret penandatangan token autentikasi (persisten di backend/.auth_secret)
function loadOrCreateAuthSecret() {
    if (process.env.MINERSAFE_AUTH_SECRET && process.env.MINERSAFE_AUTH_SECRET.length >= 16) {
        return process.env.MINERSAFE_AUTH_SECRET;
    }
    const secretFile = path.join(__dirname, '.auth_secret');
    try {
        if (fs.existsSync(secretFile)) {
            const existing = fs.readFileSync(secretFile, 'utf8').trim();
            if (existing.length >= 32) return existing;
        }
        const generated = crypto.randomBytes(32).toString('hex');
        fs.writeFileSync(secretFile, generated, { mode: 0o600 });
        return generated;
    } catch {
        return crypto.randomBytes(32).toString('hex');
    }
}
const AUTH_SECRET = loadOrCreateAuthSecret();
const AUTH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return { ok: false, needsUpgrade: false };
    const plain = String(password);

    if (storedHash.startsWith('scrypt$')) {
        const parts = storedHash.split('$');
        if (parts.length !== 3) return { ok: false, needsUpgrade: false };
        const [, salt, hexKey] = parts;
        try {
            const derived = crypto.scryptSync(plain, salt, 64);
            const expected = Buffer.from(hexKey, 'hex');
            if (derived.length !== expected.length) return { ok: false, needsUpgrade: false };
            return { ok: crypto.timingSafeEqual(derived, expected), needsUpgrade: false };
        } catch {
            return { ok: false, needsUpgrade: false };
        }
    }

    // Kompatibilitas mundur: hash SHA-256 lama -> otomatis di-upgrade ke scrypt saat login berhasil
    const legacyHash = crypto.createHash('sha256').update(plain).digest('hex');
    try {
        const a = Buffer.from(legacyHash, 'utf8');
        const b = Buffer.from(storedHash, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            return { ok: true, needsUpgrade: true };
        }
    } catch {}
    return { ok: false, needsUpgrade: false };
}

function createAuthToken(user) {
    const payload = {
        id: user.id ?? null,
        username: user.username,
        role: user.role,
        exp: Date.now() + AUTH_TOKEN_TTL_MS
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
}

function verifyAuthToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
    try {
        const a = Buffer.from(sig, 'utf8');
        const b = Buffer.from(expectedSig, 'utf8');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
        const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
        if (!payload?.username || !payload?.exp || Date.now() > Number(payload.exp)) return null;
        return payload;
    } catch {
        return null;
    }
}

async function requireAuth(req, res, next) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = verifyAuthToken(token);
    if (!decoded) {
        return res.status(401).json({ success: false, error: 'Sesi tidak valid atau telah berakhir. Silakan login ulang.' });
    }
    try {
        const liveRole = await getEffectiveWebAccountRole(decoded.username);
        if (!liveRole) {
            return res.status(401).json({ success: false, error: 'Akun tidak ditemukan. Silakan login ulang.' });
        }
        if (liveRole === 'blocked') {
            return res.status(403).json({ success: false, error: 'Akun Anda diblokir oleh administrator.' });
        }
        req.authUser = { id: decoded.id, username: decoded.username, role: liveRole };
        return next();
    } catch {
        return res.status(500).json({ success: false, error: 'Gagal memverifikasi hak akses.' });
    }
}

function requireRole(...allowedRoles) {
    return (req, res, next) => {
        requireAuth(req, res, () => {
            if (!allowedRoles.includes(req.authUser.role)) {
                return res.status(403).json({
                    success: false,
                    error: `Akses ditolak. Fitur ini memerlukan hak akses: ${allowedRoles.join(' / ')}.`
                });
            }
            next();
        });
    };
}

function ensureWebAccountsTable() {
    const createSql = `
        CREATE TABLE IF NOT EXISTS \`web_accounts\` (
            id INT AUTO_INCREMENT PRIMARY KEY,
            first_name VARCHAR(100),
            last_name VARCHAR(100),
            email VARCHAR(255) UNIQUE,
            username VARCHAR(100) UNIQUE,
            password_hash VARCHAR(255),
            role ENUM('admin', 'editor', 'viewer', 'blocked') DEFAULT 'viewer',
            position_title VARCHAR(120) DEFAULT 'Operator Lapangan',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `;
    connection.query(createSql, (err) => {
        if (err) {
            console.error('[DB] Failed to create web_accounts table:', err.message);
        } else {
            connection.query(`SHOW COLUMNS FROM \`web_accounts\` LIKE 'role'`, (roleErr, roleResults) => {
                if (!roleErr && roleResults && roleResults.length === 0) {
                    connection.query(`ALTER TABLE \`web_accounts\` ADD COLUMN role ENUM('admin', 'editor', 'viewer', 'blocked') DEFAULT 'viewer'`, () => {
                        connection.query(`UPDATE \`web_accounts\` SET role = 'admin' WHERE username = 'admin'`);
                    });
                } else if (!roleErr && roleResults && roleResults.length > 0) {
                    connection.query(`ALTER TABLE \`web_accounts\` MODIFY COLUMN role ENUM('admin', 'editor', 'viewer', 'blocked') DEFAULT 'viewer'`, () => {});
                }
            });

            connection.query(`SHOW COLUMNS FROM \`web_accounts\` LIKE 'position_title'`, (positionErr, positionResults) => {
                if (!positionErr && positionResults && positionResults.length === 0) {
                    connection.query(`ALTER TABLE \`web_accounts\` ADD COLUMN position_title VARCHAR(120) DEFAULT 'Operator Lapangan'`, () => {
                        connection.query(`UPDATE \`web_accounts\` SET position_title = 'System Administrator' WHERE username = 'admin' AND (position_title IS NULL OR position_title = '')`, () => {});
                    });
                }
            });

            const adminHash = hashPassword('admin');
            const insertAdmin = `
                INSERT IGNORE INTO \`web_accounts\` (first_name, last_name, email, username, password_hash, role, position_title)
                VALUES ('System', 'Admin', 'admin@smartmine.local', 'admin', ?, 'admin', 'System Administrator')
            `;
            connection.query(insertAdmin, [adminHash], () => {
                // Always keep the built-in admin account as admin, including older rows.
                connection.query(`UPDATE \`web_accounts\` SET role = 'admin' WHERE username = 'admin'`, () => {});
                connection.query(`UPDATE \`web_accounts\` SET position_title = 'System Administrator' WHERE username = 'admin' AND (position_title IS NULL OR position_title = '')`, () => {});
            });
        }
    });
}
ensureWebAccountsTable();

function ensureIndexIfMissing(table, indexName, columnsSql) {
    connection.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [indexName], (err, rows) => {
        if (err) return;
        if (rows && rows.length > 0) return;
        connection.query(`CREATE INDEX \`${indexName}\` ON \`${table}\` (${columnsSql})`, () => {});
    });
}

function ensurePerformanceIndexes() {
    ensureIndexIfMissing(SENSOR_TABLE, `idx_${SENSOR_TABLE}_node_ts`, 'node, timestamp');
    ensureIndexIfMissing(SENSOR_TABLE, `idx_${SENSOR_TABLE}_ts`, 'timestamp');
    ensureIndexIfMissing(SENSOR_TABLE, `idx_${SENSOR_TABLE}_first_receiver_ts`, 'first_receiver_node, timestamp');
    ensureIndexIfMissing(USERS_TABLE, `idx_${USERS_TABLE}_node`, 'node');
}

function cleanupUnusedTables() {
    const legacyTables = ['users', 'sensor_data', 'urgent_helms'];
    for (const t of legacyTables) {
        if (t === USERS_TABLE || t === SENSOR_TABLE) continue;
        connection.query(`SHOW TABLES LIKE ?`, [t], (err, rows) => {
            if (err) return;
            if (!rows || rows.length === 0) return;
            connection.query(`SELECT COUNT(*) AS c FROM \`${t}\``, (err2, res2) => {
                if (err2) {
                    if (isBrokenTableError(err2)) {
                        connection.query(`DROP TABLE IF EXISTS \`${t}\``, () => {});
                    }
                    return;
                }
                const c = Number(res2?.[0]?.c) || 0;
                if (c === 0) connection.query(`DROP TABLE IF EXISTS \`${t}\``, () => {});
            });
        });
    }
}

ensurePerformanceIndexes();
cleanupUnusedTables();

const MQTT_ENABLED = (process.env.MQTT_ENABLED || 'true').toLowerCase() !== 'false';
const mqttUrl = process.env.MQTT_URL || 'mqtt://127.0.0.1:1883';

function createLogThrottler(minIntervalMs) {
    let lastAt = 0;
    return (fn) => {
        const now = Date.now();
        if (now - lastAt < minIntervalMs) return;
        lastAt = now;
        fn();
    };
}

const throttleMqttWarn = createLogThrottler(15000);

let mqttClient = null;
if (MQTT_ENABLED) {
    console.log('[MQTT] URL:', mqttUrl);
    mqttClient = mqtt.connect(mqttUrl, {
        clientId: 'miner-safety-backend-' + Math.random().toString(16).slice(2, 10),
        clean: true,
        reconnectPeriod: 5000,
        connectTimeout: 5000,
        keepalive: 60
    });

    mqttClient.on('connect', () => {
        console.log('[MQTT] connected');
        mqttClient.subscribe('minersafe/#', (err) => {
            if (err) {
                console.error('[MQTT] subscribe error:', err.message || err);
            } else {
                console.log('[MQTT] subscribed: minersafe/#');
            }
        });
    });

    mqttClient.on('reconnect', () => {
        throttleMqttWarn(() => console.warn('[MQTT] reconnecting...'));
    });

    mqttClient.on('close', () => {
        throttleMqttWarn(() => console.warn('[MQTT] connection closed'));
    });

    mqttClient.on('offline', () => {
        throttleMqttWarn(() => console.warn('[MQTT] client offline'));
    });

    mqttClient.on('error', (error) => {
        throttleMqttWarn(() => console.error('[MQTT] connection error:', error?.message || error));
    });
} else {
    console.log('[MQTT] disabled via MQTT_ENABLED=false');
}

const simulationTelemetryBuffer = [];

// Event listener untuk menerima pesan
if (mqttClient) mqttClient.on('message', (topic, message) => {
    console.log(`Pesan diterima dari ${topic}:`, message.toString());

    // Catat ke buffer telemetri simulator untuk Live Inspector
    try {
        const rawStr = message.toString();
        let parsed = null;
        if (rawStr.trim().startsWith('{')) {
            parsed = JSON.parse(rawStr);
        }
        simulationTelemetryBuffer.unshift({
            topic,
            payload: parsed || rawStr,
            time: new Date().toLocaleTimeString()
        });
        if (simulationTelemetryBuffer.length > 50) simulationTelemetryBuffer.pop();
    } catch {}

    // Filter topik
    // if (topic !== 'minersafe/GW01/gas' && topic !== 'minersafe/data') return;
    if (
    topic !== 'minersafe/GW01/gas' &&
    !topic.startsWith('minersafe/helmet/')
) return;

    let node, mq2_ppm, mq4_ppm, mq7_ppm, mq135_ppm, mq136_ppm, sos = 0, vib = 0, rssi_node = null, rssi_gateway = null, location = null, first_receiver_node = null;
    let mq2_raw = null, mq4_raw = null, mq7_raw = null, mq135_raw = null, mq136_raw = null;

    const strMsg = message.toString();

    // Deteksi Format CSV (ID,CO,CH4,VIB,SOS)
    if (strMsg.includes(',') && !strMsg.trim().startsWith('{')) {
        const parts = strMsg.split(',');
        if (parts.length >= 5) {
            node = parseInt(parts[0], 10);
            // Mapping: CO -> MQ7, CH4 -> MQ4
            mq7_ppm = parseFloat(parts[1]);
            mq4_ppm = parseFloat(parts[2]);
            // Nilai default untuk yang tidak ada di CSV baru
            mq2_ppm = null;
            mq135_ppm = null;
            mq136_ppm = null;
            vib = parseInt(parts[3], 10) || 0;
            sos = parseInt(parts[4], 10) || 0;
        } else {
            console.error('Format CSV tidak valid:', strMsg);
            return;
        }
    } else {
        // Format JSON
        try {
            const data = JSON.parse(strMsg);
            node = data.node || data.node_id;
            mq2_ppm = data.mq2_ppm;
            mq4_ppm = data.mq4_ppm;
            mq7_ppm = data.mq7_ppm;
            mq135_ppm = data.mq135_ppm;
            mq136_ppm = data.mq136_ppm;
            mq2_raw = data.mq2_raw;
            mq4_raw = data.mq4_raw;
            mq7_raw = data.mq7_raw;
            mq135_raw = data.mq135_raw;
            mq136_raw = data.mq136_raw;

            node = parseInt(node, 10);
            if (typeof data.sos !== 'undefined') sos = parseInt(data.sos, 10) || 0;
            if (typeof data.vibration !== 'undefined') vib = parseInt(data.vibration, 10) || 0;
            if (typeof data.vib !== 'undefined') vib = parseInt(data.vib, 10) || vib;
            
            if (typeof data.rssi_node !== 'undefined') {
                rssi_node = data.rssi_node;
            } else if (typeof data.rssi !== 'undefined') {
                rssi_node = data.rssi;
            }
            
            if (typeof data.rssi_gateway !== 'undefined') rssi_gateway = data.rssi_gateway;
            
            if (typeof data.location !== 'undefined' && data.location !== null) {
                location = String(data.location).trim();
            } else if (typeof data.loc !== 'undefined' && data.loc !== null) {
                location = String(data.loc).trim();
            } else if (typeof data.via !== 'undefined' && data.via !== null) {
                location = String(data.via).trim();
            }
            
            if (typeof data.first_receiver_node !== 'undefined' && data.first_receiver_node !== null && data.first_receiver_node !== '') {
                first_receiver_node = String(data.first_receiver_node).trim();
            } else if (typeof data.first_receiver_node_id !== 'undefined' && data.first_receiver_node_id !== null && data.first_receiver_node_id !== '') {
                first_receiver_node = String(data.first_receiver_node_id).trim();
            } else if (typeof data.first_receiver !== 'undefined' && data.first_receiver !== null && data.first_receiver !== '') {
                first_receiver_node = String(data.first_receiver).trim();
            }
            
            if ((!location || location === '0') && first_receiver_node) {
                location = first_receiver_node;
            }
            if (location === '0' || location === '') {
                location = null;
            }

        } catch (e) {
            console.error('Error parsing message:', e);
            return;
        }
    }
    
    // Cek validitas data
    if (!Number.isFinite(node)) {
        console.error('Data tidak valid (node missing):', strMsg);
        return;
    }

    const n = (v) => {
        const x = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(x) ? x : 0;
    };
    const nullableNumber = (v) => {
        if (v === undefined || v === null) return null;
        if (typeof v === 'string' && v.trim() === '') return null;
        const x = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(x) ? x : null;
    };

    mq2_ppm = nullableNumber(mq2_ppm);
    mq4_ppm = n(mq4_ppm);
    mq7_ppm = n(mq7_ppm);
    mq135_ppm = nullableNumber(mq135_ppm);
    mq136_ppm = nullableNumber(mq136_ppm);
    sos = Number.isFinite(Number(sos)) ? Number(sos) : 0;
    vib = Number.isFinite(Number(vib)) ? Number(vib) : 0;
    rssi_node = nullableNumber(rssi_node);
    rssi_gateway = nullableNumber(rssi_gateway);

    mq2_raw = nullableNumber(mq2_raw);
    mq4_raw = nullableNumber(mq4_raw);
    mq7_raw = nullableNumber(mq7_raw);
    mq135_raw = nullableNumber(mq135_raw);
    mq136_raw = nullableNumber(mq136_raw);

    ensureUserRowForNode(node, location, () => {
        const query = `INSERT INTO \`${SENSOR_TABLE}\` (node, first_receiver_node, mq2_ppm, mq4_ppm, mq7_ppm, mq135_ppm, mq136_ppm, mq2_raw, mq4_raw, mq7_raw, mq135_raw, mq136_raw, sos, vib, rssi_node, rssi_gateway, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const values = [
            node,
            first_receiver_node,
            mq2_ppm,
            mq4_ppm,
            mq7_ppm,
            mq135_ppm,
            mq136_ppm,
            mq2_raw,
            mq4_raw,
            mq7_raw,
            mq135_raw,
            mq136_raw,
            sos,
            vib,
            rssi_node,
            rssi_gateway,
            new Date()
        ];

        connection.query(query, values, (err) => {
            if (err) {
                console.error('Error menyimpan data ke MySQL:', err);
                return;
            }

            // Update status & lokasi user secara real-time memakai ambang batas terpadu
            const userStatus = evaluateSafetyStatus({ mq2_ppm, mq4_ppm, mq7_ppm, mq135_ppm, mq136_ppm, sos, vib });

            const updateFields = [];
            const updateParams = [];
            if (location) {
                updateFields.push('location = ?');
                updateParams.push(location);
            }
            updateFields.push('status = ?');
            updateParams.push(userStatus);
            updateParams.push(node);

            const userUpdateQuery = `UPDATE \`${USERS_TABLE}\` SET ${updateFields.join(', ')} WHERE node = ?`;
            connection.query(userUpdateQuery, updateParams, () => {});
        });
    });
});

// API endpoint untuk mendapatkan data sensor
app.get('/api/sensor-data', (req, res) => {
    const rangeId = typeof req.query.range === 'string' ? req.query.range : null;
    const nodeIdRaw = req.query.node || req.query.node_id;

    const limitRaw = Number(req.query.limit);
    const maxLimit = 100000;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(maxLimit, Math.floor(limitRaw))) : 5000;

    let rangeMs = null;
    if (rangeId && rangeId !== 'rt') {
        switch (rangeId) {
            case '15m': rangeMs = 15 * 60 * 1000; break;
            case '30m': rangeMs = 30 * 60 * 1000; break;
            case '1h': rangeMs = 60 * 60 * 1000; break;
            case '24h': rangeMs = 24 * 60 * 60 * 1000; break;
            case '5d': rangeMs = 5 * 24 * 60 * 60 * 1000; break;
            case '10d': rangeMs = 10 * 24 * 60 * 60 * 1000; break;
            case '15d': rangeMs = 15 * 24 * 60 * 60 * 1000; break;
            case '30d': rangeMs = 30 * 24 * 60 * 60 * 1000; break;
            default: rangeMs = null;
        }
    }

    const where = [];
    const params = [];

    const fromDateRaw = req.query.from;
    const toDateRaw = req.query.to;

    if (fromDateRaw) {
        const dFrom = new Date(fromDateRaw);
        if (Number.isNaN(dFrom.getTime())) {
            return res.status(400).json({ error: 'Parameter tanggal "from" tidak valid.' });
        }
        where.push('timestamp >= ?');
        params.push(dFrom);
    }
    if (toDateRaw) {
        const dTo = new Date(toDateRaw);
        if (Number.isNaN(dTo.getTime())) {
            return res.status(400).json({ error: 'Parameter tanggal "to" tidak valid.' });
        }
        where.push('timestamp <= ?');
        params.push(dTo);
    }

    if (rangeMs != null && !fromDateRaw) {
        const fromDate = new Date(Date.now() - rangeMs);
        where.push('timestamp >= ?');
        params.push(fromDate);
    }

    const nodeId = Number(nodeIdRaw);
    if (nodeIdRaw != null && nodeIdRaw !== '' && Number.isFinite(nodeId)) {
        where.push('node = ?');
        params.push(nodeId);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const order = rangeMs != null ? 'ASC' : 'DESC';
    const query = `SELECT * FROM \`${SENSOR_TABLE}\` ${whereSql} ORDER BY timestamp ${order} LIMIT ?`;
    params.push(limit);

    connection.query(query, params, (err, results) => {
        if (err) {
            console.error('[DB] Error GET /api/sensor-data:', err.message || err);
            return sendDbError(res, err);
        }

        const out = Array.isArray(results) ? results : [];
        const asc = order === 'DESC' ? out.slice().reverse() : out;

        res.set('X-Sensor-Limit', String(limit));
        res.set('X-Sensor-Count', String(asc.length));
        if (rangeId) res.set('X-Sensor-Range', String(rangeId));
        if (nodeIdRaw != null && nodeIdRaw !== '') res.set('X-Sensor-Node', String(nodeIdRaw));
        res.json(asc);
    });
});

// API endpoint untuk mendapatkan notifikasi bahaya (LIMIT 50 + ambang batas terpadu + SOS/VIB)
app.get('/api/notifications', (req, res) => {
    const sensorQuery = `
        SELECT node, mq2_ppm, mq4_ppm, mq7_ppm, mq135_ppm, mq136_ppm, sos, vib, timestamp
        FROM \`${SENSOR_TABLE}\`
        WHERE timestamp >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
        ORDER BY timestamp DESC
        LIMIT 50
    `;
    connection.query(sensorQuery, (sensorErr, sensorResults) => {
        if (sensorErr) {
            console.error('Error fetching sensor data for notifications:', sensorErr);
            return sendDbError(res, sensorErr);
        }

        const notifications = [];
        (sensorResults || []).forEach(data => {
            const tsObj = new Date(data.timestamp);
            const tsMs = Number.isNaN(tsObj.getTime()) ? Date.now() : tsObj.getTime();
            const time = tsObj.toLocaleString();
            const status = evaluateSafetyStatus(data);
            let severity = 'info';
            let message = '';

            if (status === 'BAHAYA') {
                severity = 'high';
                const sosTag = Number(data.sos) === 1 ? ' [SOS AKTIF]' : '';
                message = `[BAHAYA]${sosTag} Kondisi kritis di Node ${data.node} - MQ2:${data.mq2_ppm}, MQ4:${data.mq4_ppm}, MQ7:${data.mq7_ppm}, MQ135:${data.mq135_ppm}, MQ136:${data.mq136_ppm}`;
            } else if (status === 'WASPADA') {
                severity = 'medium';
                const vibTag = Number(data.vib) === 1 ? ' [GETARAN]' : '';
                message = `[WASPADA]${vibTag} Tingkat gas/sensor meningkat di Node ${data.node} - MQ2:${data.mq2_ppm}, MQ4:${data.mq4_ppm}, MQ7:${data.mq7_ppm}, MQ135:${data.mq135_ppm}, MQ136:${data.mq136_ppm}`;
            } else {
                message = `[INFO] Data sensor diterima dari Node ${data.node} - MQ2:${data.mq2_ppm}, MQ4:${data.mq4_ppm}, MQ7:${data.mq7_ppm}, MQ135:${data.mq135_ppm}, MQ136:${data.mq136_ppm}`;
            }

            notifications.push({
                id: `sensor-${data.node}-${tsMs}`,
                message,
                time,
                type: severity === 'high' ? 'alert' : severity === 'medium' ? 'warning' : 'info',
                severity
            });
        });

        res.json(notifications.slice(0, 20));
    });
});

// API endpoint untuk register
app.post('/api/register', (req, res) => {
    const first_name = typeof req.body?.first_name === 'string' ? req.body.first_name.trim() : '';
    const last_name = typeof req.body?.last_name === 'string' ? req.body.last_name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawPositionTitle = typeof req.body?.position_title === 'string' ? req.body.position_title.trim() : '';
    const positionTitle = rawPositionTitle || 'Operator Lapangan';

    if (!username || !password || !email) {
        return res.status(400).json({ success: false, message: 'Harap isi semua field yang wajib' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }
    if (password.length < 6) {
        return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    const hashed = hashPassword(password);
    const query = `INSERT INTO \`web_accounts\` (first_name, last_name, email, username, password_hash, role, position_title) VALUES (?, ?, ?, ?, ?, 'viewer', ?)`;

    connection.query(query, [first_name, last_name, email, username, hashed, positionTitle], (err) => {
        if (err) {
            console.error('Register error:', err.message);
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ success: false, message: 'Username atau email sudah digunakan' });
            }
            return res.status(500).json({ success: false, message: 'Terjadi kesalahan pada server' });
        }
        res.json({ success: true, message: 'Registrasi berhasil' });
    });
});

// API endpoint untuk login (menerbitkan signed token + upgrade otomatis hash SHA-256 -> scrypt)
app.post('/api/login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Username dan password diperlukan' });
    }

    const query = `SELECT * FROM \`web_accounts\` WHERE username = ? LIMIT 1`;
    connection.query(query, [username], (err, results) => {
        if (err) {
            console.error('Login error:', err.message);
            return sendDbError(res, err);
        }

        if (!results || results.length === 0) {
            return res.status(401).json({ success: false, message: 'Username atau password salah' });
        }

        const user = results[0];
        const check = verifyPassword(password, user.password_hash);
        if (!check.ok) {
            return res.status(401).json({ success: false, message: 'Username atau password salah' });
        }

        const effectiveRole = user.username === 'admin' ? 'admin' : (user.role || 'viewer');
        if (effectiveRole === 'blocked') {
            return res.status(403).json({
                success: false,
                message: 'Akun Anda diblokir oleh administrator. Hubungi admin utama untuk membuka akses.'
            });
        }

        if (check.needsUpgrade) {
            const upgradedHash = hashPassword(password);
            connection.query(`UPDATE \`web_accounts\` SET password_hash = ? WHERE id = ?`, [upgradedHash, user.id], () => {});
        }
        if (user.username === 'admin' && user.role !== 'admin') {
            connection.query(`UPDATE \`web_accounts\` SET role = 'admin' WHERE username = 'admin'`, () => {});
        }

        const userPayload = {
            id: user.id,
            username: user.username,
            role: effectiveRole,
            firstName: user.first_name,
            lastName: user.last_name,
            email: user.email,
            positionTitle: user.position_title || 'Operator Lapangan',
            createdAt: user.created_at
        };
        const token = createAuthToken(userPayload);

        return res.json({
            success: true,
            message: 'Login berhasil',
            token,
            user: userPayload
        });
    });
});

// API endpoints for User Management (RBAC server-side)
app.get('/api/web-accounts', requireRole('admin'), (req, res) => {
    const query = `
        SELECT
            id,
            first_name,
            last_name,
            email,
            username,
            CASE WHEN username = 'admin' THEN 'admin' ELSE role END AS role,
            COALESCE(position_title, 'Operator Lapangan') AS position_title,
            created_at
        FROM \`web_accounts\`
    `;
    connection.query(query, (err, results) => {
        if (err) {
            console.error('Failed to get web accounts:', err);
            return res.status(500).json({ success: false, message: 'Gagal mengambil data akun' });
        }
        res.json({ success: true, data: results });
    });
});

app.get('/api/web-accounts/by-username/:username', requireAuth, (req, res) => {
    const username = String(req.params.username || '').trim();
    if (!username) {
        return res.status(400).json({ success: false, message: 'Username wajib diisi' });
    }
    if (req.authUser.role !== 'admin' && req.authUser.username !== username) {
        return res.status(403).json({ success: false, message: 'Tidak diizinkan melihat profil akun lain' });
    }

    const query = `
        SELECT
            id,
            first_name,
            last_name,
            email,
            username,
            CASE WHEN username = 'admin' THEN 'admin' ELSE role END AS role,
            COALESCE(position_title, 'Operator Lapangan') AS position_title,
            created_at
        FROM \`web_accounts\`
        WHERE username = ?
        LIMIT 1
    `;
    connection.query(query, [username], (err, results) => {
        if (err) {
            console.error('Failed to get account by username:', err);
            return res.status(500).json({ success: false, message: 'Gagal mengambil detail akun' });
        }
        if (!results || results.length === 0) {
            return res.status(404).json({ success: false, message: 'Akun tidak ditemukan' });
        }
        res.json({ success: true, data: results[0] });
    });
});

function getEffectiveWebAccountRole(username) {
    return new Promise((resolve) => {
        const normalizedUsername = String(username || '').trim();
        if (!normalizedUsername) {
            return resolve(null);
        }

        // Primary admin is always admin
        if (normalizedUsername === 'admin') {
            return resolve('admin');
        }

        connection.query(
            `SELECT username, role FROM \`web_accounts\` WHERE username = ? LIMIT 1`,
            [normalizedUsername],
            (err, results) => {
                if (err) {
                    console.error('[DB] Gagal mengecek role web_accounts:', err.message);
                    return resolve(null);
                }
                if (!results || results.length === 0) {
                    return resolve(null);
                }
                const user = results[0];
                resolve(user.username === 'admin' ? 'admin' : (user.role || 'viewer'));
            }
        );
    });
}

app.put('/api/web-accounts/:id/profile', requireRole('admin'), (req, res) => {
    const accountId = req.params.id;
    const rawPositionTitle = typeof req.body?.position_title === 'string' ? req.body.position_title.trim() : '';

    if (!rawPositionTitle) {
        return res.status(400).json({ success: false, message: 'Posisi wajib diisi' });
    }
    if (rawPositionTitle.length > 120) {
        return res.status(400).json({ success: false, message: 'Posisi terlalu panjang' });
    }

    const query = `UPDATE \`web_accounts\` SET position_title = ? WHERE id = ?`;
    connection.query(query, [rawPositionTitle, accountId], (err, results) => {
        if (err) {
            console.error('Failed to update profile:', err);
            return res.status(500).json({ success: false, message: 'Gagal memperbarui profil akun' });
        }
        if (results.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Akun tidak ditemukan' });
        }
        res.json({ success: true, message: 'Profil akun berhasil diperbarui' });
    });
});

app.put('/api/web-accounts/:id/role', requireRole('admin'), (req, res) => {
    const accountId = req.params.id;
    const { role } = req.body;

    if (!['admin', 'editor', 'viewer', 'blocked'].includes(role)) {
        return res.status(400).json({ success: false, message: 'Role tidak valid' });
    }

    const query = `UPDATE \`web_accounts\` SET role = ? WHERE id = ? AND username <> 'admin'`;
    const runRoleUpdate = () => {
        connection.query(query, [role, accountId], (err, results) => {
            if (err) {
                console.error('Failed to update role:', err);
                return res.status(500).json({ success: false, message: 'Gagal memperbarui role' });
            }
            if (results.affectedRows === 0) {
                return res.status(400).json({ success: false, message: 'Akun admin utama tidak dapat diubah atau akun tidak ditemukan' });
            }
            res.json({ success: true, message: 'Role berhasil diperbarui' });
        });
    };

    if (role === 'blocked') {
        connection.query(`ALTER TABLE \`web_accounts\` MODIFY COLUMN role ENUM('admin', 'editor', 'viewer', 'blocked') DEFAULT 'viewer'`, () => {
            runRoleUpdate();
        });
        return;
    }

    runRoleUpdate();
});

app.delete('/api/web-accounts/:id', requireRole('admin'), (req, res) => {
    const accountId = req.params.id;
    
    // Cegah penghapusan akun admin utama berdasarkan username
    const checkQuery = `SELECT username FROM \`web_accounts\` WHERE id = ?`;
    connection.query(checkQuery, [accountId], (err, results) => {
        if (err) {
            console.error('Failed to check account before deletion:', err);
            return res.status(500).json({ success: false, message: 'Gagal memverifikasi akun' });
        }
        
        if (results.length === 0) {
            return res.status(404).json({ success: false, message: 'Akun tidak ditemukan' });
        }
        
        if (results[0].username === 'admin') {
            return res.status(403).json({ success: false, message: 'Akun administrator utama tidak dapat dihapus' });
        }
        
        const deleteQuery = `DELETE FROM \`web_accounts\` WHERE id = ?`;
        connection.query(deleteQuery, [accountId], (deleteErr, deleteResults) => {
            if (deleteErr) {
                console.error('Failed to delete web account:', deleteErr);
                return res.status(500).json({ success: false, message: 'Gagal menghapus akun' });
            }
            res.json({ success: true, message: 'Akun berhasil dihapus' });
        });
    });
});

// API endpoint untuk mendapatkan data safety (menggunakan ambang batas terpadu)
app.get('/api/safety-data', (req, res) => {
    const windowMs = 180000;
    const now = Date.now();

    const query = `
        SELECT
            u.node,
            u.status,
            s.mq2_ppm,
            s.mq4_ppm,
            s.mq7_ppm,
            s.mq135_ppm,
            s.mq136_ppm,
            s.sos,
            s.vib,
            s.timestamp as last_data_time
        FROM \`${USERS_TABLE}\` u
        LEFT JOIN \`${SENSOR_TABLE}\` s
        ON s.id = (
            SELECT id FROM \`${SENSOR_TABLE}\`
            WHERE node = u.node
            ORDER BY timestamp DESC
            LIMIT 1
        )
    `;

    connection.query(query, (err, rows) => {
        if (err) {
            console.error('Error fetching safety data:', err);
            return sendDbError(res, err);
        }

        let helmOnlineCount = 0;
        let analysisResult = 'AMAN';

        for (const r of rows || []) {
            const ts = r?.last_data_time ? new Date(r.last_data_time).getTime() : null;
            const online = ts != null && Number.isFinite(ts) && (now - ts) <= windowMs && r?.status !== 'OFFLINE';
            if (!online) continue;
            helmOnlineCount += 1;

            const status = evaluateSafetyStatus(r);
            if (status === 'BAHAYA') {
                analysisResult = 'BAHAYA';
            } else if (analysisResult !== 'BAHAYA' && status === 'WASPADA') {
                analysisResult = 'WASPADA';
            }
        }

        res.json({ helmOnlineCount, urgentHelms: '', analysisResult });
    });
});

// API endpoint untuk mendapatkan data users dengan sensor data terbaru
app.get('/api/users', (req, res) => {
    const query = `
        SELECT 
            u.*, 
            s.mq2_ppm,
            s.mq4_ppm,
            s.mq7_ppm,
            s.mq135_ppm,
            s.mq136_ppm,
            s.mq2_raw,
            s.mq4_raw,
            s.mq7_raw,
            s.mq135_raw,
            s.mq136_raw,
            s.sos,
            s.vib,
            s.rssi_node,
            s.rssi_gateway,
            s.first_receiver_node,
            s.temperature_c,
            COALESCE(sp.total_packets, 0) AS total_packets,
            s.timestamp as last_data_time
            FROM \`${USERS_TABLE}\` u
            LEFT JOIN (
                SELECT node, COUNT(*) AS total_packets
                FROM \`${SENSOR_TABLE}\`
                GROUP BY node
            ) sp ON sp.node = u.node
            LEFT JOIN \`${SENSOR_TABLE}\` s 
            ON s.id = (
                SELECT id FROM \`${SENSOR_TABLE}\` 
                WHERE node = u.node
                ORDER BY timestamp DESC 
                LIMIT 1
            );
    `;
    connection.query(query, (err, results) => {
        if (err) {
            if (isDbConnectivityError(err)) {
                logDbConnectivityError('GET /api/users', err);
            } else {
                console.error('Error fetching users:', err);
            }
            return sendDbError(res, err);
        }
        res.json(results);
    });
});

// API endpoint untuk menghapus semua user
app.delete('/api/users', requireRole('admin'), (req, res) => {
    const query = `DELETE FROM \`${USERS_TABLE}\``;
    connection.query(query, (err, result) => {
        if (err) {
            console.error('Error deleting all users:', err);
            return res.status(500).json({ error: 'Failed to delete users' });
        }
        res.json({ success: true, message: 'All users deleted successfully' });
    });
});

// API endpoint untuk menghapus user spesifik
app.delete('/api/users/:id', requireRole('admin', 'editor'), (req, res) => {
    const { id } = req.params;
    console.log(`Request to delete user with ID: ${id}`);
    
    const query = `DELETE FROM \`${USERS_TABLE}\` WHERE id = ?`;
    connection.query(query, [id], (err, result) => {
        if (err) {
            console.error('Error deleting user:', err);
            // Check for foreign key constraint error (MySQL error 1451)
            if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
                return res.status(409).json({ error: 'Cannot delete user because it is referenced by other data (e.g. sensor logs). Please clear sensor data first.' });
            }
            return res.status(500).json({ error: 'Failed to delete user: ' + err.message });
        }
        if (result.affectedRows === 0) {
            console.log(`User with ID ${id} not found`);
            return res.status(404).json({ error: 'User not found' });
        }
        console.log(`User with ID ${id} deleted successfully`);
        res.json({ success: true, message: 'User deleted successfully' });
    });
});

// API endpoint untuk memutus koneksi user (device)
app.post('/api/users/:id/disconnect', requireRole('admin', 'editor'), (req, res) => {
    const { id } = req.params;
    console.log(`Request to disconnect user with ID: ${id}`);
    
    // Set status to OFFLINE and node to NULL to detach from device
    const query = `UPDATE \`${USERS_TABLE}\` SET status = ?, node = NULL WHERE id = ?`;
    connection.query(query, ['OFFLINE', id], (err, result) => {
        if (err) {
            console.error('Error disconnecting user:', err);
            return res.status(500).json({ error: 'Failed to disconnect user: ' + err.message });
        }
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        console.log(`User with ID ${id} disconnected successfully`);
        res.json({ success: true, message: 'User disconnected successfully' });
    });
});

// API endpoint untuk mendapatkan data nodes
app.get('/api/nodes', (req, res) => {
    const query = 'SELECT * FROM nodes';
    connection.query(query, (err, results) => {
        if (err) {
            console.error('Error fetching nodes:', err);
            res.status(500).send('Error fetching data');
            return;
        }
        res.json(results);
    });
});

// API endpoint untuk mendapatkan data gateways (fallback aman jika tabel legacy belum ada)
app.get('/api/gateways', (req, res) => {
    const query = 'SELECT * FROM gateways';
    connection.query(query, (err, results) => {
        if (err) {
            if (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146) {
                return res.json([]);
            }
            console.error('Error fetching gateways:', err);
            return sendDbError(res, err);
        }
        res.json(results);
    });
});

// API endpoint untuk mendapatkan data map (nodes dan image)
app.get('/api/map-data', (req, res) => {
    // Ambil map image terbaru dari tabel map_images
    const mapQuery = 'SELECT * FROM map_images ORDER BY timestamp DESC LIMIT 1';
    connection.query(mapQuery, (err, mapResults) => {
        if (err) {
            console.error('Error fetching map image:', err);
            return sendDbError(res, err);
        }

        const mapImage = mapResults.length > 0 ? mapResults[0].image_path : null;
        const mapBounds = mapResults.length > 0
            ? safeJsonParse(mapResults[0].bounds, [[-2.7, 114.8], [-2.3, 115.2]])
            : null;
        const mapId = mapResults.length > 0 ? mapResults[0].id : null;

        // Ambil nodes yang sesuai dengan mapId saat ini atau yang global (map_id IS NULL)
        let nodesQuery = 'SELECT * FROM nodes';
        let queryParams = [];

        if (mapId) {
            nodesQuery += ' WHERE map_id = ? OR map_id IS NULL';
            queryParams.push(mapId);
        }

        connection.query(nodesQuery, queryParams, (nodesErr, nodesResults) => {
            if (nodesErr) {
                console.error('Error fetching nodes:', nodesErr);
                return res.status(500).json({ error: 'Failed to fetch nodes' });
            }

            // Transform nodes data ke format yang diharapkan frontend
            const mapData = nodesResults.map(node => ({
                id: node.device || node.id,
                device: node.device || node.id,
                device_id: node.device || node.id,
                latitude: node.latitude,
                longitude: node.longitude,
                name: node.name
            }));

            res.json({
                mapData: mapData,
                mapImage: mapImage,
                mapBounds: mapBounds,
                mapId: mapId
            });
        });
    });
});

// API endpoint untuk upload map image (validasi file gambar + RBAC admin/editor)
app.post('/api/upload-map', requireRole('admin', 'editor'), (req, res) => {
    upload.single('mapImage')(req, res, (uploadErr) => {
        if (uploadErr) {
            const msg = uploadErr.code === 'LIMIT_FILE_SIZE'
                ? 'Ukuran file peta terlalu besar (maksimal 10 MB).'
                : (uploadErr.message || 'File peta tidak valid.');
            return res.status(400).json({ error: msg });
        }

        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }
        const imagePath = `/uploads/maps/${req.file.filename}`;

        let bounds;
        if (req.body.bounds) {
            const parsed = safeJsonParse(req.body.bounds, null);
            if (Array.isArray(parsed) && parsed.length === 2) {
                bounds = typeof req.body.bounds === 'string' ? req.body.bounds : JSON.stringify(parsed);
            } else {
                bounds = JSON.stringify([[-2.7, 114.8], [-2.3, 115.2]]);
            }
        } else {
            bounds = JSON.stringify([[-2.7, 114.8], [-2.3, 115.2]]);
        }

        const insertQuery = 'INSERT INTO map_images (image_path, bounds) VALUES (?, ?)';
        connection.query(insertQuery, [imagePath, bounds], (err, result) => {
            if (err) {
                console.error('Error saving map image to database:', err);
                return sendDbError(res, err);
            }
            const mapId = result.insertId;
            res.json({ mapId, imagePath, bounds: safeJsonParse(bounds, [[-2.7, 114.8], [-2.3, 115.2]]) });
        });
    });
});

// API endpoint untuk menyimpan data safety (termasuk map data)
app.post('/api/safety-data', requireRole('admin', 'editor'), (req, res) => {
    const { mapData, mapId } = req.body;
    console.log('Received mapData:', mapData);
    console.log('Received mapId:', mapId);

    // Use the provided mapId (from upload) or null if no image
    saveNodes(mapData, mapId, res);
});

function ensureNodesSchema() {
    connection.query(
        `CREATE TABLE IF NOT EXISTS \`nodes\` (
            \`device\` VARCHAR(50) NOT NULL PRIMARY KEY,
            \`latitude\` DOUBLE NOT NULL DEFAULT 0,
            \`longitude\` DOUBLE NOT NULL DEFAULT 0,
            \`name\` VARCHAR(255) NOT NULL,
            \`map_id\` INT NULL
        )`,
        () => {
            // Pastikan kolom device selalu memiliki UNIQUE/PRIMARY index agar /api/add-node
            // menolak duplikat dan REPLACE INTO pada /api/safety-data tidak menggandakan stasiun.
            connection.query(
                `SHOW INDEX FROM \`nodes\` WHERE Column_name = 'device' AND Non_unique = 0`,
                (idxErr, idxRows) => {
                    if (idxErr || (idxRows && idxRows.length > 0)) return;
                    connection.query(
                        `UPDATE \`nodes\` SET device = CONCAT('N', id) WHERE device IS NULL OR TRIM(device) = ''`,
                        () => {
                            connection.query(
                                `DELETE n1 FROM \`nodes\` n1 INNER JOIN \`nodes\` n2 ON n1.device = n2.device AND n1.id < n2.id`,
                                () => {
                                    connection.query(
                                        `ALTER TABLE \`nodes\` MODIFY COLUMN \`device\` VARCHAR(50) NOT NULL, ADD UNIQUE KEY \`uq_nodes_device\` (\`device\`)`,
                                        (altErr) => {
                                            if (altErr && altErr.code !== 'ER_DUP_KEYNAME' && altErr.code !== 'ER_MULTIPLE_PRI_KEY') {
                                                console.error('[DB] Gagal menambahkan UNIQUE KEY pada nodes.device:', altErr.message || altErr);
                                            } else {
                                                console.log('[DB] UNIQUE KEY uq_nodes_device berhasil dipastikan pada tabel nodes.');
                                            }
                                        }
                                    );
                                }
                            );
                        }
                    );
                }
            );
        }
    );
}
ensureNodesSchema();

// API endpoint untuk menambah node baru
app.post('/api/add-node', requireRole('admin', 'editor'), (req, res) => {
    console.log('Received POST /api/add-node with body:', req.body);
    const { device, id, latitude, longitude, name, mapId } = req.body;
    const lat = Number(latitude);
    const lng = Number(longitude);
    const nodeName = name == null ? '' : String(name).trim();
    const rawMapId = mapId == null || mapId === '' ? null : Number.parseInt(mapId, 10);
    const safeMapId = rawMapId != null && Number.isFinite(rawMapId) ? rawMapId : null;
    const inputDevice = (device != null && String(device).trim()) ? String(device).trim() : (id != null ? String(id).trim() : '');

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !nodeName) {
        return res.status(400).json({ error: 'Latitude, longitude, dan nama wajib diisi' });
    }

    const finalDevice = inputDevice ? inputDevice : `N${String(Date.now()).slice(-6)}`;

    const insertQuery = 'INSERT INTO nodes (device, latitude, longitude, name, map_id) VALUES (?, ?, ?, ?, ?)';
    const params = [finalDevice, lat, lng, nodeName, safeMapId];

    connection.query(insertQuery, params, (err, result) => {
        if (err) {
            console.error('Error adding node:', err);
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: `Alamat Device "${finalDevice}" sudah digunakan. Gunakan alamat unik lain.` });
            }
            return sendDbError(res, err);
        }
        res.json({ success: true, device: finalDevice, nodeId: finalDevice, message: 'Node added successfully' });
    });
});

// API endpoint untuk mengedit node
app.put('/api/edit-node/:id', requireRole('admin', 'editor'), (req, res) => {
    const { id } = req.params;
    const { newDevice, newId, device, latitude, longitude, name } = req.body;
    const lat = Number(latitude);
    const lng = Number(longitude);
    const nodeName = name == null ? '' : String(name).trim();
    console.log('Received PUT /api/edit-node params:', req.params, 'body:', req.body);
    const oldDevice = decodeURIComponent(String(id || '').trim());
    const targetDevice = String(newDevice || newId || device || oldDevice).trim();
    console.log('Parsed oldDevice:', oldDevice, 'targetDevice:', targetDevice, 'lat:', lat, 'lng:', lng, 'name:', nodeName);

    if (!oldDevice || !targetDevice || !Number.isFinite(lat) || !Number.isFinite(lng) || !nodeName) {
        return res.status(400).json({ error: 'Data tidak valid', debug: { oldDevice, targetDevice, lat, lng, nodeName } });
    }

    const updateQuery = 'UPDATE nodes SET device = ?, latitude = ?, longitude = ?, name = ? WHERE device = ?';
    connection.query(updateQuery, [targetDevice, lat, lng, nodeName, oldDevice], (err, result) => {
        if (err) {
            console.error('Error editing node:', err);
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: `Alamat Device "${targetDevice}" sudah digunakan oleh stasiun lain.` });
            }
            return sendDbError(res, err);
        }
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Stasiun tidak ditemukan' });
        }
        res.json({ success: true, device: targetDevice, nodeId: targetDevice, message: 'Node edited successfully' });
    });
});

// API endpoint untuk menghapus node
app.delete('/api/delete-node/:id', requireRole('admin', 'editor'), (req, res) => {
    const { id } = req.params;
    const nodeDevice = decodeURIComponent(String(id || '').trim());
    if (!nodeDevice) return res.status(400).json({ error: 'Invalid device id' });
    
    const deleteQuery = 'DELETE FROM nodes WHERE device = ?';
    connection.query(deleteQuery, [nodeDevice], (err, result) => {
        if (err) {
            console.error('Error deleting node:', err);
            return sendDbError(res, err);
        }
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Node not found' });
        }
        res.json({ success: true, message: 'Node deleted successfully' });
    });
});

function saveNodes(nodes, mapId, res) {
    const list = Array.isArray(nodes) ? nodes : [];
    const rawMapId = mapId == null || mapId === '' ? null : Number.parseInt(mapId, 10);
    const safeMapId = rawMapId != null && Number.isFinite(rawMapId) ? rawMapId : null;

    if (list.length === 0) {
        // Jika list kosong, hapus semua node untuk map ini agar tidak ada ID hantu
        const deleteQuery = safeMapId 
            ? 'DELETE FROM nodes WHERE map_id = ?' 
            : 'DELETE FROM nodes WHERE map_id IS NULL';
        const params = safeMapId ? [safeMapId] : [];
        
        connection.query(deleteQuery, params, (err) => {
            if (err) return sendDbError(res, err);
            return res.json({ success: true, message: 'Semua stasiun dihapus', inserted: 0, updated: 0 });
        });
        return;
    }

    // Ambil semua ID/device yang ada di list kiriman untuk proses pembersihan (cleanup)
    const incomingDevices = list
        .map(n => String(n.device || n.id).trim())
        .filter(d => d !== '');

    const ensureNode = (node) => {
        return new Promise((resolve, reject) => {
            const lat = Number(node?.latitude);
            const lng = Number(node?.longitude);
            const name = node?.name == null ? '' : String(node.name).trim();
            const stationDevice = node?.device == null || node?.device === '' ? (node?.id == null || node?.id === '' ? null : String(node.id).trim()) : String(node.device).trim();

            if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name || !stationDevice) {
                return reject(new Error(`Data stasiun tidak valid: Device=${stationDevice}, Nama=${name}`));
            }

            // Gunakan REPLACE INTO (MySQL) untuk update jika device ada, atau insert jika baru
            const query = 'REPLACE INTO nodes (device, latitude, longitude, name, map_id) VALUES (?, ?, ?, ?, ?)';
            connection.query(query, [stationDevice, lat, lng, name, safeMapId], (err, result) => {
                if (err) return reject(err);
                // affectedRows 1 = insert, 2 = update (delete + insert)
                const action = result.affectedRows === 1 ? 'inserted' : 'updated';
                return resolve({ action, device: stationDevice, id: stationDevice });
            });
        });
    };

    // 1. Hapus stasiun lama yang sudah tidak ada di list kiriman terbaru (agar ID lama benar-benar hilang)
    let cleanupQuery = 'DELETE FROM nodes WHERE device NOT IN (?)';
    let cleanupParams = [incomingDevices];
    
    if (safeMapId) {
        cleanupQuery += ' AND map_id = ?';
        cleanupParams.push(safeMapId);
    } else {
        cleanupQuery += ' AND map_id IS NULL';
    }

    connection.query(cleanupQuery, cleanupParams, (cleanupErr) => {
        if (cleanupErr) {
            console.error('Error cleaning up old nodes:', cleanupErr);
            return sendDbError(res, cleanupErr);
        }

        // 2. Simpan atau Update semua stasiun dari list
        Promise.all(list.map(ensureNode))
            .then((results) => {
                const summary = results.reduce(
                    (acc, r) => {
                        if (r?.action === 'inserted') acc.inserted += 1;
                        if (r?.action === 'updated') acc.updated += 1;
                        return acc;
                    },
                    { inserted: 0, updated: 0 }
                );
                res.json({ success: true, message: 'Data stasiun disinkronkan', ...summary });
            })
            .catch((err) => {
                console.error('Error synchronizing nodes:', err);
                res.status(400).json({ error: err.message });
            });
    });
}

// API tambah user
app.post('/api/users', requireRole('admin', 'editor'), (req, res) => {
    const name = req.body?.name ?? req.body?.username;
    const location = req.body?.location;
    const node_id = req.body?.node ?? req.body?.node_id;
    const safeNodeId = node_id == null ? null : Number.parseInt(node_id, 10);
    const safeName = name && String(name).trim() ? String(name).trim() : (Number.isFinite(safeNodeId) ? `Helmet ${safeNodeId}` : 'Unknown');
    const nameCol = usersNameField === 'username' ? 'username' : 'name';

    const tryInsert = (col, done) => {
        const query = `INSERT INTO \`${USERS_TABLE}\` (${col}, location, node, status) VALUES (?, ?, ?, 'OFFLINE')`;
        connection.query(query, [safeName, location || 'Unknown', safeNodeId], done);
    };

    const fallback = nameCol === 'username' ? 'name' : 'username';
    tryInsert(nameCol, (err) => {
        if (!err) return res.json({ success: true });
        if (err && err.code === 'ER_BAD_FIELD_ERROR') {
            return tryInsert(fallback, (err2) => {
                if (err2) return sendDbError(res, err2);
                return res.json({ success: true });
            });
        }
        return sendDbError(res, err);
    });
});

app.post('/api/simulation/start', requireRole('admin'), async (req, res) => {

    const helmCount = Number.parseInt(req.body?.helmCount, 10);
    if (!Number.isFinite(helmCount) || helmCount < 1 || helmCount > 200) {
        return res.status(400).json({ error: 'helmCount harus angka 1-200' });
    }

    const simBaseDir = process.env.SIMULATION_DIR || path.join(__dirname, '..', 'simulation');
    const scriptCandidates = [
        path.join(simBaseDir, 'miner_helmtes.py'),
        path.join(simBaseDir, 'miner_helmets.py')
    ];
    const scriptPath = scriptCandidates.find(p => fs.existsSync(p));
    if (!scriptPath) {
        return res.status(404).json({ error: 'File simulation tidak ditemukan: miner_helmtes.py / miner_helmets.py' });
    }

    try {
        await stopSimulationProcess();
    } catch (err) {
        return res.status(500).json({
            error: err?.message || 'Gagal menghentikan simulation yang sedang berjalan',
            details: err?.details || null
        });
    }

    const mode = req.body?.mode === 'controlled' ? 'controlled' : 'random';
    const allowedScenarios = ['normal', 'incident_single', 'waspada', 'bahaya', 'ramp_up'];
    const scenario = allowedScenarios.includes(req.body?.scenario) ? req.body.scenario : 'normal';
    const targetNode = Number.isFinite(Number(req.body?.targetNode)) ? Math.max(1, Number(req.body.targetNode)) : 1;

    const pythonBin = process.env.PYTHON_BIN || 'python';
    try {
        const spawnArgs = [
            scriptPath,
            String(helmCount),
            '--mode', mode,
            '--scenario', scenario,
            '--target-node', String(targetNode)
        ];

        if (req.body?.startNode) {
            spawnArgs.push('--start-node', String(req.body.startNode));
        }
        if (req.body?.excludeNodes) {
            spawnArgs.push('--exclude-nodes', String(req.body.excludeNodes));
        }

        simulationProcess = spawn(pythonBin, spawnArgs, {
            cwd: path.dirname(scriptPath),
            windowsHide: true,
            env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
        });

        simulationState = {
            helmCount,
            mode,
            scenario,
            targetNode,
            startNode: Number(req.body?.startNode) || 1,
            excludeNodes: String(req.body?.excludeNodes || ''),
            startedAt: Date.now(),
            pid: simulationProcess.pid,
            scriptPath
        };

        simulationProcess.stdout?.on('data', (d) => {
            const s = String(d || '').trimEnd();
            if (s) console.log('[SIM]', s);
        });
        simulationProcess.stderr?.on('data', (d) => {
            const s = String(d || '').trimEnd();
            if (s) console.warn('[SIM]', s);
        });
        simulationProcess.on('exit', () => {
            simulationProcess = null;
            simulationState = {
                helmCount: null,
                mode: null,
                scenario: null,
                targetNode: null,
                startNode: 1,
                excludeNodes: '',
                startedAt: null,
                pid: null,
                scriptPath: null
            };
        });

        return res.json({
            success: true,
            pid: simulationProcess.pid,
            helmCount,
            mode,
            scenario,
            targetNode,
            startNode: simulationState.startNode,
            excludeNodes: simulationState.excludeNodes,
            startedAt: simulationState.startedAt
        });
    } catch (err) {
        await stopSimulationProcess();
        return res.status(500).json({ error: err?.message || 'Gagal menjalankan simulation' });
    }
});

app.post('/api/simulation/stop', requireRole('admin'), async (req, res) => {

    const pid = simulationProcess?.pid || simulationState?.pid || null;
    const wasRunning = Boolean(simulationProcess) || (pid != null && isPidAlive(pid));
    try {
        await stopSimulationProcess();
        return res.json({ success: true, wasRunning, pid });
    } catch (err) {
        return res.status(500).json({
            success: false,
            wasRunning,
            pid,
            error: err?.message || 'Gagal mematikan simulation',
            details: err?.details || null
        });
    }
});

app.get('/api/simulation/status', (req, res) => {
    const pid = simulationProcess?.pid || simulationState?.pid || null;
    const running = Boolean(simulationProcess) || (pid != null && isPidAlive(pid));
    return res.json({
        running,
        pid,
        helmCount: simulationState.helmCount,
        mode: simulationState.mode || 'random',
        scenario: simulationState.scenario || null,
        targetNode: simulationState.targetNode || null,
        startNode: simulationState.startNode || 1,
        excludeNodes: simulationState.excludeNodes || '',
        startedAt: simulationState.startedAt
    });
});

app.post('/api/simulation/command', requireRole('admin'), async (req, res) => {

    const payload = req.body?.command || req.body || {};
    if (mqttClient && mqttClient.connected) {
        mqttClient.publish('minersafe/simulation/command', JSON.stringify(payload));
        return res.json({ success: true, delivered: 'mqtt', command: payload });
    } else {
        return res.status(503).json({ error: 'MQTT broker belum terhubung' });
    }
});

app.get('/api/simulation/telemetry', (req, res) => {
    return res.json({
        success: true,
        messages: simulationTelemetryBuffer.slice(0, 30)
    });
});

// ==========================================
// HELM REPLIKA USB BRIDGE PROCESS MANAGER
// ==========================================
let replicaBridgeProcess = null;
let replicaBridgeState = {
    running: false,
    port: null,
    baud: 9600,
    node: 2,
    pid: null,
    startedAt: null,
    lastLog: null
};

async function stopReplicaBridgeProcess() {
    const pid = replicaBridgeProcess?.pid || replicaBridgeState?.pid;
    if (replicaBridgeProcess && !replicaBridgeProcess.killed) {
        try { replicaBridgeProcess.kill('SIGINT'); } catch (e) {}
    }
    if (pid && isPidAlive(pid)) {
        try { await taskkillTree(pid); } catch (e) {}
    }
    replicaBridgeProcess = null;
    replicaBridgeState = {
        running: false,
        port: null,
        baud: 9600,
        node: 2,
        pid: null,
        startedAt: null,
        lastLog: null
    };
    return { stopped: true, pid };
}

let cachedPorts = null;
let lastPortsScanAt = 0;

app.get('/api/replica-bridge/ports', (req, res) => {
    const now = Date.now();
    // Cache 3 detik agar tidak spawn python berulang-ulang
    if (cachedPorts && (now - lastPortsScanAt < 3000)) {
        return res.json({ success: true, ports: cachedPorts, cached: true });
    }

    const pythonBin = process.env.PYTHON_BIN || 'python';
    const pyScript = "import serial.tools.list_ports; [print(f'{p.device}|{p.description}') for p in serial.tools.list_ports.comports()]";
    let isDone = false;
    let out = '';

    const cp = spawn(pythonBin, ['-c', pyScript], { windowsHide: true });

    const timeoutTimer = setTimeout(() => {
        if (!isDone) {
            isDone = true;
            try { cp.kill(); } catch (e) {}
            return res.json({
                success: true,
                ports: cachedPorts || [{ port: 'COM7', description: 'Arduino CH340 (Default)', isArduino: true }]
            });
        }
    }, 3000);

    cp.stdout?.on('data', d => { out += d.toString(); });
    cp.on('close', () => {
        if (isDone) return;
        isDone = true;
        clearTimeout(timeoutTimer);
        const lines = out.split('\n').map(l => l.trim()).filter(Boolean);
        const ports = lines.map(line => {
            const [port, ...desc] = line.split('|');
            const description = desc.join('|') || '';
            const descLower = description.toLowerCase();
            const isArduino = descLower.includes('ch340') || descLower.includes('arduino') || descLower.includes('usb-serial') || descLower.includes('ftdi');
            return { port, description, isArduino };
        });
        ports.sort((a, b) => (b.isArduino ? 1 : 0) - (a.isArduino ? 1 : 0));
        cachedPorts = ports;
        lastPortsScanAt = Date.now();
        res.json({ success: true, ports });
    });
    cp.on('error', () => {
        if (isDone) return;
        isDone = true;
        clearTimeout(timeoutTimer);
        res.json({ success: true, ports: cachedPorts || [] });
    });
});

app.get('/api/replica-bridge/status', (req, res) => {
    const pid = replicaBridgeProcess?.pid || replicaBridgeState?.pid || null;
    const running = Boolean(replicaBridgeProcess) || (pid != null && isPidAlive(pid));
    res.json({
        running,
        pid,
        port: replicaBridgeState.port,
        baud: replicaBridgeState.baud,
        node: replicaBridgeState.node,
        startedAt: replicaBridgeState.startedAt,
        lastLog: replicaBridgeState.lastLog
    });
});

app.post('/api/replica-bridge/start', requireRole('admin'), async (req, res) => {
    const port = String(req.body?.port || '').trim() || 'COM7';
    if (!/^(COM\d{1,3}|\/dev\/tty[\w.-]+)$/i.test(port)) {
        return res.status(400).json({ error: 'Format port serial tidak valid (contoh: COM3 atau COM7).' });
    }
    const baud = Number(req.body?.baud) || 9600;
    const node = Number(req.body?.node) || 2;

    const simBaseDir = process.env.SIMULATION_DIR || path.join(__dirname, '..', 'simulation');
    const scriptPath = path.join(simBaseDir, 'helm_replika_bridge.py');
    if (!fs.existsSync(scriptPath)) {
        return res.status(404).json({ error: 'File bridge tidak ditemukan: helm_replika_bridge.py' });
    }

    try {
        await stopReplicaBridgeProcess();
    } catch (e) {}

    // Bebaskan port dari serial-monitor.exe (Arduino IDE) jika masih memegang port COM
    if (process.platform === 'win32') {
        try {
            await execAsync('taskkill /F /IM serial-monitor.exe', 2000);
            await sleep(300);
        } catch (e) {}
    }

    const pythonBin = process.env.PYTHON_BIN || 'python';
    try {
        const spawnArgs = [
            '-u',
            scriptPath,
            '--port', port,
            '--baud', String(baud),
            '--node', String(node)
        ];

        replicaBridgeProcess = spawn(pythonBin, spawnArgs, {
            cwd: path.dirname(scriptPath),
            windowsHide: true,
            env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' }
        });

        replicaBridgeState = {
            running: true,
            port,
            baud,
            node,
            pid: replicaBridgeProcess.pid,
            startedAt: Date.now(),
            lastLog: `Bridge aktif pada ${port}`
        };

        let recentLogs = [];
        replicaBridgeProcess.stdout?.on('data', (d) => {
            const s = String(d || '').trim();
            if (s) {
                console.log('[REPLICA BRIDGE]', s);
                replicaBridgeState.lastLog = s;
                recentLogs.push(s);
            }
        });
        replicaBridgeProcess.stderr?.on('data', (d) => {
            const s = String(d || '').trim();
            if (s) {
                console.warn('[REPLICA BRIDGE ERR]', s);
                replicaBridgeState.lastLog = s;
                recentLogs.push(s);
            }
        });
        replicaBridgeProcess.on('exit', (code) => {
            const lastErrMsg = recentLogs.find(l => l.includes('[ERROR]')) || recentLogs[recentLogs.length - 1] || null;
            replicaBridgeProcess = null;
            replicaBridgeState = {
                running: false,
                port: null,
                baud: 9600,
                node: 2,
                pid: null,
                startedAt: null,
                lastLog: lastErrMsg || (code !== 0 ? `Sub-proses terhenti (Kode: ${code})` : null)
            };
        });

        return res.json({
            success: true,
            running: true,
            port,
            pid: replicaBridgeProcess.pid,
            startedAt: replicaBridgeState.startedAt
        });
    } catch (err) {
        await stopReplicaBridgeProcess();
        return res.status(500).json({ error: err?.message || 'Gagal menjalankan bridge replika' });
    }
});

app.post('/api/replica-bridge/stop', requireRole('admin'), async (req, res) => {

    try {
        await stopReplicaBridgeProcess();
        return res.json({ success: true, running: false });
    } catch (err) {
        return res.status(500).json({ error: err?.message || 'Gagal mematikan bridge replika' });
    }
});

// Endpoint Informasi Jaringan & Akses Publik MinerSafe Enterprise
let cachedPublicIp = null;
let lastPublicIpCheck = 0;

async function resolvePublicIp() {
    const now = Date.now();
    if (cachedPublicIp && (now - lastPublicIpCheck < 60000)) {
        return cachedPublicIp;
    }
    return new Promise((resolve) => {
        const https = require('https');
        const req = https.get('https://api.ipify.org?format=json', { timeout: 3000 }, (resp) => {
            let data = '';
            resp.on('data', chunk => data += chunk);
            resp.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    cachedPublicIp = parsed.ip;
                    lastPublicIpCheck = Date.now();
                    resolve(cachedPublicIp);
                } catch (e) {
                    resolve(cachedPublicIp || '114.79.19.60');
                }
            });
        });
        req.on('error', () => resolve(cachedPublicIp || '114.79.19.60'));
        req.on('timeout', () => { req.destroy(); resolve(cachedPublicIp || '114.79.19.60'); });
    });
}

app.get('/api/system/network-info', async (req, res) => {
    const interfaces = os.networkInterfaces();
    const networkList = [];
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                networkList.push({
                    name: name,
                    ip: iface.address,
                    netmask: iface.netmask,
                    mac: iface.mac
                });
            }
        }
    }

    const publicIp = await resolvePublicIp();
    const primaryIp = getLocalIP();

    return res.json({
        success: true,
        serverHost: req.hostname,
        primaryLanIp: primaryIp,
        publicIp: publicIp || '114.79.19.60',
        interfaces: networkList,
        ports: {
            frontendWeb: 3000,
            backendApi: PORT,
            mqttBroker: 1883,
            mqttWs: 9001,
            udpDiscovery: 41234
        },
        mqttStatus: mqttClient && mqttClient.connected ? 'connected' : 'disconnected',
        enterpriseConfig: {
            networkName: "MinerSafe Enterprise Mining Network",
            mqttDomain: "minersafe.internal",
            ipStaticPublic: publicIp || '114.79.19.60',
            ipStaticLan: primaryIp,
            gatewayDefault: "192.168.8.1",
            subnetMask: "255.255.255.0",
            dnsPrimary: "1.1.1.1",
            dnsSecondary: "8.8.8.8"
        }
    });
});

// Menjalankan server Express pada port
const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0'; // Listen on all network interfaces

app.listen(PORT, HOST, () => {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const k in interfaces) {
        for (const k2 in interfaces[k]) {
            const address = interfaces[k][k2];
            if (address.family === 'IPv4' && !address.internal) {
                addresses.push(address.address);
            }
        }
    }
    
    console.log('==========================================');
    console.log(`Backend MinerSafe SIAP!`);
    console.log(`- Akses Lokal: http://localhost:${PORT}`);
    addresses.forEach(ip => {
        console.log(`- Akses Jaringan: http://${ip}:${PORT}`);
    });
    console.log('==========================================');
});

// --- API REKAPITULASI TELEMETRI LORA ---

// 1. Ambil semua kategori rekap
app.get('/api/recap/categories', (req, res) => {
    connection.query('SELECT * FROM recap_categories ORDER BY name ASC', (err, results) => {
        if (err) return sendDbError(res, err);
        res.json(results);
    });
});

// 2. Tambah kategori rekap baru
app.post('/api/recap/categories', requireRole('admin', 'editor'), (req, res) => {
    const { name } = req.body;
    if (!name || String(name).trim() === '') {
        return res.status(400).json({ error: 'Nama kategori tidak boleh kosong' });
    }
    const cleanName = String(name).trim();
    connection.query('INSERT INTO recap_categories (name) VALUES (?)', [cleanName], (err, result) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: 'Kategori ini sudah terdaftar' });
            }
            return sendDbError(res, err);
        }
        res.json({ success: true, id: result.insertId, name: cleanName });
    });
});

// 3. Hapus kategori rekap (dan semua rekor di bawahnya)
app.delete('/api/recap/categories/:id', requireRole('admin', 'editor'), (req, res) => {
    const categoryId = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(categoryId)) {
        return res.status(400).json({ error: 'ID kategori tidak valid' });
    }
    connection.query('DELETE FROM recap_categories WHERE id = ?', [categoryId], (err, result) => {
        if (err) return sendDbError(res, err);
        res.json({ success: true, affectedRows: result.affectedRows });
    });
});

// 4. Ambil rekor rekap berdasarkan category_id
app.get('/api/recap/records', (req, res) => {
    const categoryId = Number.parseInt(req.query.category_id, 10);
    if (!Number.isFinite(categoryId)) {
        return res.status(400).json({ error: 'Kategori ID wajib disertakan' });
    }
    connection.query('SELECT * FROM recap_records WHERE category_id = ? ORDER BY timestamp DESC', [categoryId], (err, results) => {
        if (err) return sendDbError(res, err);
        res.json(results);
    });
});

// 5. Simpan rekor rekap baru
app.post('/api/recap/records', requireRole('admin', 'editor'), (req, res) => {
    const {
        category_id,
        node,
        title,
        distance,
        description,
        mq2_ppm,
        mq4_ppm,
        mq7_ppm,
        mq135_ppm,
        mq136_ppm,
        sos,
        vib,
        rssi_node,
        rssi_gateway,
        first_receiver_node,
        packet_count
    } = req.body;

    const catId = Number.parseInt(category_id, 10);
    const nodeNum = Number.parseInt(node, 10);

    if (!Number.isFinite(catId) || catId <= 0 || !Number.isFinite(nodeNum) || !title || !distance) {
        return res.status(400).json({ error: 'Silakan pilih kategori / grup yang valid terlebih dahulu.' });
    }

    const query = `
        INSERT INTO recap_records 
        (category_id, node, title, distance, description, mq2_ppm, mq4_ppm, mq7_ppm, mq135_ppm, mq136_ppm, sos, vib, rssi_node, rssi_gateway, first_receiver_node, packet_count, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
        catId,
        nodeNum,
        String(title).trim(),
        String(distance).trim(),
        description ? String(description).trim() : null,
        mq2_ppm === undefined ? null : mq2_ppm,
        mq4_ppm === undefined ? null : mq4_ppm,
        mq7_ppm === undefined ? null : mq7_ppm,
        mq135_ppm === undefined ? null : mq135_ppm,
        mq136_ppm === undefined ? null : mq136_ppm,
        sos ? 1 : 0,
        vib ? 1 : 0,
        rssi_node === undefined ? null : rssi_node,
        rssi_gateway === undefined ? null : rssi_gateway,
        first_receiver_node || null,
        packet_count === undefined ? 0 : Number(packet_count),
        new Date()
    ];

    connection.query(query, values, (err, result) => {
        if (err) {
            if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452) {
                return res.status(400).json({ error: 'Kategori yang dipilih tidak valid atau sudah dihapus.' });
            }
            return sendDbError(res, err);
        }
        res.json({ success: true, id: result.insertId });
    });
});

// 6. Hapus satu rekor rekap
app.delete('/api/recap/records/:id', requireRole('admin', 'editor'), (req, res) => {
    const recordId = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(recordId)) {
        return res.status(400).json({ error: 'ID rekor tidak valid' });
    }
    connection.query('DELETE FROM recap_records WHERE id = ?', [recordId], (err, result) => {
        if (err) return sendDbError(res, err);
        res.json({ success: true, affectedRows: result.affectedRows });
    });
});

// 7. Reset paket data helm ke 0
app.post('/api/reset-packets/:node', requireRole('admin'), (req, res) => {
    const node = Number.parseInt(req.params.node, 10);
    if (!Number.isFinite(node)) {
        return res.status(400).json({ error: 'ID node tidak valid' });
    }
    
    // Hapus baris data sensor di sensor_data_v2 untuk node ini agar counter total_packets kembali ke 0
    connection.query(`DELETE FROM \`${SENSOR_TABLE}\` WHERE node = ?`, [node], (err, result) => {
        if (err) return sendDbError(res, err);
        res.json({ success: true, affectedRows: result.affectedRows, message: `Paket data untuk node #${node} berhasil di-reset.` });
    });
});

app.post('/api/reset-data', requireRole('admin'), (req, res) => {
    const queryAsync = (sql, params = []) => new Promise((resolve, reject) => {
        connection.query(sql, params, (err, results) => {
            if (err) return reject(err);
            resolve(results);
        });
    });

    const clearTable = async (tableName) => {
        try {
            await queryAsync(`TRUNCATE TABLE \`${tableName}\``);
            return { table: tableName, method: 'TRUNCATE' };
        } catch {
            await queryAsync(`DELETE FROM \`${tableName}\``);
            return { table: tableName, method: 'DELETE' };
        }
    };

    (async () => {
        try {
            suppressAutoUserEnsureUntil = 0;
            await queryAsync('SET FOREIGN_KEY_CHECKS=0');
            // Hanya bersihkan tabel telemetri & helm aktif; web_accounts, peta, node & rekap WAJIB tetap aman!
            const keptTables = new Set(['web_accounts', 'map_images', 'nodes', 'recap_categories', 'recap_records']);
            const tableRows = await queryAsync('SHOW TABLES');
            const allTables = (tableRows || []).map(r => Object.values(r || {})[0]).filter(Boolean);

            const allowedToClear = new Set([SENSOR_TABLE, USERS_TABLE]);
            const orderedTables = [SENSOR_TABLE, USERS_TABLE].filter(t => allTables.includes(t) && allowedToClear.has(t));

            const results = [];
            for (const tableName of orderedTables) {
                results.push(await clearTable(tableName));
            }

            await queryAsync('SET FOREIGN_KEY_CHECKS=1');

            res.json({
                success: true,
                clearedTables: results.map(r => r.table),
                keptTables: Array.from(keptTables)
            });
        } catch (err) {
            try { await queryAsync('SET FOREIGN_KEY_CHECKS=1'); } catch {}
            console.error('[DB] Error POST /api/reset-data:', err.message || err);
            return sendDbError(res, err);
        }
    })();
});


