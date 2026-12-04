"""low-balance alert threshold

Revision ID: b1c2d3e4f5a6
Revises: a8407dbe4a7a
Create Date: 2026-12-04 00:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = 'b1c2d3e4f5a6'
down_revision: Union[str, Sequence[str], None] = 'a8407dbe4a7a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('organizations',
                  sa.Column('low_balance_threshold_paisa', sa.BigInteger(), server_default='0', nullable=False))
    op.add_column('organizations',
                  sa.Column('balance_alert_level', sa.String(length=16), server_default='', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('organizations', 'balance_alert_level')
    op.drop_column('organizations', 'low_balance_threshold_paisa')
