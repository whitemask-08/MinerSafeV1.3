const connection = require('./db');

const query = 'SELECT * FROM sensor_data ORDER BY timestamp DESC LIMIT 5';

connection.query(query, (err, results) => {
    if (err) {
        console.error('Error fetching data:', err);
    } else {
        console.log('Latest 5 sensor data entries:');
        console.table(results);
        
        // Check for specific values
        const target = {
            mq2: 105.58,
            mq4: 6.43,
            mq7: 28.76,
            mq135: 14.63,
            mq136: 0.00
        };
        
        const found = results.find(r => 
            Math.abs(r.mq2_ppm - target.mq2) < 0.01 &&
            Math.abs(r.mq4_ppm - target.mq4) < 0.01
        );
        
        if (found) {
            console.log("MATCH FOUND!");
        } else {
            console.log("No exact match found in last 5 entries.");
        }
    }
    connection.end();
});