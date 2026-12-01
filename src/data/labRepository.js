const db = require('./db');

async function findAll() {
  return db.all('SELECT * FROM labs ORDER BY id');
}

// A lab and its workstations go in together or not at all.
function insertWithWorkstations(name, room, workstationCount) {
  return db.transaction(async (conn) => {
    const lab = await conn.get(
      'INSERT INTO labs (name, room, workstation_count) VALUES ($1, $2, $3) RETURNING *',
      [name, room, workstationCount]
    );
    await conn.run(
      "INSERT INTO workstations (lab_id, name) SELECT $1, 'PC-' || n FROM generate_series(1, $2::int) AS n ORDER BY n",
      [lab.id, workstationCount]
    );
    return lab;
  });
}

module.exports = {
  findAll,
  insertWithWorkstations
};
