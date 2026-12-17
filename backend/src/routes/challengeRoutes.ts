import { Router } from 'express';
import { ChallengeController } from '../controllers/challengeController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';

const router = Router();
router.post('/', authenticateToken, ChallengeController.create);
router.get('/mine', authenticateToken, ChallengeController.mine);
router.get('/:id', authenticateToken, ChallengeController.get);
router.post('/:id/accept', authenticateToken, ChallengeController.accept);
router.post('/:id/ready', authenticateToken, ChallengeController.ready);
router.post('/:id/start-now', authenticateToken, ChallengeController.startNow);
router.post('/:id/room', authenticateToken, ChallengeController.room);
router.post('/:id/cancel', authenticateToken, ChallengeController.cancel);
export default router;
