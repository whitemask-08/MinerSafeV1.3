const mysql = require('mysql2');

const RESET_DB = String(process.env.RESET_DB || '').toLowerCase() === 'true';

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
    console.log('Connected to MySQL as id ' + connection.threadId);
});

// Create helm_online table
const createHelmOnlineTable = `
CREATE TABLE IF NOT EXISTS helm_online (
  id INT AUTO_INCREMENT PRIMARY KEY,
  count INT NOT NULL,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

// Create urgent_helms table
const createUrgentHelmsTable = `
CREATE TABLE IF NOT EXISTS urgent_helms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  status TEXT NOT NULL,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

// Sensor data table will be created separately

// Create users table
const createUsersTable = `
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255) NOT NULL,
  node_id INT,
  status ENUM('AMAN', 'WASPADA', 'BAHAYA', 'OFFLINE') DEFAULT 'AMAN',
  battery INT DEFAULT 100,
  latitude FLOAT,
  longitude FLOAT,
  last_update TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
`;

// Create gateways table
const createGatewaysTable = `
CREATE TABLE IF NOT EXISTS gateways (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  latitude FLOAT NOT NULL,
  longitude FLOAT NOT NULL,
  status ENUM('ACTIVE', 'INACTIVE') DEFAULT 'ACTIVE',
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

// Create map_images table
const createMapImagesTable = `
CREATE TABLE IF NOT EXISTS map_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  image_path TEXT NOT NULL,
  bounds TEXT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

connection.query(createHelmOnlineTable, (err, results) => {
    if (err) {
        console.error('Error creating helm_online table:', err);
    } else {
        console.log('Table helm_online created successfully');
    }
});

connection.query(createUrgentHelmsTable, (err, results) => {
    if (err) {
        console.error('Error creating urgent_helms table:', err);
    } else {
        console.log('Table urgent_helms created successfully');
    }
});

const createSensorDataQuery = `
CREATE TABLE IF NOT EXISTS sensor_data (
  id INT AUTO_INCREMENT PRIMARY KEY,
  node_id INT NOT NULL,
  first_receiver_node_id INT NULL,
  mq2_ppm FLOAT DEFAULT 0,
  mq4_ppm FLOAT DEFAULT 0,
  mq7_ppm FLOAT DEFAULT 0,
  mq135_ppm FLOAT DEFAULT 0,
  mq136_ppm FLOAT DEFAULT 0,
  sos TINYINT DEFAULT 0,
  vib TINYINT DEFAULT 0,
  rssi INT DEFAULT 0,
  temperature_c FLOAT NULL,
  battery_pct INT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

const createSensorDataV2Query = `
CREATE TABLE IF NOT EXISTS sensor_data_v2 (
  id INT AUTO_INCREMENT PRIMARY KEY,
  node_id INT NOT NULL,
  first_receiver_node_id INT NULL,
  mq2_ppm FLOAT DEFAULT 0,
  mq4_ppm FLOAT DEFAULT 0,
  mq7_ppm FLOAT DEFAULT 0,
  mq135_ppm FLOAT DEFAULT 0,
  mq136_ppm FLOAT DEFAULT 0,
  sos TINYINT DEFAULT 0,
  vib TINYINT DEFAULT 0,
  rssi INT DEFAULT 0,
  temperature_c FLOAT NULL,
  battery_pct INT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

const createUsersV2Table = `
CREATE TABLE IF NOT EXISTS users_v2 (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255) NOT NULL,
  node_id INT,
  status ENUM('AMAN', 'WASPADA', 'BAHAYA', 'OFFLINE') DEFAULT 'AMAN',
  battery INT DEFAULT 100,
  latitude FLOAT,
  longitude FLOAT,
  last_update TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
`;

const resetSensor = (cb) => {
    if (!RESET_DB) return cb();
    connection.query('DROP TABLE IF EXISTS sensor_data', cb);
};

resetSensor((dropSensorErr) => {
    if (dropSensorErr) console.error('Error dropping sensor_data table:', dropSensorErr);
    connection.query(createSensorDataQuery, (sensorErr) => {
        if (sensorErr) console.error('Error creating sensor_data table:', sensorErr);
        else console.log('Table sensor_data ensured');
    });
});

const resetSensorV2 = (cb) => {
    if (!RESET_DB) return cb();
    connection.query('DROP TABLE IF EXISTS sensor_data_v2', cb);
};

resetSensorV2((dropSensorErr) => {
    if (dropSensorErr) console.error('Error dropping sensor_data_v2 table:', dropSensorErr);
    connection.query(createSensorDataV2Query, (sensorErr) => {
        if (sensorErr) console.error('Error creating sensor_data_v2 table:', sensorErr);
        else console.log('Table sensor_data_v2 ensured');
    });
});

const resetUsers = (cb) => {
    if (!RESET_DB) return cb();
    connection.query('DROP TABLE IF EXISTS users', cb);
};

resetUsers((dropErr) => {
    if (dropErr) console.error('Error dropping users table:', dropErr);
    connection.query(createUsersTable, (err) => {
        if (err) console.error('Error ensuring users table:', err);
        else console.log('Table users ensured');
    });
});

const resetUsersV2 = (cb) => {
    if (!RESET_DB) return cb();
    connection.query('DROP TABLE IF EXISTS users_v2', cb);
};

resetUsersV2((dropErr) => {
    if (dropErr) console.error('Error dropping users_v2 table:', dropErr);
    connection.query(createUsersV2Table, (err) => {
        if (err) console.error('Error ensuring users_v2 table:', err);
        else console.log('Table users_v2 ensured');
    });
});

connection.query(createGatewaysTable, (err, results) => {
    if (err) {
        console.error('Error creating gateways table:', err);
    } else {
        console.log('Table gateways created successfully');
    }
});

connection.query(createMapImagesTable, (mapErr) => {
    if (mapErr) console.error('Error ensuring map_images table:', mapErr);
    else console.log('Table map_images ensured');

    const resetNodes = (cb) => {
        if (!RESET_DB) return cb();
        connection.query('DROP TABLE IF EXISTS nodes', cb);
    };

    resetNodes((dropErr) => {
        if (dropErr) console.error('Error dropping nodes table:', dropErr);

        const createNodesTableQuery = `
        CREATE TABLE IF NOT EXISTS nodes (
          id INT AUTO_INCREMENT PRIMARY KEY,
          latitude FLOAT NOT NULL,
          longitude FLOAT NOT NULL,
          name VARCHAR(255) NOT NULL,
          symbol VARCHAR(255),
          map_id INT NULL,
          timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        `;

        connection.query(createNodesTableQuery, (err) => {
            if (err) console.error('Error ensuring nodes table:', err);
            else console.log('Table nodes ensured');
            connection.end();
        });
    });
});
