// The app's database, plus short helpers that let a test write SQL with "?" placeholders.
const db = require('../src/data/db');

const numbered = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

module.exports = {
  ...db,
  all: (sql, ...params) => db.all(numbered(sql), params),
  get: (sql, ...params) => db.get(numbered(sql), params),
  run: (sql, ...params) => db.run(numbered(sql), params)
};
