# ClientSphere Automated & Runtime Verification Evidence

Recorded: 2026-12-08

- **Supabase PostgreSQL (`sslmode=verify-full`)**: PASSED (`20261208000000` through `20261208000003` applied cleanly; zero destructive resets)
- **Role & Record-Level Authorization Live Check**: PASSED (`SALES_REP` `POST /leads` = 403; `MARKETING_USER` `POST /leads/:id/convert` = 403; `Rep1Pipeline=72500000` vs `Rep2Pipeline=20000000` strictly scoped)
- **Super Admin & RBAC Live Check**: PASSED (`superadmin@clientsphere.test` = 200 on `/super-admin/overview`; `admin@demo.clientsphere.test` = 403)
- **Supabase Storage Private Buckets**: PASSED (`crm-attachments`, `crm-imports`, `crm-quotations` — `public=false`, upload/signed-url/delete verified)
- **Razorpay Test Mode API**: PASSED (HTTP 200, `PAYMENTS_ENABLED=true`, `RAZORPAY_MODE=test`)
- **Groq AI Provider (`openai/gpt-oss-20b`)**: PASSED (HTTP 200, `isDemoOutput=false`)
- **Brevo HTTPS API**: `GET /v3/account` returned HTTP 403; `EMAIL_TEST_RECIPIENT` not set to a real inbox (live delivery verification pending)
- **Lint (`npm run lint`)**: PASSED (0 errors)
- **Typecheck (`npm run typecheck`)**: PASSED (0 errors across `shared`, `api`, `worker`, `web`)
- **Unit & Intelligence Tests (`npm run test`)**: PASSED (`shared` 5/5, `api` 4/4, `web` 1/1, `pytest` 4/4)
- **AI Evaluation Harness (`npm run ai:eval`)**: PASSED (`4/4`)
- **Secret Scan (`npm run secret:check`)**: PASSED (`0` findings in tracked files)
- **Production Build (`npm run build`)**: PASSED (`shared`, `api`, `worker`, and all 24 Next.js routes including `/quote/[token]` and `/dashboard/tasks`)
