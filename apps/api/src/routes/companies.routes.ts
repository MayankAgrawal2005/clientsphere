import { Router } from 'express';
import { createCompanySchema } from '@clientsphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';

export const companiesRouter = Router();
companiesRouter.use(authenticate);

companiesRouter.get('/', requirePermission('company:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const companies = await prisma.company.findMany({
      where: {
        organizationId: req.auth!.orgId,
        deletedAt: null,
        ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      },
      include: {
        _count: { select: { contactLinks: true, opportunities: true } },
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
    const company = await prisma.company.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: {
        contactLinks: { include: { contact: true } },
        opportunities: { include: { stage: true, owner: { select: { id: true, fullName: true } } } },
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
