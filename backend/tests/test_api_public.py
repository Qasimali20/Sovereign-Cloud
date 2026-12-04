"""Public pricing endpoint: the landing page's pricing preview is served without authentication and lists
the active top-up packages and each model's per-million-token prices."""

from fastapi.testclient import TestClient

from app.models import Package
from tests.test_api_billing import _seed_customer


def test_pricing_is_public_and_lists_packages_and_models(client: TestClient) -> None:
    _seed_customer(client)  # seeds the "Starter" package
    r = client.get("/v1/pricing")  # no Authorization header
    assert r.status_code == 200, r.text
    body = r.json()

    names = [p["name"] for p in body["packages"]]
    assert "Starter" in names
    starter = next(p for p in body["packages"] if p["name"] == "Starter")
    assert starter["price"].startswith("Rs") and "id" in starter

    assert len(body["models"]) > 0
    model = body["models"][0]
    assert {"id", "name", "input_per_million", "output_per_million"} <= model.keys()


def test_pricing_hides_inactive_packages(client: TestClient) -> None:
    _seed_customer(client)
    with client.app.state.sessions() as db:
        db.add(Package(name="Retired", credit_paisa=100, price_paisa=100, is_active=False, sort_order=9))
        db.commit()
    names = [p["name"] for p in client.get("/v1/pricing").json()["packages"]]
    assert "Starter" in names and "Retired" not in names
