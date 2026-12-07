"""The service catalogue: what tenants can create and what it costs. Loaded once from YAML and validated."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

HOURS_PER_MONTH = 730


class Region(BaseModel):
    id: str
    name: str
    zone: str


class Flavour(BaseModel):
    id: str
    name: str
    vcpu: int
    memory_gb: int
    disk_gb: int = 20  # persistent root disk


class DatabasePlan(BaseModel):
    id: str
    name: str
    vcpu: int
    memory_gb: int
    storage_gb: int
    instances: int = 3


class UnitPrices(BaseModel):
    vcpu_hour: float
    memory_gb_hour: float
    storage_gb_hour: float = 0


class ChargeLine(BaseModel):
    name: str
    detail: str = ""
    monthly: float


class PlatformCharge(BaseModel):
    tier: str
    name: str
    lines: list[ChargeLine]

    @property
    def monthly(self) -> float:
        return sum(line.monthly for line in self.lines)


class TokenPrices(BaseModel):
    input: float
    output: float


class Upstream(BaseModel):
    model: str
    replicas: list[str] = Field(min_length=1)
    max_tokens: int = 4096
    extra: dict = {}
    api_key: str | None = None  # Bearer token for the serving runtime; None means send no auth header


class Model(BaseModel):
    id: str
    name: str
    description: str = ""
    params: str
    context: int
    kind: Literal["chat", "embedding"] = "chat"
    vision: bool = False  # chat models: accepts images in messages
    dimensions: int | None = None  # embedding models: full vector size (Matryoshka: shorter prefixes are valid)
    enabled: bool = True  # hidden from the tenant catalogue and auto-provisioning when false; config is kept
    price_per_million: TokenPrices
    upstream: Upstream

    def public(self) -> dict:
        """What tenants see: everything except where and how the model is served."""
        return self.model_dump(exclude={"upstream"})


class Catalog(BaseModel):
    region: Region
    flavours: list[Flavour]
    database_plans: list[DatabasePlan]
    vector_plans: list[DatabasePlan] = []  # PostgreSQL with pgvector; sized for in-memory vector indexes
    price_book: dict[str, UnitPrices]
    platform_charges: list[PlatformCharge] = []
    models: list[Model]

    def flavour(self, flavour_id: str) -> Flavour | None:
        return next((f for f in self.flavours if f.id == flavour_id), None)

    def plan(self, plan_id: str, kind: str = "database") -> DatabasePlan | None:
        plans = self.vector_plans if kind == "vectordb" else self.database_plans
        return next((p for p in plans if p.id == plan_id), None)

    def model(self, model_id: str) -> Model | None:
        # Resolves any model by id, enabled or not, so an endpoint already created for a now-hidden model
        # keeps working (status, pricing, inference). Hiding only affects what tenants can newly create.
        return next((m for m in self.models if m.id == model_id), None)

    @property
    def enabled_models(self) -> list[Model]:
        """Models offered to tenants: the catalogue minus anything hidden with enabled: false."""
        return [m for m in self.models if m.enabled]

    def public(self) -> dict:
        return {
            "region": self.region.model_dump(),
            "flavours": [f.model_dump() for f in self.flavours],
            "database_plans": [p.model_dump() for p in self.database_plans],
            "vector_plans": [p.model_dump() for p in self.vector_plans],
            "models": [m.public() for m in self.enabled_models],
            "price_book": {k: v.model_dump() for k, v in self.price_book.items()},
            "hours_per_month": HOURS_PER_MONTH,
        }


@lru_cache
def load_catalog(path: Path) -> Catalog:
    return Catalog.model_validate(yaml.safe_load(path.read_text()))
