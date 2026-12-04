"""Payment-proof file uploads: a customer attaches a bank slip or pay-order scan, submits it with the proof,
and the file is downloadable by the customer and by TMC staff but private to the order. Only JPG, PNG and
PDF are accepted, each within the size limit."""

from fastapi.testclient import TestClient

from tests.test_api_billing import _auth, _package_id, _seed_customer

PNG = bytes.fromhex("89504e470d0a1a0a") + b"a-tiny-fake-png-body"
PDF = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF\n"


def _place(client: TestClient, headers: dict) -> dict:
    pkg = _package_id(client, headers)
    return client.post("/v1/billing/orders", headers=headers,
                       json={"type": "standard", "payment_method": "bank_transfer", "package_id": pkg}).json()


def _upload(client: TestClient, headers: dict, order_id: str, files) -> "object":
    return client.post(f"/v1/billing/orders/{order_id}/proof-files", headers=headers, files=files)


def test_upload_returns_keys_and_submitting_binds_them(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    r = _upload(client, headers, order["id"],
                [("files", ("slip.png", PNG, "image/png")), ("files", ("slip.pdf", PDF, "application/pdf"))])
    assert r.status_code == 201, r.text
    stored = r.json()["files"]
    assert len(stored) == 2
    assert stored[0]["filename"] == "slip.png" and stored[0]["key"].endswith(".png")
    assert stored[1]["key"].endswith(".pdf")

    keys = [f["key"] for f in stored]
    proof = client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                        json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-1",
                              "files": keys})
    assert proof.status_code == 201, proof.text
    assert proof.json()["proof"]["files"] == keys


def test_rejects_disallowed_type_and_oversize(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    bad = _upload(client, headers, order["id"], [("files", ("x.txt", b"hello", "text/plain"))])
    assert bad.status_code == 415
    huge = _upload(client, headers, order["id"],
                   [("files", ("big.png", PNG + b"\0" * (11 * 1024 * 1024), "image/png"))])
    assert huge.status_code == 413


def test_uploaded_file_is_downloadable_after_submission(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    key = _upload(client, headers, order["id"],
                  [("files", ("slip.png", PNG, "image/png"))]).json()["files"][0]["key"]
    # bound to the order via the proof
    client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-2", "files": [key]})
    r = client.get(f"/v1/billing/orders/{order['id']}/proof-files/{key}", headers=headers)
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/png"
    assert r.content == PNG


def test_staff_can_download_but_other_orgs_cannot(client: TestClient, tmc, globex) -> None:
    reviewer, _ = tmc
    other, _ = globex
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    key = _upload(client, headers, order["id"],
                  [("files", ("slip.pdf", PDF, "application/pdf"))]).json()["files"][0]["key"]
    client.post(f"/v1/billing/orders/{order['id']}/proof", headers=headers,
                json={"method": "bank_transfer", "amount_paisa": 500_000, "reference": "TXN-3", "files": [key]})

    assert client.get(f"/v1/billing/orders/{order['id']}/proof-files/{key}", headers=reviewer).status_code == 200
    assert client.get(f"/v1/billing/orders/{order['id']}/proof-files/{key}", headers=other).status_code == 404


def test_unbound_key_is_not_downloadable(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    order = _place(client, headers)
    # uploaded but never submitted with the proof, so it is not bound to the order
    key = _upload(client, headers, order["id"],
                  [("files", ("slip.png", PNG, "image/png"))]).json()["files"][0]["key"]
    assert client.get(f"/v1/billing/orders/{order['id']}/proof-files/{key}", headers=headers).status_code == 404
