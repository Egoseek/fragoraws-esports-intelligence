"""demo_run

The AI reports that visitors of the public demo have started: the table counts them, and it carries a pause, a stop and
the signs that the page is still open to the function that works on the report. Everywhere else it stays empty.

Revision ID: e63b0d4f7a15
Revises: d52f8a1c3e47
Create Date: 2026-12-28 03:30:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e63b0d4f7a15"
down_revision: str | None = "d52f8a1c3e47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "demo_run",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("paused", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("stopped", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True)),
    )


def downgrade() -> None:
    op.drop_table("demo_run")
