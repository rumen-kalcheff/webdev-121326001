const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const app = require('../src/app');
const github = require('../src/auth/github');
const authService = require('../src/services/authService');
const { ForbiddenError } = require('../src/services/errors');
const db = require('./db');
const { resetDb } = require('./helpers');

// Fake clients and a fake fetch only: no test in this file reaches GitHub.
const fake = (profile) => ({
  calls: [],
  authorizeUrl({ state, codeChallenge }) {
    this.challenge = codeChallenge;
    return `https://github.example/authorize?state=${state}`;
  },
  async fetchProfile(args) {
    this.calls.push(args);
    if (profile instanceof Error) throw profile;
    return profile;
  }
});

describe('Sign in with GitHub', () => {
  const originalError = console.error;

  beforeEach(async () => {
    await resetDb();
    console.error = () => {};
  });

  afterEach(() => {
    github.useClient(undefined);
    console.error = originalError;
  });

  const userCount = async () => (await db.get('SELECT COUNT(*) AS n FROM users')).n;

  async function start(agent) {
    const res = await agent.get('/api/auth/github');
    assert.equal(res.status, 302);
    return new URL(res.headers.location).searchParams.get('state');
  }

  describe('the service', () => {
    it('AC-29 a known email is linked to its row and no second row is created', async () => {
      const user = await authService.signInWithGithub({ githubId: '7', email: 'Student@Example.com' });
      assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'role']);
      assert.equal(user.email, 'student@example.com');
      assert.equal(await userCount(), 2);
      assert.equal((await db.get('SELECT github_id FROM users WHERE id = ?', user.id)).github_id, '7');
    });

    it('AC-29 a linked account is found by its GitHub id even after the email changed there', async () => {
      const first = await authService.signInWithGithub({ githubId: '7', email: 'student@example.com' });
      const again = await authService.signInWithGithub({ githubId: '7', email: 'renamed@example.com' });
      assert.equal(again.id, first.id);
      assert.equal(await userCount(), 2);
    });

    it('AC-29 a new verified email becomes one student account that no password opens', async () => {
      const user = await authService.signInWithGithub({ githubId: '8', email: 'New@Example.com' });
      assert.equal(user.role, 'student');
      assert.equal(user.email, 'new@example.com');
      assert.equal(await userCount(), 3);
      assert.equal(await authService.login('new@example.com', 'anything'), null);
    });

    it('AC-29 without a verified email sign-in is refused and no row changes', async () => {
      await assert.rejects(
        authService.signInWithGithub({ githubId: '9', email: null }),
        (err) => err instanceof ForbiddenError && err.message === 'Your GitHub email is not verified'
      );
      assert.equal(await userCount(), 2);
    });

    it('AC-29 an email already linked to another GitHub account is not taken over', async () => {
      await authService.signInWithGithub({ githubId: '7', email: 'student@example.com' });
      await assert.rejects(authService.signInWithGithub({ githubId: '10', email: 'student@example.com' }), ForbiddenError);
      assert.equal((await db.get("SELECT github_id FROM users WHERE email = 'student@example.com'")).github_id, '7');
    });

    it('AC-12 a password that is not text is refused without a crash', async () => {
      assert.equal(await authService.login('student@example.com', ['password123']), null);
    });
  });

  describe('the routes', () => {
    it('AC-30 a good answer signs the person in, and the PKCE verifier matches the challenge', async () => {
      const client = fake({ githubId: '7', email: 'student@example.com' });
      github.useClient(client);
      const agent = request.agent(app);
      const state = await start(agent);
      const res = await agent.get(`/api/auth/github/callback?code=abc&state=${state}`);
      assert.equal(res.status, 302);
      assert.equal(res.headers.location, '/labs');
      assert.equal((await agent.get('/api/labs')).status, 200);
      const sent = crypto.createHash('sha256').update(client.calls[0].codeVerifier).digest('base64url');
      assert.equal(sent, client.challenge);
    });

    it('AC-30 a wrong state, a missing code or an answer nobody asked for signs nobody in', async () => {
      const client = fake({ githubId: '7', email: 'student@example.com' });
      github.useClient(client);
      for (const query of [() => 'code=abc&state=forged', (state) => `state=${state}`]) {
        const agent = request.agent(app);
        const state = await start(agent);
        const res = await agent.get(`/api/auth/github/callback?${query(state)}`);
        assert.equal(res.status, 400);
        assert.equal((await agent.get('/api/labs')).status, 401);
      }
      assert.equal((await request(app).get('/api/auth/github/callback?code=abc')).status, 400);
      assert.equal(client.calls.length, 0);
    });

    it('AC-30 a state works only once', async () => {
      github.useClient(fake({ githubId: '7', email: null }));
      const agent = request.agent(app);
      const state = await start(agent);
      assert.equal((await agent.get(`/api/auth/github/callback?code=abc&state=${state}`)).status, 403);
      assert.equal((await agent.get(`/api/auth/github/callback?code=abc&state=${state}`)).status, 400);
    });

    it('AC-29 an unverified email shows its sentence on the sign-in page', async () => {
      github.useClient(fake({ githubId: '9', email: null }));
      const agent = request.agent(app);
      const state = await start(agent);
      const res = await agent.get(`/api/auth/github/callback?code=abc&state=${state}`);
      assert.match(res.text, /Your GitHub email is not verified/);
      assert.equal((await agent.get('/api/labs')).status, 401);
    });

    it('AC-30 when GitHub fails the person sees one sentence', async () => {
      github.useClient(fake(new Error('boom')));
      const agent = request.agent(app);
      const state = await start(agent);
      const res = await agent.get(`/api/auth/github/callback?code=abc&state=${state}`);
      assert.equal(res.status, 502);
      assert.match(res.text, /GitHub sign-in failed, try again/);
      assert.doesNotMatch(res.text, /boom/);
    });

    it('AC-30 the button is shown only when GitHub sign-in is set up', async () => {
      github.useClient(null);
      assert.doesNotMatch((await request(app).get('/login')).text, /Sign in with GitHub<\/a>/);
      assert.equal((await request(app).get('/api/auth/github')).status, 503);
      github.useClient(fake({}));
      assert.match((await request(app).get('/login')).text, /Sign in with GitHub<\/a>/);
    });
  });

  describe('the real client, driven by a fake fetch', () => {
    const env = { GITHUB_CLIENT_ID: 'cid', GITHUB_CLIENT_SECRET: 'sec', PUBLIC_BASE_URL: 'https://app.example/' };
    const clientWith = (answers, seen = []) => github.createGithubClient({
      clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://app.example/api/auth/github/callback',
      fetchImpl: async (url, options) => {
        seen.push({ url, options });
        const answer = answers[url];
        return { ok: Boolean(answer), status: answer ? 200 : 401, json: async () => answer };
      }
    });
    const TOKEN = 'https://github.com/login/oauth/access_token';
    const USER = 'https://api.github.com/user';
    const EMAILS = 'https://api.github.com/user/emails';

    it('AC-30 asks only for the email scope, with state, PKCE and the exact callback address', () => {
      const url = new URL(github.getClient(env).authorizeUrl({ state: 's', codeChallenge: 'c' }));
      assert.equal(url.searchParams.get('scope'), 'user:email');
      assert.equal(url.searchParams.get('state'), 's');
      assert.equal(url.searchParams.get('code_challenge'), 'c');
      assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
      assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/api/auth/github/callback');
      assert.equal(github.getClient({}), null);
    });

    it('AC-29 takes only the verified primary address', async () => {
      const seen = [];
      const client = clientWith({
        [TOKEN]: { access_token: 't' },
        [USER]: { id: 42 },
        [EMAILS]: [
          { email: 'other@x.org', primary: false, verified: true },
          { email: 'me@x.org', primary: true, verified: true }
        ]
      }, seen);
      assert.deepEqual(await client.fetchProfile({ code: 'c', codeVerifier: 'v' }), { githubId: '42', email: 'me@x.org' });
      assert.equal(JSON.parse(seen[0].options.body).code_verifier, 'v');
    });

    it('AC-29 an unverified primary address counts as no address', async () => {
      const client = clientWith({
        [TOKEN]: { access_token: 't' }, [USER]: { id: 42 },
        [EMAILS]: [{ email: 'me@x.org', primary: true, verified: false }]
      });
      assert.equal((await client.fetchProfile({ code: 'c', codeVerifier: 'v' })).email, null);
    });

    it('AC-30 a refused code or a failing request is an error', async () => {
      await assert.rejects(clientWith({ [TOKEN]: { error: 'bad_verification_code' } }).fetchProfile({}), /bad_verification_code/);
      await assert.rejects(clientWith({ [TOKEN]: {} }).fetchProfile({}), /no access token/);
      await assert.rejects(clientWith({}).fetchProfile({}), /status 401/);
    });
  });
});
