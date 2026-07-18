const mongoose = require('mongoose');

/**
 * User Schema
 * Represents a user in the payout system with their balance and withdrawal tracking.
 * 
 * Design decisions:
 * - userId is a unique string (not ObjectId) for easier reference in APIs
 * - withdrawableBalance tracks the current available balance for withdrawal
 * - lastWithdrawalAt enforces the 24-hour withdrawal restriction
 */
const userSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  name: {
    type: String,
    required: true
  },
  withdrawableBalance: {
    type: Number,
    default: 0,
    min: 0
  },
  lastWithdrawalAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('User', userSchema);
