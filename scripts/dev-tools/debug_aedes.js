const aedesModule = require('aedes');
console.log('Type of require("aedes"):', typeof aedesModule);
console.log('Exports:', aedesModule);
try {
    const instance = new aedesModule();
    console.log('Success with new aedesModule()');
} catch (e) {
    console.log('Error with new aedesModule():', e.message);
}

try {
    const instance = aedesModule();
    console.log('Success with aedesModule()');
} catch (e) {
    console.log('Error with aedesModule():', e.message);
}
