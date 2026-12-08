import { z } from 'zod';
import { UserRole } from './roles';
import { LeadStatus, TaskPriority, TaskStatus, TicketPriority, TicketStatus } from './enums';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  rememberMe: z.boolean().optional().default(true),
});

export const registerOrganizationSchema = z.object({
  organizationName: z.string().min(2).max(120),
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().max(30).optional().nullable(),
  password: z.string().min(8).max(128),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'You must accept the terms and privacy policy' }) }),
});

export const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().max(30).optional().nullable(),
});

export const inviteStaffSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  role: z.nativeEnum(UserRole),
  teamId: z.string().uuid().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  designation: z.string().max(100).optional().nullable(),
});

export const activateInvitationSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120).optional(),
});

export const createLeadSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  companyName: z.string().max(150).optional().nullable(),
  jobTitle: z.string().max(120).optional().nullable(),
  sourceName: z.string().max(80).optional(),
  campaignId: z.string().uuid().optional().nullable(),
  interestedService: z.string().max(150).optional().nullable(),
  estimatedBudgetPaise: z.number().int().nonnegative().optional().nullable(),
  consentMarketing: z.boolean().default(false),
  notes: z.string().max(4000).optional().nullable(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
});

export const updateLeadSchema = createLeadSchema.partial().extend({
  status: z.nativeEnum(LeadStatus).optional(),
  ownerId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
  version: z.number().int().nonnegative().optional(),
});

export const convertLeadSchema = z.object({
  companyId: z.string().uuid().optional(),
  companyName: z.string().min(2).max(150).optional(),
  contactId: z.string().uuid().optional(),
  createOpportunity: z.boolean().default(true),
  opportunityTitle: z.string().min(2).max(200).optional(),
  expectedValuePaise: z.number().int().nonnegative().nullable().optional(),
  ownerId: z.string().uuid().optional().nullable(),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  expectedCloseDate: z.string().datetime().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const createContactSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  consentMarketing: z.boolean().default(false),
  companyLinks: z
    .array(
      z.object({
        companyId: z.string().uuid(),
        jobTitle: z.string().max(120).optional().nullable(),
        relationshipType: z.string().max(60).default('EMPLOYEE'),
        isPrimary: z.boolean().default(false),
      })
    )
    .optional(),
});

export const createCompanySchema = z.object({
  name: z.string().min(2).max(150),
  industry: z.string().max(100).optional().nullable(),
  website: z.string().max(255).optional().nullable(),
  size: z.string().max(50).optional().nullable(),
  location: z.string().max(150).optional().nullable(),
});

export const createOpportunitySchema = z.object({
  title: z.string().min(2).max(200),
  companyId: z.string().uuid(),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  expectedValuePaise: z.number().int().nonnegative(),
  probability: z.number().int().min(0).max(100).optional(),
  expectedCloseDate: z.string().datetime().optional().nullable(),
  contactIds: z.array(z.string().uuid()).optional(),
  collaboratorIds: z.array(z.string().uuid()).optional(),
});

export const createTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional().nullable(),
  dueAt: z.string().datetime(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  status: z.nativeEnum(TaskStatus).default(TaskStatus.PENDING),
  assigneeId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional().nullable(),
  opportunityId: z.string().uuid().optional().nullable(),
  contactId: z.string().uuid().optional().nullable(),
});

export const createQuotationSchema = z.object({
  opportunityId: z.string().uuid(),
  title: z.string().min(2).max(200).optional(),
  validUntil: z.string().datetime(),
  termsAndConditions: z.string().max(4000).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  items: z
    .array(
      z.object({
        description: z.string().min(2).max(250),
        quantity: z.number().int().positive(),
        unitPricePaise: z.number().int().nonnegative(),
        discountPaise: z.number().int().nonnegative().default(0),
        taxRateBps: z.number().int().min(0).max(5000).default(1800),
      })
    )
    .min(1),
});

export const createTicketSchema = z.object({
  companyId: z.string().uuid().optional().nullable(),
  contactId: z.string().uuid().optional().nullable(),
  opportunityId: z.string().uuid().optional().nullable(),
  subject: z.string().min(3).max(200),
  description: z.string().min(5).max(4000),
  priority: z.nativeEnum(TicketPriority).default(TicketPriority.MEDIUM),
  status: z.nativeEnum(TicketStatus).default(TicketStatus.OPEN),
});

export const aiCopilotRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
  contextType: z.enum(['LEAD', 'OPPORTUNITY', 'COMPANY', 'SUPPORT', 'PIPELINE', 'GENERAL']).default('GENERAL'),
  contextId: z.string().uuid().optional(),
});
