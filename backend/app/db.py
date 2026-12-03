"""Database engine and session handling (SQLAlchemy 2, synchronous).

Routes are plain `def` functions, so FastAPI runs them in its thread pool; the database and the
Kubernetes client are both blocking, and this keeps the event loop free without async plumbing.
"""

import time
import uuid
from collections.abc import Iterator

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    pass


def new_id() -> str:
    return uuid.uuid4().hex


def now() -> float:
    return time.time()


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        # Tests: one shared in-memory database across threads.
        engine = create_engine(url, connect_args={"check_same_thread": False}, poolclass=StaticPool)
        event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
        return engine
    return create_engine(url, pool_pre_ping=True, pool_size=10, max_overflow=20)


def make_sessionmaker(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(engine, expire_on_commit=False)


def get_session(request: Request) -> Iterator[Session]:
    with request.app.state.sessions() as session:
        yield session
