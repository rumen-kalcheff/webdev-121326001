// Loaded by mocha before any test. The tests empty every table, so they take their
// database from TEST_DATABASE_URL and never from DATABASE_URL: a real database named
// there (a .env file, a codespace secret) cannot be wiped by running the tests.
const url = process.env.TEST_DATABASE_URL || 'postgres://localhost:5432/lab_booking_test';
if (!new URL(url).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must name a database whose name ends with _test');
}

process.env.DATABASE_URL = url;
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret';
process.env.SEED_DEMO_USERS = 'true';
delete process.env.GEMINI_API_KEY;
delete process.env.GITHUB_CLIENT_ID;

const db = require('../src/data/db');
const { applySchemaAndSeed } = require('../db/init');

// Every run starts from an empty test database, so the migrations are tested too.
exports.mochaHooks = {
  async beforeAll() {
    await db.run('DROP TABLE IF EXISTS bookings, workstations, labs, users, schema_migrations CASCADE');
    await applySchemaAndSeed(db);
  },
  async afterAll() {
    await db.close();
  }
};
