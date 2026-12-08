# ClientSphere — Enterprise CRM, Sales Pipeline & Workflow Automation Platform

ClientSphere is a multi-tenant enterprise CRM designed for businesses to manage their complete customer lifecycle: multi-channel lead capture, deduplication, explainable lead scoring, collaborative sales pipelines, GST-aware quotations, optional Razorpay Test Mode deposits, durable workflow automation, customer onboarding & support, and grounded AI assistance.

## Architecture

```mermaid
flowchart LR
  User[Browser / Next.js Dark UI :3000] -->|Same-Origin Proxy /api/v1| API[Express API :4000]
  API -->|Prisma ORM + pgvector| DB[(Supabase PostgreSQL)]
  API -->|Internal Auth| PY[Python FastAPI Intelligence :8000]
  API -->|Outbox / BullMQ| Worker[Background Worker]
  Worker --> Redis[(Redis :6379)]
  API -->|HTTPS API| Brevo[Brevo Email]
  API -->|Test Mode| Razorpay[Razorpay Sandbox]
  API -->|Provider Abstraction| AI[Mock / OpenAI-Compatible / Ollama]
```

## Technology Stack
- **Frontend**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, Framer Motion, dnd-kit, Recharts, Lucide React, Sonner.
- **Backend**: Node.js 22 LTS, Express.js, TypeScript, Prisma ORM, PostgreSQL + pgvector, Zod, JWT + HTTP-only cookie rotation, CSRF protection, Helmet, Pino.
- **Intelligence**: Python 3.11, FastAPI, Pydantic, Decimal financial math, RapidFuzz duplicate detection, pytest.
- **Infrastructure**: Supabase Free PostgreSQL + pgvector, Docker & Docker Compose, Redis / PostgreSQL durable outbox, GitHub Actions, Vercel Hobby + Render Free.

## Five Primary Business Roles
1. **CRM_ADMIN**: Staff invitations (Brevo), role/team management, pipelines, automations, audit logs, AI governance.
2. **SALES_MANAGER**: Team pipeline, lead assignment, weighted forecast, overdue monitoring, AI approval.
3. **SALES_REP**: Lead qualification & transactional conversion, collaborative opportunities, Kanban pipeline, quotations, AI follow-up agent.
4. **MARKETING_USER**: Campaigns, CSV import wizard with duplicate detection, consent tracking, marketing exports.
5. **SUPPORT_USER**: Post-sale customer onboarding checklists, support ticket resolution, customer history.

## Environment & Database Setup (Windows PowerShell)
ClientSphere uses service-specific environment files (no root `.env` is required):
- Backend & Worker: `apps/api/.env` (template: `apps/api/.env.example`)
- Frontend (Next.js): `apps/web/.env.local` (template: `apps/web/.env.example`)
- Supabase CA Certificate: place `prod-ca-2021.crt` in `apps/api/certs/`

1. Populate `DATABASE_URL` and `DIRECT_URL` in `apps/api/.env` using `?sslmode=verify-full&sslrootcert=apps/api/certs/prod-ca-2021.crt`.
2. Create private Supabase Storage buckets: `crm-attachments`, `crm-imports`, `crm-quotations`.
3. Install dependencies and generate Prisma client:
   ```powershell
   npm install
   pip install -r apps/intelligence/requirements.txt
   npm run db:generate
   ```
4. Apply migrations and seed synthetic demo data (`SEED_DEMO_DATA=true`):
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```

### Cloud Deployment (Zero-Budget)
- **Vercel Hobby (`apps/web`)**: Set Root Directory to `apps/web`, configure `NEXT_PUBLIC_APP_NAME=ClientSphere` and `API_INTERNAL_URL=<Render API URL>` in Vercel project environment variables.
- **Render Free (`apps/api`, `apps/intelligence`)**: Configure environment variables directly in Render dashboard (Upstash Redis TLS `rediss://...`, Supabase `DATABASE_URL`, `REDIS_KEY_PREFIX=clientsphere:`). Do not upload `.env` files.

## One-Command Startup
```powershell
docker compose up --build -d
```
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:4000
- **Swagger Docs**: http://localhost:4000/api/docs
- **Python Intelligence**: http://localhost:8000

## Synthetic Demo Accounts (Password: `12345678`)
| Role | Name | Email |
| :--- | :--- | :--- |
| CRM Admin | Admin | `admin@demo.clientsphere.test` |
| Sales Manager | Rahul | `manager@demo.clientsphere.test` |
| Sales Rep | Amit | `sales@demo.clientsphere.test` |
| Sales Rep | Neha | `sales2@demo.clientsphere.test` |
| Marketing User | Priya | `marketing@demo.clientsphere.test` |
| Support User | Riya | `support@demo.clientsphere.test` |

*(Isolated tenant for cross-tenant tests: `admin@nova.clientsphere.test` / `12345678`)*

## Automated Tests & Verification
```powershell
npm run typecheck
npm run test
npm run ai:eval
npm run secret:check
npm run build
```

## Known Limitations (Zero-Budget Educational Deployment)
- **Mock AI Provider by default**: `AI_PROVIDER=mock` returns deterministic demo-labeled outputs unless a free OpenAI-compatible or local Ollama endpoint is configured.
- **Brevo / Razorpay**: Without `BREVO_API_KEY`, emails are truthfully logged in `LOCAL_PREVIEW_MODE`. Razorpay is strictly locked to `TEST` mode (`rzp_live_` keys are rejected).
- **Render Free Sleep**: Delayed automation jobs recover from PostgreSQL `OutboxEvent` / `BackgroundJob` tables upon wake rather than running on paid always-on workers.
- **Assessment 10 Direct-Main Deviation**: Per explicit user instruction, commits were made directly to `main`; `CODEOWNERS` and CI gates are configured for PR-based workflows.
