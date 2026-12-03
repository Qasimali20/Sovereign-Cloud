"""Create a tenant: an organisation, its first admin and a project.

    uv run python -m app.seed --org "TMC" --slug tmc --email you@example.com --name "Your Name" --project tmc-prod

The password is read from TAP_SEED_PASSWORD, or generated and printed once.
"""

import argparse
import os
import re
import secrets
import sys

from sqlalchemy import select

from app.api.accounts import namespace_for
from app.config import get_settings
from app.db import make_engine, make_sessionmaker
from app.models import Organization, Project, User
from app.security import hash_password

SLUG = re.compile(r"^[a-z0-9]([-a-z0-9]{0,30}[a-z0-9])?$")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--org", required=True, help="organisation display name")
    parser.add_argument("--slug", required=True, help="short id, lowercase letters, numbers and dashes")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True, help="the admin's display name")
    parser.add_argument("--project", required=True, help="first project name")
    parser.add_argument("--platform-admin", action="store_true",
                        help="make this user a TMC platform operator (can create customer organisations)")
    args = parser.parse_args()
    if not SLUG.match(args.slug) or not SLUG.match(args.project):
        parser.error("--slug and --project: lowercase letters, numbers and dashes")

    settings = get_settings()
    password = os.environ.get("TAP_SEED_PASSWORD") or secrets.token_urlsafe(12)
    sessions = make_sessionmaker(make_engine(settings.database_url))
    with sessions() as db:
        if db.scalar(select(User).where(User.email == args.email.lower())):
            print(f"{args.email} already exists", file=sys.stderr)
            return 1
        org = db.scalar(select(Organization).where(Organization.slug == args.slug))
        if org is None:
            org = Organization(name=args.org, slug=args.slug)
            db.add(org)
            db.flush()
        db.add(User(organization_id=org.id, email=args.email.lower(), name=args.name,
                    password_hash=hash_password(password), role="admin",
                    is_platform_admin=args.platform_admin))
        if not db.scalar(select(Project).where(Project.organization_id == org.id, Project.name == args.project)):
            db.add(Project(organization_id=org.id, name=args.project,
                           namespace=namespace_for(settings.namespace_prefix, args.slug, args.project)))
        db.commit()
    print(f"Created {args.email} in {args.org} with project {args.project}.")
    if "TAP_SEED_PASSWORD" not in os.environ:
        print(f"Password (shown once): {password}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
