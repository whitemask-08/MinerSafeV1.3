-- =========================================================================
-- MinerSafe-System (Ver 1.3) — Clean Production Database Baseline
-- Credit: Adly Absyari | AernestLab Dev
--
-- Berisi 7 tabel inti versi final (0 data uji/dummy) + 1 akun admin bawaan:
--   Username : admin
--   Password : admin
-- =========================================================================

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";
SET NAMES utf8mb4;

-- -------------------------------------------------------------------------
-- 1. web_accounts (Autentikasi & RBAC Dashboard)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `web_accounts` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `first_name` VARCHAR(100) DEFAULT NULL,
  `last_name` VARCHAR(100) DEFAULT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `username` VARCHAR(100) DEFAULT NULL,
  `password_hash` VARCHAR(255) DEFAULT NULL,
  `role` ENUM('admin','editor','viewer','blocked') DEFAULT 'viewer',
  `position_title` VARCHAR(120) DEFAULT 'Operator Lapangan',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Akun bawaan Administrator (username: admin, password: admin)
INSERT IGNORE INTO `web_accounts` (`id`, `first_name`, `last_name`, `email`, `username`, `password_hash`, `role`, `position_title`) VALUES
(1, 'System', 'Admin', 'admin@smartmine.local', 'admin', '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', 'admin', 'System Administrator');

-- -------------------------------------------------------------------------
-- 2. users_v2 (Daftar Pekerja & Helm Terdeteksi)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users_v2` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `location` VARCHAR(255) NOT NULL DEFAULT 'Unknown',
  `node` INT(11) DEFAULT NULL,
  `status` ENUM('AMAN','WASPADA','BAHAYA','OFFLINE') DEFAULT 'AMAN',
  `latitude` FLOAT DEFAULT NULL,
  `longitude` FLOAT DEFAULT NULL,
  `last_update` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_users_v2_node` (`node`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -------------------------------------------------------------------------
-- 3. sensor_data_v2 (Riwayat Telemetri Sensor Gas, SOS, Getaran & RSSI)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `sensor_data_v2` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `node` INT(11) NOT NULL,
  `first_receiver_node` VARCHAR(50) DEFAULT NULL,
  `mq2_ppm` FLOAT DEFAULT 0,
  `mq4_ppm` FLOAT DEFAULT 0,
  `mq7_ppm` FLOAT DEFAULT 0,
  `mq135_ppm` FLOAT DEFAULT 0,
  `mq136_ppm` FLOAT DEFAULT 0,
  `mq2_raw` FLOAT DEFAULT NULL,
  `mq4_raw` FLOAT DEFAULT NULL,
  `mq7_raw` FLOAT DEFAULT NULL,
  `mq135_raw` FLOAT DEFAULT NULL,
  `mq136_raw` FLOAT DEFAULT NULL,
  `sos` TINYINT(4) DEFAULT 0,
  `vib` TINYINT(4) DEFAULT 0,
  `rssi_node` INT(11) DEFAULT 0,
  `rssi_gateway` INT(11) DEFAULT NULL,
  `temperature_c` FLOAT DEFAULT NULL,
  `timestamp` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sensor_data_v2_node_ts` (`node`, `timestamp`),
  KEY `idx_sensor_data_v2_ts` (`timestamp`),
  KEY `idx_sensor_data_v2_first_receiver_ts` (`first_receiver_node`, `timestamp`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -------------------------------------------------------------------------
-- 4. map_images (Denah / Peta Area Tambang)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `map_images` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `image_path` VARCHAR(255) NOT NULL,
  `bounds` TEXT DEFAULT NULL,
  `timestamp` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_map_images_timestamp` (`timestamp`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -------------------------------------------------------------------------
-- 5. nodes (Titik Koordinat Stasiun / Checkpoint LoRa)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `nodes` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `device` VARCHAR(50) NOT NULL,
  `latitude` DOUBLE NOT NULL DEFAULT 0,
  `longitude` DOUBLE NOT NULL DEFAULT 0,
  `name` VARCHAR(255) NOT NULL,
  `map_id` INT(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_nodes_device` (`device`),
  KEY `idx_nodes_map_id` (`map_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -------------------------------------------------------------------------
-- 6. recap_categories (Grup / Kategori Rekapitulasi Pengujian LoRa)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `recap_categories` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- -------------------------------------------------------------------------
-- 7. recap_records (Rekor Data Rekapitulasi Pengujian LoRa)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `recap_records` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `category_id` INT(11) NOT NULL,
  `node` INT(11) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `distance` VARCHAR(100) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `mq2_ppm` FLOAT DEFAULT NULL,
  `mq4_ppm` FLOAT DEFAULT NULL,
  `mq7_ppm` FLOAT DEFAULT NULL,
  `mq135_ppm` FLOAT DEFAULT NULL,
  `mq136_ppm` FLOAT DEFAULT NULL,
  `sos` TINYINT(4) DEFAULT 0,
  `vib` TINYINT(4) DEFAULT 0,
  `rssi_node` INT(11) DEFAULT NULL,
  `rssi_gateway` INT(11) DEFAULT NULL,
  `first_receiver_node` VARCHAR(50) DEFAULT NULL,
  `packet_count` INT(11) DEFAULT 0,
  `timestamp` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_recap_records_category` (`category_id`),
  CONSTRAINT `fk_recap_records_category` FOREIGN KEY (`category_id`) REFERENCES `recap_categories` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

COMMIT;
