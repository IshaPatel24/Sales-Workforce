import { Router } from 'express';
import { AttendanceController } from '../controllers/AttendanceController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.post('/check-in', AttendanceController.checkIn);
router.post('/check-out', AttendanceController.checkOut);
router.get('/history', AttendanceController.getAttendanceHistory);

export default router;
