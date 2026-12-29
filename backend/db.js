const mysql = require('mysql2');

const config = {
    host: process.env.DB_HOST || '127.0.0.1',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'minersafe',
    port: Number(process.env.DB_PORT || 3306)
};

const pool = mysql.createPool({
    ...config,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
    queueLimit: 0,
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT || 10000),
    enableKeepAlive: true,
    keepAliveInitialDelay: 0
});

pool.getConnection((err, conn) => {
    if (err) {
        console.error('[DB] connection error:', err.message || err);
        return;
    }
    console.log('[DB] connected:', config.host + ':' + config.port + '/' + config.database);
    conn.release();
});

module.exports = pool;
