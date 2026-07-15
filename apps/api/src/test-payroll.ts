import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import { User } from './models/User';
import { PayrollService } from './services/PayrollService';

dotenv.config({ path: path.join(__dirname, '../.env') });

const runTests = async () => {
  try {
    const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart_sales_workforce';
    await mongoose.connect(mongoURI);
    console.log('--- CONNECTED FOR PAYROLL TEST INTEGRATION ---');

    const salesperson = await User.findOne({ username: 'salesperson1' });
    if (!salesperson) {
      throw new Error('Salesperson salesperson1 not found in database. Did you run the seed script?');
    }

    const today = new Date();
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 10); // Look back 10 days
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + 1);    // Ensure today is fully covered

    // Calculate payroll
    const result = await PayrollService.calculatePayroll(
      salesperson._id.toString(),
      startDate,
      endDate
    );

    console.log('\n--- PAYROLL SERVICE RESULTS ---');
    console.log(`Employee: ${result.employeeName}`);
    console.log(`Base Monthly Salary: $${result.baseSalary}`);
    console.log(`Attendance Days Logged: ${result.attendanceDays}`);
    console.log(`Pro-rated Base Salary: $${result.baseSalaryPart}`);
    console.log(`Approved Expenses Added: $${result.expenseClaimsPart}`);
    console.log(`Net Total Payout: $${result.totalPayout}`);

    // Assertions
    console.log('\n--- EXECUTING INTEGRATION ASSERTIONS ---');
    
    // We seeded 5 attendance logs of 1 day check-in each
    if (result.attendanceDays !== 5) {
      throw new Error(`Assertion Failed: Expected 5 attendance days, got ${result.attendanceDays}`);
    }
    console.log('✓ Assertion Passed: 5 attendance logs correctly counted.');

    // Pro-rated base = (45000 / 30) * 5 = 1500 * 5 = 7500
    const expectedBase = (salesperson.baseSalary / 30) * 5;
    if (result.baseSalaryPart !== expectedBase) {
      throw new Error(`Assertion Failed: Expected pro-rated base of $${expectedBase}, got $${result.baseSalaryPart}`);
    }
    console.log(`✓ Assertion Passed: Pro-rated base salary matches exactly $${expectedBase}.`);

    // Approved expense is $1500 (the $8500 is PENDING, so it must not be added to payroll yet!)
    if (result.expenseClaimsPart !== 1500) {
      throw new Error(`Assertion Failed: Expected approved expense additions of $1500, got $${result.expenseClaimsPart}`);
    }
    console.log('✓ Assertion Passed: Pending expenses excluded; only approved expense of $1500 added.');

    const expectedTotal = expectedBase + 1500;
    if (result.totalPayout !== expectedTotal) {
      throw new Error(`Assertion Failed: Expected net total payout of $${expectedTotal}, got $${result.totalPayout}`);
    }
    console.log(`✓ Assertion Passed: Net total payout calculates correctly to $${expectedTotal}.`);

    console.log('\n=============================================');
    console.log('  ALL PAYROLL INTEGRATION TESTS PASSED! 🎉 ');
    console.log('=============================================');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ TEST SUITE RUN ENCOUNTERED FAILURE:', error.message);
    process.exit(1);
  }
};

runTests();
