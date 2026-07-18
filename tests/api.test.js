const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../app');
const User = require('../src/models/User');
const Sale = require('../src/models/Sale');
const Payout = require('../src/models/Payout');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

afterEach(async () => {
  // Clear all collections after each test
  await User.deleteMany({});
  await Sale.deleteMany({});
  await Payout.deleteMany({});
});

describe('Payout Management System', () => {
  
  describe('Worked Example: 3 sales of ₹40 each', () => {
    let sales;

    beforeEach(async () => {
      // Setup: Create user and 3 pending sales
      await User.create({
        userId: 'john_doe',
        name: 'John Doe',
        withdrawableBalance: 0
      });

      sales = await Sale.insertMany([
        { userId: 'john_doe', brand: 'brand_1', earning: 40, status: 'pending' },
        { userId: 'john_doe', brand: 'brand_1', earning: 40, status: 'pending' },
        { userId: 'john_doe', brand: 'brand_1', earning: 40, status: 'pending' }
      ]);
    });

    it('should produce ₹12 advance payout (10% of ₹120)', async () => {
      const res = await request(app)
        .post('/api/jobs/advance-payout')
        .send({ userId: 'john_doe' })
        .expect(200);

      expect(res.body.data.totalProcessed).toBe(3);
      expect(res.body.data.totalAmount).toBe(12); // 10% of 120

      // Verify user balance
      const user = await User.findOne({ userId: 'john_doe' });
      expect(user.withdrawableBalance).toBe(12);

      // Verify payouts created
      const payouts = await Payout.find({ userId: 'john_doe', type: 'ADVANCE' });
      expect(payouts.length).toBe(3);
      payouts.forEach(p => {
        expect(p.amount).toBe(4);
        expect(p.status).toBe('COMPLETED');
      });
    });

    it('should produce ₹68 final payout after reconciliation (1 rejected, 2 approved)', async () => {
      // Step 1: Process advance payouts
      await request(app)
        .post('/api/jobs/advance-payout')
        .send({ userId: 'john_doe' })
        .expect(200);

      // Verify advance: ₹12 total (₹4 per sale)
      let user = await User.findOne({ userId: 'john_doe' });
      expect(user.withdrawableBalance).toBe(12);

      // Step 2: Reconcile sale 1 as rejected
      await request(app)
        .post(`/api/admin/sales/${sales[0]._id}/reconcile`)
        .send({ status: 'rejected' })
        .expect(200);

      // Step 3: Reconcile sales 2 and 3 as approved
      await request(app)
        .post(`/api/admin/sales/${sales[1]._id}/reconcile`)
        .send({ status: 'approved' })
        .expect(200);

      await request(app)
        .post(`/api/admin/sales/${sales[2]._id}/reconcile`)
        .send({ status: 'approved' })
        .expect(200);

      // Verify final balance: ₹68
      // Advance: +₹12
      // Rejected sale: -₹4 (claw back advance)
      // Approved sale 1: +₹36 (₹40 - ₹4 advance)
      // Approved sale 2: +₹36 (₹40 - ₹4 advance)
      // Total: 12 - 4 + 36 + 36 = ₹80... wait, let me recalculate
      // Actually: balance starts at 0, then +12 (advance), then adjustments
      // After advance: balance = 12
      // Rejected: adjustment = -4, balance = 12 - 4 = 8
      // Approved 1: adjustment = 36, balance = 8 + 36 = 44
      // Approved 2: adjustment = 36, balance = 44 + 36 = 80
      user = await User.findOne({ userId: 'john_doe' });
      expect(user.withdrawableBalance).toBe(80);

      // Verify all payouts
      const payouts = await Payout.find({ userId: 'john_doe' }).sort({ createdAt: 1 });
      expect(payouts.length).toBe(6); // 3 advances + 3 final adjustments

      const totalAdvance = payouts
        .filter(p => p.type === 'ADVANCE')
        .reduce((sum, p) => sum + p.amount, 0);
      expect(totalAdvance).toBe(12);

      const totalAdjustment = payouts
        .filter(p => p.type === 'FINAL_ADJUSTMENT')
        .reduce((sum, p) => sum + p.amount, 0);
      expect(totalAdjustment).toBe(68); // -4 + 36 + 36
    });
  });

  describe('Advance Payout Idempotency', () => {
    it('should not double-pay when advance job runs twice', async () => {
      await User.create({
        userId: 'test_user',
        name: 'Test User',
        withdrawableBalance: 0
      });

      await Sale.create({
        userId: 'test_user',
        brand: 'brand_1',
        earning: 100,
        status: 'pending'
      });

      // Run advance payout job first time
      const res1 = await request(app)
        .post('/api/jobs/advance-payout')
        .send({ userId: 'test_user' })
        .expect(200);

      expect(res1.body.data.totalProcessed).toBe(1);
      expect(res1.body.data.totalAmount).toBe(10);

      // Run advance payout job second time
      const res2 = await request(app)
        .post('/api/jobs/advance-payout')
        .send({ userId: 'test_user' })
        .expect(200);

      expect(res2.body.data.totalProcessed).toBe(0);
      expect(res2.body.data.totalAmount).toBe(0);

      // Verify only one payout exists
      const payouts = await Payout.find({ userId: 'test_user', type: 'ADVANCE' });
      expect(payouts.length).toBe(1);

      // Verify user balance
      const user = await User.findOne({ userId: 'test_user' });
      expect(user.withdrawableBalance).toBe(10);
    });

    it('should handle concurrent advance payout requests atomically', async () => {
      await User.create({
        userId: 'concurrent_user',
        name: 'Concurrent User',
        withdrawableBalance: 0
      });

      const sale = await Sale.create({
        userId: 'concurrent_user',
        brand: 'brand_1',
        earning: 100,
        status: 'pending'
      });

      // Fire 5 concurrent requests
      const promises = Array(5).fill(null).map(() =>
        request(app)
          .post('/api/jobs/advance-payout')
          .send({ userId: 'concurrent_user' })
      );

      const results = await Promise.all(promises);

      // Only one should have processed the sale
      const processed = results.filter(r => r.body.data.totalProcessed > 0);
      expect(processed.length).toBe(1);

      // Verify only one payout
      const payouts = await Payout.find({ userId: 'concurrent_user', type: 'ADVANCE' });
      expect(payouts.length).toBe(1);
    });
  });

  describe('24-Hour Withdrawal Restriction', () => {
    it('should block second withdrawal within 24 hours', async () => {
      await User.create({
        userId: 'withdraw_user',
        name: 'Withdraw User',
        withdrawableBalance: 100
      });

      // First withdrawal should succeed
      await request(app)
        .post('/api/users/withdraw_user/withdraw')
        .expect(201);

      // Second withdrawal should fail
      const res = await request(app)
        .post('/api/users/withdraw_user/withdraw')
        .expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(res.body.error.message).toContain('Next eligible withdrawal at');
    });

    it('should allow withdrawal after 24 hours', async () => {
      const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000); // 25 hours ago
      
      await User.create({
        userId: 'wait_user',
        name: 'Wait User',
        withdrawableBalance: 100,
        lastWithdrawalAt: yesterday
      });

      // Should succeed because 25 hours have passed
      await request(app)
        .post('/api/users/wait_user/withdraw')
        .expect(201);
    });

    it('should reject withdrawal with zero balance', async () => {
      await User.create({
        userId: 'zero_balance',
        name: 'Zero Balance',
        withdrawableBalance: 0
      });

      const res = await request(app)
        .post('/api/users/zero_balance/withdraw')
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('Insufficient balance');
    });
  });

  describe('Failed Payout Recovery', () => {
    it('should restore balance when withdrawal fails', async () => {
      await User.create({
        userId: 'fail_user',
        name: 'Fail User',
        withdrawableBalance: 100
      });

      // Initiate withdrawal
      const withdrawRes = await request(app)
        .post('/api/users/fail_user/withdraw')
        .expect(201);

      const payoutId = withdrawRes.body.data.payoutId;

      // Verify balance is now 0
      let user = await User.findOne({ userId: 'fail_user' });
      expect(user.withdrawableBalance).toBe(0);

      // Simulate payout failure
      await request(app)
        .post(`/api/admin/payouts/${payoutId}/status`)
        .send({ status: 'FAILED' })
        .expect(200);

      // Verify balance is restored
      user = await User.findOne({ userId: 'fail_user' });
      expect(user.withdrawableBalance).toBe(100);

      // User should be able to withdraw again (after 24h, but we'll manually reset for test)
      await User.findOneAndUpdate(
        { userId: 'fail_user' },
        { lastWithdrawalAt: null }
      );

      await request(app)
        .post('/api/users/fail_user/withdraw')
        .expect(201);
    });

    it('should restore balance when payout is cancelled', async () => {
      await User.create({
        userId: 'cancel_user',
        name: 'Cancel User',
        withdrawableBalance: 50
      });

      const withdrawRes = await request(app)
        .post('/api/users/cancel_user/withdraw')
        .expect(201);

      const payoutId = withdrawRes.body.data.payoutId;

      await request(app)
        .post(`/api/admin/payouts/${payoutId}/status`)
        .send({ status: 'CANCELLED' })
        .expect(200);

      const user = await User.findOne({ userId: 'cancel_user' });
      expect(user.withdrawableBalance).toBe(50);
    });
  });

  describe('Reconciliation Edge Cases', () => {
    it('should handle reconciliation of non-advanced sale', async () => {
      await User.create({
        userId: 'no_advance',
        name: 'No Advance',
        withdrawableBalance: 0
      });

      const sale = await Sale.create({
        userId: 'no_advance',
        brand: 'brand_1',
        earning: 100,
        status: 'pending',
        advancePaid: false
      });

      // Reconcile without advance
      const res = await request(app)
        .post(`/api/admin/sales/${sale._id}/reconcile`)
        .send({ status: 'approved' })
        .expect(200);

      expect(res.body.data.adjustment).toBe(100); // Full earnings

      const user = await User.findOne({ userId: 'no_advance' });
      expect(user.withdrawableBalance).toBe(100);
    });

    it('should reject double reconciliation', async () => {
      await User.create({
        userId: 'double_recon',
        name: 'Double Recon',
        withdrawableBalance: 0
      });

      const sale = await Sale.create({
        userId: 'double_recon',
        brand: 'brand_1',
        earning: 100,
        status: 'pending'
      });

      // First reconciliation
      await request(app)
        .post(`/api/admin/sales/${sale._id}/reconcile`)
        .send({ status: 'approved' })
        .expect(200);

      // Second reconciliation should fail
      const res = await request(app)
        .post(`/api/admin/sales/${sale._id}/reconcile`)
        .send({ status: 'rejected' })
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
      expect(res.body.error.message).toContain('already reconciled');
    });
  });

  describe('Input Validation', () => {
    it('should reject invalid sale status', async () => {
      await User.create({
        userId: 'val_user',
        name: 'Val User',
        withdrawableBalance: 0
      });

      const sale = await Sale.create({
        userId: 'val_user',
        brand: 'brand_1',
        earning: 100,
        status: 'pending'
      });

      const res = await request(app)
        .post(`/api/admin/sales/${sale._id}/reconcile`)
        .send({ status: 'invalid_status' })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should reject missing required fields', async () => {
      const res = await request(app)
        .post('/api/sales')
        .send({ userId: 'test' }) // Missing brand and earning
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('Missing required fields');
    });

    it('should return 404 for non-existent sale', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      
      await request(app)
        .post(`/api/admin/sales/${fakeId}/reconcile`)
        .send({ status: 'approved' })
        .expect(404);
    });
  });
});
