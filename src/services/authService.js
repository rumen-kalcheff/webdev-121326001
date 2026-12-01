const bcrypt = require('bcrypt');
const userRepository = require('../data/userRepository');
const { ForbiddenError } = require('./errors');

// The user as the rest of the app sees them: never the password hash or the provider id.
function publicUser({ id, email, role }) {
  return { id, email, role };
}

async function login(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string') {
    return null;
  }
  const user = await userRepository.findByEmail(email);
  // An account created with GitHub has no password, so no password opens it.
  if (!user || !user.password_hash) {
    return null;
  }

  const match = await bcrypt.compare(password, user.password_hash);
  return match ? publicUser(user) : null;
}

async function getUserByEmail(email) {
  const user = typeof email === 'string' ? await userRepository.findByEmail(email) : null;
  return user ? publicUser(user) : null;
}

// `email` must be the address GitHub says is verified, or null when there is none.
// users.email is the identity of one person (SPEC.md, "Auth"): a known address is linked
// to its row and never gets a second one.
async function signInWithGithub({ githubId, email }) {
  if (!email) {
    throw new ForbiddenError('Your GitHub email is not verified');
  }
  const linked = await userRepository.findByGithubId(githubId);
  if (linked) {
    return publicUser(linked);
  }
  const sameEmail = await userRepository.findByEmailIgnoringCase(email);
  if (!sameEmail) {
    return publicUser(await userRepository.insertGithubStudent(email.toLowerCase(), githubId));
  }
  if (sameEmail.github_id) {
    throw new ForbiddenError('This email is already linked to another GitHub account');
  }
  return publicUser(await userRepository.setGithubId(sameEmail.id, githubId));
}

module.exports = {
  login,
  getUserByEmail,
  signInWithGithub
};
