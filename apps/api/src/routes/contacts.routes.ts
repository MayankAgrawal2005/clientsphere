import { Router } from 'express';
import { createContactSchema, normalizeEmail, normalizePhone } from '@clientsphere/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { recordAuditLog } from '../services/audit.service';

export const contactsRouter = Router();
contactsRouter.use(authenticate);

contactsRouter.get('/', requirePermission('contact:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const contacts = await prisma.contact.findMany({
      where: {
        organizationId: req.auth!.orgId,
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        companyLinks: {
          where: { isActive: true },
          include: { company: { select: { id: true, name: true, industry: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: contacts });
  } catch (err) {
    next(err);
  }
});

contactsRouter.get('/:id', requirePermission('contact:read'), async (req, res, next) => {
  try {
    const contact = await prisma.contact.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: {
        companyLinks: { include: { company: true } },
        opportunities: { include: { opportunity: { include: { stage: true } } } },
        activities: { orderBy: { occurredAt: 'desc' } },
        tasks: { orderBy: { dueAt: 'asc' } },
        consentRecords: { orderBy: { recordedAt: 'desc' } },
      },
    });
    if (!contact) throw new AppError(404, 'NOT_FOUND', 'Contact not found');
    res.json({ data: contact });
  } catch (err) {
    next(err);
  }
});

contactsRouter.post('/', requirePermission('contact:write'), async (req, res, next) => {
  try {
    const parsed = createContactSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid contact payload', parsed.error.flatten());
    }

    const normEmail = parsed.data.email ? normalizeEmail(parsed.data.email) : null;
    if (normEmail) {
      const dup = await prisma.contact.findUnique({
        where: {
          organizationId_normalizedEmail: { organizationId: req.auth!.orgId, normalizedEmail: normEmail },
        },
      });
      if (dup) {
        throw new AppError(409, 'DUPLICATE_CONTACT', 'A contact with this email already exists');
      }
    }

    const contact = await prisma.$transaction(async (tx) => {
      const c = await tx.contact.create({
        data: {
          organizationId: req.auth!.orgId,
          fullName: parsed.data.fullName,
          email: parsed.data.email ?? null,
          normalizedEmail: normEmail,
          phone: parsed.data.phone ?? null,
          normalizedPhone: normalizePhone(parsed.data.phone),
          consentMarketing: parsed.data.consentMarketing,
        },
      });

      if (parsed.data.companyLinks?.length) {
        for (const link of parsed.data.companyLinks) {
          const company = await tx.company.findFirst({
            where: { id: link.companyId, organizationId: req.auth!.orgId },
          });
          if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'Linked company not in organization');
          await tx.contactCompany.create({
            data: {
              organizationId: req.auth!.orgId,
              contactId: c.id,
              companyId: link.companyId,
              jobTitle: link.jobTitle ?? null,
              relationshipType: link.relationshipType,
              isPrimary: link.isPrimary,
            },
          });
        }
      }
      return c;
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'CONTACT_CREATED',
      entityType: 'Contact',
      entityId: contact.id,
      requestId: req.requestId,
    });

    res.status(201).json({ data: contact });
  } catch (err) {
    next(err);
  }
});

contactsRouter.post('/:id/companies', requirePermission('contact:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      companyId: z.string().uuid(),
      jobTitle: z.string().max(120).optional().nullable(),
      relationshipType: z.string().max(60).default('EMPLOYEE'),
      isPrimary: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid company link payload');

    const [contact, company] = await Promise.all([
      prisma.contact.findFirst({ where: { id: String(req.params.id), organizationId: req.auth!.orgId } }),
      prisma.company.findFirst({ where: { id: parsed.data.companyId, organizationId: req.auth!.orgId } }),
    ]);
    if (!contact || !company) throw new AppError(404, 'NOT_FOUND', 'Contact or Company not found');

    const link = await prisma.contactCompany.upsert({
      where: {
        organizationId_contactId_companyId: {
          organizationId: req.auth!.orgId,
          contactId: contact.id,
          companyId: company.id,
        },
      },
      update: {
        jobTitle: parsed.data.jobTitle ?? null,
        relationshipType: parsed.data.relationshipType,
        isPrimary: parsed.data.isPrimary,
        isActive: true,
      },
      create: {
        organizationId: req.auth!.orgId,
        contactId: contact.id,
        companyId: company.id,
        jobTitle: parsed.data.jobTitle ?? null,
        relationshipType: parsed.data.relationshipType,
        isPrimary: parsed.data.isPrimary,
      },
    });

    res.status(201).json({ data: link });
  } catch (err) {
    next(err);
  }
});
