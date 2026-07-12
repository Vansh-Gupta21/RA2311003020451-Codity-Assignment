import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { param } from '../../shared/param';


export async function listProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { orgId } = z.object({ orgId: z.string().optional() }).parse(req.query);

    // Get orgs user belongs to
    const memberOrgs = await prisma.organizationMember.findMany({
      where: { userId: req.user.userId },
      select: { organizationId: true },
    });
    const orgIds = memberOrgs.map(m => m.organizationId);

    const projects = await prisma.project.findMany({
      where: {
        organizationId: orgId ? orgId : { in: orgIds },
      },
      include: { _count: { select: { queues: true } }, organization: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: projects });
  } catch (err) { next(err); }
}

export async function createProject(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { name, description, organizationId } = z.object({
      name: z.string().min(2),
      description: z.string().optional(),
      organizationId: z.string(),
    }).parse(req.body);

    const project = await prisma.project.create({
      data: { name, description: description || '', organizationId },
    });
    res.status(201).json({ data: project });
  } catch (err) { next(err); }
}

export async function getProject(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const project = await prisma.project.findUnique({
      where: { id: param(req.params.id) },
      include: {
        organization: true,
        queues: { include: { _count: { select: { jobs: true } }, retryPolicy: true } },
      },
    });
    if (!project) throw AppError.notFound('Project');
    res.json({ data: project });
  } catch (err) { next(err); }
}

export async function deleteProject(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    await prisma.project.delete({ where: { id: param(req.params.id) } });
    res.status(204).send();
  } catch (err) { next(err); }
}
