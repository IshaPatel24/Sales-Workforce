import { Router } from 'express';
import { AuthController } from '../controllers/AuthController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.get('/supervisors', AuthController.getSupervisors);
router.get('/employees', authenticate, AuthController.getEmployees);

export default router;
