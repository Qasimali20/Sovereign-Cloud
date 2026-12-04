"""Customer balance & usage dashboard: balance, spend broken down per model and per API key, an estimate of
how long the balance lasts, and the customer-set low-balance alert threshold."""

from fastapi.testclient import TestClient

from app import ledger
from app.models import Organization
from tests.test_api_billing import _auth, _seed_customer


def _seed_ledger(client: TestClient) -> None:
    with client.app.state.sessions() as db:
        org = db.query(Organization).filter(Organization.customer_id == "TMC-C-000001").one()
        ledger.add_entry(db, org, ledger.TOPUP, 100_000)  # Rs 1,000 credit
        ledger.record_usage(db, org, amount_paisa=20_000, model_id="qwen3-30b-instruct",
                            api_key_id="res-abc", tokens_in=1_000_000, tokens_out=300_000)
        ledger.record_usage(db, org, amount_paisa=5_000, model_id="qwen3-embedding-4b",
                            api_key_id="res-abc", tokens_in=2_000_000, tokens_out=0)
        db.commit()


def test_usage_breaks_down_spend_and_estimates_days_left(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    _seed_ledger(client)
    u = client.get("/v1/billing/usage", headers=headers).json()

    assert u["balance_paisa"] == 75_000  # 100,000 credit - 25,000 spend
    models = {m["model_id"]: m for m in u["by_model"]}
    assert models["qwen3-30b-instruct"]["spend_paisa"] == 20_000
    assert models["qwen3-embedding-4b"]["spend_paisa"] == 5_000
    # one API key carried all the usage
    keys = {k["api_key_id"]: k for k in u["by_key"]}
    assert keys["res-abc"]["spend_paisa"] == 25_000
    # recent spend exists, so a finite days-left estimate is returned
    assert u["days_left"] is not None and u["days_left"] > 0
    assert u["alert_level"] == "ok"  # no threshold set yet


def test_alert_threshold_drives_the_level(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    _seed_ledger(client)  # balance 75,000

    low = client.put("/v1/billing/alert-threshold", headers=headers, json={"threshold_paisa": 100_000})
    assert low.status_code == 200 and low.json()["alert_level"] == "low"  # 75k <= 100k

    crit = client.put("/v1/billing/alert-threshold", headers=headers, json={"threshold_paisa": 400_000})
    assert crit.json()["alert_level"] == "critical"  # 75k <= 80k (20% of 400k)

    ok = client.put("/v1/billing/alert-threshold", headers=headers, json={"threshold_paisa": 50_000})
    assert ok.json()["alert_level"] == "ok"  # 75k > 50k
