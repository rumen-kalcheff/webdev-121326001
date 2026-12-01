// The connection to Postgres. The pool is created on first use, so that starting the
// MCP server and listing its tools needs no database.
const { Pool, types } = require('pg');

// COUNT(*) is a 64-bit integer, which pg hands over as text unless told otherwise.
types.setTypeParser(types.builtins.INT8, Number);

let pool;

function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not set: see .env.example');
    }
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 10000,
      query_timeout: 15000,
      allowExitOnIdle: true
    });
    // A hosted database drops idle connections; without this listener that would crash the app.
    pool.on('error', (err) => console.error('Idle database connection failed:', err.message));
  }
  return pool;
}

// The same three questions can be asked of the pool or of one connection in a transaction.
function wrap(target) {
  return {
    async all(text, params = []) {
      return (await target().query(text, params)).rows;
    },
    async get(text, params = []) {
      return (await target().query(text, params)).rows[0];
    },
    async run(text, params = []) {
      return target().query(text, params);
    }
  };
}

async function transaction(work) {
  const client = await getPool().connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await work(wrap(() => client));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch((rollbackError) => { broken = rollbackError; });
    throw err;
  } finally {
    client.release(broken);
  }
}

async function close() {
  if (pool) {
    const closing = pool;
    pool = undefined;
    await closing.end();
  }
}

module.exports = { ...wrap(getPool), transaction, close };
