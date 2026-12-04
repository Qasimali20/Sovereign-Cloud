"""Order documents: the proforma is available once an order is placed, the receipt and tax invoice once the
payment is approved, and a document is private to the order's organisation."""

from fastapi.testclient import TestClient

from tests.test_api_billing import _auth, _package_id, _seed_customer


def _place(client: TestClient, headers: dict) -> dict:
    pkg = _package_id(client, headers)
    return client.post("/v1/billing/orders", headers=headers,
                       json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg}).json()


def test_proforma_is_a_pdf_once_placed(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    r = client.get(f"/v1/billing/orders/{order['id']}/proforma.pdf", headers=headers)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.content[:4] == b"%PDF"


def test_receipt_and_tax_invoice_after_approval(client: TestClient, tmc) -> None:
    reviewer, _ = tmc
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-DOC"})
    # not available before the payment is approved
    assert client.get(f"/v1/billing/orders/{order['id']}/receipt.pdf", headers=headers).status_code == 409

    client.post(f"/v1/admin/payments/{order['id']}/approve", headers=reviewer)
    for doc in ("receipt", "tax-invoice"):
        r = client.get(f"/v1/billing/orders/{order['id']}/{doc}.pdf", headers=headers)
        assert r.status_code == 200 and r.content[:4] == b"%PDF", doc


def test_document_is_private_to_its_organization(client: TestClient, globex) -> None:
    other, _ = globex  # a different organisation, not TMC staff
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    assert client.get(f"/v1/billing/orders/{order['id']}/proforma.pdf", headers=other).status_code == 404
