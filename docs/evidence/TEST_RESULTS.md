# ClientSphere Automated & Runtime Verification Evidence

Recorded: 2026-12-08

- **Supabase PostgreSQL (`sslmode=verify-full`)**: PASSED (`20261208000000_enable_pgvector`, `20261208000001_init_crm_schema`, `20261208000002_super_admin_and_org_registration` applied; `superadmin@clientsphere.test` seeded)
- **Super Admin & RBAC Live Check**: PASSED (`superadmin@clientsphere.test` = 200 on `/super-admin/overview`; `admin@demo.clientsphere.test` = 403 denied on `/super-admin/overview`; `GET /opportunities/pipelines` = 6 stages)
- **Supabase Storage Private Buckets**: PASSED (`crm-attachments`, `crm-imports`, `crm-quotations` — `public=false`, upload/signed-url/delete verified)
- **Razorpay Test Mode API**: PASSED (HTTP 200, `PAYMENTS_ENABLED=true`, `RAZORPAY_MODE=test`)
- **Groq AI Provider (`openai/gpt-oss-20b`)**: PASSED (HTTP 200, `isDemoOutput=false`)
- **Brevo HTTPS API**: `GET /v3/account` returned HTTP 403; `EMAIL_TEST_RECIPIENT` not set to a real inbox (live delivery verification pending)
- **Lint (`npm run lint`)**: PASSED (0 errors)
- **Typecheck (`npm run typecheck`)**: PASSED (0 errors across `shared`, `api`, `worker`, `web`)
- **Unit & Intelligence Tests (`npm run test`)**: PASSED (`shared` 5/5, `api` 4/4, `web` 1/1, `pytest` 4/4)
- **AI Evaluation Harness (`npm run ai:eval`)**: PASSED (`4/4`)
- **Secret Scan (`npm run secret:check`)**: PASSED (`0` findings in tracked files)
- **Production Build (`npm run build`)**: PASSED (`shared`, `api`, `worker`, and all 23 Next.js routes in `web`)
