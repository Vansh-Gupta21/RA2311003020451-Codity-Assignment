import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { param } from '../../shared/param';


export async function listOrgs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const memberships = await prisma.organizationMember.findMany({
      where: { userId: req.user.userId },
      include: {
        organization: {
          include: { _count: { select: { members: true, projects: true } } },
        },
      },
    });
    res.json({ data: memberships.map(m => ({ ...m.organization, role: m.role })) });
  } catch (err) { next(err); }
}

export async function createOrg(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { name } = z.object({ name: z.string().min(2) }).parse(req.body);
    const org = await prisma.organization.create({ data: { name } });
    await prisma.organizationMember.create({
      data: { userId: req.user.userId, organizationId: org.id, role: 'OWNER' },
    });
    res.status(201).json({ data: org });
  } catch (err) { next(err); }
}

export async function getOrg(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const org = await prisma.organization.findUnique({
      where: { id: param(req.params.id) },
      include: {
        members: { include: { user: { select: { id: true, email: true, name: true } } } },
        projects: true,
      },
    });
    if (!org) throw AppError.notFound('Organization');
    res.json({ data: org });
  } catch (err) { next(err); }
}

export async function addMember(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { email, role } = z.object({
      email: z.string().email(),
      role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
    }).parse(req.body);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw AppError.notFound('User with that email');

    const existing = await prisma.organizationMember.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId: param(req.params.id) } },
    });
    if (existing) throw AppError.conflict('User is already a member');

    const member = await prisma.organizationMember.create({
      data: { userId: user.id, organizationId: param(req.params.id), role },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    res.status(201).json({ data: member });
  } catch (err) { next(err); }
}
