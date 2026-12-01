const { findMissing } = require('./config');

const missing = findMissing(process.env);
if (missing) {
  console.error(`missing ${missing}: see .env.example`);
  process.exit(1);
}

const app = require('./app');
const db = require('./data/db');
const { applySchemaAndSeed } = require('../db/init');

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    await applySchemaAndSeed(db);
  } catch (err) {
    // Start anyway: /health then answers 503 and says what is wrong, instead of a crash loop.
    console.error('Database is not ready:', err.message || err.code);
  }
  app.listen(PORT, () => {
    console.log(`Server is listening on port ${PORT}`);
  });
}

start();
