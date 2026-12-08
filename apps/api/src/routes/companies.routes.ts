import { Router } from 'express';
import { createCompanySchema } from '@clientsphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { getCompanyScopeWhere } from '../lib/scope';

export const companiesRouter = Router();
companiesRouter.use(authenticate);

companiesRouter.get('/', requirePermission('company:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const scopeWhere = getCompanyScopeWhere(req.auth!);
    const companies = await prisma.company.findMany({
      where: {
        AND: [
          scopeWhere,
          ...(search ? [{ name: { contains: search, mode: 'insensitive' as const } }] : []),
        ],
      },
      include: {
        _count: { select: { contactLinks: true, opportunities: true } },
        opportunities: {
          where: { deletedAt: null },
          select: { id: true, title: true, expectedValuePaise: true, stage: { select: { name: true } } },
          take: 5,
        },
      },
      orderBy: { name: 'asc' },
    });
    res.json({ data: companies });
  } catch (err) {
    next(err);
  }
});

companiesRouter.get('/:id', requirePermission('company:read'), async (req, res, next) => {
  try {
    const scopeWhere = getCompanyScopeWhere(req.auth!);
    const company = await prisma.company.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
      include: {
        contactLinks: { include: { contact: true } },
        opportunities: { include: { stage: true, owner: { select: { id: true, fullName: true } }, quotations: true } },
        activities: { orderBy: { occurredAt: 'desc' } },
      },
    });
    if (!company) throw new AppError(404, 'NOT_FOUND', 'Company not found');
    res.json({ data: company });
  } catch (err) {
    next(err);
  }
});

companiesRouter.post('/', requirePermission('company:write'), async (req, res, next) => {
  try {
    const parsed = createCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid company payload', parsed.error.flatten());
    }
    const company = await prisma.company.create({
      data: {
        organizationId: req.auth!.orgId,
        ...parsed.data,
        ownerId: req.auth!.userId,
      },
    });
    res.status(201).json({ data: company });
  } catch (err) {
    next(err);
  }
});

companiesRouter.patch('/:id', requirePermission('company:write'), async (req, res, next) => {
  try {
    const parsed = createCompanySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid company update', parsed.error.flatten());
    }
    const scopeWhere = getCompanyScopeWhere(req.auth!);
    const existing = await prisma.company.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Company not found');

    const updated = await prisma.company.update({
      where: { id: existing.id },
      data: { ...parsed.data, version: { increment: 1 } },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});
