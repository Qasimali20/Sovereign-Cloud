"""Customer billing API: activate the account (Customer ID + free trial), see the balance, price and place
a top-up order, upload a proof, and track and cancel orders, all over HTTP."""

import time

from fastapi.testclient import TestClient

from app.models import Organization, Package, User
from app.security import hash_password
from tests.conftest import PASSWORD


def _seed_customer(client: TestClient, *, activated: bool = False, verified: bool = True) -> str:
    """Create a customer organisation with an admin (role admin, org owner) and a standard package."""
    with client.app.state.sessions() as db:
        org = Organization(name="Acme Ltd", slug="acme",
                           activation_status="activated" if activated else "registered",
                           customer_id="TMC-C-000001" if activated else None)
        db.add(org)
        db.flush()
        db.add(User(organization_id=org.id, email="owner@acme.test", name="Owner", email_verified=verified,
                    password_hash=hash_password(PASSWORD), role="admin", org_role="owner"))
        db.add(Package(name="Starter", credit_paisa=500_000, bonus_credit_paisa=0, price_paisa=500_000,
                       sort_order=1))
        db.commit()
    return "owner@acme.test"


def _auth(client: TestClient, email: str) -> dict:
    r = client.post("/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _auth2(client: TestClient, email: str, password: str) -> dict:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _package_id(client: TestClient, headers: dict) -> str:
    return client.get("/v1/billing/packages", headers=headers).json()[0]["id"]


def test_activation_assigns_customer_id_and_grants_trial(client: TestClient) -> None:
    email = _seed_customer(client)
    headers = _auth(client, email)
    before = client.get("/v1/billing/summary", headers=headers).json()
    assert before["activation_status"] == "registered" and before["customer_id"] is None
    assert before["balance_paisa"] == 0
    assert before["orders_under_review"] == 0 and before["trial_expires_at"] is None

    r = client.post("/v1/billing/activate", headers=headers, json={
        "legal_name": "Acme Ltd", "billing_address": "1 Mall Road", "city": "Lahore"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["activation_status"] == "activated"
    assert body["customer_id"] == "TMC-C-000001"
    assert body["balance_paisa"] == 50_000  # the one-time free trial (Rs 500)

    # After activation the summary exposes the trial expiry (unspent trial remains) for the account banner.
    after = client.get("/v1/billing/summary", headers=headers).json()
    assert after["trial_expires_at"] is not None and after["trial_expires_at"] > time.time()
    assert after["alert_level"] in ("ok", "low", "critical", "empty")


def test_place_requires_activation(client: TestClient) -> None:
    email = _seed_customer(client)  # not activated
    headers = _auth(client, email)
    pkg = _package_id(client, headers)
    r = client.post("/v1/billing/orders", headers=headers,
                    json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg})
    assert r.status_code == 403


def test_unverified_email_cannot_activate(client: TestClient) -> None:
    email = _seed_customer(client, verified=False)
    headers = _auth(client, email)
    r = client.post("/v1/billing/activate", headers=headers, json={
        "legal_name": "Acme Ltd", "billing_address": "1 Mall Road", "city": "Lahore"})
    assert r.status_code == 403
    assert "verify your email" in r.json()["detail"].lower()
    # Still registered, no Customer ID, no trial.
    assert client.get("/v1/billing/summary", headers=headers).json()["activation_status"] == "registered"


def test_standard_order_place_proof_and_track(client: TestClient) -> None:
    email = _seed_customer(client, activated=True)
    headers = _auth(client, email)
    pkg = _package_id(client, headers)

    placed = client.post("/v1/billing/orders", headers=headers,
                         json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg})
    assert placed.status_code == 201, placed.text
    order = placed.json()
    assert order["status"] == "awaiting_payment"
    assert order["total_paisa"] == 500_000 and (order["net_paisa"], order["tax_paisa"]) == (431_034, 68_966)
    assert order["order_number"].startswith("TMC-")

    proof = client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                        json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-1"})
    assert proof.status_code == 201, proof.text
    assert proof.json()["status"] == "under_review"
    assert proof.json()["proof"]["reference"] == "TXN-1"

    listed = client.get("/v1/billing/orders", headers=headers).json()
    assert [o["id"] for o in listed] == [order["id"]]


def test_custom_quote_prices_live(client: TestClient) -> None:
    email = _seed_customer(client, activated=True)
    headers = _auth(client, email)
    # qwen3.6-35b: Rs 55/1M in, Rs 170/1M out. 2M in + 1M out = Rs 110 + Rs 170 = Rs 280.
    r = client.post("/v1/billing/custom/quote", headers=headers, json={
        "lines": [{"model_id": "qwen3.6-35b", "input_tokens": 2_000_000, "output_tokens": 1_000_000}]})
    assert r.status_code == 200, r.text
    assert r.json()["total_paisa"] == 28_000


def test_cancel_unpaid_order(client: TestClient) -> None:
    email = _seed_customer(client, activated=True)
    headers = _auth(client, email)
    pkg = _package_id(client, headers)
    order = client.post("/v1/billing/orders", headers=headers,
                        json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg}).json()
    r = client.post(f"/v1/billing/orders/{order['id']}/cancel", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "cancelled"


def test_order_is_private_to_its_organization(client: TestClient, globex) -> None:
    email = _seed_customer(client, activated=True)
    headers = _auth(client, email)
    pkg = _package_id(client, headers)
    order = client.post("/v1/billing/orders", headers=headers,
                        json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg}).json()
    other, _ = globex  # a different organisation's admin
    assert client.get(f"/v1/billing/orders/{order['id']}", headers=other).status_code == 404


def test_member_allocation_summary_and_management(client: TestClient) -> None:
    email = _seed_customer(client, activated=True)
    admin = _auth(client, email)

    # Admin creates a member with a Rs 100 allocation.
    created = client.post("/v1/org/users", headers=admin,
                          json={"email": "member@acme.test", "name": "Mem", "role": "member",
                                "allocation_paisa": 10_000})
    assert created.status_code == 201, created.text
    assert created.json()["allocation_paisa"] == 10_000
    member_id = created.json()["id"]
    member = _auth2(client, "member@acme.test", created.json()["temporary_password"])

    # The member's summary is scoped to their allocation, not the org balance.
    summary = client.get("/v1/billing/summary", headers=member).json()
    assert summary["scope"] == "member"
    assert summary["balance_paisa"] == 10_000 and summary["allocation_paisa"] == 10_000
    assert summary["orders_under_review"] == 0 and summary["trial_expires_at"] is None

    # The admin's own summary stays organisation-scoped.
    assert client.get("/v1/billing/summary", headers=admin).json()["scope"] == "organization"

    # Admin raises the allocation; members cannot change their own.
    assert client.patch(f"/v1/org/users/{member_id}/allocation", headers=admin,
                        json={"allocation_paisa": 25_000}).status_code == 200
    assert client.get("/v1/billing/summary", headers=member).json()["balance_paisa"] == 25_000

    # Promoting the member to admin clears the cap.
    client.patch(f"/v1/org/users/{member_id}", headers=admin, json={"role": "admin"})
    assert client.get("/v1/billing/summary", headers=member).json()["scope"] == "organization"
