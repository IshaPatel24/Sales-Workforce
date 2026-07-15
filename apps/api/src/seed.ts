import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from './models/User';
import { Config } from './models/Config';
import { SalesLedger, PurchaseLedger } from './models/Ledger';
import { Attendance } from './models/Attendance';
import { Expense } from './models/Expense';
import { Payout } from './models/Payout';
import { Notification } from './models/Notification';
import { UserRole } from '@repo/shared';
import { PDFService } from './services/PDFService';

dotenv.config({ path: path.join(__dirname, '../.env') });

const seed = async () => {
  try {
    const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart_sales_workforce';
    await mongoose.connect(mongoURI);
    console.log('Connected to MongoDB to seed...');

    // Clear existing collections
    await User.deleteMany({});
    await Config.deleteMany({});
    await SalesLedger.deleteMany({});
    await PurchaseLedger.deleteMany({});
    await Attendance.deleteMany({});
    await Expense.deleteMany({});
    await Payout.deleteMany({});
    await Notification.deleteMany({});
    console.log('Database cleared.');

    // 1. Seed Config
    await Config.create({
      key: 'EXPENSE_AUTO_APPROVE_THRESHOLD',
      value: 5000,
      description: 'Expenses with amounts below or equal to this threshold auto-approve.',
    });
    console.log('Seeded Config threshold limits.');

    const passwordHash = await bcrypt.hash('password123', 10);

    // 2. Seed Users
    const adminUser = await User.create({
      username: 'admin',
      passwordHash,
      role: UserRole.ADMIN,
      baseSalary: 80000,
    });

    const managementUser = await User.create({
      username: 'management',
      passwordHash,
      role: UserRole.TOP_MANAGEMENT,
      baseSalary: 75000,
    });

    const supervisorUser = await User.create({
      username: 'supervisor1',
      passwordHash,
      role: UserRole.SUPERVISOR,
      baseSalary: 60000,
    });

    const salespersonUser = await User.create({
      username: 'salesperson1',
      passwordHash,
      role: UserRole.SALESPERSON,
      baseSalary: 45000,
      supervisorId: supervisorUser._id,
    });

    const purchaserUser = await User.create({
      username: 'purchaser1',
      passwordHash,
      role: UserRole.PURCHASER,
      baseSalary: 42000,
      supervisorId: supervisorUser._id,
    });

    console.log('Seeded users across all 5 roles.');

    // 3. Seed Attendance (Last 5 days)
    const today = new Date();
    for (let i = 4; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];

      // Check-in 9:00 AM, Check-out 6:00 PM
      const checkInTime = new Date(date);
      checkInTime.setHours(9, 0, 0, 0);

      const checkOutTime = new Date(date);
      checkOutTime.setHours(18, 0, 0, 0);

      // Salesperson attendance
      await Attendance.create({
        employeeId: salespersonUser._id,
        date: dateStr,
        checkInTime,
        checkOutTime,
        gpsCheckIn: { latitude: 12.9716, longitude: 77.5946 }, // Bangalore
        gpsCheckOut: { latitude: 12.9722, longitude: 77.5952 },
      });

      // Purchaser attendance
      await Attendance.create({
        employeeId: purchaserUser._id,
        date: dateStr,
        checkInTime,
        checkOutTime,
        gpsCheckIn: { latitude: 12.9716, longitude: 77.5946 },
        gpsCheckOut: { latitude: 12.9722, longitude: 77.5952 },
      });
    }
    console.log('Seeded 5 days of GPS-verified attendance logs.');

    // 4. Seed Expenses
    // Case 1: Below threshold -> Auto-approved
    await Expense.create({
      employeeId: salespersonUser._id,
      amount: 1500,
      category: 'Travel Allowance',
      description: 'Client visit to outstation office.',
      status: 'APPROVED',
      version: 1,
      auditTrail: [
        {
          status: 'APPROVED',
          actorId: adminUser._id,
          remark: 'Auto-approved (below configured limit of $5000)',
          approvedAmount: 1500,
        },
      ],
    });

    // Case 2: Above threshold -> Requires approval chain (Supervisor -> Top Management)
    const pendingExpense = await Expense.create({
      employeeId: salespersonUser._id,
      amount: 8500,
      category: 'Client Dinner & Stay',
      description: 'Premium lodging and hospitality event for enterprise prospects.',
      status: 'PENDING',
      version: 1,
      approvalChain: [
        { step: 1, requiredRole: UserRole.SUPERVISOR, status: 'PENDING' },
        { step: 2, requiredRole: UserRole.TOP_MANAGEMENT, status: 'PENDING' },
      ],
      auditTrail: [
        {
          status: 'PENDING',
          actorId: salespersonUser._id,
          remark: 'Submitted claim above auto-approve threshold ($5000). Multi-level approval required.',
        },
      ],
    });

    // Create Notification mock push logs
    await Notification.create({
      userId: supervisorUser._id,
      title: 'New Expense Approval Required',
      body: `Expense claim of $8500 from salesperson1 is pending supervisor approval.`,
    });

    // Case 3: Purchaser expense below threshold -> Auto-approved
    await Expense.create({
      employeeId: purchaserUser._id,
      amount: 3200,
      category: 'Hardware Purchase',
      description: 'Purchased testing device tools.',
      status: 'APPROVED',
      version: 1,
      auditTrail: [
        {
          status: 'APPROVED',
          actorId: adminUser._id,
          remark: 'Auto-approved (below configured limit of $5000)',
          approvedAmount: 3200,
        },
      ],
    });

    console.log('Seeded Expense claims (both auto-approved and approval-chain pending).');

    // 5. Seed Sales & Purchase Ledger Entries
    const salesData = [
      { brand: 'Samsung', sku: 'S24-Ultra-256', quantity: 10, price: 1200, type: 'PRIMARY' },
      { brand: 'Apple', sku: 'iPhone-15-Pro', quantity: 5, price: 1000, type: 'SECONDARY' },
      { brand: 'Xiaomi', sku: 'Redmi-Note-13', quantity: 20, price: 250, type: 'PRIMARY' },
    ];

    for (const item of salesData) {
      const amount = item.quantity * item.price;
      const sale = await SalesLedger.create({
        salespersonId: salespersonUser._id,
        brand: item.brand,
        sku: item.sku,
        quantity: item.quantity,
        price: item.price,
        amount,
        type: item.type,
        date: new Date(),
        version: 1,
      });

      // Generate invoice
      const invoiceNumber = `INV-${sale._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      const relativeInvoiceUrl = await PDFService.generateInvoice({
        invoiceNumber,
        date: new Date(sale.date).toLocaleDateString(),
        salespersonName: salespersonUser.username,
        brand: item.brand,
        sku: item.sku,
        quantity: item.quantity,
        price: item.price,
        amount,
        type: item.type,
      });

      sale.invoiceUrl = relativeInvoiceUrl;
      await sale.save();
    }

    const purchasesData = [
      { brand: 'Intel', sku: 'i9-14900K', quantity: 30, price: 550 },
      { brand: 'Nvidia', sku: 'RTX-4080-Super', quantity: 15, price: 1100 },
    ];

    for (const item of purchasesData) {
      const amount = item.quantity * item.price;
      await PurchaseLedger.create({
        purchaserId: purchaserUser._id,
        brand: item.brand,
        sku: item.sku,
        quantity: item.quantity,
        price: item.price,
        amount,
        date: new Date(),
        version: 1,
      });
    }

    console.log('Seeded sales and purchase ledgers, generated invoice PDFs successfully.');
    console.log('Seeding completed successfully!');
    process.exit(0);
  } catch (err: any) {
    console.error('Seeding script failed:', err);
    process.exit(1);
  }
};

seed();
