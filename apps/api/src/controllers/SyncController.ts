import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { SalesLedger, PurchaseLedger } from '../models/Ledger';
import { Expense } from '../models/Expense';
import { Attendance } from '../models/Attendance';
import { PDFService } from '../services/PDFService';
import { User } from '../models/User';
import { Config } from '../models/Config';
import { Types } from 'mongoose';

interface SyncMutation {
  id: string; // Client-side generated ID (must be a valid 24-char hex string to be saved as MongoDB ObjectId)
  action: 'CREATE' | 'UPDATE';
  type: 'sales' | 'purchases' | 'expenses' | 'attendance';
  payload: any;
  timestamp: string;
  version: number;
}

export class SyncController {
  static async sync(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      const { mutations } = req.body as { mutations: SyncMutation[] };
      if (!mutations || !Array.isArray(mutations)) {
        return res.status(400).json({ message: 'Invalid payload. mutations array required.' });
      }

      const results = [];
      const conflicts = [];

      for (const mut of mutations) {
        try {
          const { id, action, type, payload, version, timestamp } = mut;

          // Ensure the ID is valid for MongoDB, or fallback to generate
          const targetId = Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : new Types.ObjectId();

          if (type === 'sales') {
            const existing = await SalesLedger.findById(targetId);
            if (existing) {
              // Conflict resolution: Last-Write-Wins (LWW) check
              if (version > existing.version) {
                // Incoming is newer -> update
                existing.brand = payload.brand;
                existing.sku = payload.sku;
                existing.quantity = payload.quantity;
                existing.price = payload.price;
                existing.amount = payload.quantity * payload.price;
                existing.type = payload.type || existing.type;
                existing.version = version;
                await existing.save();
                results.push({ id, status: 'UPDATED' });
              } else {
                // Server is newer or equal -> conflict rejected
                conflicts.push({
                  id,
                  type,
                  reason: `Conflict: Server version (${existing.version}) is >= incoming version (${version}). Write rejected.`,
                });
              }
            } else {
              // Insert new
              const newSale = await SalesLedger.create({
                _id: targetId,
                salespersonId: req.user.id,
                brand: payload.brand,
                sku: payload.sku,
                quantity: payload.quantity,
                price: payload.price,
                amount: payload.quantity * payload.price,
                type: payload.type || 'PRIMARY',
                date: payload.date || new Date(timestamp),
                version: version || 1,
              });

              // Generate PDF invoice for the synced transaction
              const invoiceNumber = `INV-${newSale._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;
              const relativeInvoiceUrl = await PDFService.generateInvoice({
                invoiceNumber,
                date: new Date(newSale.date).toLocaleDateString(),
                salespersonName: req.user.username,
                brand: payload.brand,
                sku: payload.sku,
                quantity: payload.quantity,
                price: payload.price,
                amount: payload.quantity * payload.price,
                type: payload.type || 'PRIMARY',
              });

              newSale.invoiceUrl = relativeInvoiceUrl;
              await newSale.save();

              results.push({ id, status: 'CREATED', invoiceUrl: relativeInvoiceUrl });
            }
          } else if (type === 'purchases') {
            const existing = await PurchaseLedger.findById(targetId);
            if (existing) {
              if (version > existing.version) {
                existing.brand = payload.brand;
                existing.sku = payload.sku;
                existing.quantity = payload.quantity;
                existing.price = payload.price;
                existing.amount = payload.quantity * payload.price;
                existing.version = version;
                await existing.save();
                results.push({ id, status: 'UPDATED' });
              } else {
                conflicts.push({
                  id,
                  type,
                  reason: `Conflict: Server version (${existing.version}) is >= incoming version (${version}). Write rejected.`,
                });
              }
            } else {
              await PurchaseLedger.create({
                _id: targetId,
                purchaserId: req.user.id,
                brand: payload.brand,
                sku: payload.sku,
                quantity: payload.quantity,
                price: payload.price,
                amount: payload.quantity * payload.price,
                date: payload.date || new Date(timestamp),
                version: version || 1,
              });
              results.push({ id, status: 'CREATED' });
            }
          } else if (type === 'expenses') {
            const existing = await Expense.findById(targetId);
            if (existing) {
              // If already approved/rejected, we do not let offline mutations overwrite the state,
              // as this would break the supervisor approval audit trail!
              if (existing.status !== 'PENDING') {
                conflicts.push({
                  id,
                  type,
                  reason: `Conflict: Expense has already been processed by supervisors (status: ${existing.status}). Offline modification rejected.`,
                });
                continue;
              }

              if (version > existing.version) {
                existing.amount = payload.amount;
                existing.category = payload.category;
                existing.description = payload.description || '';
                existing.receiptUrl = payload.receiptUrl || existing.receiptUrl;
                existing.version = version;
                await existing.save();
                results.push({ id, status: 'UPDATED' });
              } else {
                conflicts.push({
                  id,
                  type,
                  reason: `Conflict: Server version (${existing.version}) is >= incoming version (${version}). Write rejected.`,
                });
              }
            } else {
              // Create expense - will invoke the standard workflow limit logic
              // To keep it simple, we check the config here
              const thresholdConfig = await Config.findOne({ key: 'EXPENSE_AUTO_APPROVE_THRESHOLD' });
              const threshold = thresholdConfig ? Number(thresholdConfig.value) : 5000;

              let status = 'PENDING';
              let approvalChain: any[] = [];
              let auditTrail: any[] = [];

              if (payload.amount <= threshold) {
                status = 'APPROVED';
                auditTrail.push({
                  status: 'APPROVED',
                  actorId: new Types.ObjectId(req.user.id),
                  remark: `Auto-approved via Sync (below limit of $${threshold})`,
                  approvedAmount: payload.amount,
                });
              } else {
                approvalChain = [
                  { step: 1, requiredRole: 'SUPERVISOR', status: 'PENDING' },
                  { step: 2, requiredRole: 'TOP_MANAGEMENT', status: 'PENDING' },
                ];
                auditTrail.push({
                  status: 'PENDING',
                  actorId: new Types.ObjectId(req.user.id),
                  remark: 'Submitted via sync queue. Above threshold, pending approvals.',
                });
              }

              await Expense.create({
                _id: targetId,
                employeeId: req.user.id,
                amount: payload.amount,
                category: payload.category,
                description: payload.description || '',
                receiptUrl: payload.receiptUrl || null,
                status,
                approvalChain,
                auditTrail,
                version: version || 1,
              });

              results.push({ id, status: 'CREATED' });
            }
          } else if (type === 'attendance') {
            // Attendance check-in / check-out LWW sync
            const dateStr = payload.date; // e.g. YYYY-MM-DD
            const existing = await Attendance.findOne({ employeeId: req.user.id, date: dateStr });

            if (existing) {
              // Update check-out details if incoming contains it and server doesn't
              if (payload.checkOutTime && !existing.checkOutTime) {
                existing.checkOutTime = new Date(payload.checkOutTime);
                existing.gpsCheckOut = payload.gpsCheckOut;
                await existing.save();
                results.push({ id, status: 'CHECKED_OUT' });
              } else {
                results.push({ id, status: 'NO_OP', reason: 'Attendance record already updated.' });
              }
            } else {
              // Create new check-in
              await Attendance.create({
                employeeId: req.user.id,
                date: dateStr,
                checkInTime: new Date(payload.checkInTime),
                gpsCheckIn: payload.gpsCheckIn,
                checkOutTime: payload.checkOutTime ? new Date(payload.checkOutTime) : null,
                gpsCheckOut: payload.gpsCheckOut || null,
              });
              results.push({ id, status: 'CREATED' });
            }
          }
        } catch (err: any) {
          conflicts.push({
            id: mut.id,
            type: mut.type,
            reason: `Error processing sync: ${err.message}`,
          });
        }
      }

      return res.json({
        success: true,
        results,
        conflicts,
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Sync pipeline execution failed', error: err.message });
    }
  }
}
