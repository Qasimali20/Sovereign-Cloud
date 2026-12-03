"""Embedding requests: validation, Matryoshka shortening and encoding, independent of HTTP."""

import base64
import math
import struct
from typing import Any

MAX_INPUTS = 512
MAX_INPUT_CHARS = 32_000
MAX_TOTAL_CHARS = 2_000_000
MIN_DIMENSIONS = 32


class EmbeddingError(ValueError):
    """The request is not acceptable. The text is safe to show to the tenant."""


def parse_inputs(raw: Any) -> list[str]:
    """`input` as the OpenAI API allows it for text: one string or a list of strings."""
    inputs = [raw] if isinstance(raw, str) else raw
    if not isinstance(inputs, list) or not inputs or not all(isinstance(x, str) for x in inputs):
        raise EmbeddingError("`input` must be a string or a non-empty list of strings.")
    if len(inputs) > MAX_INPUTS:
        raise EmbeddingError(f"Send at most {MAX_INPUTS} inputs per request.")
    if any(not x.strip() for x in inputs):
        raise EmbeddingError("Inputs must not be empty.")
    if max(len(x) for x in inputs) > MAX_INPUT_CHARS:
        raise EmbeddingError(f"Each input must be at most {MAX_INPUT_CHARS:,} characters; split long documents.")
    if sum(len(x) for x in inputs) > MAX_TOTAL_CHARS:
        raise EmbeddingError("The request is too large; send fewer inputs per call.")
    return inputs


def check_dimensions(requested: Any, full: int) -> int:
    if requested is None:
        return full
    if not isinstance(requested, int) or isinstance(requested, bool) or not MIN_DIMENSIONS <= requested <= full:
        raise EmbeddingError(f"`dimensions` must be a whole number from {MIN_DIMENSIONS} to {full}.")
    return requested


def shorten(vector: list[float], dimensions: int) -> list[float]:
    """Matryoshka truncation: keep the first `dimensions` values and scale back to unit length, so cosine
    similarity and inner product stay meaningful."""
    if dimensions >= len(vector):
        return vector
    head = vector[:dimensions]
    norm = math.sqrt(math.fsum(x * x for x in head)) or 1.0
    return [x / norm for x in head]


def encode(vector: list[float], encoding_format: str) -> list[float] | str:
    if encoding_format == "base64":  # little-endian float32, as the OpenAI SDKs decode it
        return base64.b64encode(struct.pack(f"<{len(vector)}f", *vector)).decode()
    return vector


def cosine(a: list[float], b: list[float]) -> float:
    dot = math.fsum(x * y for x, y in zip(a, b, strict=True))
    na, nb = math.sqrt(math.fsum(x * x for x in a)), math.sqrt(math.fsum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0
