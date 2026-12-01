const express = require('express');
const router = express.Router();
const labService = require('../services/labService');
const isAuthenticated = require('./authGuard');
const { sendError, sendPageError } = require('./httpErrors');

router.get('/labs', isAuthenticated, async (req, res) => {
  const labs = await labService.getAllLabs();
  res.render('labs', { labs });
});

router.get('/api/labs', isAuthenticated, async (req, res) => {
  const labs = await labService.getAllLabs();
  res.json(labs);
});

router.post('/api/labs', isAuthenticated, async (req, res) => {
  const { name, room, workstationCount } = req.body;
  try {
    const lab = await labService.addLab(req.session.user, { name, room, workstationCount: Number(workstationCount) });
    res.status(201).json(lab);
  } catch (err) {
    sendError(res, err);
  }
});

router.patch('/api/workstations/:id', isAuthenticated, async (req, res) => {
  try {
    const workstation = await labService.setWorkstationStatus(req.session.user, Number(req.params.id), req.body.inService);
    res.json(workstation);
  } catch (err) {
    sendError(res, err);
  }
});

router.get('/manage', isAuthenticated, async (req, res) => {
  try {
    res.render('manage', { labs: await labService.getLabsForManagement(req.session.user) });
  } catch (err) {
    sendPageError(res, err);
  }
});

module.exports = router;
