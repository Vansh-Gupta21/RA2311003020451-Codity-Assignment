import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listQueues, createQueue, getQueue, updateQueue, deleteQueue } from '../controllers/queues.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listQueues);
router.post('/', createQueue);
router.get('/:id', getQueue);
router.patch('/:id', updateQueue);
router.delete('/:id', deleteQueue);

export default router;
