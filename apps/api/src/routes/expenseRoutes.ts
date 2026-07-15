import { Router } from 'express';
import { ExpenseController } from '../controllers/ExpenseController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.post('/', ExpenseController.createExpense);
router.get('/', ExpenseController.getExpenses);
router.put('/:id/approve', ExpenseController.approveExpense);
router.put('/:id/reject', ExpenseController.rejectExpense);

export default router;
