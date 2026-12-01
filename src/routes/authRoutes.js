const express = require('express');
const router = express.Router();
const authService = require('../services/authService');
const github = require('../auth/github');

const loginPage = (error) => ({ error, githubEnabled: Boolean(github.getClient()) });

router.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/labs');
  }
  res.render('login', loginPage(null));
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    const errorMsg = 'Wrong email or password';
    if (req.accepts('html')) {
      return res.status(401).render('login', loginPage(errorMsg));
    } else {
      return res.status(401).json({ error: errorMsg });
    }
  }

  try {
    const user = await authService.login(email, password);
    if (!user) {
      const errorMsg = 'Wrong email or password';
      if (req.accepts('html')) {
        return res.status(401).render('login', loginPage(errorMsg));
      } else {
        return res.status(401).json({ error: errorMsg });
      }
    }

    req.session.regenerate((err) => {
      if (err) {
        console.error('Session regeneration error:', err);
        return res.status(500).json({ error: 'Internal server error' });
      }

      req.session.user = user;
      
      if (req.accepts('html')) {
        res.redirect('/labs');
      } else {
        res.json({ message: 'Login successful', user });
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    if (req.accepts('html')) {
      return res.status(500).render('login', loginPage('Something went wrong on our side, try again in a minute'));
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

module.exports = router;
