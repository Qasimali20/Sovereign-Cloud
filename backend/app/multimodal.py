"""Validation of chat messages that may carry images, shared by the Playground and the OpenAI-compatible API.

Images are accepted only as base64 data URLs. A remote URL would make the model server fetch it, letting a
tenant reach addresses inside the platform's network through it, so links are refused, not fetched.
"""

import re
from dataclasses import dataclass
from typing import Any

MAX_IMAGES = 4
MAX_IMAGE_BYTES = 8 * 1024 * 1024
IMAGE_TOKEN_ESTIMATE = 1000  # used only when the runtime reports no usage (a client that disconnected)
_DATA_URL = re.compile(r"^data:image/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$")


class MessageError(ValueError):
    """The messages are not acceptable. The text is safe to show to the tenant."""


@dataclass(frozen=True)
class Inspection:
    images: int
    text: str  # all text parts joined, for token estimates

    def estimated_tokens(self) -> int:
        return max(1, len(self.text) // 4) + self.images * IMAGE_TOKEN_ESTIMATE


def inspect(messages: list[Any]) -> Inspection:
    """Check every message's content (a string, or OpenAI content parts) and count the images."""
    images, text = 0, []
    for message in messages:
        if not isinstance(message, dict):
            raise MessageError("Each message must be an object with a role and content.")
        content = message.get("content")
        if content is None or isinstance(content, str):
            text.append(content or "")
            continue
        if not isinstance(content, list):
            raise MessageError("Message content must be a string or a list of content parts.")
        for part in content:
            kind = part.get("type") if isinstance(part, dict) else None
            if kind == "text":
                text.append(str(part.get("text", "")))
            elif kind == "image_url":
                url = (part.get("image_url") or {}).get("url", "") if isinstance(part.get("image_url"), dict) else ""
                match = _DATA_URL.match(url)
                if not match:
                    raise MessageError("Send images as base64 data URLs (data:image/png;base64,…). "
                                       "Links to images are not fetched.")
                if len(match.group(2)) * 3 // 4 > MAX_IMAGE_BYTES:
                    raise MessageError(f"Each image must be at most {MAX_IMAGE_BYTES // (1024 * 1024)} MB.")
                images += 1
            else:
                raise MessageError(f"Unsupported content part {kind!r}: use 'text' or 'image_url'.")
    if images > MAX_IMAGES:
        raise MessageError(f"Send at most {MAX_IMAGES} images per request.")
    return Inspection(images, "".join(text))
