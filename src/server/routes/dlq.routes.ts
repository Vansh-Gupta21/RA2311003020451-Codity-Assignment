import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listDLQ, retryDLQEntry, deleteDLQEntry } from '../controllers/dlq.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listDLQ);
router.post('/:id/retry', retryDLQEntry);
router.delete('/:id', deleteDLQEntry);

export default router;
