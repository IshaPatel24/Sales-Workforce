import { Router } from 'express';
import { LedgerController } from '../controllers/LedgerController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.post('/sales', LedgerController.createSalesEntry);
router.get('/sales', LedgerController.getSalesEntries);

router.post('/purchases', LedgerController.createPurchaseEntry);
router.get('/purchases', LedgerController.getPurchaseEntries);

export default router;
