import { prisma } from '../../shared/db';
import { Router } from 'express';
import { listProjects, createProject, getProject, deleteProject } from '../controllers/projects.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', listProjects);
router.post('/', createProject);
router.get('/:id', getProject);
router.delete('/:id', deleteProject);

export default router;
