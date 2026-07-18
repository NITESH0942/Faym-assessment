# User Payout Management System

A comprehensive Low-Level Design (LLD) implementation for managing user payouts in an affiliate sales system. Built with Node.js, Express, and MongoDB.

## Features

- **Advance Payouts**: Automatic 10% advance on pending sales with idempotency guarantees
- **Admin Reconciliation**: Approve/reject sales with automatic final payout calculation
- **User Withdrawals**: Withdrawal system with 24-hour cooldown restriction
- **Failed Payout Recovery**: Automatic balance restoration for failed/cancelled payouts
- **Audit Trail**: Unified payout ledger tracking all money movements
- **Race-Condition Safe**: Atomic operations prevent double-processing

## Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: MongoDB with Mongoose ODM
- **Testing**: Jest + Supertest + mongodb-memory-server
- **No Frontend**: Pure backend/API implementation

## Project Structure

```
├── src/
│   ├── config/
│   │   └── db.js                    # MongoDB connection
│   ├── models/
│   │   ├── User.js                  # User schema
│   │   ├── Sale.js                  # Sale schema
│   │   └── Payout.js                # Payout schema (unified ledger)
│   ├── services/
│   │   ├── AdvancePayoutService.js  # Advance payout processing
│   │   ├── ReconciliationService.js # Sale reconciliation
│   │   ├── WithdrawalService.js     # Withdrawal with 24h rule
│   │   └── PayoutStatusService.js   # Failed payout recovery
│   ├── controllers/
│   │   ├── salesController.js
│   │   ├── payoutsController.js
│   │   ├── usersController.js
│   │   └── adminController.js
│   ├── routes/
│   │   ├── sales.js
│   │   ├── jobs.js
│   │   ├── users.js
│   │   └── admin.js
│   ├── utils/
│   │   ├── errors.js                # Custom error classes
│   │   └── validators.js            # Input validation
│   └── middleware/
│       └── errorHandler.js          # Global error handler
├── tests/
│   └── api.test.js                  # Comprehensive test suite
├── docs/
│   ├── LLD.md                       # Low-level design document
│   ├── API.md                       # API documentation
│   └── DESIGN_DECISIONS.md          # Trade-offs and rationale
├── app.js                           # Express app setup
├── server.js                        # Server entry point
├── seed.js                          # Seed script
├── package.json
├── .env.example
└── README.md
```

## Setup Instructions

### Prerequisites

- Node.js (v16 or higher)
- MongoDB (v5.0 or higher with replica set for transaction support)

### Installation

1. **Clone the repository**:
```bash
git clone <repository-url>
cd Faym
```

2. **Install dependencies**:
```bash
npm install
```

3. **Configure environment variables**:
```bash
cp .env.example .env
```

Edit `.env` if needed:
```
MONGO_URI=mongodb://localhost:27017/payout-system
PORT=3000
```

4. **Start MongoDB** (if not already running):
```bash
# macOS/Linux
brew services start mongodb-community
# or
sudo systemctl start mongod

# Windows
net start MongoDB
```

5. **Seed the database**:
```bash
npm run seed
```

This creates:
- User: `john_doe`
- 3 pending sales of ₹40 each (total ₹120 pending earnings)

6. **Start the server**:
```bash
npm start
```

Server runs on `http://localhost:3000`

### Running Tests

```bash
npm test
```

Tests use an in-memory MongoDB (no external MongoDB required) and cover:
- Worked example from assignment
- Advance payout idempotency
- 24-hour withdrawal restriction
- Failed payout recovery
- Edge cases (double reconciliation, concurrent requests, etc.)

## Quick Start: Worked Example

This example demonstrates the complete workflow from the assignment: 3 sales of ₹40 each → advance payout → reconciliation → final payout.

### Step 1: Seed the database
```bash
npm run seed
```

Expected output:
```
✓ Created user: john_doe
✓ Created 3 pending sales of ₹40 each
```

### Step 2: Start the server
```bash
npm start
```

### Step 3: Trigger advance payout
```bash
curl -X POST http://localhost:3000/api/jobs/advance-payout \
  -H "Content-Type: application/json" \
  -d '{"userId": "john_doe"}'
```

**Expected response**:
```json
{
  "message": "Advance payout job completed",
  "data": {
    "totalProcessed": 3,
    "totalAmount": 12,
    "sales": [
      { "saleId": "...", "userId": "john_doe", "earning": 40, "advanceAmount": 4 },
      { "saleId": "...", "userId": "john_doe", "earning": 40, "advanceAmount": 4 },
      { "saleId": "...", "userId": "john_doe", "earning": 40, "advanceAmount": 4 }
    ]
  }
}
```

**Result**: ₹12 advance (10% of ₹120)

### Step 4: Check user balance
```bash
curl http://localhost:3000/api/users/john_doe/balance
```

**Expected response**:
```json
{
  "userId": "john_doe",
  "name": "John Doe",
  "withdrawableBalance": 12,
  "lastWithdrawalAt": null
}
```

### Step 5: Get sale IDs for reconciliation
```bash
curl http://localhost:3000/api/sales/john_doe
```

Copy the three `_id` values from the response.

### Step 6: Reconcile sales (1 rejected, 2 approved)

Replace `<saleId1>`, `<saleId2>`, `<saleId3>` with actual IDs:

```bash
# Reject first sale
curl -X POST http://localhost:3000/api/admin/sales/<saleId1>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "rejected"}'

# Approve second sale
curl -X POST http://localhost:3000/api/admin/sales/<saleId2>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "approved"}'

# Approve third sale
curl -X POST http://localhost:3000/api/admin/sales/<saleId3>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "approved"}'
```

**Expected adjustments**:
- Rejected: -₹4 (claw-back of advance)
- Approved 1: +₹36 (₹40 - ₹4 advance)
- Approved 2: +₹36 (₹40 - ₹4 advance)

### Step 7: Check final balance
```bash
curl http://localhost:3000/api/users/john_doe/balance
```

**Expected response**:
```json
{
  "userId": "john_doe",
  "name": "John Doe",
  "withdrawableBalance": 80,
  "lastWithdrawalAt": null
}
```

**Calculation**:
- Advance: +₹12
- Rejected sale: -₹4
- Approved sale 1: +₹36
- Approved sale 2: +₹36
- **Total withdrawable balance: ₹80**
- Note: The assignment refers to "Final Payout = ₹68" which is the sum of post-reconciliation adjustments (-₹4 + ₹36 + ₹36). The user's total received amount is ₹12 (advance) + ₹68 (adjustments) = ₹80.

### Step 8: Initiate withdrawal
```bash
curl -X POST http://localhost:3000/api/users/john_doe/withdraw
```

**Expected response**:
```json
{
  "message": "Withdrawal initiated successfully",
  "data": {
    "userId": "john_doe",
    "amount": 80,
    "payoutId": "...",
    "status": "PENDING"
  }
}
```

### Step 9: Try second withdrawal (should fail)
```bash
curl -X POST http://localhost:3000/api/users/john_doe/withdraw
```

**Expected response** (403 Forbidden):
```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Withdrawal not allowed. Next eligible withdrawal at: 2026-07-19T..."
  }
}
```

### Step 10: View complete payout history
```bash
curl http://localhost:3000/api/users/john_doe/payouts
```

**Expected**: 7 payout records:
- 3 × ADVANCE (₹4 each)
- 3 × FINAL_ADJUSTMENT (-₹4, +₹36, +₹36)
- 1 × WITHDRAWAL (₹80)

## Testing Failed Payout Recovery

This demonstrates what happens when a withdrawal fails:

### Step 1: Simulate payout failure
```bash
# Get the payoutId from the withdrawal response
curl -X POST http://localhost:3000/api/admin/payouts/<payoutId>/status \
  -H "Content-Type: application/json" \
  -d '{"status": "FAILED"}'
```

**Expected response**:
```json
{
  "message": "Payout status updated successfully",
  "data": {
    "payoutId": "...",
    "userId": "john_doe",
    "type": "WITHDRAWAL",
    "amount": 80,
    "previousStatus": "PENDING",
    "newStatus": "FAILED",
    "balanceRestored": true
  }
}
```

### Step 2: Verify balance is restored
```bash
curl http://localhost:3000/api/users/john_doe/balance
```

**Expected**: `withdrawableBalance: 80` (restored)

### Step 3: Withdraw again (after resetting lastWithdrawalAt for demo)
In a real scenario, you'd wait 24 hours. For testing, manually reset:
```javascript
// In MongoDB shell or via API
db.users.updateOne({ userId: 'john_doe' }, { $set: { lastWithdrawalAt: null } })
```

Then withdraw again:
```bash
curl -X POST http://localhost:3000/api/users/john_doe/withdraw
```

**Expected**: Withdrawal succeeds with ₹80

## Testing Idempotency

Run the advance payout job multiple times:

```bash
# First run
curl -X POST http://localhost:3000/api/jobs/advance-payout \
  -H "Content-Type: application/json" \
  -d '{"userId": "john_doe"}'

# Second run (should process 0 sales)
curl -X POST http://localhost:3000/api/jobs/advance-payout \
  -H "Content-Type: application/json" \
  -d '{"userId": "john_doe"}'
```

**Expected**: Second run returns `totalProcessed: 0`, proving no double-payment.

## API Endpoints

See [docs/API.md](docs/API.md) for complete API documentation with all request/response examples.

## Documentation

- [docs/LLD.md](docs/LLD.md) — Low-level design with entity relationships and service responsibilities
- [docs/API.md](docs/API.md) — Complete API documentation with examples
- [docs/DESIGN_DECISIONS.md](docs/DESIGN_DECISIONS.md) — Trade-offs and design rationale

## Key Design Decisions

1. **Unified Payout Ledger**: Single collection for all money movements (ADVANCE, FINAL_ADJUSTMENT, WITHDRAWAL) provides a clean audit trail
2. **Atomic Idempotency**: `findOneAndUpdate` with `{ advancePaid: false }` filter prevents double-processing without external locks
3. **MongoDB Transactions**: Multi-document ACID transactions ensure consistency across Sale, Payout, and User collections
4. **Negative Amounts**: Rejected sales produce negative FINAL_ADJUSTMENT payouts (natural accounting)
5. **24-Hour Rule**: Enforced via `lastWithdrawalAt` timestamp with next-eligible-time in error response

## Edge Cases Handled

✅ Advance payout job runs twice on same sale (no double-pay)  
✅ Reconciling a sale that was never advanced (full earnings payout)  
✅ Reconciling an already-reconciled sale (rejected with CONFLICT error)  
✅ Multiple pending sales reconciled in different batches  
✅ Withdrawal attempted twice within 24 hours (blocked with next-eligible time)  
✅ Withdrawal with zero or negative balance (rejected)  
✅ Payout fails/is cancelled — balance correctly restored  
✅ Concurrent advance payout requests (atomic operations prevent race conditions)  

## Deliverables Checklist

- [x] Low-Level Design (LLD) — see [docs/LLD.md](docs/LLD.md)
- [x] Database schemas with relationships and indexes — see [src/models/](src/models/)
- [x] Class design (services) — see [src/services/](src/services/)
- [x] REST APIs with endpoints — see [docs/API.md](docs/API.md)
- [x] Edge cases and failure scenarios — implemented in services and tested
- [x] Working implementation — this repository
- [x] Design decisions and trade-offs — see [docs/DESIGN_DECISIONS.md](docs/DESIGN_DECISIONS.md)
- [x] Tests covering worked example + edge cases — see [tests/api.test.js](tests/api.test.js)
- [x] README with setup instructions — this file

## License

MIT

## Author

Built as an LLD assignment submission.
