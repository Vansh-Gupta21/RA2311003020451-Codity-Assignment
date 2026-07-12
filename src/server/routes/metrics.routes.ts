import { prisma } from '../../shared/db';
import { Router } from 'express';
import { getMetricsSummary, getThroughput, getQueueMetrics, getJobTypeDistribution } from '../controllers/metrics.controller';

const router = Router();

router.get('/summary', getMetricsSummary);
router.get('/throughput', getThroughput);
router.get('/queues', getQueueMetrics);
router.get('/job-types', getJobTypeDistribution);

export default router;
