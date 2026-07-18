const express = require('express');
const router = express.Router();
const salesController = require('../controllers/salesController');

// POST /api/sales - Create a new sale
router.post('/', salesController.createSale);

// GET /api/sales/:userId - Get all sales for a user
router.get('/:userId', salesController.getUserSales);

module.exports = router;
