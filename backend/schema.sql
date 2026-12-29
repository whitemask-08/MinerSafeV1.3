CREATE TABLE IF NOT EXISTS sensor_data (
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
  temperature_c FLOAT NULL,
  battery_pct INT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_sensor_data_node_ts ON sensor_data (node, timestamp);
CREATE INDEX idx_sensor_data_ts ON sensor_data (timestamp);
CREATE INDEX idx_sensor_data_first_receiver_ts ON sensor_data (first_receiver_node, timestamp);

CREATE TABLE IF NOT EXISTS sensor_data_v2 (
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
  temperature_c FLOAT NULL,
  battery_pct INT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_sensor_data_v2_node_ts ON sensor_data_v2 (node, timestamp);
CREATE INDEX idx_sensor_data_v2_ts ON sensor_data_v2 (timestamp);
CREATE INDEX idx_sensor_data_v2_first_receiver_ts ON sensor_data_v2 (first_receiver_node, timestamp);

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255) NOT NULL,
  node INT,
  status ENUM('AMAN', 'WASPADA', 'BAHAYA', 'OFFLINE') DEFAULT 'AMAN',
  battery INT DEFAULT 100,
  latitude FLOAT,
  longitude FLOAT,
  last_update TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_node ON users (node);

CREATE TABLE IF NOT EXISTS users_v2 (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255) NOT NULL,
  node INT,
  status ENUM('AMAN', 'WASPADA', 'BAHAYA', 'OFFLINE') DEFAULT 'AMAN',
  battery INT DEFAULT 100,
  latitude FLOAT,
  longitude FLOAT,
  last_update TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_v2_node ON users_v2 (node);

CREATE TABLE IF NOT EXISTS map_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  image_path VARCHAR(255) NOT NULL,
  bounds TEXT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS nodes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  station_id VARCHAR(50) NOT NULL UNIQUE,
  latitude DOUBLE NOT NULL DEFAULT 0,
  longitude DOUBLE NOT NULL DEFAULT 0,
  name VARCHAR(255) NOT NULL,
  map_id INT NULL
);

CREATE INDEX idx_nodes_map_id ON nodes (map_id);

CREATE TABLE IF NOT EXISTS gateways (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  latitude FLOAT NOT NULL,
  longitude FLOAT NOT NULL,
  status ENUM('ACTIVE', 'INACTIVE') DEFAULT 'ACTIVE',
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
