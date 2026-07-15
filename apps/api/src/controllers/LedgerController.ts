import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { SalesLedger, PurchaseLedger } from '../models/Ledger';
import { User } from '../models/User';
import { PDFService } from '../services/PDFService';
import { LedgerEntrySchema, UserRole } from '@repo/shared';

export class LedgerController {
  // --- Sales Ledger ---

  static async createSalesEntry(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      // Enforce: Only SALESPERSON or ADMIN can log sales
      if (req.user.role !== UserRole.SALESPERSON && req.user.role !== UserRole.ADMIN) {
        return res.status(403).json({ message: 'Only salespersons can record sales.' });
      }

      const result = LedgerEntrySchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ message: 'Validation failed', errors: result.error.errors });
      }

      const { brand, sku, quantity, price, type, date } = result.data;
      const amount = quantity * price;

      const salesEntry = await SalesLedger.create({
        salespersonId: req.user.id,
        brand,
        sku,
        quantity,
        price,
        amount,
        type,
        date: date || new Date(),
        version: 1,
      });

      // Auto-generate invoice
      const invoiceNumber = `INV-${salesEntry._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      const relativeInvoiceUrl = await PDFService.generateInvoice({
        invoiceNumber,
        date: new Date(salesEntry.date).toLocaleDateString(),
        salespersonName: req.user.username,
        brand,
        sku,
        quantity,
        price,
        amount,
        type,
      });

      salesEntry.invoiceUrl = relativeInvoiceUrl;
      await salesEntry.save();

      return res.status(201).json({
        message: 'Sales record created and invoice generated successfully.',
        data: salesEntry,
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to create sales record', error: err.message });
    }
  }

  static async getSalesEntries(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      let query: any = {};

      // RBAC Enforcement
      if (req.user.role === UserRole.SALESPERSON) {
        // Salespersons only see their own sales
        query.salespersonId = req.user.id;
      } else if (req.user.role === UserRole.SUPERVISOR) {
        // Supervisors see sales from employees reporting to them
        const supervisees = await User.find({ supervisorId: req.user.id }).select('_id');
        const superviseeIds = supervisees.map((s) => s._id);
        query.salespersonId = { $in: [...superviseeIds, req.user.id] };
      } else if (req.user.role === UserRole.PURCHASER) {
        // Purchasers should NOT see sales ledger at all
        return res.status(403).json({ message: 'Access denied. Purchasers cannot access Sales Ledger.' });
      }
      // ADMIN and TOP_MANAGEMENT see all (query remains empty)

      const entries = await SalesLedger.find(query)
        .populate('salespersonId', 'username role')
        .sort({ date: -1 });

      return res.json(entries);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch sales ledger', error: err.message });
    }
  }

  // --- Purchase Ledger ---

  static async createPurchaseEntry(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      // Enforce: Only PURCHASER or ADMIN can log purchases
      if (req.user.role !== UserRole.PURCHASER && req.user.role !== UserRole.ADMIN) {
        return res.status(403).json({ message: 'Only purchasers can record purchases.' });
      }

      const result = LedgerEntrySchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ message: 'Validation failed', errors: result.error.errors });
      }

      const { brand, sku, quantity, price, date } = result.data;
      const amount = quantity * price;

      const purchaseEntry = await PurchaseLedger.create({
        purchaserId: req.user.id,
        brand,
        sku,
        quantity,
        price,
        amount,
        date: date || new Date(),
        version: 1,
      });

      return res.status(201).json({
        message: 'Purchase record created successfully.',
        data: purchaseEntry,
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to create purchase record', error: err.message });
    }
  }

  static async getPurchaseEntries(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      let query: any = {};

      // RBAC Enforcement
      if (req.user.role === UserRole.PURCHASER) {
        // Purchasers only see their own purchases
        query.purchaserId = req.user.id;
      } else if (req.user.role === UserRole.SUPERVISOR) {
        // Supervisors see purchases of their supervisees
        const supervisees = await User.find({ supervisorId: req.user.id }).select('_id');
        const superviseeIds = supervisees.map((s) => s._id);
        query.purchaserId = { $in: [...superviseeIds, req.user.id] };
      } else if (req.user.role === UserRole.SALESPERSON) {
        // Salespersons should NOT see purchase ledger at all
        return res.status(403).json({ message: 'Access denied. Salespersons cannot access Purchase Ledger.' });
      }
      // ADMIN and TOP_MANAGEMENT see all (query remains empty)

      const entries = await PurchaseLedger.find(query)
        .populate('purchaserId', 'username role')
        .sort({ date: -1 });

      return res.json(entries);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch purchase ledger', error: err.message });
    }
  }
}
