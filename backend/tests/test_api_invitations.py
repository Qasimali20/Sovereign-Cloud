"""Team invitations: an owner invites a colleague by email, who sets a password and joins the SAME
organisation and Customer ID (not a separate account). Covers accept, duplicate email, expiry, revoke and
the admin-only guard."""

import time
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

from app.models import Invitation
from tests.conftest import PASSWORD
from tests.test_api_billing import _auth, _seed_customer


def _token(link: str) -> str:
    return parse_qs(urlparse(link).query)["token"][0]


def _invite(client: TestClient, headers: dict, email: str, role: str = "member") -> dict:
    return client.post("/v1/org/invitations", headers=headers, json={"email": email, "role": role}).json()


def test_invite_and_accept_joins_same_customer_id(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    owner = client.get("/v1/billing/summary", headers=headers).json()

    sent = _invite(client, headers, "colleague@acme.test")
    assert sent["status"] == "pending" and sent["role"] == "member"
    token = _token(sent["invitation_link"])

    preview = client.get(f"/v1/invitations/{token}")
    assert preview.status_code == 200 and preview.json()["email"] == "colleague@acme.test"

    accepted = client.post(f"/v1/invitations/{token}/accept",
                           json={"name": "Colleague", "password": "a decent long passphrase"})
    assert accepted.status_code == 200, accepted.text
    colleague_headers = {"Authorization": f"Bearer {accepted.json()['access_token']}"}

    # same organisation → same Customer ID, and they can sign in on their own
    mine = client.get("/v1/billing/summary", headers=colleague_headers).json()
    assert mine["customer_id"] == owner["customer_id"]
    assert client.post("/v1/auth/login",
                       json={"email": "colleague@acme.test", "password": "a decent long passphrase"}
                       ).status_code == 200
    # the invite is now marked accepted and the link no longer works
    assert client.get(f"/v1/invitations/{token}").status_code == 400


def test_cannot_invite_an_existing_account(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    r = client.post("/v1/org/invitations", headers=headers, json={"email": "owner@acme.test", "role": "member"})
    assert r.status_code == 409


def test_expired_invitation_is_rejected(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    token = _token(_invite(client, headers, "late@acme.test")["invitation_link"])
    with client.app.state.sessions() as db:
        inv = db.query(Invitation).filter(Invitation.token == token).one()
        inv.expires_at = time.time() - 60
        db.commit()
    assert client.get(f"/v1/invitations/{token}").status_code == 400
    assert client.post(f"/v1/invitations/{token}/accept",
                       json={"name": "Late", "password": "a decent long passphrase"}).status_code == 400


def test_revoke_invalidates_the_link(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    sent = _invite(client, headers, "gone@acme.test")
    assert client.delete(f"/v1/org/invitations/{sent['id']}", headers=headers).status_code == 204
    assert client.get(f"/v1/invitations/{_token(sent['invitation_link'])}").status_code == 400


def test_members_cannot_manage_invitations(client: TestClient) -> None:
    headers = _auth(client, _seed_customer(client, activated=True))
    token = _token(_invite(client, headers, "member@acme.test")["invitation_link"])
    client.post(f"/v1/invitations/{token}/accept", json={"name": "Member", "password": PASSWORD})
    member = client.post("/v1/auth/login", json={"email": "member@acme.test", "password": PASSWORD}).json()
    member_headers = {"Authorization": f"Bearer {member['access_token']}"}
    assert client.get("/v1/org/invitations", headers=member_headers).status_code == 403
    assert client.post("/v1/org/invitations", headers=member_headers,
                       json={"email": "x@acme.test", "role": "member"}).status_code == 403
