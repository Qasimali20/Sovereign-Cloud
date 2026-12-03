"""Password policy, following NIST SP 800-63B: length over composition rules, no known-weak passwords,
and nothing derived from the account itself."""

import re

from fastapi import HTTPException

MIN_LENGTH = 10
MAX_LENGTH = 128

# The most common passwords and their usual variations; any password containing one of these as its whole
# "word" part is refused.
_COMMON = {
    "password", "passw0rd", "p@ssword", "p@ssw0rd", "admin", "administrator", "qwerty", "qwertyuiop",
    "asdfgh", "asdfghjkl", "zxcvbnm", "letmein", "welcome", "monkey", "dragon", "master", "login", "abc",
    "iloveyou", "sunshine", "princess", "football", "baseball", "shadow", "superman", "trustno1", "secret",
    "changeme", "default", "root", "toor", "test", "guest", "user", "pakistan", "karachi", "lahore",
    "islamabad", "tmc", "cloud", "sovereign", "console",
}


def _core(password: str) -> str:
    """The password without digits and symbols at the ends, lowercased: 'Admin1234!' -> 'admin'."""
    return re.sub(r"^[\W\d_]+|[\W\d_]+$", "", password.lower())


def check(password: str, *, login: str = "", organization: str = "") -> None:
    """Raise a 400 with a plain explanation if the password is not acceptable."""
    if len(password) < MIN_LENGTH:
        raise HTTPException(400, f"Use at least {MIN_LENGTH} characters. A short phrase of several words works well.")
    if len(password) > MAX_LENGTH:
        raise HTTPException(400, f"Use at most {MAX_LENGTH} characters.")
    lowered = password.lower()
    if len(set(lowered)) < 4 or re.fullmatch(r"(.+?)\1+", lowered) or lowered.isdigit():
        raise HTTPException(400, "This password is too easy to guess. Avoid repeats and number-only passwords.")
    if _core(password) in _COMMON:
        raise HTTPException(400, "This password is too common. Choose something others would not guess.")
    for word in (login.split("@")[0].lower(), organization.lower()):
        if len(word) >= 3 and word in lowered:
            raise HTTPException(400, "The password must not contain your username or organisation name.")
