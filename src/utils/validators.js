const mongoose = require('mongoose');
const { ValidationError } = require('./errors');

/**
 * Validates MongoDB ObjectId format
 */
const isValidObjectId = (id) => {
  return mongoose.Types.ObjectId.isValid(id);
};

/**
 * Validates sale status values
 */
const isValidSaleStatus = (status) => {
  return ['pending', 'approved', 'rejected'].includes(status);
};

/**
 * Validates payout status values
 */
const isValidPayoutStatus = (status) => {
  return ['PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(status);
};

/**
 * Validates reconciliation status (only approved or rejected)
 */
const isValidReconciliationStatus = (status) => {
  return ['approved', 'rejected'].includes(status);
};

/**
 * Validates required fields in request body
 */
const validateRequired = (body, fields) => {
  const missing = fields.filter(field => !body[field] && body[field] !== 0);
  if (missing.length > 0) {
    throw new ValidationError(`Missing required fields: ${missing.join(', ')}`);
  }
};

module.exports = {
  isValidObjectId,
  isValidSaleStatus,
  isValidPayoutStatus,
  isValidReconciliationStatus,
  validateRequired
};
