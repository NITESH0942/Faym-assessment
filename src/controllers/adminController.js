const ReconciliationService = require('../services/ReconciliationService');
const PayoutStatusService = require('../services/PayoutStatusService');
const { validateRequired } = require('../utils/validators');

/**
 * Reconcile a sale (admin operation)
 */
const reconcileSale = async (req, res, next) => {
  try {
    validateRequired(req.body, ['status']);
    
    const { saleId } = req.params;
    const { status } = req.body;

    const result = await ReconciliationService.reconcileSale(saleId, status);

    res.json({
      message: 'Sale reconciled successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update payout status (simulates payment gateway webhook)
 */
const updatePayoutStatus = async (req, res, next) => {
  try {
    validateRequired(req.body, ['status']);
    
    const { payoutId } = req.params;
    const { status } = req.body;

    const result = await PayoutStatusService.updatePayoutStatus(payoutId, status);

    res.json({
      message: 'Payout status updated successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  reconcileSale,
  updatePayoutStatus
};
