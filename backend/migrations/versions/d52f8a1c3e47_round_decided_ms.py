"""round.decided_ms

The moment one team has won the round, about 7 seconds before GRID's round end. Plants, casts
and clutch situations after it are not counted. Filled by `python -m pipeline ingest`.

Revision ID: d52f8a1c3e47
Revises: c41d7e9a2b10
Create Date: 2026-12-25 02:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d52f8a1c3e47"
down_revision: str | None = "c41d7e9a2b10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("round", sa.Column("decided_ms", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("round", "decided_ms")
