const connection = require('../../backend/db');

connection.query('DESCRIBE users', (err, results) => {
    if (err) {
        console.error(err);
    } else {
        console.log(results);
    }
    connection.end();
});
