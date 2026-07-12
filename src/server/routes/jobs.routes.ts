import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listJobs, createJob, createBatchJobs, getJob, getJobExecutions, retryJob, deleteJob } from '../controllers/jobs.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listJobs);
router.post('/', createJob);
router.post('/batch', createBatchJobs);
router.get('/:id', getJob);
router.get('/:id/executions', getJobExecutions);
router.post('/:id/retry', retryJob);
router.delete('/:id', deleteJob);

export default router;
