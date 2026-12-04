"""Self-service signup: create the account (owner + Customer ID + empty project, status registered), verify
the email to sign in, and the guards — duplicate email, business needs a company, and the password policy."""

from fastapi.testclient import TestClient

from tests.conftest import PASSWORD

GOOD = {"account_type": "business", "name": "Dana Owner", "company_name": "Dana Textiles",
        "email": "owner@dana.test", "password": PASSWORD}


def test_signup_creates_registered_account_and_sends_verification(client: TestClient) -> None:
    r = client.post("/v1/signup", json=GOOD)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["customer_id"] == "TMC-C-000001"  # assigned at signup, first customer
    assert body["verification_sent"] is True
    assert body["verification_link"] and "verify-email?token=" in body["verification_link"]  # dev stub


def test_verify_email_signs_in_and_account_has_a_project(client: TestClient) -> None:
    link = client.post("/v1/signup", json=GOOD).json()["verification_link"]
    token = link.split("token=", 1)[1]
    r = client.post("/v1/verify-email", json={"token": token})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email"] == "owner@dana.test"
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    # The console needs a project; signup makes an empty default one so a registered user can reach activation.
    projects = client.get("/v1/projects", headers=headers).json()
    assert [p["name"] for p in projects] == ["default"]
    summary = client.get("/v1/billing/summary", headers=headers).json()
    assert summary["activation_status"] == "registered" and summary["customer_id"] == "TMC-C-000001"


def test_can_log_in_after_signup(client: TestClient) -> None:
    client.post("/v1/signup", json=GOOD)
    r = client.post("/v1/auth/login", json={"email": "owner@dana.test", "password": PASSWORD})
    assert r.status_code == 200, r.text


def test_duplicate_email_is_refused(client: TestClient) -> None:
    assert client.post("/v1/signup", json=GOOD).status_code == 201
    again = client.post("/v1/signup", json={**GOOD, "name": "Someone Else"})
    assert again.status_code == 409


def test_business_requires_company_name(client: TestClient) -> None:
    r = client.post("/v1/signup", json={**GOOD, "company_name": ""})
    assert r.status_code == 400


def test_individual_without_company_is_allowed(client: TestClient) -> None:
    r = client.post("/v1/signup", json={"account_type": "individual", "name": "Solo Dev",
                                        "email": "solo@dev.test", "password": PASSWORD})
    assert r.status_code == 201, r.text


def test_weak_password_is_refused(client: TestClient) -> None:
    r = client.post("/v1/signup", json={**GOOD, "email": "weak@dana.test", "password": "password"})
    assert r.status_code == 400


def test_bad_verification_token_is_refused(client: TestClient) -> None:
    assert client.post("/v1/verify-email", json={"token": "not-a-real-token"}).status_code == 400


NEW_PASSWORD = "Str0ng-Reset-Pass!2026"


def test_forgot_and_reset_password_round_trip(client: TestClient) -> None:
    client.post("/v1/signup", json=GOOD)

    # Forgot: the dev stub returns the reset link so the flow works without a mail server.
    forgot = client.post("/v1/auth/forgot-password", json={"email": "owner@dana.test"})
    assert forgot.status_code == 200 and forgot.json()["reset_requested"] is True
    link = forgot.json()["reset_link"]
    assert link and "reset-password?token=" in link
    token = link.split("token=", 1)[1]

    # Reset sets the new password and hands back a working session.
    reset = client.post("/v1/auth/reset-password", json={"token": token, "password": NEW_PASSWORD})
    assert reset.status_code == 200, reset.text
    assert reset.json()["user"]["email"] == "owner@dana.test"

    # Old password no longer works; the new one does.
    assert client.post("/v1/auth/login", json={"email": "owner@dana.test", "password": PASSWORD}).status_code == 401
    assert client.post("/v1/auth/login", json={"email": "owner@dana.test", "password": NEW_PASSWORD}).status_code == 200


def test_forgot_password_hides_whether_email_exists(client: TestClient) -> None:
    r = client.post("/v1/auth/forgot-password", json={"email": "nobody@nowhere.test"})
    assert r.status_code == 200 and r.json()["reset_requested"] is True
    assert r.json()["reset_link"] is None  # no account, so no link is minted


def test_bad_reset_token_is_refused(client: TestClient) -> None:
    r = client.post("/v1/auth/reset-password", json={"token": "not-a-real-token", "password": NEW_PASSWORD})
    assert r.status_code == 400
