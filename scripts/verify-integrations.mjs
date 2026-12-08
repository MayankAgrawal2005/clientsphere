import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

const dbUrl = new URL(process.env.DATABASE_URL);
if (!dbUrl.searchParams.has('connection_limit')) dbUrl.searchParams.set('connection_limit', '3');
const certPath = path.resolve(process.cwd(), process.env.SUPABASE_CA_CERT_PATH || 'apps/api/certs/prod-ca-2021.crt');
if (!dbUrl.searchParams.has('sslmode') && fs.existsSync(certPath)) {
  dbUrl.searchParams.set('sslmode', 'verify-full');
  dbUrl.searchParams.set('sslrootcert', certPath);
}

const prisma = new PrismaClient({ datasources: { db: { url: dbUrl.toString() } } });

async function main() {
  console.log('--- 1. Supabase PostgreSQL & Seed Verification ---');
  const orgs = await prisma.organization.count();
  const users = await prisma.user.count();
  const companies = await prisma.company.count();
  const contacts = await prisma.contact.count();
  const contactCompanies = await prisma.contactCompany.count();
  const opps = await prisma.opportunity.count();
  const oppMembers = await prisma.opportunityMember.count();
  const chunks = await prisma.knowledgeChunk.count();
  console.log({ orgs, users, companies, contacts, contactCompanies, opps, oppMembers, chunks });

  console.log('\n--- 2. Supabase Storage Private Buckets ---');
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sbUrl || !sbKey) {
    console.log('Supabase Storage credentials not configured.');
  } else {
    const buckets = [
      process.env.SUPABASE_ATTACHMENTS_BUCKET || 'crm-attachments',
      process.env.SUPABASE_IMPORTS_BUCKET || 'crm-imports',
      process.env.SUPABASE_QUOTATIONS_BUCKET || 'crm-quotations',
    ];
    const listResp = await fetch(`${sbUrl}/storage/v1/bucket`, {
      headers: { Authorization: `Bearer ${sbKey}`, apikey: sbKey },
    });
    const bucketList = listResp.ok ? await listResp.json() : [];
    for (const b of buckets) {
      const found = Array.isArray(bucketList) ? bucketList.find((x) => x.name === b || x.id === b) : null;
      console.log(`Bucket ${b}: ${found ? `EXISTS (public=${found.public})` : 'NOT FOUND'}`);
      if (found) {
        const testPath = `smoke-test/tenant-check-${Date.now()}.txt`;
        const up = await fetch(`${sbUrl}/storage/v1/object/${b}/${testPath}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${sbKey}`, apikey: sbKey, 'Content-Type': 'text/plain' },
          body: 'clientsphere-synthetic-storage-check',
        });
        const sign = await fetch(`${sbUrl}/storage/v1/object/sign/${b}/${testPath}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${sbKey}`, apikey: sbKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiresIn: 60 }),
        });
        const signJson = await sign.json().catch(() => ({}));
        const del = await fetch(`${sbUrl}/storage/v1/object/${b}/${testPath}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${sbKey}`, apikey: sbKey },
        });
        console.log(`  upload=${up.status}, signedUrl=${sign.ok && Boolean(signJson.signedURL)}, delete=${del.status}`);
      }
    }
  }

  console.log('\n--- 3. Brevo HTTPS API Verification ---');
  const brevoKey = process.env.BREVO_API_KEY;
  const testRecipient = process.env.EMAIL_TEST_RECIPIENT;
  if (!brevoKey) {
    console.log('BREVO_API_KEY missing.');
  } else {
    const acc = await fetch('https://api.brevo.com/v3/account', {
      headers: { 'api-key': brevoKey, accept: 'application/json' },
    });
    console.log(`Brevo account check HTTP: ${acc.status}`);
    if (testRecipient && !testRecipient.endsWith('.test') && !testRecipient.endsWith('.example.com')) {
      const sendResp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: 'ClientSphere', email: process.env.EMAIL_FROM },
          replyTo: process.env.EMAIL_REPLY_TO ? { email: process.env.EMAIL_REPLY_TO } : undefined,
          to: [{ email: testRecipient }],
          subject: 'ClientSphere Brevo Smoke Verification',
          htmlContent: '<p>ClientSphere Brevo HTTPS API verification succeeded.</p>',
        }),
      });
      const sendData = await sendResp.json().catch(() => ({}));
      console.log(`Brevo smoke send HTTP: ${sendResp.status}, messageId: ${sendData.messageId || 'none'}`);
    } else {
      console.log('EMAIL_TEST_RECIPIENT not set to a real test inbox; skipped live email send.');
    }
  }

  console.log('\n--- 4. Razorpay Test Mode Verification ---');
  const rzpId = process.env.RAZORPAY_KEY_ID || '';
  const rzpSec = process.env.RAZORPAY_KEY_SECRET || '';
  if (!rzpId || !rzpSec) {
    console.log('Razorpay credentials missing.');
  } else if (!rzpId.startsWith('rzp_test_')) {
    console.log('ERROR: Razorpay key is NOT a test key!');
  } else {
    const auth = Buffer.from(`${rzpId}:${rzpSec}`).toString('base64');
    const rzpResp = await fetch('https://api.razorpay.com/v1/payment_links?count=1', {
      headers: { Authorization: `Basic ${auth}` },
    });
    console.log(`Razorpay Test Mode API HTTP: ${rzpResp.status}, PAYMENTS_ENABLED=${process.env.PAYMENTS_ENABLED}`);
  }

  console.log('\n--- 5. Groq AI Provider Verification ---');
  const aiProvider = process.env.AI_PROVIDER;
  const aiBase = process.env.AI_BASE_URL;
  const aiKey = process.env.AI_API_KEY;
  const aiModel = process.env.AI_MODEL;
  if (aiProvider !== 'openai_compatible' || !aiBase || !aiKey) {
    console.log(`AI provider mode: ${aiProvider} (no external key configured)`);
  } else {
    const aiResp = await fetch(`${aiBase}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: aiModel,
        max_tokens: 120,
        messages: [
          { role: 'system', content: 'Respond with valid JSON: {"status":"ok","summary":"..."}' },
          { role: 'user', content: 'Summarize: Alpha Solutions deal is in Proposal stage for ₹1,50,000.' },
        ],
      }),
    });
    const aiJson = await aiResp.json().catch(() => ({}));
    console.log(`Groq AI HTTP: ${aiResp.status}, model=${aiModel}, hasChoice=${Boolean(aiJson.choices?.[0]?.message?.content)}`);
    if (!aiResp.ok) {
      console.log('Groq error detail:', aiJson.error?.message || aiResp.statusText);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
