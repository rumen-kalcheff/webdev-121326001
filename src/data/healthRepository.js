const db = require('./db');

async function ping() {
  await db.get('SELECT 1');
}

module.exports = { ping };
