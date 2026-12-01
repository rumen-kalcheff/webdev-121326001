// The variables the app cannot run without. The model key is not one of them: without it
// the assistant says it is not answering and booking keeps working.
const REQUIRED = ['DATABASE_URL', 'SESSION_SECRET'];
// Needed only once GitHub sign-in is switched on by giving it a client id.
const REQUIRED_FOR_GITHUB = ['GITHUB_CLIENT_SECRET', 'PUBLIC_BASE_URL'];

function findMissing(env) {
  const names = env.GITHUB_CLIENT_ID ? [...REQUIRED, ...REQUIRED_FOR_GITHUB] : REQUIRED;
  return names.find((name) => !env[name]) || null;
}

module.exports = { findMissing };
