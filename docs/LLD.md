# Low-Level Design (LLD) — User Payout Management System

## Overview

This document describes the low-level design of a User Payout Management System for affiliate sales. The system handles advance payouts (10% of pending earnings), admin reconciliation (approve/reject), final payout calculations, user withdrawals with 24-hour restrictions, and failed payout recovery.

## Entities

### 1. User
**Responsibility**: Represents a user/affiliate in the system with balance tracking and withdrawal restrictions.

**Fields**:
- `userId` (String, unique): User identifier
- `name` (String): User's display name
- `withdrawableBalance` (Number, default: 0): Current balance available for withdrawal
- `lastWithdrawalAt` (Date, nullable): Timestamp of last withdrawal (for 24-hour restriction)

**Indexes**:
- `userId` (unique): Fast user lookups

### 2. Sale
**Responsibility**: Represents an affiliate sale with earnings, status tracking, and advance payout state.

**Fields**:
- `userId` (String): Reference to user
- `brand` (String): Brand associated with the sale
- `earning` (Number): Sale earnings amount
- `status` (Enum: pending/approved/rejected): Current sale status
- `advancePaid` (Boolean, default: false): Whether advance payout was processed (idempotency flag)
- `advancePayoutId` (ObjectId, nullable): Reference to advance payout record
- `reconciledAt` (Date, nullable): When admin reconciliation occurred

**Indexes**:
- `userId`: Fast user sales queries
- `status`: Filter by sale status
- `advancePaid`: Filter for advance payout eligibility
- Compound: `{ userId, status, advancePaid }`: Optimizes advance payout job queries

### 3. Payout
**Responsibility**: Unified ledger for all money movements (advances, adjustments, withdrawals).

**Fields**:
- `userId` (String): Reference to user
- `type` (Enum: ADVANCE/FINAL_ADJUSTMENT/WITHDRAWAL): Type of payout
- `amount` (Number): Payout amount (can be negative for claw-backs)
- `relatedSaleId` (ObjectId, nullable): Reference to related sale (null for withdrawals)
- `status` (Enum: PENDING/COMPLETED/FAILED/CANCELLED/REJECTED): Payout lifecycle status
- `createdAt` (Date): Auto-generated timestamp

**Indexes**:
- `userId`: Fast user payout history queries
- `status`: Filter payouts by status

## Entity Relationships

```mermaid
erDiagram
    USER ||--o{ SALE : has
    USER ||--o{ PAYOUT : has
    SALE ||--o| PAYOUT : "advance payout"
    SALE ||--o| PAYOUT : "final adjustment"
    
    USER {
        string userId PK
        string name
        number withdrawableBalance
        date lastWithdrawalAt
    }
    
    SALE {
        ObjectId _id PK
        string userId FK
        string brand
        number earning
        string status
        boolean advancePaid
        ObjectId advancePayoutId FK
        date reconciledAt
    }
    
    PAYOUT {
        ObjectId _id PK
        string userId FK
        string type
        number amount
        ObjectId relatedSaleId FK
        string status
        date createdAt
    }
```

## Service Layer

### 1. AdvancePayoutService
**Responsibility**: Process advance payouts for eligible pending sales.

**Key Operations**:
- `processAdvancePayouts(userId?)`: Batch process advance payouts

**Business Rules**:
- Advance = 10% of sale earnings
- Only pending sales with `advancePaid = false` are eligible
- **Idempotency**: Uses atomic `findOneAndUpdate` with `{ advancePaid: false }` filter to prevent double-processing
- Creates Payout record (type=ADVANCE, status=COMPLETED)
- Increments user's `withdrawableBalance`
- Uses MongoDB transactions for consistency

**Idempotency Strategy**:
```javascript
// Atomic operation - only one concurrent request can succeed
Sale.findOneAndUpdate(
  { _id: saleId, advancePaid: false },  // Filter prevents double-processing
  { $set: { advancePaid: true, advancePayoutId: payoutId } }
)
```

### 2. ReconciliationService
**Responsibility**: Handle admin reconciliation of sales (approve/reject).

**Key Operations**:
- `reconcileSale(saleId, newStatus)`: Reconcile a sale and compute final adjustment

**Business Rules**:
- **Approved**: `adjustment = earnings - advancePaidAmount`
- **Rejected**: `adjustment = -advancePaidAmount` (claw-back)
- Prevents double reconciliation (rejects if status ≠ pending)
- Creates Payout record (type=FINAL_ADJUSTMENT)
- Updates user's `withdrawableBalance` (can increase or decrease)
- Uses MongoDB transactions

### 3. WithdrawalService
**Responsibility**: Handle user withdrawal requests with 24-hour restriction.

**Key Operations**:
- `withdraw(userId)`: Initiate withdrawal for user's full balance

**Business Rules**:
- Enforces 24-hour cooldown between withdrawals
- Requires positive balance (> 0)
- Creates Payout record (type=WITHDRAWAL, status=PENDING)
- Sets user's `withdrawableBalance = 0`
- Updates `lastWithdrawalAt` timestamp
- Returns next eligible withdrawal time if blocked

### 4. PayoutStatusService
**Responsibility**: Handle payout status updates (simulates payment gateway webhooks).

**Key Operations**:
- `updatePayoutStatus(payoutId, newStatus)`: Update payout status and handle recovery

**Business Rules**:
- **FAILED/CANCELLED/REJECTED**: Credits amount back to user's `withdrawableBalance`
- **COMPLETED**: Just marks as completed
- Prevents updating already-terminal payouts
- Uses MongoDB transactions

## Data Flow Examples

### Example 1: Advance Payout Flow

```
1. Cron/Job triggers POST /api/jobs/advance-payout
2. AdvancePayoutService queries: Sale.find({ status: 'pending', advancePaid: false })
3. For each eligible sale:
   a. Start transaction
   b. Create Payout (type=ADVANCE, amount=10% of earning)
   c. Atomic update: Sale.findOneAndUpdate({ _id, advancePaid: false }, ...)
   d. Update User.withdrawableBalance += advance
   e. Commit transaction
4. Return summary of processed sales
```

### Example 2: Reconciliation Flow

```
1. Admin triggers POST /api/admin/sales/:saleId/reconcile { status: 'approved' }
2. ReconciliationService:
   a. Fetch sale, verify status === 'pending'
   b. Calculate advancePaidAmount (if advancePaid, then 10% of earning, else 0)
   c. Compute adjustment:
      - Approved: earning - advancePaidAmount
      - Rejected: -advancePaidAmount
   d. Start transaction
   e. Create Payout (type=FINAL_ADJUSTMENT, amount=adjustment)
   f. Update Sale.status, Sale.reconciledAt
   g. Update User.withdrawableBalance += adjustment
   h. Commit transaction
3. Return reconciliation details
```

### Example 3: Failed Payout Recovery

```
1. Payment gateway webhook: POST /api/admin/payouts/:payoutId/status { status: 'FAILED' }
2. PayoutStatusService:
   a. Fetch payout, verify not already terminal
   b. Start transaction
   c. Update User.withdrawableBalance += payout.amount (restore balance)
   d. Update Payout.status = 'FAILED'
   e. Commit transaction
3. User can now withdraw again (after 24h cooldown)
```

## Concurrency & Race Condition Handling

### Advance Payout Idempotency
**Problem**: Multiple concurrent job executions could double-pay advances.

**Solution**: Atomic `findOneAndUpdate` with conditional filter:
```javascript
const updated = await Sale.findOneAndUpdate(
  { _id: saleId, advancePaid: false },  // Only matches if not yet advanced
  { $set: { advancePaid: true, advancePayoutId } }
);
if (!updated) {
  // Another process already handled this sale
  return;
}
```

**Why it works**: MongoDB's atomic operations guarantee that only one concurrent request will match the filter and succeed. No external locks needed.

### Double Reconciliation Prevention
**Problem**: Admin might accidentally reconcile the same sale twice.

**Solution**: Check sale status before processing:
```javascript
if (sale.status !== 'pending') {
  throw new ConflictError('Sale already reconciled');
}
```

## Transaction Strategy

All multi-document writes use MongoDB transactions (requires replica set):
```javascript
const session = await mongoose.startSession();
session.startTransaction();
try {
  await Payout.create([{ ... }], { session });
  await Sale.updateOne({ ... }, { session });
  await User.updateOne({ ... }, { session });
  await session.commitTransaction();
} catch (error) {
  await session.abortTransaction();
  throw error;
} finally {
  session.endSession();
}
```

**Trade-off**: Transactions require a MongoDB replica set. For single-node deployments, we'd need to implement compensating transactions or accept eventual consistency.

## Error Handling Strategy

### Custom Error Classes
- `AppError`: Base class with statusCode and code
- `NotFoundError` (404): Resource not found
- `ValidationError` (400): Invalid input
- `ConflictError` (409): Resource conflict (e.g., double reconciliation)
- `ForbiddenError` (403): Action not allowed (e.g., 24-hour restriction)

### Global Error Middleware
All errors are caught and transformed into structured responses:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Missing required fields: userId, brand"
  }
}
```

## Scalability Considerations

### Current Design
- Synchronous API endpoints for simplicity
- Direct MongoDB transactions
- Suitable for small to medium scale (< 1000 concurrent users)

### Production Enhancements
1. **Queue-based advance payout job**: Use Bull/Redis queue instead of synchronous endpoint
2. **Distributed locking**: Redis-based locks for additional safety (though MongoDB atomics are sufficient)
3. **Sharding**: Shard by `userId` for horizontal scaling
4. **Caching**: Cache user balance in Redis with write-through
5. **Event sourcing**: Emit events for payout state changes (audit trail, notifications)
6. **Idempotency keys**: Add idempotency keys to API requests for retry safety

## Testing Strategy

Tests use `mongodb-memory-server` with replica set for transaction support:
- **Worked example**: Validates the assignment's reference scenario
- **Idempotency**: Verifies double-execution safety
- **Concurrency**: Fires parallel requests to test atomic operations
- **Edge cases**: 24-hour restrictions, failed payouts, double reconciliation
- **Validation**: Input validation and error handling
