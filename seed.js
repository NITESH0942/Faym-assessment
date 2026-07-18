require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');
const User = require('./src/models/User');
const Sale = require('./src/models/Sale');
const Payout = require('./src/models/Payout');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/payout-system';

const seed = async () => {
  try {
    console.log('Connecting to database...');
    await connectDB(MONGO_URI);

    console.log('Clearing existing data...');
    await User.deleteMany({});
    await Sale.deleteMany({});
    await Payout.deleteMany({});

    console.log('Seeding reference data from assignment...');

    // Create user: john_doe
    const user = await User.create({
      userId: 'john_doe',
      name: 'John Doe',
      withdrawableBalance: 0,
      lastWithdrawalAt: null
    });
    console.log(`✓ Created user: ${user.userId}`);

    // Create 3 pending sales of ₹40 each (matching assignment example)
    const sales = await Sale.insertMany([
      {
        userId: 'john_doe',
        brand: 'brand_1',
        earning: 40,
        status: 'pending',
        advancePaid: false
      },
      {
        userId: 'john_doe',
        brand: 'brand_1',
        earning: 40,
        status: 'pending',
        advancePaid: false
      },
      {
        userId: 'john_doe',
        brand: 'brand_1',
        earning: 40,
        status: 'pending',
        advancePaid: false
      }
    ]);
    console.log(`✓ Created ${sales.length} pending sales of ₹40 each`);

    console.log('\n=== Seed Complete ===');
    console.log('User: john_doe');
    console.log('Sales: 3 pending sales × ₹40 = ₹120 total pending earnings');
    console.log('\nNext steps:');
    console.log('1. Start the server: npm start');
    console.log('2. Trigger advance payout: POST /api/jobs/advance-payout');
    console.log('   Expected: ₹12 advance (10% of ₹120)');

    process.exit(0);
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  }
};

seed();
