import csv
import io
import os
import re
from pathlib import Path
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from rapidfuzz import fuzz

_api_env = Path(__file__).resolve().parents[2] / "api" / ".env"
if _api_env.exists():
    load_dotenv(_api_env, override=False)

app = FastAPI(title="ClientSphere Sales Intelligence", version="1.0.0")

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-service-token")


def verify_internal_token(x_internal_service_token: Optional[str] = Header(default=None)):
    if x_internal_service_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Unauthorized internal service request")


class ExistingLeadRef(BaseModel):
    id: str
    fullName: str
    normalizedEmail: Optional[str] = None
    normalizedPhone: Optional[str] = None


class CsvProcessRequest(BaseModel):
    csvText: str = Field(..., min_length=1, max_length=2_000_000)
    existingLeads: List[ExistingLeadRef] = []
    maxRows: int = Field(default=500, le=2000)


class OpportunityInput(BaseModel):
    id: str
    expectedValuePaise: int = Field(..., ge=0)
    probability: int = Field(..., ge=0, le=100)
    isWon: bool = False
    isLost: bool = False
    createdAt: str
    actualCloseDate: Optional[str] = None


class ForecastRequest(BaseModel):
    opportunities: List[OpportunityInput] = []


def normalize_email(email: Optional[str]) -> Optional[str]:
    if not email:
        return None
    cleaned = email.strip().lower()
    return cleaned if "@" in cleaned else None


def normalize_phone(phone: Optional[str]) -> Optional[str]:
    if not phone:
        return None
    digits = re.sub(r"[^\d+]", "", phone.strip())
    if not digits:
        return None
    if len(digits) == 10 and digits[0] in "6789":
        return f"+91{digits}"
    return digits if digits.startswith("+") else f"+{digits}"


def score_lead(email: Optional[str], phone: Optional[str], company: Optional[str], title: Optional[str], budget_paise: int, consent: bool) -> int:
    score = 0
    if email:
        is_free = bool(re.search(r"@(gmail|yahoo|hotmail|outlook)\.", email, re.I))
        score += 8 if is_free else 20
    if phone:
        score += 10
    if company:
        score += 15
    if title and re.search(r"(vp|director|cto|ceo|head|founder|manager)", title, re.I):
        score += 20
    if budget_paise >= 10_000_000:
        score += 25
    elif budget_paise > 0:
        score += 12
    if consent:
        score += 10
    return min(100, score)


@app.get("/health/live")
def health_live():
    return {"status": "ok", "service": "clientsphere-intelligence"}


@app.get("/health/ready")
def health_ready():
    return {"status": "ready"}


@app.post("/leads/process-csv", dependencies=[Depends(verify_internal_token)])
def process_csv(req: CsvProcessRequest):
    reader = csv.DictReader(io.StringIO(req.csvText.strip()))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    existing_emails = {l.normalizedEmail for l in req.existingLeads if l.normalizedEmail}
    existing_phones = {l.normalizedPhone for l in req.existingLeads if l.normalizedPhone}
    existing_names = [l.fullName.lower() for l in req.existingLeads if l.fullName]

    seen_emails = set()
    rows_out: List[Dict[str, Any]] = []

    for idx, raw in enumerate(reader, start=1):
        if idx > req.maxRows:
            break
        full_name = (raw.get("fullName") or raw.get("name") or "").strip()
        email = (raw.get("email") or "").strip()
        phone = (raw.get("phone") or "").strip()
        company = (raw.get("companyName") or raw.get("company") or "").strip()
        title = (raw.get("jobTitle") or raw.get("title") or "").strip()
        budget_raw = (
            raw.get("estimatedBudgetINR")
            or raw.get("estimated_budget")
            or raw.get("budget")
            or raw.get("Budget")
            or raw.get("estimatedBudget")
            or "0"
        ).strip()
        budget_raw = re.sub(r"[^\d.]", "", budget_raw) or "0"
        consent_raw = (raw.get("consentMarketing") or "false").strip().lower()

        if not full_name:
            rows_out.append({
                "rowNumber": idx,
                "raw": raw,
                "normalized": None,
                "status": "INVALID",
                "errorText": "Missing fullName",
                "score": 0,
            })
            continue

        norm_email = normalize_email(email)
        if email and not norm_email:
            rows_out.append({
                "rowNumber": idx,
                "raw": raw,
                "normalized": None,
                "status": "INVALID",
                "errorText": f"Invalid email: {email}",
                "score": 0,
            })
            continue

        norm_phone = normalize_phone(phone)
        try:
            budget_paise = int((Decimal(budget_raw or "0") * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            if budget_paise < 0:
                budget_paise = 0
        except Exception:
            budget_paise = 0

        consent = consent_raw in ("true", "1", "yes")
        lead_score = score_lead(norm_email, norm_phone, company, title, budget_paise, consent)

        dup_reason = None
        if norm_email and (norm_email in existing_emails or norm_email in seen_emails):
            dup_reason = "Exact email duplicate"
        elif norm_phone and norm_phone in existing_phones:
            dup_reason = "Exact phone duplicate"
        else:
            for existing_name in existing_names:
                if fuzz.token_sort_ratio(full_name.lower(), existing_name) >= 92:
                    dup_reason = f"Fuzzy name match ({existing_name})"
                    break

        if norm_email:
            seen_emails.add(norm_email)

        rows_out.append({
            "rowNumber": idx,
            "raw": raw,
            "normalized": {
                "fullName": full_name,
                "email": email or None,
                "normalizedEmail": norm_email,
                "phone": phone or None,
                "normalizedPhone": norm_phone,
                "companyName": company or None,
                "jobTitle": title or None,
                "estimatedBudgetPaise": budget_paise,
                "consentMarketing": consent,
            },
            "status": "DUPLICATE" if dup_reason else "VALID",
            "errorText": dup_reason,
            "score": lead_score,
        })

    return {"totalRows": len(rows_out), "rows": rows_out}


@app.post("/analytics/forecast", dependencies=[Depends(verify_internal_token)])
def compute_forecast(req: ForecastRequest):
    open_opps = [o for o in req.opportunities if not o.isWon and not o.isLost]
    won_opps = [o for o in req.opportunities if o.isWon]
    closed_opps = [o for o in req.opportunities if o.isWon or o.isLost]

    open_pipeline = sum((Decimal(o.expectedValuePaise) for o in open_opps), Decimal("0"))
    weighted_forecast = sum(
        ((Decimal(o.expectedValuePaise) * Decimal(o.probability) / Decimal("100")) for o in open_opps),
        Decimal("0"),
    ).quantize(Decimal("1"), rounding=ROUND_HALF_UP)

    won_revenue = sum((Decimal(o.expectedValuePaise) for o in won_opps), Decimal("0"))
    win_rate = (
        (Decimal(len(won_opps)) / Decimal(len(closed_opps))).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        if closed_opps
        else Decimal("0")
    )

    avg_deal_size = (
        (won_revenue / Decimal(len(won_opps))).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        if won_opps
        else Decimal("0")
    )

    cycle_days: List[Decimal] = []
    for o in won_opps:
        if o.actualCloseDate:
            try:
                start = datetime.fromisoformat(o.createdAt.replace("Z", "+00:00"))
                end = datetime.fromisoformat(o.actualCloseDate.replace("Z", "+00:00"))
                days = max(Decimal("1"), Decimal((end - start).total_seconds()) / Decimal("86400"))
                cycle_days.append(days)
            except Exception:
                pass

    avg_cycle_days = (
        (sum(cycle_days) / Decimal(len(cycle_days))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if cycle_days
        else Decimal("30")
    )

    # Sales Velocity = (Open Qualified Opps * Avg Deal Size * Win Rate) / Avg Sales Cycle Days
    sales_velocity = (
        (Decimal(len(open_opps)) * avg_deal_size * win_rate / avg_cycle_days).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        if avg_cycle_days > 0
        else Decimal("0")
    )

    return {
        "openPipelinePaise": int(open_pipeline),
        "weightedForecastPaise": int(weighted_forecast),
        "wonRevenuePaise": int(won_revenue),
        "winRate": float(win_rate),
        "avgDealSizePaise": int(avg_deal_size),
        "avgSalesCycleDays": float(avg_cycle_days),
        "salesVelocityPaisePerDay": int(sales_velocity),
        "source": "python-fastapi-decimal",
    }
