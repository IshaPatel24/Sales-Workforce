import express from 'express';
import cors from 'cors';
import path from 'path';
import authRoutes from './routes/authRoutes';
import ledgerRoutes from './routes/ledgerRoutes';
import expenseRoutes from './routes/expenseRoutes';
import attendanceRoutes from './routes/attendanceRoutes';
import payrollRoutes from './routes/payrollRoutes';
import configRoutes from './routes/configRoutes';
import syncRoutes from './routes/syncRoutes';
import { authenticate, AuthenticatedRequest } from './middleware/auth';
import { Notification } from './models/Notification';

const app = express();

app.use(cors());
app.use(express.json());

// Serve PDF performance invoices and compressed receipts statically
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes mapping
app.use('/api/auth', authRoutes);
app.use('/api/ledger', ledgerRoutes);
app.use('/api/expense', expenseRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/config', configRoutes);
app.use('/api/sync', syncRoutes);

// Endpoint to fetch mock push notifications audit trail
app.get('/api/notifications', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
    const list = await Notification.find({ userId: req.user.id }).sort({ createdAt: -1 });
    return res.json(list);
  } catch (err: any) {
    return res.status(500).json({ message: 'Failed to fetch notification logs', error: err.message });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

export default app;
