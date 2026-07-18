# API Documentation — User Payout Management System

## Base URL
```
http://localhost:3000
```

## Common Response Format

### Success Response
```json
{
  "message": "Operation completed successfully",
  "data": { ... }
}
```

### Error Response
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message"
  }
}
```

### Error Codes
- `VALIDATION_ERROR` (400): Invalid input data
- `NOT_FOUND` (404): Resource not found
- `FORBIDDEN` (403): Action not allowed (e.g., 24-hour restriction)
- `CONFLICT` (409): Resource conflict (e.g., double reconciliation)
- `INTERNAL_ERROR` (500): Unexpected server error

---

## Endpoints

### Sales Management

#### Create Sale
Create a new sale in the system.

**Endpoint**: `POST /api/sales`

**Request Body**:
```json
{
  "userId": "john_doe",
  "brand": "brand_1",
  "earning": 40
}
```

**Response** (201):
```json
{
  "message": "Sale created successfully",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "userId": "john_doe",
    "brand": "brand_1",
    "earning": 40,
    "status": "pending",
    "advancePaid": false,
    "advancePayoutId": null,
    "reconciledAt": null,
    "createdAt": "2026-07-18T10:00:00.000Z",
    "updatedAt": "2026-07-18T10:00:00.000Z"
  }
}
```

**Error Cases**:
- 400: Missing required fields (userId, brand, earning)
- 400: Invalid earning value (must be non-negative number)

---

#### Get User Sales
Retrieve all sales for a specific user.

**Endpoint**: `GET /api/sales/:userId`

**Response** (200):
```json
{
  "userId": "john_doe",
  "totalSales": 3,
  "sales": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "userId": "john_doe",
      "brand": "brand_1",
      "earning": 40,
      "status": "pending",
      "advancePaid": true,
      "advancePayoutId": "507f1f77bcf86cd799439012",
      "reconciledAt": null,
      "createdAt": "2026-07-18T10:00:00.000Z",
      "updatedAt": "2026-07-18T10:05:00.000Z"
    }
  ]
}
```

---

### Advance Payout Job

#### Trigger Advance Payout
Process advance payouts for eligible pending sales. In production, this would be a cron job; exposed as an endpoint for testing/demo purposes.

**Endpoint**: `POST /api/jobs/advance-payout`

**Request Body** (optional):
```json
{
  "userId": "john_doe"
}
```
If `userId` is omitted, processes all users.

**Response** (200):
```json
{
  "message": "Advance payout job completed",
  "data": {
    "totalProcessed": 3,
    "totalAmount": 12,
    "sales": [
      {
        "saleId": "507f1f77bcf86cd799439011",
        "userId": "john_doe",
        "earning": 40,
        "advanceAmount": 4,
        "payoutId": "507f1f77bcf86cd799439012"
      },
      {
        "saleId": "507f1f77bcf86cd799439013",
        "userId": "john_doe",
        "earning": 40,
        "advanceAmount": 4,
        "payoutId": "507f1f77bcf86cd799439014"
      },
      {
        "saleId": "507f1f77bcf86cd799439015",
        "userId": "john_doe",
        "earning": 40,
        "advanceAmount": 4,
        "payoutId": "507f1f77bcf86cd799439016"
      }
    ]
  }
}
```

**Idempotency**: Running this endpoint multiple times on the same sales will not double-pay. Only sales with `advancePaid: false` are processed.

---

### Admin Operations

#### Reconcile Sale
Admin approves or rejects a sale, computing the final payout adjustment.

**Endpoint**: `POST /api/admin/sales/:saleId/reconcile`

**Request Body**:
```json
{
  "status": "approved"
}
```
Status must be either `"approved"` or `"rejected"`.

**Response** (200):
```json
{
  "message": "Sale reconciled successfully",
  "data": {
    "saleId": "507f1f77bcf86cd799439011",
    "userId": "john_doe",
    "previousStatus": "pending",
    "newStatus": "approved",
    "earning": 40,
    "advancePaidAmount": 4,
    "adjustment": 36,
    "payoutId": "507f1f77bcf86cd799439017"
  }
}
```

**Business Logic**:
- **Approved**: `adjustment = earning - advancePaidAmount` (e.g., ₹40 - ₹4 = ₹36)
- **Rejected**: `adjustment = -advancePaidAmount` (e.g., -₹4 claw-back)

**Error Cases**:
- 400: Invalid status value
- 404: Sale not found
- 409: Sale already reconciled

---

#### Update Payout Status
Simulates payment gateway webhook for payout status updates.

**Endpoint**: `POST /api/admin/payouts/:payoutId/status`

**Request Body**:
```json
{
  "status": "FAILED"
}
```
Status must be one of: `"COMPLETED"`, `"FAILED"`, `"CANCELLED"`, `"REJECTED"`.

**Response** (200):
```json
{
  "message": "Payout status updated successfully",
  "data": {
    "payoutId": "507f1f77bcf86cd799439018",
    "userId": "john_doe",
    "type": "WITHDRAWAL",
    "amount": 80,
    "previousStatus": "PENDING",
    "newStatus": "FAILED",
    "balanceRestored": true
  }
}
```

**Behavior**:
- **FAILED/CANCELLED/REJECTED**: Credits `amount` back to user's `withdrawableBalance`
- **COMPLETED**: Just marks as completed (no balance change)

**Error Cases**:
- 400: Invalid status value
- 404: Payout not found
- 409: Payout already in terminal status

---

### User Operations

#### Get User Balance
Retrieve user's current withdrawable balance and last withdrawal time.

**Endpoint**: `GET /api/users/:userId/balance`

**Response** (200):
```json
{
  "userId": "john_doe",
  "name": "John Doe",
  "withdrawableBalance": 80,
  "lastWithdrawalAt": "2026-07-18T10:00:00.000Z"
}
```

**Error Cases**:
- 404: User not found

---

#### Get User Payouts
Retrieve full payout history (audit trail) for a user.

**Endpoint**: `GET /api/users/:userId/payouts`

**Response** (200):
```json
{
  "userId": "john_doe",
  "totalPayouts": 7,
  "payouts": [
    {
      "_id": "507f1f77bcf86cd799439018",
      "userId": "john_doe",
      "type": "WITHDRAWAL",
      "amount": 80,
      "relatedSaleId": null,
      "status": "COMPLETED",
      "createdAt": "2026-07-18T11:00:00.000Z"
    },
    {
      "_id": "507f1f77bcf86cd799439017",
      "userId": "john_doe",
      "type": "FINAL_ADJUSTMENT",
      "amount": 36,
      "relatedSaleId": "507f1f77bcf86cd799439011",
      "status": "COMPLETED",
      "createdAt": "2026-07-18T10:30:00.000Z"
    },
    {
      "_id": "507f1f77bcf86cd799439012",
      "userId": "john_doe",
      "type": "ADVANCE",
      "amount": 4,
      "relatedSaleId": "507f1f77bcf86cd799439011",
      "status": "COMPLETED",
      "createdAt": "2026-07-18T10:05:00.000Z"
    }
  ]
}
```

**Error Cases**:
- 404: User not found

---

#### Initiate Withdrawal
User initiates withdrawal of their current balance.

**Endpoint**: `POST /api/users/:userId/withdraw`

**Response** (201):
```json
{
  "message": "Withdrawal initiated successfully",
  "data": {
    "userId": "john_doe",
    "amount": 80,
    "payoutId": "507f1f77bcf86cd799439018",
    "status": "PENDING"
  }
}
```

**Error Cases**:
- 400: Insufficient balance (balance ≤ 0)
- 403: Withdrawal blocked (within 24-hour cooldown)
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "Withdrawal not allowed. Next eligible withdrawal at: 2026-07-19T10:00:00.000Z"
    }
  }
  ```
- 404: User not found

---

### Health Check

#### Health Check
Verify the API is running.

**Endpoint**: `GET /health`

**Response** (200):
```json
{
  "status": "OK",
  "timestamp": "2026-07-18T10:00:00.000Z"
}
```

---

## Complete Workflow Example

### Scenario: 3 sales of ₹40 each (from assignment)

**1. Seed data** (3 pending sales):
```bash
npm run seed
```

**2. Trigger advance payout**:
```bash
curl -X POST http://localhost:3000/api/jobs/advance-payout \
  -H "Content-Type: application/json" \
  -d '{"userId": "john_doe"}'
```
Result: ₹12 advance (3 × ₹4)

**3. Check balance**:
```bash
curl http://localhost:3000/api/users/john_doe/balance
```
Result: `withdrawableBalance: 12`

**4. Reconcile sales** (1 rejected, 2 approved):
```bash
# Get sale IDs from GET /api/sales/john_doe
curl -X POST http://localhost:3000/api/admin/sales/<saleId1>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "rejected"}'

curl -X POST http://localhost:3000/api/admin/sales/<saleId2>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "approved"}'

curl -X POST http://localhost:3000/api/admin/sales/<saleId3>/reconcile \
  -H "Content-Type: application/json" \
  -d '{"status": "approved"}'
```

**5. Check final balance**:
```bash
curl http://localhost:3000/api/users/john_doe/balance
```
Result: `withdrawableBalance: 80`
- Advance: +₹12
- Rejected: -₹4 (claw-back)
- Approved 1: +₹36 (₹40 - ₹4)
- Approved 2: +₹36 (₹40 - ₹4)
- **Total: ₹80**

**6. Withdraw**:
```bash
curl -X POST http://localhost:3000/api/users/john_doe/withdraw
```
Result: Withdrawal of ₹80 initiated

**7. View payout history**:
```bash
curl http://localhost:3000/api/users/john_doe/payouts
```
Result: 7 payout records (3 advances + 3 final adjustments + 1 withdrawal)
