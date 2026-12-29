
const mqtt = require('mqtt');

const connectUrl = process.env.MQTT_URL;
const username = process.env.MQTT_USERNAME;
const password = process.env.MQTT_PASSWORD;

if (!connectUrl) {
    console.error('MQTT_URL belum di-set');
    process.exit(1);
}

const client = mqtt.connect(connectUrl, {
    clientId: 'debug-listener-' + Math.random().toString(16).substr(2, 8),
    username,
    password,
    reconnectPeriod: 1000,
    keepalive: 60
});

console.log(`Menghubungkan ke ${connectUrl}...`);

client.on('connect', () => {
    console.log('✅ DEBUGGER TERHUBUNG KE BROKER!');
    
    // Subscribe ke semua topik untuk melihat apa yang sebenarnya dikirim gateway
    client.subscribe('#', (err) => {
        if (!err) {
            console.log('✅ Subscribe ke SEMUA topik (#) berhasil. Menunggu data...');
        } else {
            console.error('❌ Gagal subscribe:', err);
        }
    });
});

client.on('message', (topic, message) => {
    console.log(`\n📨 PESAN DITERIMA!`);
    console.log(`   Topik: ${topic}`);
    console.log(`   Isi (Raw): ${message.toString()}`);
    try {
        const json = JSON.parse(message.toString());
        console.log(`   Isi (JSON):`, json);
    } catch (e) {
        console.log(`   (Bukan JSON valid)`);
    }
});

client.on('error', (err) => {
    console.error('❌ Connection Error:', err);
});

client.on('offline', () => {
    console.log('⚠️ Client Offline');
});

client.on('reconnect', () => {
    console.log('🔄 Mencoba reconnect...');
});
