const Sale = require('../models/Sale');
const { ValidationError } = require('../utils/errors');
const { validateRequired } = require('../utils/validators');

/**
 * Create a new sale
 */
const createSale = async (req, res, next) => {
  try {
    validateRequired(req.body, ['userId', 'brand', 'earning']);

    const { userId, brand, earning } = req.body;

    if (typeof earning !== 'number' || earning < 0) {
      throw new ValidationError('Earning must be a non-negative number');
    }

    const sale = new Sale({ userId, brand, earning });
    await sale.save();

    res.status(201).json({
      message: 'Sale created successfully',
      data: sale
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get all sales for a user
 */
const getUserSales = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const sales = await Sale.find({ userId }).sort({ createdAt: -1 });

    res.json({
      userId,
      totalSales: sales.length,
      sales
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createSale,
  getUserSales
};
