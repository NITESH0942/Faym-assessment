# Design Decisions & Trade-offs

## 1. Unified Payout Ledger vs. Separate Collections

### Decision
Use a single `Payout` collection for all money movements (ADVANCE, FINAL_ADJUSTMENT, WITHDRAWAL) instead of separate collections.

### Rationale
**Pros**:
- **Audit trail**: Single source of truth for all financial transactions
- **Simplified queries**: One query to get complete payout history
- **Consistent status tracking**: All payouts follow the same lifecycle (PENDING → COMPLETED/FAILED)
- **Easier reporting**: Aggregation across all payout types is straightforward

**Cons**:
- **Larger collection**: All payouts in one place (mitigated by proper indexing)
- **Type-specific logic**: Need conditional logic based on payout type

**Alternative considered**: Separate `Advance`, `Adjustment`, and `Withdrawal` collections. This would make queries simpler but complicate audit trails and require duplicating status tracking logic.

### When to reconsider
If the system grows to handle millions of payouts and type-specific queries become the norm, consider sharding the unified collection by `type` or splitting into separate collections with a shared base schema.

---

## 2. Idempotency Strategy for Advance Payouts

### Decision
Use MongoDB's atomic `findOneAndUpdate` with a conditional filter (`{ advancePaid: false }`) to guarantee idempotency.

### Implementation
```javascript
const updated = await Sale.findOneAndUpdate(
  { _id: saleId, advancePaid: false },  // Atomic filter
  { $set: { advancePaid: true, advancePayoutId: payoutId } }
);
if (!updated) {
  // Another process already handled this sale
  return;
}
```

### Rationale
**Pros**:
- **Race-condition safe**: MongoDB's atomic operations guarantee only one concurrent request succeeds
- **No external dependencies**: Doesn't require Redis or distributed locks
- **Simple**: Single database operation, no complex locking logic
- **Efficient**: No need to acquire/release locks

**Cons**:
- **Limited to single-document operations**: For multi-document updates, we still need transactions
- **Boolean flag**: Requires maintaining an `advancePaid` flag on the Sale document

**Alternative considered**: 
1. **Redis distributed locks**: More complex, requires Redis infrastructure, but works across multiple services
2. **Idempotency keys in API requests**: Good for HTTP-level idempotency, but doesn't prevent internal race conditions
3. **Database unique constraints**: Could add a unique index on `(saleId, payoutType)`, but less flexible

### Why this works
MongoDB's `findOneAndUpdate` is atomic at the document level. When multiple processes try to update the same document with the filter `{ advancePaid: false }`, only one will match and succeed. The others will return `null`, indicating the operation was already performed.

### When to reconsider
If you need to coordinate across multiple microservices or have more complex multi-step operations, consider adding Redis-based distributed locks or implementing a saga pattern.

---

## 3. MongoDB Transactions

### Decision
Use MongoDB multi-document transactions for operations that span multiple collections (Sale + Payout + User).

### Rationale
**Pros**:
- **ACID guarantees**: Ensures consistency across multiple collections
- **Rollback on failure**: If any operation fails, all changes are reverted
- **Simplifies error handling**: No need for manual compensating transactions

**Cons**:
- **Requires replica set**: Transactions only work with MongoDB replica sets, not standalone instances
- **Performance overhead**: Transactions are slower than single-document operations
- **Limited to 16MB**: Transaction size limit

**Alternative considered**: 
1. **Eventual consistency**: Accept that intermediate states may be inconsistent, use background jobs to reconcile
2. **Compensating transactions**: Manually implement rollback logic (complex, error-prone)

### Trade-off
We chose strong consistency over performance and deployment flexibility. For a financial system handling payouts, consistency is more important than raw speed.

### When to reconsider
- If you need to support standalone MongoDB instances (no replica set)
- If transaction performance becomes a bottleneck
- If you're scaling to millions of operations per second

In those cases, consider:
- **Event sourcing**: Emit events for state changes, rebuild state from event log
- **CQRS (Command Query Responsibility Segregation)**: Separate write and read models
- **Saga pattern**: Coordinate distributed transactions with compensating actions

---

## 4. Negative Amounts for Claw-backs

### Decision
Use negative amounts in the `Payout` collection to represent claw-backs (e.g., rejected sales).

### Example
```javascript
// Rejected sale with ₹4 advance already paid
{
  type: 'FINAL_ADJUSTMENT',
  amount: -4,  // Claw-back
  relatedSaleId: '...'
}
```

### Rationale
**Pros**:
- **Natural accounting**: Follows double-entry bookkeeping principles
- **Simple aggregation**: Sum all payouts to get net balance
- **Clear audit trail**: Negative amounts clearly indicate claw-backs
- **Simplifies balance calculation**: `withdrawableBalance = sum(all payouts) - sum(all withdrawals)`

**Cons**:
- **Counterintuitive**: Some developers may find negative amounts confusing
- **Requires careful validation**: Must ensure negative amounts are only used where appropriate

**Alternative considered**: 
1. **Separate claw-back field**: Add a `clawBackAmount` field, but this complicates the schema
2. **Separate collection**: Create a `ClawBack` collection, but fragments the audit trail

### When to reconsider
If the system needs to support more complex financial operations (partial refunds, chargebacks, etc.), consider implementing a full double-entry accounting system with debit/credit entries.

---

## 5. 24-Hour Withdrawal Restriction

### Decision
Store `lastWithdrawalAt` timestamp on the User document and enforce the 24-hour rule in the application layer.

### Implementation
```javascript
if (user.lastWithdrawalAt) {
  const hoursSinceLastWithdrawal = 
    (Date.now() - new Date(user.lastWithdrawalAt).getTime()) / (1000 * 60 * 60);
  if (hoursSinceLastWithdrawal < 24) {
    throw new ForbiddenError('Withdrawal not allowed...');
  }
}
```

### Rationale
**Pros**:
- **Simple**: Single timestamp comparison
- **Flexible**: Easy to change the restriction period
- **User-friendly**: Return next eligible withdrawal time in error message

**Cons**:
- **Application-level enforcement**: Relies on application code, not database constraints
- **Time zone issues**: Must use UTC timestamps consistently

**Alternative considered**: 
1. **Database-level trigger**: Enforce in MongoDB, but less flexible and harder to test
2. **Rate limiting middleware**: Use Redis to track withdrawal attempts, but adds complexity

### When to reconsider
If you need to support multiple restriction policies (e.g., daily, weekly, monthly limits), consider implementing a more flexible rate-limiting system using Redis or a dedicated rate-limiting service.

---

## 6. Synchronous API for Advance Payout Job

### Decision
Expose the advance payout job as a synchronous HTTP endpoint (`POST /api/jobs/advance-payout`).

### Rationale
**Pros**:
- **Simple to test**: Can trigger via curl/Postman
- **Immediate feedback**: Returns results synchronously
- **Easy to demo**: No need to set up a job scheduler

**Cons**:
- **Blocking**: Long-running job blocks the HTTP connection
- **Not production-ready**: Real systems use cron jobs or task queues
- **Scalability**: Synchronous processing doesn't scale well

### Production recommendation
In production, replace this with:
1. **Cron job**: Schedule to run periodically (e.g., hourly)
2. **Task queue**: Use Bull/Redis queue for asynchronous processing
3. **Worker processes**: Separate workers to process the queue

Example with Bull:
```javascript
const advancePayoutQueue = new Bull('advance-payout', { redis: { host: 'localhost' } });

// Cron job adds to queue every hour
cron.schedule('0 * * * *', () => {
  advancePayoutQueue.add({ userId: null });
});

// Worker processes queue
advancePayoutQueue.process(async (job) => {
  await AdvancePayoutService.processAdvancePayouts(job.data.userId);
});
```

### When to reconsider
Always reconsider for production. The synchronous endpoint is only for testing/demo purposes.

---

## 7. Schema Design: String userId vs. ObjectId

### Decision
Use `String` for `userId` instead of MongoDB's `ObjectId`.

### Rationale
**Pros**:
- **Human-readable**: Easier for debugging and API usage
- **External integration**: Easier to integrate with external systems that use string IDs
- **No ObjectId parsing**: Simpler API validation

**Cons**:
- **Larger storage**: Strings take more space than ObjectIds
- **No automatic generation**: Must generate unique IDs manually (if needed)
- **No timestamp**: ObjectIds embed creation timestamp, strings don't

### When to reconsider
If you need:
- Automatic ID generation
- Smaller storage footprint
- Built-in timestamp tracking

Then use ObjectId. For this system, we prioritized readability and external integration.

---

## 8. Error Handling Strategy

### Decision
Use custom error classes (`AppError`, `NotFoundError`, `ValidationError`, etc.) with a global error-handling middleware.

### Rationale
**Pros**:
- **Structured errors**: Consistent error format across the API
- **Type safety**: Can catch specific error types
- **Separation of concerns**: Services throw errors, middleware formats responses
- **Easy to extend**: Add new error types as needed

**Cons**:
- **Boilerplate**: Need to define error classes
- **Learning curve**: New developers must understand the error hierarchy

**Alternative considered**: 
1. **Plain Error objects**: Simpler, but less structured
2. **HTTP status codes only**: Loses error context

### When to reconsider
Never. Structured error handling is a best practice for production APIs.

---

## 9. Testing with In-Memory MongoDB

### Decision
Use `mongodb-memory-server` with replica set for tests.

### Rationale
**Pros**:
- **Fast tests**: No external MongoDB dependency
- **Isolation**: Each test run starts with a clean database
- **Transaction support**: Replica set enables transaction testing
- **CI/CD friendly**: Tests run in any environment

**Cons**:
- **Memory usage**: In-memory database uses more RAM
- **Not 100% realistic**: Some MongoDB features may behave differently

**Alternative considered**: 
1. **Docker MongoDB**: More realistic, but slower and requires Docker
2. **Shared test database**: Faster, but requires cleanup and can cause test interference

### When to reconsider
If tests become too slow or memory-intensive, consider using a dedicated test MongoDB instance (Docker or cloud).

---

## 10. What We'd Add with More Time

### High Priority
1. **Authentication & Authorization**: JWT-based auth with role-based access control (admin, user)
2. **Payment gateway integration**: Real payment processing (Stripe, PayPal)
3. **Queue-based job processing**: Bull/Redis queue for advance payout job
4. **Distributed locking**: Redis-based locks for additional safety
5. **Audit logging**: Detailed audit trail for all financial operations
6. **Monitoring & alerting**: Prometheus metrics, Grafana dashboards, PagerDuty alerts

### Medium Priority
7. **Webhook retries**: Exponential backoff for failed webhook deliveries
8. **Rate limiting**: Redis-based rate limiting for API endpoints
9. **Caching**: Redis cache for user balance queries
10. **Event sourcing**: Emit events for all state changes, enable replay
11. **GraphQL API**: Alternative to REST for flexible queries

### Low Priority
12. **Admin dashboard**: React/Vue frontend for admin operations
13. **User notifications**: Email/SMS notifications for payout status changes
14. **Multi-currency support**: Handle multiple currencies with exchange rates
15. **Partial refunds**: Support partial refunds and chargebacks
16. **Advanced reporting**: Analytics dashboard for payout trends

### Architecture Improvements
- **Microservices**: Split into separate services (Sales, Payouts, Users, Notifications)
- **Event-driven architecture**: Use Kafka/RabbitMQ for inter-service communication
- **CQRS**: Separate read and write models for better performance
- **Saga pattern**: Coordinate distributed transactions across services
- **Sharding**: Shard by userId for horizontal scaling

---

## Summary

This design prioritizes:
1. **Correctness**: Atomic operations, transactions, and idempotency guarantees
2. **Simplicity**: Unified ledger, clear error handling, straightforward APIs
3. **Testability**: In-memory MongoDB, synchronous endpoints for testing
4. **Auditability**: Complete payout history with structured records

Trade-offs made:
- Strong consistency over performance (transactions)
- Simplicity over flexibility (unified ledger, string userIds)
- Testing convenience over production readiness (synchronous job endpoint)

These trade-offs are appropriate for an LLD assignment but would need to be revisited for production deployment.
