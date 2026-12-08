import assert from 'assert';
import crypto from 'crypto';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

const API = 'http://127.0.0.1:4000/api/v1';

async function login(email, password = process.env.DEMO_PASSWORD || '12345678') {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(body)}`);
  return body.accessToken;
}

async function req(token, method, p, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  console.log('1. Testing all 7 synthetic demo accounts & RBAC...');
  const [adminTok, mgrTok, repTok, rep2Tok, mktTok, supTok, novaTok] = await Promise.all([
    login('admin@demo.clientsphere.test'),
    login('manager@demo.clientsphere.test'),
    login('sales@demo.clientsphere.test'),
    login('sales2@demo.clientsphere.test'),
    login('marketing@demo.clientsphere.test'),
    login('support@demo.clientsphere.test'),
    login('admin@nova.clientsphere.test'),
  ]);
  console.log('   All 7 demo logins succeeded.');

  // Cross-tenant isolation: Nova admin must NOT see DemoTech leads
  const novaLeads = await req(novaTok, 'GET', '/leads');
  assert.strictEqual(novaLeads.status, 200);
  const leaked = novaLeads.json.data.some((l) => l.email === 'vikram.mehta@fintechindia.example.com');
  assert.strictEqual(leaked, false, 'Cross-tenant lead leak detected!');

  // Support user must NOT be able to request payments
  const supPayDeny = await req(supTok, 'POST', '/quotations/00000000-0000-0000-0000-000000000000/payment-link');
  assert.strictEqual(supPayDeny.status, 403, 'Support user should be denied payment:request');
  console.log('   RBAC & Cross-Tenant Isolation verified.');

  console.log('2. Testing Marketing CSV Import via Python FastAPI...');
  const csvRes = await req(mktTok, 'POST', '/imports/preview', {
    csvText: 'fullName,email,phone,companyName,jobTitle,estimatedBudgetINR,consentMarketing\nSmoke Lead,smoke.lead@example.com,9876500001,SmokeCo,CTO,120000,true',
  });
  assert.strictEqual(csvRes.status, 201, `CSV preview failed: ${JSON.stringify(csvRes.json)}`);
  assert.strictEqual(csvRes.json.data.rows[0].status, 'VALID');
  console.log('   CSV preview & Python scoring verified.');

  console.log('3. Testing Sales Rep Lead -> Convert -> Quotation -> Razorpay Test Link...');
  const leadCreate = await req(repTok, 'POST', '/leads', {
    fullName: 'E2E Smoke Prospect',
    email: `e2e.${Date.now()}@example.com`,
    companyName: 'E2E Tech Pvt Ltd',
    estimatedBudgetPaise: 10000000,
    consentMarketing: true,
  });
  assert.strictEqual(leadCreate.status, 201);
  const leadId = leadCreate.json.data.id;

  const qualify = await req(repTok, 'PATCH', `/leads/${leadId}`, { status: 'QUALIFIED' });
  assert.strictEqual(qualify.status, 200);

  const convert = await req(repTok, 'POST', `/leads/${leadId}/convert`, { createOpportunity: true });
  assert.strictEqual(convert.status, 201);
  const oppId = convert.json.data.opportunityId;
  assert.ok(oppId, 'Expected opportunityId from conversion');

  const qt = await req(repTok, 'POST', '/quotations', {
    opportunityId: oppId,
    validUntil: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
    items: [{ description: 'E2E Smoke License', quantity: 1, unitPricePaise: 5000000, discountPaise: 0, taxRateBps: 1800 }],
  });
  assert.strictEqual(qt.status, 201);

  const payLink = await req(repTok, 'POST', `/quotations/${qt.json.data.id}/payment-link`);
  assert.strictEqual(payLink.status, 201);
  assert.strictEqual(payLink.json.mode, 'TEST_MODE');
  console.log('   Lead conversion, quotation & Razorpay TEST MODE link verified.');

  console.log('4. Testing Dashboard Analytics & Groq AI Copilot + Agent Approval...');
  const dash = await req(mgrTok, 'GET', '/reports/dashboard');
  assert.strictEqual(dash.status, 200);
  assert.strictEqual(dash.json.intelligence.source, 'python-fastapi-decimal');

  const copilot = await req(repTok, 'POST', '/ai/copilot', {
    message: 'Summarize my open opportunities and suggest one next step.',
    contextType: 'GENERAL',
  });
  assert.strictEqual(copilot.status, 200);
  console.log(`   AI Copilot responded (isDemoOutput=${copilot.json.message.isDemoOutput}).`);

  const agentRun = await req(repTok, 'POST', '/ai/agent/runs', {
    goal: 'Propose follow-up task for E2E deal',
    opportunityId: oppId,
  });
  assert.strictEqual(agentRun.status, 201);
  assert.strictEqual(agentRun.json.data.status, 'AWAITING_APPROVAL');

  const approvalId = agentRun.json.data.approvals[0].id;
  const approve = await req(repTok, 'POST', `/ai/approvals/${approvalId}/decide`, { decision: 'APPROVED' });
  assert.strictEqual(approve.status, 200);
  assert.strictEqual(approve.json.data.status, 'COMPLETED');
  console.log('   Stateful Agent Proposal -> Human Approval -> Execution verified.');

  console.log('5. Testing Support Ticket workflow...');
  const ticket = await req(supTok, 'POST', '/support/tickets', {
    subject: 'E2E Support Check',
    description: 'Verifying support role ticket creation and resolution.',
    priority: 'HIGH',
  });
  assert.strictEqual(ticket.status, 201);
  const resolve = await req(supTok, 'PATCH', `/support/tickets/${ticket.json.data.id}`, {
    status: 'RESOLVED',
    resolutionNotes: 'Verified in E2E smoke test',
  });
  assert.strictEqual(resolve.status, 200);
  console.log('   Support role workflow verified.');

  console.log('ALL E2E ROLE & INTEGRATION WORKFLOWS PASSED!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
