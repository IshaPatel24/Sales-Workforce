import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { Attendance } from '../models/Attendance';
import { User } from '../models/User';
import { AttendanceSchema, UserRole } from '@repo/shared';

export class AttendanceController {
  static async checkIn(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const validation = AttendanceSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ message: 'Validation failed', errors: validation.error.errors });
      }

      const { latitude, longitude } = validation.data;
      const todayStr = new Date().toISOString().split('T')[0];

      // Check if already checked in today
      const existing = await Attendance.findOne({ employeeId: req.user.id, date: todayStr });
      if (existing) {
        return res.status(400).json({ message: 'You have already checked in today.' });
      }

      const log = await Attendance.create({
        employeeId: req.user.id,
        date: todayStr,
        checkInTime: new Date(),
        gpsCheckIn: { latitude, longitude },
      });

      return res.status(201).json({ message: 'Check-in successful', data: log });
    } catch (err: any) {
      return res.status(500).json({ message: 'Check-in failed', error: err.message });
    }
  }

  static async checkOut(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const validation = AttendanceSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ message: 'Validation failed', errors: validation.error.errors });
      }

      const { latitude, longitude } = validation.data;
      const todayStr = new Date().toISOString().split('T')[0];

      const log = await Attendance.findOne({ employeeId: req.user.id, date: todayStr });
      if (!log) {
        return res.status(400).json({ message: 'No check-in record found for today. Check in first.' });
      }

      if (log.checkOutTime) {
        return res.status(400).json({ message: 'You have already checked out today.' });
      }

      log.checkOutTime = new Date();
      log.gpsCheckOut = { latitude, longitude };
      await log.save();

      return res.json({ message: 'Check-out successful', data: log });
    } catch (err: any) {
      return res.status(500).json({ message: 'Check-out failed', error: err.message });
    }
  }

  static async getAttendanceHistory(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      let query: any = {};

      // RBAC filtering
      if (req.user.role === UserRole.SALESPERSON || req.user.role === UserRole.PURCHASER) {
        query.employeeId = req.user.id;
      } else if (req.user.role === UserRole.SUPERVISOR) {
        const supervisees = await User.find({ supervisorId: req.user.id }).select('_id');
        const superviseeIds = supervisees.map((s) => s._id);
        query.employeeId = { $in: [...superviseeIds, req.user.id] };
      }

      const history = await Attendance.find(query)
        .populate('employeeId', 'username role')
        .sort({ date: -1 });

      return res.json(history);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch attendance history', error: err.message });
    }
  }
}
