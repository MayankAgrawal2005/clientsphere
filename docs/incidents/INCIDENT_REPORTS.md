# ClientSphere Controlled Incident Simulation & Root Cause Analysis (Assessment 15)

1. **Incident 1 — Duplicate CSV Import**: Prevented via `ImportJob(organizationId, idempotencyKey)` unique constraint and Python RapidFuzz + exact email/phone deduplication (`SKIP` strategy).
2. **Incident 2 — Wrong Lead Assignment**: Prevented via `requirePermission('lead:assign')`, organization membership validation, and immutable `LeadAssignmentHistory` audit records.
3. **Incident 3 — Failed Automation**: Prevented duplicate execution via `AutomationExecution(organizationId, ruleId, eventId)` unique key and loop prevention (`depth <= 5`, `causationId`).
4. **Incident 4 — Inaccurate Forecast**: Prevented via integer paise storage, Python `Decimal` arithmetic (`ROUND_HALF_UP`), and zero-denominator guards in `/analytics/forecast`.
5. **Incident 5 — Slow Reporting**: Mitigated via composite indexes on `(organizationId, status, deletedAt)` and `(organizationId, stageId, deletedAt)` in `prisma/schema.prisma`.
6. **Incident 6 — AI Provider Outage**: When `AI_PROVIDER` fails or times out, `runCopilotTurn` degrades gracefully to deterministic CRM summary output (`isDemoOutput: true`) while keeping all core CRM routes unaffected.
7. **Incident 7 — Unsafe Agent Action**: Prompt-injection inputs are refused by `detectPromptInjection`, and write tools (`create_followup_task`, `send_approved_followup_email`) cannot execute without a matching SHA-256 `proposalHash` approval in `decideAgentApproval`.
