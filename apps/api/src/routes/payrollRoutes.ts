import { Router } from 'express';
import { PayrollController } from '../controllers/PayrollController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/preview', PayrollController.previewPayroll);
router.post('/run', PayrollController.runPayroll);
router.get('/history', PayrollController.getPayouts);

export default router;
