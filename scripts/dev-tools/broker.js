const { Aedes } = require('aedes');
const aedes = new Aedes();
const server = require('net').createServer(aedes.handle);
const port = 1883;

server.listen(port, function () {
  console.log('✅ Local MQTT Broker berjalan di port ' + port);
});

aedes.on('client', function (client) {
  console.log('👤 Client Connected: ' + (client ? client.id : client));
});

aedes.on('clientDisconnect', function (client) {
  console.log('👋 Client Disconnected: ' + (client ? client.id : client));
});

aedes.on('publish', function (packet, client) {
  if (client) {
    // console.log('📡 Msg:', packet.topic);
  }
});
