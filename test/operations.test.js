const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const request = require('supertest');
const app = require('../src/app');
const healthService = require('../src/services/healthService');
const healthRepository = require('../src/data/healthRepository');
const { findMissing } = require('../src/config');
const { resetDb } = require('./helpers');

describe('Production basics', () => {
  const originalPing = healthRepository.ping;
  let log;
  const originalError = console.error;

  beforeEach(async () => {
    await resetDb();
    log = [];
    console.error = (...args) => log.push(args.map(String).join(' '));
  });

  afterEach(() => {
    healthRepository.ping = originalPing;
    console.error = originalError;
  });

  describe('health', () => {
    it('AC-26 /health answers 200 when the database answers, without a session cookie', async () => {
      const res = await request(app).get('/health');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { status: 'ok', db: 'ok' });
      assert.equal(res.headers['set-cookie'], undefined);
    });

    it('AC-26 /health answers 503 when the database fails and logs why', async () => {
      healthRepository.ping = async () => { throw Object.assign(new Error(''), { code: 'ECONNREFUSED' }); };
      const res = await request(app).get('/health');
      assert.equal(res.status, 503);
      assert.deepEqual(res.body, { status: 'error', db: 'down' });
      assert.match(log.join('\n'), /ECONNREFUSED/);
    });

    it('AC-26 a database that does not answer in time counts as down', async () => {
      healthRepository.ping = () => new Promise(() => {});
      assert.equal(await healthService.isDatabaseUp({ timeoutMs: 20 }), false);
      assert.match(log.join('\n'), /No answer within 20 ms/);
    });
  });

  describe('errors', () => {
    const noStack = (res) => assert.doesNotMatch(res.text, /node_modules|\.js:\d+|\bat /);

    it('AC-27 a page that does not exist gets one line, not a stack trace', async () => {
      const res = await request(app).get('/no-such-page');
      assert.equal(res.status, 404);
      assert.deepEqual(res.body, { error: 'Not found' });
    });

    it('AC-27 broken JSON gets 400 and one sentence; the details go to the log', async () => {
      const res = await request(app).post('/api/bookings').set('content-type', 'application/json').send('{"title": 12');
      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: 'The request body is not valid JSON' });
      noStack(res);
      assert.match(log.join('\n'), /SyntaxError/);
    });

    it('AC-27 a body that is too large gets a 4xx status and one sentence', async () => {
      const res = await request(app).post('/api/bookings').send({ text: 'x'.repeat(200000) });
      assert.equal(res.status, 413);
      assert.deepEqual(res.body, { error: 'The request could not be read' });
    });

    it('AC-27 an unexpected failure gets 500 and one sentence, without the cause', async () => {
      const labService = require('../src/services/labService');
      const original = labService.getAllLabs;
      labService.getAllLabs = async () => { throw new Error('secret detail'); };
      try {
        const agent = request.agent(app);
        await agent.post('/login').send({ email: 'student@example.com', password: 'password123' });
        const res = await agent.get('/labs');
        assert.equal(res.status, 500);
        assert.deepEqual(res.body, { error: 'Internal server error' });
        assert.match(log.join('\n'), /secret detail/);
      } finally {
        labService.getAllLabs = original;
      }
    });

    it('AC-27 a signed-in write without any body is refused, not a crash', async () => {
      const agent = request.agent(app);
      await agent.post('/login').send({ email: 'student@example.com', password: 'password123' });
      assert.equal((await agent.post('/api/bookings')).status, 404);
    });
  });

  describe('required variables', () => {
    const complete = { DATABASE_URL: 'postgres://x', SESSION_SECRET: 'y' };

    it('AC-28 a missing or empty required variable is named', () => {
      assert.equal(findMissing(complete), null);
      assert.equal(findMissing({ ...complete, SESSION_SECRET: '' }), 'SESSION_SECRET');
      assert.equal(findMissing({ SESSION_SECRET: 'y' }), 'DATABASE_URL');
    });

    it('AC-28 once GitHub sign-in has a client id, its secret and the public address are required', () => {
      const withId = { ...complete, GITHUB_CLIENT_ID: 'id' };
      assert.equal(findMissing(withId), 'GITHUB_CLIENT_SECRET');
      assert.equal(findMissing({ ...withId, GITHUB_CLIENT_SECRET: 's' }), 'PUBLIC_BASE_URL');
    });

    it('AC-28 the app stops at startup and the last line names the variable', () => {
      assert.throws(
        () => execFileSync(process.execPath, [path.join(__dirname, '../src/index.js')], {
          env: { ...process.env, SESSION_SECRET: '' }, encoding: 'utf8', stdio: 'pipe', timeout: 10000
        }),
        (err) => err.status === 1 && err.stderr.trim().split('\n').pop() === 'missing SESSION_SECRET: see .env.example'
      );
    });
  });
});
