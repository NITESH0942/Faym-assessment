const express = require('express');
const router = express.Router();
const usersController = require('../controllers/usersController');

// GET /api/users/:userId/balance - Get user balance
router.get('/:userId/balance', usersController.getUserBalance);

// GET /api/users/:userId/payouts - Get user payout history
router.get('/:userId/payouts', usersController.getUserPayouts);

// POST /api/users/:userId/withdraw - Initiate withdrawal
router.post('/:userId/withdraw', usersController.withdraw);

module.exports = router;
