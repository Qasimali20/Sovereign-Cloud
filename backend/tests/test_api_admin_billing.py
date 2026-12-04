"""Admin configuration API: a platform operator sets the business values (tax, bank details, windows) and
manages standard packages; an ordinary org admin is refused."""

from fastapi.testclient import TestClient

from app.models import Package
from tests.test_api_billing import _auth, _package_id, _seed_customer


def test_settings_round_trip_and_unconfigured(client: TestClient, tmc) -> None:
    operator, _ = tmc
    before = client.get("/v1/admin/settings", headers=operator)
    assert before.status_code == 200, before.text
    assert "bank_account_title" in before.json()["unconfigured"]  # unset out of the box

    r = client.put("/v1/admin/settings", headers=operator, json={
        "bank_account_title": "TMC Ltd", "bank_name": "HBL", "bank_account_number": "123",
        "bank_iban": "PK00HABB000", "pay_order_payee": "TMC Ltd", "office_address": "1 Mall Road",
        "min_custom_order_paisa": 100_000, "tax_rate": 0.18})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["tax_rate"] == 0.18 and body["min_custom_order_paisa"] == 100_000
    assert body["unconfigured"] == []  # everything required is now set


def test_tax_rate_is_validated(client: TestClient, tmc) -> None:
    operator, _ = tmc
    assert client.put("/v1/admin/settings", headers=operator, json={"tax_rate": 2}).status_code == 422


def test_packages_crud(client: TestClient, tmc) -> None:
    operator, _ = tmc
    created = client.post("/v1/admin/packages", headers=operator, json={
        "name": "Starter", "credit_paisa": 500_000, "price_paisa": 500_000, "sort_order": 1})
    assert created.status_code == 201, created.text
    pid = created.json()["id"]

    patched = client.patch(f"/v1/admin/packages/{pid}", headers=operator, json={"is_active": False})
    assert patched.status_code == 200 and patched.json()["is_active"] is False

    # A customer only sees active packages, but the admin list shows all.
    customer = _auth(client, _seed_customer(client, activated=True))
    assert client.get("/v1/billing/packages", headers=customer).json() != []  # the seed's own package
    admin_list = client.get("/v1/admin/packages", headers=operator).json()
    assert any(p["id"] == pid and p["is_active"] is False for p in admin_list)

    assert client.delete(f"/v1/admin/packages/{pid}", headers=operator).json() == {"id": pid, "deleted": True}


def test_package_with_orders_is_deactivated_not_deleted(client: TestClient, tmc) -> None:
    operator, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))
    pid = _package_id(client, customer)
    client.post("/v1/billing/orders", headers=customer,
                json={"type": "standard", "payment_method": "bank_transfer", "package_id": pid})
    r = client.delete(f"/v1/admin/packages/{pid}", headers=operator)
    assert r.status_code == 200 and r.json() == {"id": pid, "deactivated": True}
    with client.app.state.sessions() as db:
        assert db.get(Package, pid) is not None  # kept so the order's history still reads


def test_ordinary_admin_is_refused(client: TestClient, globex) -> None:
    other, _ = globex
    assert client.get("/v1/admin/settings", headers=other).status_code == 403
    assert client.post("/v1/admin/packages", headers=other, json={
        "name": "X", "credit_paisa": 1, "price_paisa": 1}).status_code == 403


def test_manual_adjustment_credits_and_debits_with_guardrails(client: TestClient, tmc) -> None:
    operator, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))  # seeded activated, balance 0 (no trial)
    org_id = next(o["id"] for o in client.get("/v1/admin/organizations", headers=operator).json()
                  if o["customer_id"] == "TMC-C-000001")

    # Credit Rs 100.
    r = client.post(f"/v1/admin/organizations/{org_id}/adjustment", headers=operator,
                    json={"amount_paisa": 10_000, "reason": "goodwill"})
    assert r.status_code == 200, r.text
    assert r.json()["balance_paisa"] == 10_000
    assert any(e["type"] == "adjustment" and e["amount_paisa"] == 10_000 for e in r.json()["ledger"])

    # A debit beyond the balance is refused; the balance never goes negative.
    over = client.post(f"/v1/admin/organizations/{org_id}/adjustment", headers=operator,
                       json={"amount_paisa": -1_000_000, "reason": "oops"})
    assert over.status_code == 400

    # A valid debit works.
    ok = client.post(f"/v1/admin/organizations/{org_id}/adjustment", headers=operator,
                     json={"amount_paisa": -5_000, "reason": "correction"})
    assert ok.json()["balance_paisa"] == 5_000

    # An ordinary customer cannot adjust balances.
    assert client.post(f"/v1/admin/organizations/{org_id}/adjustment", headers=customer,
                       json={"amount_paisa": 10_000, "reason": "nope"}).status_code == 403


def test_admin_orders_list_filter_and_csv(client: TestClient, tmc) -> None:
    operator, _ = tmc
    customer = _auth(client, _seed_customer(client, activated=True))
    pid = _package_id(client, customer)
    placed = client.post("/v1/billing/orders", headers=customer,
                         json={"type": "standard", "payment_method": "bank_transfer", "package_id": pid})
    assert placed.status_code in (200, 201), placed.text
    number = placed.json()["order_number"]

    rows = client.get("/v1/admin/orders", headers=operator).json()
    assert any(o["order_number"] == number and o["organization"]["customer_id"] == "TMC-C-000001" for o in rows)

    # Filter by status: awaiting_payment includes it, a different status does not.
    assert any(o["order_number"] == number
               for o in client.get("/v1/admin/orders?status=awaiting_payment", headers=operator).json())
    assert client.get("/v1/admin/orders?status=balance_credited", headers=operator).json() == []

    # CSV export is a text/csv attachment carrying the order.
    csv_resp = client.get("/v1/admin/orders.csv", headers=operator)
    assert csv_resp.status_code == 200
    assert csv_resp.headers["content-type"].startswith("text/csv")
    assert number in csv_resp.text and "order_number" in csv_resp.text

    # Not for ordinary customers.
    assert client.get("/v1/admin/orders", headers=customer).status_code == 403
