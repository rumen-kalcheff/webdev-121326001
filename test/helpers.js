const db = require('./db');
const { applySchemaAndSeed } = require('../db/init');

// Back to the seed data: two users, two labs, 35 workstations, no bookings.
// Tests share one database, so each file starts from here instead of
// relying on what the previous file left behind.
async function resetDb() {
  await db.run('TRUNCATE bookings, workstations, labs, users RESTART IDENTITY CASCADE');
  await applySchemaAndSeed(db);
}

module.exports = { resetDb };
