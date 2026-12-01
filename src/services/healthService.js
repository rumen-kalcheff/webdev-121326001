const healthRepository = require('../data/healthRepository');

const TIMEOUT_MS = 5000;

// Can the app reach its database right now? A slow database counts as down, because a
// health check that hangs tells nobody anything.
async function isDatabaseUp({ timeoutMs = TIMEOUT_MS } = {}) {
  let timer;
  const tooSlow = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${timeoutMs} ms`)), timeoutMs);
  });
  try {
    await Promise.race([healthRepository.ping(), tooSlow]).finally(() => clearTimeout(timer));
    return true;
  } catch (err) {
    console.error('Health check failed:', err.message || err.code);
    return false;
  }
}

module.exports = { isDatabaseUp };
