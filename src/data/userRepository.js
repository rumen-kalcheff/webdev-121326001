const db = require('./db');

async function findByEmail(email) {
  return db.get('SELECT * FROM users WHERE email = $1', [email]);
}

// A provider may spell the same address with other capital letters.
async function findByEmailIgnoringCase(email) {
  return db.get('SELECT * FROM users WHERE lower(email) = lower($1) ORDER BY id LIMIT 1', [email]);
}

async function findByGithubId(githubId) {
  return db.get('SELECT * FROM users WHERE github_id = $1', [githubId]);
}

async function setGithubId(userId, githubId) {
  return db.get('UPDATE users SET github_id = $1 WHERE id = $2 RETURNING *', [githubId, userId]);
}

// An account made by a provider sign-in has no password.
async function insertGithubStudent(email, githubId) {
  return db.get(
    "INSERT INTO users (email, password_hash, role, github_id) VALUES ($1, NULL, 'student', $2) RETURNING *",
    [email, githubId]
  );
}

module.exports = {
  findByEmail,
  findByEmailIgnoringCase,
  findByGithubId,
  setGithubId,
  insertGithubStudent
};
