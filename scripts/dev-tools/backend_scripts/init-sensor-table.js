const mysql = require('mysql2');

const connection = mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'minersafe',
    port: Number(process.env.DB_PORT || 3306)
});

connection.connect((err) => {
    if (err) {
        console.error('Error connecting to MySQL: ' + err.stack);
        return;
    }
    console.log('Connected to MySQL');

    const reset = String(process.env.RESET_DB || '').toLowerCase() === 'true';
    const drop = (cb) => (reset ? connection.query('DROP TABLE IF EXISTS sensor_data', cb) : cb());

    drop((dropErr) => {
        if (dropErr) console.error('Error dropping sensor_data table:', dropErr);
        const createTableQuery = `
            CREATE TABLE IF NOT EXISTS sensor_data (
                id INT AUTO_INCREMENT PRIMARY KEY,
                node_id INT NOT NULL,
                mq2_ppm FLOAT DEFAULT 0,
                mq4_ppm FLOAT DEFAULT 0,
                mq7_ppm FLOAT DEFAULT 0,
                mq135_ppm FLOAT DEFAULT 0,
                mq136_ppm FLOAT DEFAULT 0,
                sos TINYINT DEFAULT 0,
                vib TINYINT DEFAULT 0,
                rssi INT DEFAULT 0,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `;

        connection.query(createTableQuery, (createErr) => {
            if (createErr) console.error('Error ensuring table:', createErr);
            else console.log('sensor_data table ensured.');
            connection.end();
        });
    });
});
