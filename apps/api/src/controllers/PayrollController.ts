import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { PayrollService } from '../services/PayrollService';
import { Payout } from '../models/Payout';
import { User } from '../models/User';
import { UserRole } from '@repo/shared';

export class PayrollController {
  static async previewPayroll(req: AuthenticatedRequest, res: Response) {
    try {
      const { employeeId, startDate, endDate } = req.query;

      if (!employeeId || !startDate || !endDate) {
        return res.status(400).json({ message: 'employeeId, startDate, and endDate are required.' });
      }

      const result = await PayrollService.calculatePayroll(
        employeeId as string,
        new Date(startDate as string),
        new Date(endDate as string)
      );

      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ message: 'Payroll preview failed', error: err.message });
    }
  }

  static async runPayroll(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      // Enforce: Only ADMIN or TOP_MANAGEMENT can execute payroll runs
      if (req.user.role !== UserRole.ADMIN && req.user.role !== UserRole.TOP_MANAGEMENT) {
        return res.status(403).json({ message: 'Access denied. Only Admins or Management can execute payroll.' });
      }

      const { employeeId, startDate, endDate } = req.body;

      if (!employeeId || !startDate || !endDate) {
        return res.status(400).json({ message: 'employeeId, startDate, and endDate are required.' });
      }

      const payout = await PayrollService.processPayout(
        employeeId,
        new Date(startDate),
        new Date(endDate),
        req.user.id
      );

      return res.status(201).json({ message: 'Payroll processed successfully.', data: payout });
    } catch (err: any) {
      return res.status(500).json({ message: 'Payroll execution failed', error: err.message });
    }
  }

  static async getPayouts(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      let query: any = {};

      if (req.user.role === UserRole.SALESPERSON || req.user.role === UserRole.PURCHASER) {
        query.employeeId = req.user.id;
      } else if (req.user.role === UserRole.SUPERVISOR) {
        const supervisees = await User.find({ supervisorId: req.user.id }).select('_id');
        const superviseeIds = supervisees.map((s) => s._id);
        query.employeeId = { $in: [...superviseeIds, req.user.id] };
      }

      const payouts = await Payout.find(query)
        .populate('employeeId', 'username role')
        .populate('generatedBy', 'username')
        .sort({ createdAt: -1 });

      return res.json(payouts);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to retrieve payout history', error: err.message });
    }
  }
}
