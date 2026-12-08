from fastapi.testclient import TestClient
from app.main import app, INTERNAL_TOKEN

client = TestClient(app)
HEADERS = {"x-internal-service-token": INTERNAL_TOKEN}


def test_health_endpoints():
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200


def test_internal_auth_required():
    resp = client.post("/analytics/forecast", json={"opportunities": []})
    assert resp.status_code == 401


def test_csv_normalization_duplicates_and_scoring():
    csv_text = "\n".join([
        "fullName,email,phone,companyName,jobTitle,estimatedBudgetINR,consentMarketing",
        "Aarav Patel,AARAV@TechCorp.com,9876543210,TechCorp,CTO,150000,true",
        ",invalid@example.com,9999999999,NoName,Dev,1000,false",
        "Ravi Sharma,ravi.sharma@alphasolutions.example.com,9811111111,Alpha,CTO,50000,true",
    ])
    resp = client.post(
        "/leads/process-csv",
        headers=HEADERS,
        json={
            "csvText": csv_text,
            "existingLeads": [
                {"id": "1", "fullName": "Ravi Sharma", "normalizedEmail": "ravi.sharma@alphasolutions.example.com"}
            ],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["totalRows"] == 3
    assert data["rows"][0]["status"] == "VALID"
    assert data["rows"][0]["normalized"]["normalizedPhone"] == "+919876543210"
    assert data["rows"][0]["score"] >= 80
    assert data["rows"][1]["status"] == "INVALID"
    assert data["rows"][2]["status"] == "DUPLICATE"


def test_forecast_decimal_math_and_empty_data():
    empty_resp = client.post("/analytics/forecast", headers=HEADERS, json={"opportunities": []})
    assert empty_resp.status_code == 200
    assert empty_resp.json()["weightedForecastPaise"] == 0

    resp = client.post(
        "/analytics/forecast",
        headers=HEADERS,
        json={
            "opportunities": [
                {"id": "1", "expectedValuePaise": 10000000, "probability": 60, "isWon": False, "isLost": False, "createdAt": "2026-12-01T00:00:00Z"},
                {"id": "2", "expectedValuePaise": 5000000, "probability": 100, "isWon": True, "isLost": False, "createdAt": "2026-11-01T00:00:00Z", "actualCloseDate": "2026-11-11T00:00:00Z"},
            ]
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["openPipelinePaise"] == 10000000
    assert body["weightedForecastPaise"] == 6000000
    assert body["wonRevenuePaise"] == 5000000
    assert body["winRate"] == 1.0
