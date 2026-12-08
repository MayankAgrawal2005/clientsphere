import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient, UserRole, LeadStatus, TaskPriority, TaskStatus, ActivityType, QuotationStatus, TicketPriority, TicketStatus, OnboardingStatus } from '@prisma/client';
import * as crypto from 'crypto';

const apiEnv = path.resolve(__dirname, '../../apps/api/.env');
if (fs.existsSync(apiEnv)) dotenv.config({ path: apiEnv });

const prisma = new PrismaClient();

// Simple scrypt/argon2-compatible or bcrypt-compatible hash helper.
// We use Node's built-in scrypt or bcryptjs if installed; let's use bcryptjs in api & seed.
import bcrypt from 'bcryptjs';

function deterministicMockEmbedding(text: string, dim = 384): number[] {
  const vec: number[] = [];
  let hash = crypto.createHash('sha256').update(text).digest();
  for (let i = 0; i < dim; i++) {
    if (i > 0 && i % 32 === 0) {
      hash = crypto.createHash('sha256').update(hash).digest();
    }
    const val = (hash[i % 32] / 255) * 2 - 1;
    vec.push(Number(val.toFixed(6)));
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

async function main() {
  if (process.env.SEED_DEMO_DATA !== 'true') {
    console.log('SEED_DEMO_DATA is not "true". Skipping demo seed safely.');
    return;
  }

  const demoPassword = process.env.DEMO_PASSWORD || '12345678';
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  console.log('Seeding ClientSphere synthetic demo organizations...');

  // 1. Primary Organization: DemoTech Solutions
  const demoOrg = await prisma.organization.upsert({
    where: { slug: 'demotech-solutions' },
    update: { name: 'DemoTech Solutions', aiEnabled: true },
    create: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'DemoTech Solutions',
      slug: 'demotech-solutions',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      aiEnabled: true,
    },
  });

  // 2. Second Organization for Tenant Isolation: Nova Solutions
  const novaOrg = await prisma.organization.upsert({
    where: { slug: 'nova-solutions' },
    update: { name: 'Nova Solutions', aiEnabled: true },
    create: {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Nova Solutions',
      slug: 'nova-solutions',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      aiEnabled: true,
    },
  });

  // 3. Platform Super Admin (independent of any customer organization)
  await prisma.user.upsert({
    where: { email: 'superadmin@clientsphere.test' },
    update: { fullName: 'Super Admin', isSuperAdmin: true, isActive: true, emailVerifiedAt: new Date() },
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'superadmin@clientsphere.test',
      fullName: 'Super Admin',
      passwordHash,
      isSuperAdmin: true,
      isActive: true,
      emailVerifiedAt: new Date(),
    },
  });

  // Default Platform Settings
  await prisma.platformSetting.upsert({
    where: { key: 'platform_config' },
    update: {},
    create: {
      key: 'platform_config',
      valueJson: {
        publicRegistrationEnabled: true,
        aiDailyLimitPerOrg: 100,
        emailDailyLimitPerOrg: 50,
        maintenanceMode: false,
      },
    },
  });

  // Clean up any leftover automated E2E test fixture records
  await prisma.lead.deleteMany({ where: { fullName: 'E2E Smoke Prospect' } });

  // 4. Demo Users
  const demoUsers = [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', email: 'admin@demo.clientsphere.test', fullName: 'Admin', role: UserRole.CRM_ADMIN },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', email: 'manager@demo.clientsphere.test', fullName: 'Rahul', role: UserRole.SALES_MANAGER },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', email: 'sales@demo.clientsphere.test', fullName: 'Amit', role: UserRole.SALES_REP },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', email: 'sales2@demo.clientsphere.test', fullName: 'Neha', role: UserRole.SALES_REP },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', email: 'marketing@demo.clientsphere.test', fullName: 'Priya', role: UserRole.MARKETING_USER },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', email: 'support@demo.clientsphere.test', fullName: 'Riya', role: UserRole.SUPPORT_USER },
  ];

  const userMap: Record<string, string> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, isActive: true },
      create: { id: u.id, email: u.email, fullName: u.fullName, passwordHash, isActive: true },
    });
    userMap[u.email] = user.id;

    await prisma.organizationMembership.upsert({
      where: { organizationId_userId: { organizationId: demoOrg.id, userId: user.id } },
      update: { role: u.role, isActive: true },
      create: { organizationId: demoOrg.id, userId: user.id, role: u.role, isActive: true },
    });
  }

  // Nova Solutions isolated admin user
  const novaAdmin = await prisma.user.upsert({
    where: { email: 'admin@nova.clientsphere.test' },
    update: { fullName: 'Nova Admin', isActive: true },
    create: {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      email: 'admin@nova.clientsphere.test',
      fullName: 'Nova Admin',
      passwordHash,
      isActive: true,
    },
  });
  await prisma.organizationMembership.upsert({
    where: { organizationId_userId: { organizationId: novaOrg.id, userId: novaAdmin.id } },
    update: { role: UserRole.CRM_ADMIN, isActive: true },
    create: { organizationId: novaOrg.id, userId: novaAdmin.id, role: UserRole.CRM_ADMIN, isActive: true },
  });

  // 4. Sales Team in DemoTech
  const enterpriseTeam = await prisma.team.upsert({
    where: { organizationId_name: { organizationId: demoOrg.id, name: 'Enterprise Sales' } },
    update: {},
    create: {
      id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      organizationId: demoOrg.id,
      name: 'Enterprise Sales',
      description: 'Core B2B sales team led by Rahul',
    },
  });

  // 5. Default Pipeline & Stages
  const pipeline = await prisma.pipeline.upsert({
    where: { organizationId_name: { organizationId: demoOrg.id, name: 'Standard B2B Pipeline' } },
    update: { isDefault: true },
    create: {
      id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      organizationId: demoOrg.id,
      name: 'Standard B2B Pipeline',
      isDefault: true,
    },
  });

  const stageSpecs = [
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd11', name: 'Discovery', orderIndex: 1, probability: 15, isWon: false, isLost: false },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd12', name: 'Qualification', orderIndex: 2, probability: 35, isWon: false, isLost: false },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd13', name: 'Proposal', orderIndex: 3, probability: 60, isWon: false, isLost: false },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd14', name: 'Negotiation', orderIndex: 4, probability: 80, isWon: false, isLost: false },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd15', name: 'Closed Won', orderIndex: 5, probability: 100, isWon: true, isLost: false },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd16', name: 'Closed Lost', orderIndex: 6, probability: 0, isWon: false, isLost: true },
  ];

  const stageMap: Record<string, string> = {};
  for (const s of stageSpecs) {
    const stage = await prisma.pipelineStage.upsert({
      where: { pipelineId_name: { pipelineId: pipeline.id, name: s.name } },
      update: { orderIndex: s.orderIndex, probability: s.probability, isWon: s.isWon, isLost: s.isLost },
      create: { ...s, pipelineId: pipeline.id },
    });
    stageMap[s.name] = stage.id;
  }

  // Nova default pipeline
  const novaPipeline = await prisma.pipeline.upsert({
    where: { organizationId_name: { organizationId: novaOrg.id, name: 'Nova Pipeline' } },
    update: { isDefault: true },
    create: { id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', organizationId: novaOrg.id, name: 'Nova Pipeline', isDefault: true },
  });
  await prisma.pipelineStage.upsert({
    where: { pipelineId_name: { pipelineId: novaPipeline.id, name: 'Discovery' } },
    update: {},
    create: { pipelineId: novaPipeline.id, name: 'Discovery', orderIndex: 1, probability: 20 },
  });

  // 6. Lead Sources
  for (const src of [
    { name: 'Website Enquiry', channel: 'WEB' },
    { name: 'LinkedIn Campaign', channel: 'SOCIAL' },
    { name: 'Partner Referral', channel: 'REFERRAL' },
    { name: 'CSV Import', channel: 'IMPORT' },
  ]) {
    await prisma.leadSource.upsert({
      where: { organizationId_name: { organizationId: demoOrg.id, name: src.name } },
      update: {},
      create: { organizationId: demoOrg.id, name: src.name, channel: src.channel },
    });
  }

  // 7. Sample Companies
  const companies = [
    { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', name: 'Alpha Solutions', industry: 'IT Services', size: '50-200', location: 'Bengaluru', website: 'https://alphasolutions.example.com' },
    { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', name: 'Bright Technologies', industry: 'SaaS', size: '200-500', location: 'Pune', website: 'https://brighttech.example.com' },
    { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', name: 'Sunrise Services', industry: 'Consulting', size: '10-50', location: 'Mumbai', website: 'https://sunriseservices.example.com' },
    { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', name: 'GreenTech Systems', industry: 'CleanTech', size: '50-200', location: 'Hyderabad', website: 'https://greentech.example.com' },
  ];

  for (const c of companies) {
    await prisma.company.upsert({
      where: { id: c.id },
      update: { name: c.name },
      create: { ...c, organizationId: demoOrg.id, ownerId: userMap['sales@demo.clientsphere.test'] },
    });
  }

  // 8. Sample Contacts + Many-to-Many ContactCompany
  const contacts = [
    { id: 'ffffffff-ffff-4fff-8fff-fffffffffff1', fullName: 'Ravi Sharma', email: 'ravi.sharma@alphasolutions.example.com', phone: '+919876543210' },
    { id: 'ffffffff-ffff-4fff-8fff-fffffffffff2', fullName: 'Anjali Verma', email: 'anjali.verma@brighttech.example.com', phone: '+919876543211' },
    { id: 'ffffffff-ffff-4fff-8fff-fffffffffff3', fullName: 'Rohit Gupta', email: 'rohit.gupta@sunriseservices.example.com', phone: '+919876543212' },
    { id: 'ffffffff-ffff-4fff-8fff-fffffffffff4', fullName: 'Pooja Jain', email: 'pooja.jain@greentech.example.com', phone: '+919876543213' },
  ];

  for (const ct of contacts) {
    await prisma.contact.upsert({
      where: { organizationId_normalizedEmail: { organizationId: demoOrg.id, normalizedEmail: ct.email } },
      update: { fullName: ct.fullName },
      create: {
        ...ct,
        normalizedEmail: ct.email,
        normalizedPhone: ct.phone,
        organizationId: demoOrg.id,
        consentMarketing: true,
      },
    });
  }

  // Ravi Sharma belongs to BOTH Alpha Solutions (Primary CTO) and Sunrise Services (Advisor)
  const contactLinks = [
    { contactId: contacts[0].id, companyId: companies[0].id, jobTitle: 'CTO', relationshipType: 'EXECUTIVE', isPrimary: true },
    { contactId: contacts[0].id, companyId: companies[2].id, jobTitle: 'Technical Advisor', relationshipType: 'ADVISOR', isPrimary: false },
    { contactId: contacts[1].id, companyId: companies[1].id, jobTitle: 'VP Engineering', relationshipType: 'DECISION_MAKER', isPrimary: true },
    { contactId: contacts[2].id, companyId: companies[2].id, jobTitle: 'Founder', relationshipType: 'OWNER', isPrimary: true },
    { contactId: contacts[3].id, companyId: companies[3].id, jobTitle: 'Head of Operations', relationshipType: 'CHAMPION', isPrimary: true },
  ];

  for (const link of contactLinks) {
    await prisma.contactCompany.upsert({
      where: { organizationId_contactId_companyId: { organizationId: demoOrg.id, contactId: link.contactId, companyId: link.companyId } },
      update: { jobTitle: link.jobTitle, isPrimary: link.isPrimary },
      create: { ...link, organizationId: demoOrg.id },
    });
  }

  // 9. Sample Opportunities (including shared Amit+Neha, Closed Won, Closed Lost)
  const opps = [
    { id: '10101010-1010-4010-8010-101010101001', title: 'Website Development', companyId: companies[2].id, stage: 'Discovery', value: 7500000, prob: 15, owner: 'sales@demo.clientsphere.test' },
    { id: '10101010-1010-4010-8010-101010101002', title: 'CRM Implementation', companyId: companies[0].id, stage: 'Proposal', value: 15000000, prob: 60, owner: 'sales@demo.clientsphere.test' },
    { id: '10101010-1010-4010-8010-101010101003', title: 'Digital Marketing', companyId: companies[3].id, stage: 'Closed Lost', value: 4000000, prob: 0, owner: 'sales2@demo.clientsphere.test', reason: 'Budget deferred to next quarter' },
    { id: '10101010-1010-4010-8010-101010101004', title: 'Cloud Migration', companyId: companies[1].id, stage: 'Negotiation', value: 20000000, prob: 80, owner: 'sales@demo.clientsphere.test' },
    { id: '10101010-1010-4010-8010-101010101005', title: 'Annual Support Contract', companyId: companies[0].id, stage: 'Closed Won', value: 6000000, prob: 100, owner: 'sales2@demo.clientsphere.test', reason: 'Signed SLA agreement' },
  ];

  for (const o of opps) {
    await prisma.opportunity.upsert({
      where: { id: o.id },
      update: { title: o.title, expectedValuePaise: o.value },
      create: {
        id: o.id,
        organizationId: demoOrg.id,
        title: o.title,
        companyId: o.companyId,
        pipelineId: pipeline.id,
        stageId: stageMap[o.stage],
        ownerId: userMap[o.owner],
        expectedValuePaise: o.value,
        probability: o.prob,
        winLossReason: o.reason ?? null,
        expectedCloseDate: new Date(Date.now() + 14 * 86400 * 1000),
        actualCloseDate: o.stage.startsWith('Closed') ? new Date() : null,
      },
    });
  }

  // Share "Cloud Migration" between Amit (owner) and Neha (collaborator)
  await prisma.opportunityMember.upsert({
    where: { opportunityId_userId: { opportunityId: opps[3].id, userId: userMap['sales2@demo.clientsphere.test'] } },
    update: { canEdit: true },
    create: { opportunityId: opps[3].id, userId: userMap['sales2@demo.clientsphere.test'], role: 'COLLABORATOR', canEdit: true },
  });

  // 10. Campaign & Leads
  const campaign = await prisma.campaign.upsert({
    where: { id: '20202020-2020-4020-8020-202020202001' },
    update: {},
    create: {
      id: '20202020-2020-4020-8020-202020202001',
      organizationId: demoOrg.id,
      name: 'Q4 Enterprise SaaS Outreach',
      channel: 'LINKEDIN',
      status: 'ACTIVE',
      budgetPaise: 5000000,
      startDate: new Date(Date.now() - 15 * 86400 * 1000),
      endDate: new Date(Date.now() + 30 * 86400 * 1000),
    },
  });

  const webSource = await prisma.leadSource.findFirst({ where: { organizationId: demoOrg.id, name: 'Website Enquiry' } });
  const lead1 = await prisma.lead.upsert({
    where: { id: '30303030-3030-4030-8030-303030303001' },
    update: {},
    create: {
      id: '30303030-3030-4030-8030-303030303001',
      organizationId: demoOrg.id,
      fullName: 'Vikram Mehta',
      email: 'vikram.mehta@fintechindia.example.com',
      normalizedEmail: 'vikram.mehta@fintechindia.example.com',
      phone: '+919811122233',
      normalizedPhone: '+919811122233',
      companyName: 'FinTech India Pvt Ltd',
      jobTitle: 'VP Product',
      sourceId: webSource?.id,
      campaignId: campaign.id,
      interestedService: 'Enterprise CRM Suite',
      estimatedBudgetPaise: 12000000,
      status: LeadStatus.QUALIFIED,
      ownerId: userMap['sales@demo.clientsphere.test'],
      teamId: enterpriseTeam.id,
      score: 82,
      consentMarketing: true,
      nextFollowUpAt: new Date(Date.now() + 2 * 86400 * 1000),
      notes: 'Requested architecture demo and pricing breakdown.',
    },
  });

  await prisma.leadScore.upsert({
    where: { leadId: lead1.id },
    update: {},
    create: {
      organizationId: demoOrg.id,
      leadId: lead1.id,
      totalScore: 82,
      factorsJson: [
        { factor: 'Corporate Email', points: 20, reason: 'Verified business domain' },
        { factor: 'Budget >= ₹1,00,000', points: 30, reason: 'High deal potential' },
        { factor: 'Decision Maker Title', points: 20, reason: 'VP Product' },
        { factor: 'Marketing Consent', points: 12, reason: 'Opted-in for follow-up' },
      ],
    },
  });

  // Nova isolated lead (must NEVER appear to DemoTech users)
  await prisma.lead.upsert({
    where: { id: '30303030-3030-4030-8030-303030303099' },
    update: {},
    create: {
      id: '30303030-3030-4030-8030-303030303099',
      organizationId: novaOrg.id,
      fullName: 'Secret Nova Prospect',
      email: 'secret@novaclient.example.com',
      normalizedEmail: 'secret@novaclient.example.com',
      companyName: 'Nova Confidential Corp',
      status: LeadStatus.NEW,
      ownerId: novaAdmin.id,
      score: 65,
    },
  });

  // 11. Tasks & Activities
  await prisma.task.upsert({
    where: { id: '40404040-4040-4040-8040-404040404001' },
    update: {},
    create: {
      id: '40404040-4040-4040-8040-404040404001',
      organizationId: demoOrg.id,
      title: 'Send revised CRM Implementation proposal to Alpha Solutions',
      description: 'Include multi-tenant SLA and onboarding timeline.',
      dueAt: new Date(Date.now() - 86400 * 1000), // intentionally overdue for demo/AI detection
      priority: TaskPriority.HIGH,
      status: TaskStatus.PENDING,
      assigneeId: userMap['sales@demo.clientsphere.test'],
      createdById: userMap['manager@demo.clientsphere.test'],
      opportunityId: opps[1].id,
    },
  });

  await prisma.activity.upsert({
    where: { id: '50505050-5050-4050-8050-505050505001' },
    update: {},
    create: {
      id: '50505050-5050-4050-8050-505050505001',
      organizationId: demoOrg.id,
      type: ActivityType.CALL,
      subject: 'Discovery call with Ravi Sharma (Alpha Solutions)',
      description: 'Discussed 25-seat CRM rollout and data migration.',
      durationMins: 32,
      outcome: 'POSITIVE',
      createdById: userMap['sales@demo.clientsphere.test'],
      companyId: companies[0].id,
      contactId: contacts[0].id,
      opportunityId: opps[1].id,
    },
  });

  // 12. Quotation
  await prisma.quotation.upsert({
    where: { organizationId_quotationNumber: { organizationId: demoOrg.id, quotationNumber: 'QT-2026-001' } },
    update: {},
    create: {
      id: '60606060-6060-4060-8060-606060606001',
      organizationId: demoOrg.id,
      opportunityId: opps[1].id,
      quotationNumber: 'QT-2026-001',
      status: QuotationStatus.SENT,
      subtotalPaise: 12711864,
      taxPaise: 2288136,
      totalPaise: 15000000,
      validUntil: new Date(Date.now() + 21 * 86400 * 1000),
      notes: '18% GST included. Razorpay Test Mode deposit link optional.',
      createdById: userMap['sales@demo.clientsphere.test'],
      items: {
        create: [
          {
            description: 'ClientSphere Enterprise CRM License (Annual)',
            quantity: 1,
            unitPricePaise: 12711864,
            discountPaise: 0,
            taxRateBps: 1800,
            lineTotalPaise: 15000000,
          },
        ],
      },
    },
  });

  // 13. Customer Onboarding & Support Ticket (for Closed Won opp #5)
  await prisma.customerOnboarding.upsert({
    where: { opportunityId: opps[4].id },
    update: {},
    create: {
      organizationId: demoOrg.id,
      opportunityId: opps[4].id,
      companyId: companies[0].id,
      assignedToId: userMap['support@demo.clientsphere.test'],
      status: OnboardingStatus.IN_PROGRESS,
      dueDate: new Date(Date.now() + 10 * 86400 * 1000),
      checklistJson: [
        { step: 'Kickoff call completed', done: true },
        { step: 'Admin workspace provisioned', done: true },
        { step: 'Data migration verified', done: false },
      ],
    },
  });

  await prisma.supportTicket.upsert({
    where: { organizationId_ticketRef: { organizationId: demoOrg.id, ticketRef: 'TKT-2026-001' } },
    update: {},
    create: {
      organizationId: demoOrg.id,
      ticketRef: 'TKT-2026-001',
      companyId: companies[0].id,
      contactId: contacts[0].id,
      opportunityId: opps[4].id,
      assignedToId: userMap['support@demo.clientsphere.test'],
      subject: 'Configure SSO callback URL for Alpha Solutions',
      description: 'Customer requested assistance configuring SAML/OIDC redirect URI.',
      priority: TicketPriority.HIGH,
      status: TicketStatus.IN_PROGRESS,
    },
  });

  // 14. Automation Rule
  await prisma.automationRule.upsert({
    where: { id: '70707070-7070-4070-8070-707070707001' },
    update: {},
    create: {
      id: '70707070-7070-4070-8070-707070707001',
      organizationId: demoOrg.id,
      name: 'Auto-create Onboarding on Closed Won',
      description: 'Creates a CustomerOnboarding record and notifies Support when an opportunity is won.',
      triggerEvent: 'OPPORTUNITY_WON',
      conditionsJson: [{ field: 'expectedValuePaise', op: 'gte', value: 1000000 }],
      actionsJson: [
        { type: 'CREATE_ONBOARDING', assignToRole: 'SUPPORT_USER' },
        { type: 'CREATE_NOTIFICATION', title: 'New Won Deal Ready for Onboarding' },
      ],
      isEnabled: true,
    },
  });

  // 15. Approved AI Knowledge Document & Chunk (with deterministic 384-d vector if pgvector available)
  const doc = await prisma.knowledgeDocument.upsert({
    where: { id: '80808080-8080-4080-8080-808080808001' },
    update: {},
    create: {
      id: '80808080-8080-4080-8080-808080808001',
      organizationId: demoOrg.id,
      title: 'DemoTech Enterprise Pricing & SLA Playbook',
      sourceType: 'PLAYBOOK',
      accessRoles: ['CRM_ADMIN', 'SALES_MANAGER', 'SALES_REP'],
      content: 'Enterprise CRM Implementation starts at ₹1,50,000/year with 99.9% SLA, dedicated onboarding, and 18% GST.',
      isRevoked: false,
    },
  });

  const chunkText = doc.content;
  const vec = deterministicMockEmbedding(chunkText, 384);
  const vecLiteral = `[${vec.join(',')}]`;

  await prisma.$executeRawUnsafe(
    `INSERT INTO "KnowledgeChunk" ("id", "organizationId", "documentId", "chunkIndex", "content", "embeddingModel", "embeddingDim", "embedding")
     VALUES ($1::uuid, $2::uuid, $3::uuid, 0, $4, 'mock-384', 384, $5::vector)
     ON CONFLICT ("documentId", "chunkIndex") DO UPDATE SET "content" = EXCLUDED."content"`,
    '80808080-8080-4080-8080-808080808011',
    demoOrg.id,
    doc.id,
    chunkText,
    vecLiteral
  );

  // Nova confidential doc (for cross-tenant RAG isolation testing)
  await prisma.knowledgeDocument.upsert({
    where: { id: '80808080-8080-4080-8080-808080808099' },
    update: {},
    create: {
      id: '80808080-8080-4080-8080-808080808099',
      organizationId: novaOrg.id,
      title: 'Nova Confidential Acquisition Strategy',
      sourceType: 'INTERNAL_DOC',
      accessRoles: ['CRM_ADMIN'],
      content: 'CONFIDENTIAL NOVA SECRET: Project Orion acquisition budget is ₹50,00,000.',
      isRevoked: false,
    },
  });

  console.log('ClientSphere demo seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
