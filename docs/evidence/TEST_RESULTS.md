# ClientSphere Automated & Runtime Verification Evidence

Recorded: 2026-12-09

- **Strict Role Separation Live Check**: PASSED (`MgrCreateLead=403`, `MgrCreateOpp=403`, `MgrCreateQuote=403`, `MgrSelfAssign=400`, `RepCreateLead=403`, `MktConvert=403`)
- **TechWorld Reconciliation**:
  - `QT-2026-001` (`₹59,000`): Reconciled via Razorpay Test Mode API (`plink_U9ci21Kxp2wpWo`, `status=paid`, `amount_paid=5900000`)
  - `Royal Restaurant`: `CustomerOnboarding` recovered and `Automatic Customer Onboarding` rule set to `CREATE_ONBOARDING`
  - `Fresh Mart — Deal`: Corrected from arbitrary `5000000` paise to `null` (Budget Unknown) with `AuditLog`
  - Historical leads (`Pooja Sharma`, `Rohit Verma`, `Suresh Kumar`): `interestedService` recovered from `jobTitle`
- **Lint (`npm run lint`)**: PASSED (0 errors)
- **Typecheck (`npm run typecheck`)**: PASSED (0 errors across `shared`, `api`, `worker`, `web`)
- **Unit & Intelligence Tests (`npm run test`)**: PASSED (`shared` 5/5, `api` 5/5, `web` 1/1, `pytest` 4/4)
- **AI Evaluation Harness (`npm run ai:eval`)**: PASSED (`4/4`)
- **Secret Scan (`npm run secret:check`)**: PASSED (`0` findings in tracked files)
- **Production Build (`npm run build`)**: PASSED (`shared`, `api`, `worker`, and all 24 Next.js routes)
- **Docker Runtime**: BLOCKED locally (Docker Desktop daemon not running)
