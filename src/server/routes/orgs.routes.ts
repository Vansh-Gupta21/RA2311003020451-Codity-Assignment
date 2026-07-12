import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listOrgs, createOrg, getOrg, addMember } from '../controllers/orgs.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listOrgs);
router.post('/', createOrg);
router.get('/:id', getOrg);
router.post('/:id/members', addMember);

export default router;
