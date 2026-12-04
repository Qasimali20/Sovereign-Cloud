"""Passwords, JWTs, model API keys and login throttling.

* Passwords: scrypt (memory-hard, stdlib) with a per-user salt and a constant-time compare.
* JWTs: HS256, carrying the user and organisation ids; the user is re-read on every request, so a
  deleted user's token stops working immediately.
* API keys (`sk-tmc-…`): looked up by SHA-256, and stored encrypted (Fernet, key derived from the secret
  key) so the console can show the key again without the database holding it in clear.
"""

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque

import jwt
from cryptography.fernet import Fernet

_SCRYPT = {"n": 2**14, "r": 8, "p": 1, "dklen": 32}
API_KEY_PREFIX = "sk-tmc-"


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    b64 = base64.b64encode
    return f"scrypt${_SCRYPT['n']}${_SCRYPT['r']}${_SCRYPT['p']}${b64(salt).decode()}${b64(dk).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt, dk = stored.split("$")
        if algo != "scrypt":
            return False
        expected = base64.b64decode(dk)
        got = hashlib.scrypt(
            password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=len(expected)
        )
        return hmac.compare_digest(got, expected)
    except (ValueError, TypeError):
        return False


# Compared against when the email does not exist, so response time does not reveal which emails are valid.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def issue_token(secret: str, user_id: str, organization_id: str, lifetime_minutes: int) -> str:
    issued = int(time.time())
    claims = {"sub": user_id, "org": organization_id, "iat": issued, "exp": issued + lifetime_minutes * 60}
    return jwt.encode(claims, secret, algorithm="HS256")


def decode_token(secret: str, token: str) -> dict | None:
    try:
        return jwt.decode(token, secret, algorithms=["HS256"], options={"require": ["sub", "org", "exp"]})
    except jwt.PyJWTError:
        return None


def issue_purpose_token(secret: str, subject: str, purpose: str, lifetime_minutes: int) -> str:
    """A short-lived signed token for a one-off action (e.g. email verification). Scoped by `purpose` so a
    token minted for one action cannot be replayed for another, and stateless so it needs no table."""
    issued = int(time.time())
    claims = {"sub": subject, "purpose": purpose, "iat": issued, "exp": issued + lifetime_minutes * 60}
    return jwt.encode(claims, secret, algorithm="HS256")


def read_purpose_token(secret: str, token: str, purpose: str) -> str | None:
    """The subject of a valid, unexpired token of this purpose, or None."""
    try:
        claims = jwt.decode(token, secret, algorithms=["HS256"], options={"require": ["sub", "purpose", "exp"]})
    except jwt.PyJWTError:
        return None
    return claims["sub"] if claims.get("purpose") == purpose else None


def new_api_key() -> str:
    return API_KEY_PREFIX + secrets.token_hex(24)


def api_key_digest(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class KeyBox:
    """Symmetric encryption for secrets the platform must show again (model API keys)."""

    def __init__(self, secret_key: str) -> None:
        derived = hashlib.sha256(b"tap-keybox:" + secret_key.encode()).digest()
        self._fernet = Fernet(base64.urlsafe_b64encode(derived))

    def seal(self, value: str) -> str:
        return self._fernet.encrypt(value.encode()).decode()

    def open(self, token: str) -> str:
        return self._fernet.decrypt(token.encode()).decode()


class RateLimiter:
    """At most `limit` requests per `window` seconds for each key, as a sliding window.

    Kept in memory: the API runs as one process. Behind several replicas this would move to a shared store.
    """

    def __init__(self, limit: int, window: float = 60) -> None:
        self.limit = limit
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def retry_after(self, key: str) -> int:
        """Record a request and return 0, or the whole seconds to wait if the key is over its limit."""
        current = time.monotonic()
        hits = self._hits[key]
        while hits and hits[0] <= current - self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            return max(1, int(hits[0] + self.window - current) + 1)
        hits.append(current)
        return 0


class LoginThrottle:
    """Failed logins per email and per client address, in a sliding window."""

    WINDOW = 15 * 60
    MAX_PER_EMAIL = 5
    MAX_PER_IP = 30  # offices share NAT addresses, so this is looser

    def __init__(self) -> None:
        self._fails: dict[str, deque[float]] = defaultdict(deque)

    def _recent(self, key: str) -> deque[float]:
        q = self._fails[key]
        cutoff = time.monotonic() - self.WINDOW
        while q and q[0] < cutoff:
            q.popleft()
        return q

    def blocked_for(self, email_key: str, ip_key: str) -> int:
        """Seconds until a login may be tried again, or 0."""
        for key, limit in ((email_key, self.MAX_PER_EMAIL), (ip_key, self.MAX_PER_IP)):
            q = self._recent(key)
            if len(q) >= limit:
                return int(self.WINDOW - (time.monotonic() - q[0])) + 1
        return 0

    def fail(self, *keys: str) -> None:
        for key in keys:
            self._recent(key).append(time.monotonic())

    def reset(self, key: str) -> None:
        self._fails.pop(key, None)
