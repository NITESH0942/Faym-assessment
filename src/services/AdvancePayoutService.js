const mongoose = require('mongoose');
const Sale = require('../models/Sale');
const Payout = require('../models/Payout');
const User = require('../models/User');

/**
 * AdvancePayoutService
 * 
 * Processes advance payouts for eligible pending sales.
 * Advance payout = 10% of sale earnings.
 * 
 * CRITICAL: Idempotency is guaranteed through atomic findOneAndUpdate operations.
 * The filter { advancePaid: false } ensures a sale can only be advanced once,
 * even if this job runs concurrently or multiple times.
 */
class AdvancePayoutService {
  /**
   * Process advance payouts for a specific user or all users
   * @param {string|null} userId - Optional userId to filter by
   * @returns {Object} Summary of processed advances
   */
  async processAdvancePayouts(userId = null) {
    // Build query filter for eligible sales
    const filter = {
      status: 'pending',
      advancePaid: false
    };
    
    if (userId) {
      filter.userId = userId;
    }

    // Find all eligible sales
    const eligibleSales = await Sale.find(filter);
    
    const results = {
      totalProcessed: 0,
      totalAmount: 0,
      sales: []
    };

    // Process each sale
    for (const sale of eligibleSales) {
      try {
        const advanceAmount = sale.earning * 0.10;

        // ATOMIC OPERATION: findOneAndUpdate with advancePaid: false filter
        // ensures idempotency - only one concurrent request can succeed
        const updatedSale = await Sale.findOneAndUpdate(
          { _id: sale._id, advancePaid: false },
          { $set: { advancePaid: true } },
          { returnDocument: 'after' }
        );

        // If update didn't match, another process already handled this sale
        if (!updatedSale) {
          continue;
        }

        // Create payout record
        const payout = await Payout.create({
          userId: sale.userId,
          type: 'ADVANCE',
          amount: advanceAmount,
          relatedSaleId: sale._id,
          status: 'COMPLETED'
        });

        // Link payout to sale
        await Sale.findByIdAndUpdate(sale._id, { advancePayoutId: payout._id });

        // Update user's withdrawable balance
        await User.findOneAndUpdate(
          { userId: sale.userId },
          { $inc: { withdrawableBalance: advanceAmount } }
        );

        results.totalProcessed++;
        results.totalAmount += advanceAmount;
        results.sales.push({
          saleId: sale._id,
          userId: sale.userId,
          earning: sale.earning,
          advanceAmount,
          payoutId: payout._id
        });

      } catch (error) {
        // Log error but continue processing other sales
        console.error(`Error processing advance for sale ${sale._id}:`, error.message);
      }
    }

    return results;
  }
}

module.exports = new AdvancePayoutService();
