import { Router } from 'express';
import { StreakController } from '../controllers/streakController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';

const router = Router();
router.post('/touch', authenticateToken, StreakController.touch);
router.get('/', authenticateToken, StreakController.get);
export default router;
