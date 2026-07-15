import { User } from '../models/User';
import { Attendance } from '../models/Attendance';
import { Expense } from '../models/Expense';
import { Payout } from '../models/Payout';
import { Types } from 'mongoose';

export interface PayrollCalculationResult {
  employeeId: string;
  employeeName: string;
  role: string;
  startDate: Date;
  endDate: Date;
  baseSalary: number;
  attendanceDays: number;
  baseSalaryPart: number;
  expenseClaimsPart: number;
  totalPayout: number;
}

export class PayrollService {
  /**
   * Aggregates payroll for a specific employee and time period.
   */
  static async calculatePayroll(
    employeeId: string,
    startDate: Date,
    endDate: Date
  ): Promise<PayrollCalculationResult> {
    const employee = await User.findById(employeeId);
    if (!employee) {
      throw new Error(`Employee with ID ${employeeId} not found.`);
    }

    // Convert date objects to ISO string dates (YYYY-MM-DD) for attendance lookup
    const startStr = startDate.toISOString().split('T')[0];
    const endStr = endDate.toISOString().split('T')[0];

    // 1. Attendance aggregation
    const attendanceLogs = await Attendance.find({
      employeeId,
      date: { $gte: startStr, $lte: endStr },
    });

    const attendanceDays = attendanceLogs.length;

    // Prorate monthly base salary over a standard 30-day billing cycle
    const dailyRate = employee.baseSalary / 30;
    const baseSalaryPart = Math.round(dailyRate * attendanceDays * 100) / 100;

    // 2. TA/DA Expenses aggregation
    // We aggregate all APPROVED expense claims belonging to this employee
    // whose updatedAt falls within the pay period.
    const approvedExpenses = await Expense.find({
      employeeId,
      status: 'APPROVED',
      updatedAt: { $gte: startDate, $lte: endDate },
    });

    const expenseClaimsPart = approvedExpenses.reduce((sum, exp) => sum + exp.amount, 0);

    // 3. Calculate final payout
    const totalPayout = Math.round((baseSalaryPart + expenseClaimsPart) * 100) / 100;

    return {
      employeeId: employee._id.toString(),
      employeeName: employee.username,
      role: employee.role,
      startDate,
      endDate,
      baseSalary: employee.baseSalary,
      attendanceDays,
      baseSalaryPart,
      expenseClaimsPart,
      totalPayout,
    };
  }

  /**
   * Processes and saves the payroll payouts for a cycle.
   */
  static async processPayout(
    employeeId: string,
    startDate: Date,
    endDate: Date,
    generatedByUserId: string
  ) {
    const result = await this.calculatePayroll(employeeId, startDate, endDate);

    // Find and delete any existing PENDING payout for the same user and period to prevent duplicates,
    // or let Mongoose index throw. We'll upsert or handle it.
    const existingPayout = await Payout.findOne({
      employeeId,
      startDate,
      endDate,
    });

    if (existingPayout) {
      if (existingPayout.status === 'PAID') {
        throw new Error('Payroll has already been processed and PAID for this cycle.');
      }
      // Update the existing PENDING payout
      existingPayout.attendanceDays = result.attendanceDays;
      existingPayout.baseSalaryPart = result.baseSalaryPart;
      existingPayout.expenseClaimsPart = result.expenseClaimsPart;
      existingPayout.totalPayout = result.totalPayout;
      existingPayout.generatedBy = new Types.ObjectId(generatedByUserId);
      await existingPayout.save();
      return existingPayout;
    }

    const payout = await Payout.create({
      employeeId: new Types.ObjectId(employeeId),
      startDate,
      endDate,
      attendanceDays: result.attendanceDays,
      baseSalaryPart: result.baseSalaryPart,
      expenseClaimsPart: result.expenseClaimsPart,
      totalPayout: result.totalPayout,
      status: 'PENDING',
      generatedBy: new Types.ObjectId(generatedByUserId),
    });

    return payout;
  }
}
