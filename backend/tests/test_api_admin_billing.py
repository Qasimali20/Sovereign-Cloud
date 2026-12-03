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
