const User = require('../models/User');
const Payout = require('../models/Payout');
const WithdrawalService = require('../services/WithdrawalService');
const { NotFoundError } = require('../utils/errors');

/**
 * Get user balance and last withdrawal time
 */
const getUserBalance = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await User.findOne({ userId });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    res.json({
      userId: user.userId,
      name: user.name,
      withdrawableBalance: user.withdrawableBalance,
      lastWithdrawalAt: user.lastWithdrawalAt
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get user payout history
 */
const getUserPayouts = async (req, res, next) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findOne({ userId });
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const payouts = await Payout.find({ userId }).sort({ createdAt: -1 });

    res.json({
      userId,
      totalPayouts: payouts.length,
      payouts
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Initiate withdrawal
 */
const withdraw = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const result = await WithdrawalService.withdraw(userId);

    res.status(201).json({
      message: 'Withdrawal initiated successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUserBalance,
  getUserPayouts,
  withdraw
};
