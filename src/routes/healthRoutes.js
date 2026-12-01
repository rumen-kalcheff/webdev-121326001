const express = require('express');
const router = express.Router();
const healthService = require('../services/healthService');

router.get('/health', async (req, res) => {
  if (await healthService.isDatabaseUp()) {
    return res.json({ status: 'ok', db: 'ok' });
  }
  res.status(503).json({ status: 'error', db: 'down' });
});

module.exports = router;
