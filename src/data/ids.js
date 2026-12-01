// Postgres raises an error when asked for the row with id "abc"; to the app that is
// simply a row that does not exist. Returns the id as a number, or null.
const MAX_ID = 2147483647;

function toId(value) {
  const id = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(id) && id > 0 && id <= MAX_ID ? id : null;
}

module.exports = { toId };
