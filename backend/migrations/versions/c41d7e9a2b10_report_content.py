"""report content

Structured scouting report (sections, findings, evidence), its grounding check and the
model that wrote it, alongside the Markdown export.

Revision ID: c41d7e9a2b10
Revises: ae0856927fa6
Create Date: 2026-12-13 12:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c41d7e9a2b10"
down_revision: str | None = "ae0856927fa6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("report", sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column("report", sa.Column("grounding", postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column("report", sa.Column("model", sa.String(length=64), nullable=True))
    op.create_index("ix_report_created_at", "report", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_report_created_at", table_name="report")
    op.drop_column("report", "model")
    op.drop_column("report", "grounding")
    op.drop_column("report", "content")
