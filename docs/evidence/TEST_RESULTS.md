# ClientSphere Automated & Runtime Verification Evidence

Recorded: 2026-12-08

- **Supabase PostgreSQL (`sslmode=verify-full`)**: PASSED (`20261208000000_enable_pgvector` + `20261208000001_init_crm_schema` applied; idempotent seed verified twice)
- **Supabase Storage Private Buckets**: PASSED (`crm-attachments`, `crm-imports`, `crm-quotations` — all `public=false`, upload/signed-url/delete verified)
- **Razorpay Test Mode API**: PASSED (HTTP 200, `PAYMENTS_ENABLED=true`, `RAZORPAY_MODE=test`, `cs_plink_test_*` link created)
- **Groq AI Provider (`openai/gpt-oss-20b`)**: PASSED (HTTP 200, `isDemoOutput=false`, Stateful Agent Proposal -> Human Approval -> Execution verified)
- **Brevo HTTPS API**: `GET /v3/account` returned HTTP 403; `EMAIL_TEST_RECIPIENT` not set to a real test inbox (live delivery verification pending)
- **Live E2E Role & Workflow Verification (`scripts/verify-e2e-workflows.mjs`)**: PASSED (All 7 demo accounts, RBAC, Nova tenant isolation, Python FastAPI CSV & Decimal forecast, Lead conversion, Quotation, Razorpay link, Groq Copilot, Agent Approval, Support Ticket)
- **Typecheck (`npm run typecheck`)**: PASSED (0 errors across `shared`, `api`, `worker`, `web`)
- **Shared Unit Tests (`@clientsphere/shared`)**: 5/5 PASSED
- **API Security & Domain Tests (`@clientsphere/api`)**: 4/4 PASSED
- **Frontend Component Tests (`@clientsphere/web`)**: 1/1 PASSED
- **Python Intelligence Tests (`pytest apps/intelligence/tests`)**: 4/4 PASSED
- **AI Evaluation Harness (`npm run ai:eval`)**: 4/4 PASSED
- **Secret Scan (`npm run secret:check`)**: PASSED (0 forbidden secrets detected)
