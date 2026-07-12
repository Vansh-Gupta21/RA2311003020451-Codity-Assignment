import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listScheduledJobs, createScheduledJob, updateScheduledJob, deleteScheduledJob } from '../controllers/scheduledJobs.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listScheduledJobs);
router.post('/', createScheduledJob);
router.patch('/:id', updateScheduledJob);
router.delete('/:id', deleteScheduledJob);

export default router;
