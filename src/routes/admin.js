const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');

// POST /api/admin/sales/:saleId/reconcile - Reconcile a sale
router.post('/sales/:saleId/reconcile', adminController.reconcileSale);

// POST /api/admin/payouts/:payoutId/status - Update payout status
router.post('/payouts/:payoutId/status', adminController.updatePayoutStatus);

module.exports = router;
