const AdvancePayoutService = require('../services/AdvancePayoutService');

/**
 * Trigger advance payout batch job
 */
const triggerAdvancePayout = async (req, res, next) => {
  try {
    const { userId } = req.body;
    const result = await AdvancePayoutService.processAdvancePayouts(userId);

    res.json({
      message: 'Advance payout job completed',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  triggerAdvancePayout
};
