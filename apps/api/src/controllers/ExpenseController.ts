import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { Expense } from '../models/Expense';
import { Config } from '../models/Config';
import { User } from '../models/User';
import { notificationService } from '../services/NotificationService';
import { ExpenseClaimSchema, UserRole } from '@repo/shared';
import { Types } from 'mongoose';

export class ExpenseController {
  static async createExpense(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const result = ExpenseClaimSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ message: 'Validation failed', errors: result.error.errors });
      }

      const { amount, category, description, receiptUrl } = result.data;

      // 1. Fetch threshold configuration
      const thresholdConfig = await Config.findOne({ key: 'EXPENSE_AUTO_APPROVE_THRESHOLD' });
      const threshold = thresholdConfig ? Number(thresholdConfig.value) : 5000; // Default $5000 fallback

      let status = 'PENDING';
      let approvalChain: any[] = [];
      let auditTrail: any[] = [];

      if (amount <= threshold) {
        // Auto-approve
        status = 'APPROVED';
        auditTrail.push({
          status: 'APPROVED',
          actorId: new Types.ObjectId(req.user.id),
          remark: `Auto-approved (below configured limit of $${threshold})`,
          approvedAmount: amount,
        });

        // Trigger notification of auto approval
        await notificationService.sendPush(
          req.user.id,
          'Expense Auto-Approved',
          `Your expense claim of $${amount} for ${category} has been automatically approved.`
        );
      } else {
        // Multi-level approval chain required: Supervisor -> Top Management
        approvalChain = [
          { step: 1, requiredRole: UserRole.SUPERVISOR, status: 'PENDING' },
          { step: 2, requiredRole: UserRole.TOP_MANAGEMENT, status: 'PENDING' },
        ];

        auditTrail.push({
          status: 'PENDING',
          actorId: new Types.ObjectId(req.user.id),
          remark: `Submitted claim above auto-approve threshold ($${threshold}). Multi-level approval required.`,
        });
      }

      const expense = await Expense.create({
        employeeId: req.user.id,
        amount,
        category,
        description: description || '',
        receiptUrl: receiptUrl || null,
        status,
        approvalChain,
        auditTrail,
        version: 1,
      });

      // If pending, notify the supervisor
      if (status === 'PENDING') {
        const employee = await User.findById(req.user.id);
        if (employee && employee.supervisorId) {
          await notificationService.sendPush(
            employee.supervisorId.toString(),
            'New Expense Approval Required',
            `Expense claim of $${amount} from ${employee.username} is pending supervisor approval.`
          );
        }
      }

      return res.status(201).json({
        message: status === 'APPROVED' ? 'Expense auto-approved' : 'Expense submitted for approvals',
        data: expense,
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to create expense claim', error: err.message });
    }
  }

  static async getExpenses(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      let query: any = {};

      if (req.user.role === UserRole.SALESPERSON || req.user.role === UserRole.PURCHASER) {
        // Field reps only see their own expenses
        query.employeeId = req.user.id;
      } else if (req.user.role === UserRole.SUPERVISOR) {
        // Supervisors see own expenses + direct reports + expenses pending their approval
        const supervisees = await User.find({ supervisorId: req.user.id }).select('_id');
        const superviseeIds = supervisees.map((s) => s._id);

        query.$or = [
          { employeeId: req.user.id },
          { employeeId: { $in: superviseeIds } },
          {
            status: 'PENDING',
            approvalChain: {
              $elemMatch: { step: 1, requiredRole: UserRole.SUPERVISOR, status: 'PENDING' },
            },
          },
        ];
      }
      // TOP_MANAGEMENT and ADMIN see all expenses

      const expenses = await Expense.find(query)
        .populate('employeeId', 'username role supervisorId')
        .populate('approvalChain.approverId', 'username role')
        .populate('auditTrail.actorId', 'username role')
        .sort({ createdAt: -1 });

      return res.json(expenses);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch expenses', error: err.message });
    }
  }

  static async approveExpense(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const { id } = req.params;
      const { remark, approvedAmount } = req.body;

      const expense = await Expense.findById(id).populate('employeeId');
      if (!expense) {
        return res.status(404).json({ message: 'Expense claim not found.' });
      }

      if (expense.status !== 'PENDING') {
        return res.status(400).json({ message: `Expense claim is already ${expense.status}.` });
      }

      // Find the first pending approval step
      const currentStepIndex = expense.approvalChain.findIndex((step) => step.status === 'PENDING');
      if (currentStepIndex === -1) {
        return res.status(400).json({ message: 'No pending approval steps found on this claim.' });
      }

      const currentStep = expense.approvalChain[currentStepIndex];

      // RBAC check: Does the approver have the required role?
      // Supervisor or Admin can approve step 1, Top Management or Admin can approve step 2
      let canApprove = false;

      if (req.user.role === UserRole.ADMIN) {
        canApprove = true;
      } else if (currentStep.requiredRole === UserRole.SUPERVISOR && req.user.role === UserRole.SUPERVISOR) {
        // If it's supervisor step, make sure they are the direct supervisor of this employee
        const employee = expense.employeeId as any;
        if (employee && employee.supervisorId?.toString() === req.user.id) {
          canApprove = true;
        }
      } else if (currentStep.requiredRole === UserRole.TOP_MANAGEMENT && req.user.role === UserRole.TOP_MANAGEMENT) {
        canApprove = true;
      }

      if (!canApprove) {
        return res.status(403).json({
          message: `Access denied. You do not have the required role or authorization to approve this step (Step ${currentStep.step}: ${currentStep.requiredRole}).`,
        });
      }

      // Approve this step
      expense.approvalChain[currentStepIndex].status = 'APPROVED';
      expense.approvalChain[currentStepIndex].approverId = new Types.ObjectId(req.user.id);
      expense.approvalChain[currentStepIndex].timestamp = new Date();

      expense.auditTrail.push({
        status: 'APPROVED',
        actorId: new Types.ObjectId(req.user.id),
        remark: `Step ${currentStep.step} approved by ${req.user.username}. Remark: ${remark || 'None'}`,
        approvedAmount: approvedAmount || expense.amount,
      });

      // If there are more steps, notify next tier. Otherwise, mark expense fully approved
      const nextStep = expense.approvalChain[currentStepIndex + 1];
      if (nextStep && nextStep.status === 'PENDING') {
        // Next tier notification
        if (nextStep.requiredRole === UserRole.TOP_MANAGEMENT) {
          // Find all top management to notify
          const managers = await User.find({ role: UserRole.TOP_MANAGEMENT }).select('_id');
          for (const manager of managers) {
            await notificationService.sendPush(
              manager._id.toString(),
              'High-Value Expense Needs Review',
              `Claim of $${expense.amount} has passed supervisor approval and requires top management review.`
            );
          }
        }
      } else {
        // Full approval complete!
        expense.status = 'APPROVED';
        if (approvedAmount) {
          expense.amount = approvedAmount;
        }

        await notificationService.sendPush(
          expense.employeeId._id.toString(),
          'Expense Claim Approved',
          `Your expense claim of $${expense.amount} has been fully approved.`
        );
      }

      await expense.save();

      return res.json({ message: 'Expense step approved successfully', data: expense });
    } catch (err: any) {
      return res.status(500).json({ message: 'Approve action failed', error: err.message });
    }
  }

  static async rejectExpense(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const { id } = req.params;
      const { remark } = req.body;

      const expense = await Expense.findById(id).populate('employeeId');
      if (!expense) {
        return res.status(404).json({ message: 'Expense claim not found.' });
      }

      if (expense.status !== 'PENDING') {
        return res.status(400).json({ message: `Expense claim is already ${expense.status}.` });
      }

      const currentStepIndex = expense.approvalChain.findIndex((step) => step.status === 'PENDING');
      if (currentStepIndex === -1) {
        return res.status(400).json({ message: 'No pending steps found.' });
      }

      const currentStep = expense.approvalChain[currentStepIndex];

      let canReject = false;
      if (req.user.role === UserRole.ADMIN) {
        canReject = true;
      } else if (currentStep.requiredRole === UserRole.SUPERVISOR && req.user.role === UserRole.SUPERVISOR) {
        const employee = expense.employeeId as any;
        if (employee && employee.supervisorId?.toString() === req.user.id) {
          canReject = true;
        }
      } else if (currentStep.requiredRole === UserRole.TOP_MANAGEMENT && req.user.role === UserRole.TOP_MANAGEMENT) {
        canReject = true;
      }

      if (!canReject) {
        return res.status(403).json({ message: 'Access denied. You cannot reject this claim step.' });
      }

      // Reject step and reject overall claim
      expense.approvalChain[currentStepIndex].status = 'REJECTED';
      expense.approvalChain[currentStepIndex].approverId = new Types.ObjectId(req.user.id);
      expense.approvalChain[currentStepIndex].timestamp = new Date();

      expense.status = 'REJECTED';
      expense.auditTrail.push({
        status: 'REJECTED',
        actorId: new Types.ObjectId(req.user.id),
        remark: `Rejected by ${req.user.username}. Reason: ${remark || 'No reason provided'}`,
      });

      await expense.save();

      await notificationService.sendPush(
        expense.employeeId._id.toString(),
        'Expense Claim Rejected',
        `Your expense claim of $${expense.amount} has been rejected by ${req.user.username}.`
      );

      return res.json({ message: 'Expense claim rejected successfully', data: expense });
    } catch (err: any) {
      return res.status(500).json({ message: 'Reject action failed', error: err.message });
    }
  }
}
