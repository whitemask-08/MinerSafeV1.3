const path = require('path');
// Coba load mqtt dari backend node_modules jika tidak ada di local
let mqtt;
try {
    mqtt = require('mqtt');
} catch (e) {
    try {
        mqtt = require('../../backend/node_modules/mqtt');
    } catch (e2) {
        console.error("Modul 'mqtt' tidak ditemukan. Jalankan 'npm install mqtt' di folder ini atau jalankan dari folder MinerSafe-Backend.");
        process.exit(1);
    }
}

// Konfigurasi Koneksi Local MQTT
const connectUrl = 'mqtt://localhost:1883';
const client = mqtt.connect(connectUrl, {
    clientId: 'MinerSafe_Gateway_GW01', 
    clean: true,
    reconnectPeriod: 1000
});

const TOPIC = 'minersafe/GW01/gas';
let intervalId = null;

console.log(`Connecting to ${connectUrl}...`);

client.on('connect', () => {
    console.log('✅ Connected to Local MQTT Broker');
    
    // Clear existing interval if any
    if (intervalId) clearInterval(intervalId);
    
    // Send immediately
    sendFakeData();
    
    // Schedule periodic sending
    intervalId = setInterval(sendFakeData, 10000);
});

client.on('error', (err) => {
    console.error('Connection error:', err.message);
});

client.on('close', () => {
    console.log('Connection closed');
    if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
    }
});

client.on('offline', () => {
    console.log('Client offline');
});

client.on('reconnect', () => {
    console.log('Reconnecting...');
});

function sendFakeData() {
    if (!client.connected) {
        console.log('Client not connected, skipping publish');
        return;
    }

    // Generate data dummy
    const payload = {
        gateway_id: "GW01",
        node_id: 1,
        mq2_ppm: parseFloat((Math.random() * (110 - 100) + 100).toFixed(2)),
        mq4_ppm: parseFloat((Math.random() * (10 - 5) + 5).toFixed(2)),
        mq7_ppm: parseFloat((Math.random() * (30 - 20) + 20).toFixed(2)),
        mq135_ppm: parseFloat((Math.random() * (20 - 10) + 10).toFixed(2)),
        mq136_ppm: 0.00,
        timestamp: Date.now()
    };

    const jsonPayload = JSON.stringify(payload);
    
    // Use QoS 0 to minimize overhead
    client.publish(TOPIC, jsonPayload, { qos: 0 }, (err) => {
        if (err) {
            console.error('Failed to publish:', err);
        } else {
            console.log(`Data sent to ${TOPIC}: ${jsonPayload}`);
        }
    });
}
