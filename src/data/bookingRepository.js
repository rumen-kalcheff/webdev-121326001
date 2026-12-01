const db = require('./db');
const { toId } = require('./ids');

// Advisory locks are numbered pairs; this first number means "the bookings of one user".
const USER_BOOKINGS_LOCK = 2;

// Runs `work` while no other request can book for the same user, so that "count, then
// insert" cannot be passed by two requests at once. Everything inside uses `conn`.
function withUserLock(userId, work) {
  return db.transaction(async (conn) => {
    await conn.run('SELECT pg_advisory_xact_lock($1, $2)', [USER_BOOKINGS_LOCK, userId]);
    return work(conn);
  });
}

async function insert(userId, workstationId, date, hour, conn = db) {
  return conn.get(
    "INSERT INTO bookings (user_id, workstation_id, date, hour, status) VALUES ($1, $2, $3, $4, 'active') RETURNING *",
    [userId, workstationId, date, hour]
  );
}

async function findById(id, conn = db) {
  if (!toId(id)) return undefined;
  return conn.get('SELECT * FROM bookings WHERE id = $1', [toId(id)]);
}

async function findActiveBySlot(workstationId, date, hour, conn = db) {
  return conn.get(
    "SELECT * FROM bookings WHERE workstation_id = $1 AND date = $2 AND hour = $3 AND status = 'active'",
    [workstationId, date, hour]
  );
}

// Active bookings of one user that start at or after the given day and hour.
async function countActiveFromSlot(userId, date, hour, conn = db) {
  const row = await conn.get(
    `SELECT COUNT(*) AS n FROM bookings
     WHERE user_id = $1 AND status = 'active' AND (date > $2 OR (date = $2 AND hour >= $3))`,
    [userId, date, hour]
  );
  return row.n;
}

async function findActiveByUser(userId) {
  return db.all(
    `SELECT b.id, b.date, b.hour, b.status, w.name AS workstation, l.name AS lab, l.room
     FROM bookings b
     JOIN workstations w ON w.id = b.workstation_id
     JOIN labs l ON l.id = w.lab_id
     WHERE b.user_id = $1 AND b.status = 'active'
     ORDER BY b.date, b.hour`,
    [userId]
  );
}

async function setStatus(id, status) {
  await db.run('UPDATE bookings SET status = $1 WHERE id = $2', [status, id]);
}

async function findAll() {
  return db.all(
    `SELECT b.id, u.email, b.date, b.hour, b.status, w.name AS workstation, l.name AS lab
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     JOIN workstations w ON w.id = b.workstation_id
     JOIN labs l ON l.id = w.lab_id
     ORDER BY b.date, b.hour, l.name, w.id`
  );
}

module.exports = {
  withUserLock,
  findAll,
  setStatus,
  insert,
  findById,
  findActiveBySlot,
  countActiveFromSlot,
  findActiveByUser
};
