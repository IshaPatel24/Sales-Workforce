import { Router } from 'express';
import { ConfigController } from '../controllers/ConfigController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/', ConfigController.getConfigs);
router.put('/', ConfigController.updateConfig);

export default router;
