import { prisma } from '../../shared/db';
import { Router } from 'express';
import {
  registerWorker, listWorkers, getWorker,
  heartbeat, claimJob, updateJobStatus, addJobLogs, deregisterWorker,
} from '../controllers/workers.controller';

const router = Router();
// Workers use their own API key/id — no JWT required (internal service)
router.post('/register', registerWorker);
router.get('/', listWorkers);
router.get('/:id', getWorker);
router.post('/:id/heartbeat', heartbeat);
router.post('/:id/claim-job', claimJob);
router.patch('/:id/jobs/:jobId', updateJobStatus);
router.post('/:id/jobs/:jobId/logs', addJobLogs);
router.delete('/:id', deregisterWorker);

export default router;
