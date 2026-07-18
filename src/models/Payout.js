const mongoose = require('mongoose');

/**
 * Payout Schema
 * Unified ledger for all money movements in the system.
 * 
 * Design decisions:
 * - Unified collection for ADVANCE, FINAL_ADJUSTMENT, and WITHDRAWAL types
 * - Amount can be negative (e.g., claw-backs for rejected sales)
 * - relatedSaleId is nullable (withdrawals don't relate to specific sales)
 * - Status tracks the payout lifecycle: PENDING → COMPLETED/FAILED/CANCELLED/REJECTED
 * - Indexed on userId for fast user payout history queries
 * - Indexed on status for payout status update queries
 */
const payoutSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: ['ADVANCE', 'FINAL_ADJUSTMENT', 'WITHDRAWAL'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  relatedSaleId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Sale',
    default: null
  },
  status: {
    type: String,
    enum: ['PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'],
    default: 'PENDING',
    index: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Payout', payoutSchema);
