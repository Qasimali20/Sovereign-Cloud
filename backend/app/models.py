"""Platform state: organizations → users and projects → resources → operations, plus metering records."""

from typing import Any

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Index, Integer, String, UniqueConstraint, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, new_id, now


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    slug: Mapped[str] = mapped_column(String(63), unique=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), default="member")  # admin | member (within the organisation)
    # TMC operators: can create and list customer organisations. Never granted through the API.
    is_platform_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Set when someone else chose the password (new user, reset): the console asks for a new one first.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Tokens issued before this moment are rejected, so a password change signs out every other session.
    password_changed_at: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    created_at: Mapped[float] = mapped_column(Float, default=now)

    organization: Mapped[Organization] = relationship(lazy="joined")


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("organization_id", "name"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(63))
    namespace: Mapped[str] = mapped_column(String(63), unique=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)


class Resource(Base):
    """A VM, database or LLM endpoint. `spec` is copied from the catalogue at create time, prices included,
    so later catalogue changes never alter what an existing resource is or re-price its history."""

    __tablename__ = "resources"
    __table_args__ = (Index("ix_resources_project_kind", "project_id", "kind"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))  # vm | database | llm
    name: Mapped[str] = mapped_column(String(63))
    k8s_name: Mapped[str] = mapped_column(String(63))
    namespace: Mapped[str] = mapped_column(String(63))
    spec: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(16), default="provisioning")  # provisioning|running|stopped|error
    status_detail: Mapped[str] = mapped_column(String(500), default="")
    connection: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    # LLM endpoints only: the key is looked up by hash and kept encrypted so the console can show it again.
    api_key_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    api_key_encrypted: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Who created it: told when it becomes ready or fails. Kept as an id so removing the user keeps the resource.
    created_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    deleted_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class Operation(Base):
    __tablename__ = "operations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(16))  # create
    status: Mapped[str] = mapped_column(String(16), default="running")  # running | succeeded | failed
    error: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[float] = mapped_column(Float, default=now)
    finished_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class UsageSample(Base):
    """One meter reading of a running VM or database. `seconds` is the interval it covers, so usage is the
    sum of footprint × seconds regardless of how often the sampler ran."""

    __tablename__ = "usage_samples"
    __table_args__ = (Index("ix_usage_samples_project_at", "project_id", "sampled_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    sampled_at: Mapped[float] = mapped_column(Float, default=now)
    seconds: Mapped[float] = mapped_column(Float)
    vcpu: Mapped[float] = mapped_column(Float)
    memory_gb: Mapped[float] = mapped_column(Float)
    storage_gb: Mapped[float] = mapped_column(Float, default=0)


class TokenUsage(Base):
    __tablename__ = "token_usage"
    __table_args__ = (Index("ix_token_usage_project_at", "project_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    input_tokens: Mapped[int] = mapped_column(Integer)
    output_tokens: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(16))  # playground | api


class AuditEvent(Base):
    """Append-only record of who did what. Never updated or deleted by the application."""

    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_events_org_at", "organization_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    # Null for events with no organisation yet (a failed sign-in for an unknown login).
    organization_id: Mapped[str | None] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    actor_id: Mapped[str | None] = mapped_column(String(32), nullable=True)  # kept even if the user is removed
    actor: Mapped[str] = mapped_column(String(254))  # login at the time, so the record reads on its own
    action: Mapped[str] = mapped_column(String(48))  # e.g. vm.create, user.reset_password, auth.login_failed
    target: Mapped[str] = mapped_column(String(200), default="")
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    ip: Mapped[str] = mapped_column(String(64), default="")


class AccessRequest(Base):
    """A tenant asking for a service that is not self-service yet."""

    __tablename__ = "access_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    requester: Mapped[str] = mapped_column(String(254))
    service: Mapped[str] = mapped_column(String(64))
    message: Mapped[str] = mapped_column(String(2000), default="")
    status: Mapped[str] = mapped_column(String(16), default="open")  # open | handled
    created_at: Mapped[float] = mapped_column(Float, default=now)
    handled_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class Notification(Base):
    """Something a user should know about, shown under the bell in the console."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_created", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[float] = mapped_column(Float, default=now)
    level: Mapped[str] = mapped_column(String(16), default="info")  # info | success | warning | error
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(1000), default="")
    link: Mapped[str] = mapped_column(String(200), default="")  # a console path, e.g. /vms/<id>
    read_at: Mapped[float | None] = mapped_column(Float, nullable=True)
