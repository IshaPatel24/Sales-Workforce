import { Router } from 'express';
import { SyncController } from '../controllers/SyncController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.post('/', SyncController.sync);

export default router;
