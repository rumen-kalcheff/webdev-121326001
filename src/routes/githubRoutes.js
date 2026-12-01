const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const github = require('../auth/github');
const authService = require('../services/authService');
const { ForbiddenError } = require('../services/errors');

const FAILED = 'GitHub sign-in failed, try again';

const randomToken = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('base64url');

const refuse = (res, status, error) => res.status(status).render('login', { error, githubEnabled: Boolean(github.getClient()) });

router.get('/api/auth/github', (req, res) => {
  const client = github.getClient();
  if (!client) {
    return refuse(res, 503, 'Sign in with GitHub is not set up');
  }
  // `state` ties the answer to this browser (CSRF); the PKCE verifier ties the code to
  // whoever started the flow, so a stolen code is useless on its own.
  const state = randomToken();
  const codeVerifier = randomToken();
  req.session.oauth = { state, codeVerifier };
  res.redirect(client.authorizeUrl({ state, codeChallenge: sha256(codeVerifier) }));
});

router.get('/api/auth/github/callback', async (req, res, next) => {
  const client = github.getClient();
  const pending = req.session.oauth;
  delete req.session.oauth; // a state is good for one answer only
  const { code, state } = req.query;
  if (!client || !pending || state !== pending.state || typeof code !== 'string') {
    return refuse(res, 400, FAILED);
  }

  let user;
  try {
    const profile = await client.fetchProfile({ code, codeVerifier: pending.codeVerifier });
    user = await authService.signInWithGithub(profile);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return refuse(res, 403, err.message);
    }
    console.error('GitHub sign-in failed:', err);
    return refuse(res, 502, FAILED);
  }

  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = user;
    res.redirect('/labs');
  });
});

module.exports = router;
