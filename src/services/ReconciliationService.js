const Sale = require('../models/Sale');
const Payout = require('../models/Payout');
const User = require('../models/User');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');

/**
 * ReconciliationService
 * 
 * Handles admin reconciliation of sales (approve/reject).
 * Computes final payout adjustments based on sale status and any advance already paid.
 * 
 * Business rules:
 * - Approved: final adjustment = earnings - advance already paid
 * - Rejected: final adjustment = -(advance already paid) [claw-back]
 * - A sale can only be reconciled once (prevents double-processing)
 */
class ReconciliationService {
  /**
   * Reconcile a sale to approved or rejected status
   * @param {string} saleId - The sale ID to reconcile
   * @param {string} newStatus - 'approved' or 'rejected'
   * @returns {Object} Reconciliation result
   */
  async reconcileSale(saleId, newStatus) {
    // Validate status
    if (!['approved', 'rejected'].includes(newStatus)) {
      throw new ValidationError('Status must be either "approved" or "rejected"');
    }

    // Find the sale
    const sale = await Sale.findById(saleId);
    if (!sale) {
      throw new NotFoundError('Sale not found');
    }

    // Prevent double reconciliation - atomic check
    const updatedSale = await Sale.findOneAndUpdate(
      { _id: saleId, status: 'pending' },
      { 
        $set: { 
          status: newStatus,
          reconciledAt: new Date()
        }
      },
      { returnDocument: 'after' }
    );

    if (!updatedSale) {
      throw new ConflictError(`Sale already reconciled with status: ${sale.status}`);
    }

    // Calculate advance amount already paid
    const advancePaidAmount = sale.advancePaid ? (sale.earning * 0.10) : 0;

    // Compute final adjustment based on new status
    let adjustment;
    if (newStatus === 'approved') {
      // Approved: pay remaining earnings minus advance
      adjustment = sale.earning - advancePaidAmount;
    } else {
      // Rejected: claw back the advance (negative adjustment)
      adjustment = -advancePaidAmount;
    }

    // Create payout record for the adjustment
    const payout = await Payout.create({
      userId: sale.userId,
      type: 'FINAL_ADJUSTMENT',
      amount: adjustment,
      relatedSaleId: sale._id,
      status: 'COMPLETED'
    });

    // Update user's withdrawable balance
    await User.findOneAndUpdate(
      { userId: sale.userId },
      { $inc: { withdrawableBalance: adjustment } }
    );

    return {
      saleId: sale._id,
      userId: sale.userId,
      previousStatus: 'pending',
      newStatus,
      earning: sale.earning,
      advancePaidAmount,
      adjustment,
      payoutId: payout._id
    };
  }
}

module.exports = new ReconciliationService();
