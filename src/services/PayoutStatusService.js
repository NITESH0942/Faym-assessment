const Payout = require('../models/Payout');
const User = require('../models/User');
const { NotFoundError, ValidationError, ConflictError } = require('../utils/errors');

/**
 * PayoutStatusService
 * 
 * Handles payout status updates (simulating payment gateway webhooks).
 * 
 * Business rules:
 * - If a payout fails/is cancelled/rejected, credit the amount back to user balance
 * - Only PENDING or COMPLETED payouts can be updated to failure states
 * - Prevents double-processing of status updates
 */
class PayoutStatusService {
  /**
   * Update payout status and handle failed payout recovery
   * @param {string} payoutId - The payout ID to update
   * @param {string} newStatus - New status (COMPLETED, FAILED, CANCELLED, REJECTED)
   * @returns {Object} Update result
   */
  async updatePayoutStatus(payoutId, newStatus) {
    // Validate status
    const validStatuses = ['COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'];
    if (!validStatuses.includes(newStatus)) {
      throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`);
    }

    // Find the payout
    const payout = await Payout.findById(payoutId);
    if (!payout) {
      throw new NotFoundError('Payout not found');
    }

    // Prevent updating already-terminal payouts
    const terminalStatuses = ['FAILED', 'CANCELLED', 'REJECTED'];
    if (terminalStatuses.includes(payout.status)) {
      throw new ConflictError(`Payout already in terminal status: ${payout.status}`);
    }

    const previousStatus = payout.status;

    // If payout failed/was cancelled/rejected, credit amount back to user
    if (terminalStatuses.includes(newStatus)) {
      await User.findOneAndUpdate(
        { userId: payout.userId },
        { $inc: { withdrawableBalance: payout.amount } }
      );
    }

    // Update payout status
    await Payout.findByIdAndUpdate(payoutId, { status: newStatus });

    return {
      payoutId: payout._id,
      userId: payout.userId,
      type: payout.type,
      amount: payout.amount,
      previousStatus,
      newStatus,
      balanceRestored: terminalStatuses.includes(newStatus)
    };
  }
}

module.exports = new PayoutStatusService();
