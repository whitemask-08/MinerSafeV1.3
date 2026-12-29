const connection = require('./db');

const query = 'SELECT * FROM sensor_data ORDER BY timestamp DESC LIMIT 5';

connection.query(query, (err, results) => {
    if (err) {
        console.error('Error fetching data:', err);
    } else {
        console.log('Latest 5 sensor data entries:');
        console.table(results);
    }
    connection.end();
});