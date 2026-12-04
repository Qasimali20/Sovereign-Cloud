"""Admin payment-verification queue: a reviewer sees orders awaiting review with a countdown, and approving
credits the balance and provisions the service, while reject and partial return the order to the customer.
A non-reviewer is refused."""

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Resource
from tests.test_api_billing import _auth, _package_id, _seed_customer


def _order_under_review(client: TestClient, headers: dict, *, amount_paisa: int = 500_000,
                        reference: str = "TXN-1") -> dict:
    pkg = _package_id(client, headers)
    order = client.post("/v1/billing/orders", headers=headers,
                        json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg}).json()
    client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                json={"method": "bank_transfer", "amount_paisa": amount_paisa, "reference": reference})
    return order


def test_queue_lists_orders_awaiting_review(client: TestClient, tmc) -> None:
    reviewer, _ = tmc  # the TMC platform admin may work the queue
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _order_under_review(client, headers)
    queue = client.get("/v1/admin/payments", headers=reviewer)
    assert queue.status_code == 200, queue.text
    rows = queue.json()
    assert [r["id"] for r in rows] == [order["id"]]
    assert rows[0]["organization"]["customer_id"] == "TMC-C-000001"
    assert rows[0]["proof"]["reference"] == "TXN-1"
    assert "seconds_to_deadline" in rows[0]


def test_approve_credits_balance_and_provisions(client: TestClient, tmc) -> None:
    reviewer, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))  # seeded activated, no trial
    order = _order_under_review(client, customer)

    r = client.post(f"/v1/admin/payments/{order['id']}/approve", headers=reviewer)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "balance_credited"

    summary = client.get("/v1/billing/summary", headers=customer).json()
    assert summary["balance_paisa"] == 500_000  # the approved order's credit lands on the balance

    # First paid order provisions a default project and model endpoints.
    projects = client.get("/v1/projects", headers=customer).json()
    assert projects and projects[0]["name"] == "default"
    with client.app.state.sessions() as db:
        endpoints = db.scalars(select(Resource).where(Resource.kind == "llm")).all()
        assert len(endpoints) >= 1


def test_reject_lets_customer_upload_again(client: TestClient, tmc) -> None:
    reviewer, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))
    order = _order_under_review(client, customer)
    r = client.post(f"/v1/admin/payments/{order['id']}/reject", headers=reviewer,
                    json={"reason": "reference not found on statement"})
    assert r.status_code == 200 and r.json()["status"] == "rejected"
    again = client.post(f"/v1/billing/orders/{order['id']}/proof", headers=customer,
                        json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-2"})
    assert again.status_code == 201 and again.json()["status"] == "under_review"


def test_partial_returns_order_to_awaiting_payment(client: TestClient, tmc) -> None:
    reviewer, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))
    order = _order_under_review(client, customer, amount_paisa=450_000)  # Rs 4,500 of Rs 5,000
    r = client.post(f"/v1/admin/payments/{order['id']}/partial", headers=reviewer,
                    json={"received_paisa": 450_000})
    assert r.status_code == 200 and r.json()["status"] == "awaiting_payment"


def test_non_reviewer_is_refused(client: TestClient, globex) -> None:
    other, _ = globex  # an ordinary organisation admin, not TMC staff
    assert client.get("/v1/admin/payments", headers=other).status_code == 403


def _token(client: TestClient, email: str, password: str) -> dict:
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_payment_queue_is_finance_only_and_platform_admin_can_assign(client: TestClient, tmc) -> None:
    admin, _ = tmc  # TMC platform admin (also seeded on the finance team)
    # A second TMC staff user who is an org admin but NOT a platform admin and NOT on the finance team.
    created = client.post("/v1/org/users", headers=admin,
                          json={"email": "newbie@tmc.test", "name": "Newbie", "role": "admin"}).json()
    staff = _token(client, "newbie@tmc.test", created["temporary_password"])

    # Not on the finance team → refused the queue, even though they are an admin of the TMC org.
    assert client.get("/v1/admin/payments", headers=staff).status_code == 403
    # And they cannot assign the finance role (not a platform admin).
    assert client.patch(f"/v1/org/users/{created['id']}/finance", headers=staff,
                        json={"is_finance": True}).status_code == 403

    # The platform admin adds them to the finance team; now they may work the queue.
    assert client.patch(f"/v1/org/users/{created['id']}/finance", headers=admin,
                        json={"is_finance": True}).status_code == 200
    assert client.get("/v1/admin/payments", headers=staff).status_code == 200

    # The finance flag appears in the user listing.
    rows = client.get("/v1/org/users", headers=admin).json()
    assert any(u["email"] == "newbie@tmc.test" and u["is_finance"] for u in rows)
