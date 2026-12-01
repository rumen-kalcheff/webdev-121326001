const db = require('./db');
const { toId } = require('./ids');

async function findById(id) {
  if (!toId(id)) return undefined;
  return db.get('SELECT * FROM workstations WHERE id = $1', [toId(id)]);
}

async function findAll({ onlyInService = false } = {}) {
  const where = onlyInService ? 'WHERE in_service = 1' : '';
  return db.all(`SELECT id, lab_id, name, in_service FROM workstations ${where} ORDER BY lab_id, id`);
}

async function setInService(id, inService) {
  return db.get('UPDATE workstations SET in_service = $1 WHERE id = $2 RETURNING *', [inService ? 1 : 0, toId(id)]);
}

module.exports = { findById, findAll, setInService };
