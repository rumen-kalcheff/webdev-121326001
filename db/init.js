const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');

// 001 to 003 were written for SQLite; the Postgres schema starts here.
const FIRST_POSTGRES_MIGRATION = 4;
const MIGRATION_LOCK = 1;

// Schema: every migration that has not run yet, in numbered order, each exactly once.
async function applyMigrations(conn) {
  await conn.run('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
  const applied = new Set((await conn.all('SELECT name FROM schema_migrations')).map((row) => row.name));
  const migrationsDir = path.join(__dirname, 'migrations');
  const pending = fs.readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql') && parseInt(file, 10) >= FIRST_POSTGRES_MIGRATION && !applied.has(file))
    .sort();
  for (const file of pending) {
    await conn.run(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    await conn.run('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  }
}

// The demo accounts have passwords that anyone can read in this public repository, so
// they exist only where SEED_DEMO_USERS=true says so. Never set it for a public deploy.
async function seedDemoUsers(conn) {
  if ((await conn.get('SELECT COUNT(*) AS n FROM users')).n > 0) return;
  const users = [
    ['student@example.com', await bcrypt.hash('password123', 10), 'student'],
    ['staff@example.com', await bcrypt.hash('admin123', 10), 'staff']
  ];
  for (const user of users) {
    await conn.run('INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)', user);
  }
}

// Seeds only what is empty.
async function seed(conn) {
  if (process.env.SEED_DEMO_USERS === 'true') {
    await seedDemoUsers(conn);
  }
  if ((await conn.get('SELECT COUNT(*) AS n FROM labs')).n === 0) {
    await conn.run(
      "INSERT INTO labs (name, room, workstation_count) VALUES ('Computer Lab 1', 'Room 101', 20), ('Hardware Lab', 'Room 202', 15)"
    );
  }
  if ((await conn.get('SELECT COUNT(*) AS n FROM workstations')).n === 0) {
    await conn.run(
      `INSERT INTO workstations (lab_id, name)
       SELECT l.id, 'PC-' || n FROM labs l, generate_series(1, l.workstation_count) AS n
       ORDER BY l.id, n`
    );
  }
}

// One transaction and one lock: two instances starting together cannot both migrate.
function applySchemaAndSeed(db) {
  return db.transaction(async (conn) => {
    await conn.run('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    await applyMigrations(conn);
    await seed(conn);
  });
}

if (require.main === module) {
  const db = require('../src/data/db');
  applySchemaAndSeed(db)
    .then(() => console.log('Database is migrated and seeded'))
    .catch((err) => {
      console.error('Database initialization failed:', err.message);
      process.exitCode = 1;
    })
    .finally(() => db.close());
}

module.exports = { applySchemaAndSeed };
