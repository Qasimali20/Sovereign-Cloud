"""Metering and rating.

Meter: a sampler records the footprint of every running VM and database each interval (a database's
footprint is multiplied by its instance count). Before sampling it re-reads status from the substrate,
so a VM that stopped or failed stops being billed even if nobody has looked at it in the console.
LLM usage is event-metered: one token_usage row per chat call.

Rate: usage is integrated into vCPU-hours, GB-hours and storage GB-hours and multiplied by the prices
frozen in each resource's spec, plus token cost at each endpoint's frozen per-million prices.
"""

import asyncio
import logging
import time
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.catalog import Catalog
from app.kinds import SUBSTRATE_KINDS
from app.models import Resource, TokenUsage, UsageSample
from app.services import Platform, refresh

log = logging.getLogger("tap.metering")


def sample_once(db: Session, platform: Platform, seconds: float) -> int:
    """Refresh and sample every live VM and database. Returns the number of samples written."""
    written = 0
    resources = db.scalars(
        select(Resource).where(Resource.kind.in_(SUBSTRATE_KINDS), Resource.deleted_at.is_(None))
    ).all()
    for resource in resources:
        refresh(db, platform, resource)
        if resource.status != "running":
            continue
        spec, n = resource.spec, resource.spec.get("instances", 1)
        db.add(UsageSample(
            project_id=resource.project_id, resource_id=resource.id, seconds=seconds,
            vcpu=spec["vcpu"] * n, memory_gb=spec["memory_gb"] * n, storage_gb=spec.get("storage_gb", 0) * n,
        ))
        written += 1
    db.commit()
    return written


async def run_sampler(sessions: sessionmaker[Session], platform: Platform, interval: float) -> None:
    """Sample forever. Each sample covers the real time since the previous one (capped, so a stalled
    process does not bill a long gap it did not observe)."""
    last = time.monotonic()
    while True:
        await asyncio.sleep(interval)
        current = time.monotonic()
        seconds, last = min(current - last, interval * 2), current

        def work(seconds: float = seconds) -> int:
            with sessions() as db:
                return sample_once(db, platform, seconds)

        try:
            await asyncio.to_thread(work)
        except Exception:  # noqa: BLE001 - one bad cycle must not stop metering
            log.exception("metering cycle failed")


def period_start(at: float | None = None) -> float:
    """Start of the calendar month (UTC) containing `at`: the billing period."""
    moment = datetime.fromtimestamp(at or time.time(), UTC)
    return moment.replace(day=1, hour=0, minute=0, second=0, microsecond=0).timestamp()


def token_cost(spec: dict[str, Any], input_tokens: int, output_tokens: int) -> float:
    prices = spec["price_per_million"]
    return (input_tokens * prices["input"] + output_tokens * prices["output"]) / 1_000_000


def usage(db: Session, catalog: Catalog, project_id: str, start: float, end: float) -> dict[str, Any]:
    """Integrated usage and cost for one project over [start, end)."""
    compute_rows = db.execute(
        select(
            UsageSample.resource_id,
            func.sum(UsageSample.vcpu * UsageSample.seconds),
            func.sum(UsageSample.memory_gb * UsageSample.seconds),
            func.sum(UsageSample.storage_gb * UsageSample.seconds),
        )
        .where(UsageSample.project_id == project_id, UsageSample.sampled_at >= start, UsageSample.sampled_at < end)
        .group_by(UsageSample.resource_id)
    ).all()
    token_rows = db.execute(
        select(TokenUsage.resource_id, func.sum(TokenUsage.input_tokens), func.sum(TokenUsage.output_tokens))
        .where(TokenUsage.project_id == project_id, TokenUsage.created_at >= start, TokenUsage.created_at < end)
        .group_by(TokenUsage.resource_id)
    ).all()
    ids = {r[0] for r in compute_rows} | {r[0] for r in token_rows}
    resources = {r.id: r for r in db.scalars(select(Resource).where(Resource.id.in_(ids)))} if ids else {}

    compute: dict[str, dict[str, float]] = defaultdict(
        lambda: {"vcpu_hours": 0.0, "memory_gb_hours": 0.0, "storage_gb_hours": 0.0, "cost": 0.0}
    )
    by_resource = []
    for resource_id, vcpu_s, mem_s, storage_s in compute_rows:
        res = resources[resource_id]
        prices = res.spec["prices"]
        hours = {"vcpu_hours": vcpu_s / 3600, "memory_gb_hours": mem_s / 3600, "storage_gb_hours": storage_s / 3600}
        cost = (hours["vcpu_hours"] * prices["vcpu_hour"] + hours["memory_gb_hours"] * prices["memory_gb_hour"]
                + hours["storage_gb_hours"] * prices["storage_gb_hour"])
        bucket = compute[res.kind]
        for key, value in hours.items():
            bucket[key] += value
        bucket["cost"] += cost
        by_resource.append({"id": res.id, "kind": res.kind, "name": res.name, **hours, "cost": cost})

    tokens = {"input": 0, "output": 0, "cost": 0.0}
    for resource_id, input_tokens, output_tokens in token_rows:
        res = resources[resource_id]
        cost = token_cost(res.spec, input_tokens, output_tokens)
        tokens["input"] += input_tokens
        tokens["output"] += output_tokens
        tokens["cost"] += cost
        by_resource.append({"id": res.id, "kind": res.kind, "name": res.name, "input_tokens": input_tokens,
                            "output_tokens": output_tokens, "cost": cost})

    platform_charges = [
        {"tier": c.tier, "name": c.name, "total": c.monthly, "lines": [line.model_dump() for line in c.lines]}
        for c in catalog.platform_charges
    ]
    compute_cost = sum(b["cost"] for b in compute.values())
    workloads = compute_cost + tokens["cost"]
    return {
        "period": {"start": start, "end": end},
        "compute": {kind: dict(values) for kind, values in compute.items()},
        "totals": {
            "vcpu_hours": sum(b["vcpu_hours"] for b in compute.values()),
            "memory_gb_hours": sum(b["memory_gb_hours"] for b in compute.values()),
            "storage_gb_hours": sum(b["storage_gb_hours"] for b in compute.values()),
            "tokens": tokens["input"] + tokens["output"],
        },
        "tokens": tokens,
        "by_resource": sorted(by_resource, key=lambda r: -r["cost"]),
        "platform_charges": platform_charges,
        "workloads": {"compute": compute_cost, "llm": tokens["cost"], "total": workloads},
        "total": workloads + sum(c["total"] for c in platform_charges),
    }
