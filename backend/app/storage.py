"""Blob storage for customer uploads (payment proofs, withholding-tax certificates), behind a provider so
the billing code does not know where bytes actually live. The "local" provider writes files under
storage_dir; an object-store provider (S3, GCS) can replace it without touching the callers.

Objects are referenced by an opaque key (a random name with the right extension). A key is not a secret:
access is authorised by the billing routes, which serve a file only when its key belongs to the caller's
order. Only JPEG, PNG and PDF are accepted, each up to max_upload_bytes, matching what the spec lets a
customer attach as proof of payment.
"""

import uuid
from pathlib import Path

from app.config import Settings

# Accepted content types and the extension each stored object gets. The extension is how the download route
# recovers the content type, so the map is the single source of truth for both directions.
CONTENT_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "application/pdf": ".pdf",
}
_EXT_TO_TYPE = {ext: ct for ct, ext in CONTENT_TYPES.items()}


class StorageError(Exception):
    """A requested object is missing, or a key is malformed."""


def _local_root(settings: Settings) -> Path:
    root = Path(settings.storage_dir)
    root.mkdir(parents=True, exist_ok=True)
    return root


def is_allowed(content_type: str) -> bool:
    return content_type in CONTENT_TYPES


def put(settings: Settings, data: bytes, content_type: str) -> str:
    """Store the bytes and return the key to reference them by. The caller has already checked the content
    type and size; this records the object and nothing more."""
    if content_type not in CONTENT_TYPES:
        raise StorageError(f"unsupported content type {content_type!r}")
    key = f"{uuid.uuid4().hex}{CONTENT_TYPES[content_type]}"
    if settings.storage_provider == "local":
        (_local_root(settings) / key).write_bytes(data)
        return key
    raise StorageError(f"unknown storage provider {settings.storage_provider!r}")


def content_type_of(key: str) -> str:
    ext = Path(key).suffix.lower()
    if ext not in _EXT_TO_TYPE:
        raise StorageError(f"unknown object extension {ext!r}")
    return _EXT_TO_TYPE[ext]


def get(settings: Settings, key: str) -> tuple[bytes, str]:
    """Return (bytes, content_type) for a stored object. Rejects any key that is not a bare file name, so a
    crafted key cannot escape the storage directory."""
    if not key or "/" in key or "\\" in key or key.startswith("."):
        raise StorageError(f"invalid key {key!r}")
    content_type = content_type_of(key)
    if settings.storage_provider == "local":
        path = _local_root(settings) / key
        if not path.is_file():
            raise StorageError(f"object {key!r} not found")
        return path.read_bytes(), content_type
    raise StorageError(f"unknown storage provider {settings.storage_provider!r}")
