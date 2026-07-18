const express = require('express');
const router = express.Router();
const payoutsController = require('../controllers/payoutsController');

// POST /api/jobs/advance-payout - Trigger advance payout batch job
router.post('/advance-payout', payoutsController.triggerAdvancePayout);

module.exports = router;
