const User = require('../models/User');
const Payout = require('../models/Payout');
const { NotFoundError, ForbiddenError, ValidationError } = require('../utils/errors');

/**
 * WithdrawalService
 * 
 * Handles user withdrawal requests with 24-hour restriction.
 * 
 * Business rules:
 * - User can only withdraw once every 24 hours
 * - User must have positive withdrawable balance
 * - Withdrawal creates a PENDING payout record
 */
class WithdrawalService {
  /**
   * Initiate a withdrawal for a user
   * @param {string} userId - The user ID requesting withdrawal
   * @returns {Object} Withdrawal result
   */
  async withdraw(userId) {
    // Find user
    const user = await User.findOne({ userId });
    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Check 24-hour withdrawal restriction
    if (user.lastWithdrawalAt) {
      const hoursSinceLastWithdrawal = 
        (Date.now() - new Date(user.lastWithdrawalAt).getTime()) / (1000 * 60 * 60);
      
      if (hoursSinceLastWithdrawal < 24) {
        const nextEligibleTime = new Date(
          new Date(user.lastWithdrawalAt).getTime() + (24 * 60 * 60 * 1000)
        );
        throw new ForbiddenError(
          `Withdrawal not allowed. Next eligible withdrawal at: ${nextEligibleTime.toISOString()}`
        );
      }
    }

    // Check balance
    if (user.withdrawableBalance <= 0) {
      throw new ValidationError('Insufficient balance for withdrawal');
    }

    const withdrawalAmount = user.withdrawableBalance;

    // Create withdrawal payout record
    const payout = await Payout.create({
      userId: user.userId,
      type: 'WITHDRAWAL',
      amount: withdrawalAmount,
      relatedSaleId: null,
      status: 'PENDING'
    });

    // Update user: reset balance and update last withdrawal time
    await User.findOneAndUpdate(
      { userId: user.userId },
      { 
        $set: { 
          withdrawableBalance: 0,
          lastWithdrawalAt: new Date()
        }
      }
    );

    return {
      userId: user.userId,
      amount: withdrawalAmount,
      payoutId: payout._id,
      status: 'PENDING'
    };
  }
}

module.exports = new WithdrawalService();
