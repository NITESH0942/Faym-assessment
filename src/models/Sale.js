const mongoose = require('mongoose');

/**
 * Sale Schema
 * Represents an affiliate sale with tracking for status, earnings, and advance payouts.
 * 
 * Design decisions:
 * - Compound index on {userId, status, advancePaid} optimizes the advance payout job query
 * - advancePaid boolean prevents double-paying advances (idempotency)
 * - advancePayoutId references the Payout collection for audit trail
 * - reconciledAt tracks when admin reconciliation occurred
 */
const saleSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    index: true
  },
  brand: {
    type: String,
    required: true
  },
  earning: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true
  },
  advancePaid: {
    type: Boolean,
    default: false,
    index: true
  },
  advancePayoutId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payout',
    default: null
  },
  reconciledAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

// Compound index for efficient advance payout job queries
saleSchema.index({ userId: 1, status: 1, advancePaid: 1 });

module.exports = mongoose.model('Sale', saleSchema);
