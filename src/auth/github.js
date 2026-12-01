// The only file that talks to GitHub. The rest of the app asks for an authorize URL and
// for the profile behind a code, and tests put a fake client in its place.
const TIMEOUT_MS = 10000;

function createGithubClient({ clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  async function request(url, options = {}) {
    const res = await fetchImpl(url, {
      ...options,
      headers: { Accept: 'application/json', 'User-Agent': 'lab-booking', ...options.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!res.ok) {
      throw new Error(`GitHub answered with status ${res.status}`);
    }
    return res.json();
  }

  return {
    authorizeUrl({ state, codeChallenge }) {
      const url = new URL('https://github.com/login/oauth/authorize');
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'user:email',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256'
      });
      return url.toString();
    },

    // Returns GitHub's id and the verified primary address (null when there is none).
    async fetchProfile({ code, codeVerifier }) {
      const token = await request('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
          code_verifier: codeVerifier
        })
      });
      if (!token.access_token) {
        throw new Error(`GitHub refused the code: ${token.error || 'no access token'}`);
      }
      const headers = { Authorization: `Bearer ${token.access_token}` };
      const user = await request('https://api.github.com/user', { headers });
      const emails = await request('https://api.github.com/user/emails', { headers });
      const primary = emails.find((entry) => entry.primary && entry.verified);
      return { githubId: String(user.id), email: primary ? primary.email : null };
    }
  };
}

// undefined: build the real client from the environment; null: switched off; otherwise a fake.
let override;

function useClient(client) {
  override = client;
}

function getClient(env = process.env) {
  if (override !== undefined) return override;
  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, PUBLIC_BASE_URL } = env;
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !PUBLIC_BASE_URL) return null;
  return createGithubClient({
    clientId: GITHUB_CLIENT_ID,
    clientSecret: GITHUB_CLIENT_SECRET,
    redirectUri: `${PUBLIC_BASE_URL.replace(/\/$/, '')}/api/auth/github/callback`
  });
}

module.exports = { createGithubClient, getClient, useClient };
