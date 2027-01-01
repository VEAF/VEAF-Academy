"""The exams of the instructors, and the attempts of the pilots."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added as they are, without copying the table: see 0002.
    op.add_column("exercises", sa.Column("version", sa.Integer, nullable=False, server_default="1"))
    op.add_column("exercises", sa.Column("exam_level", sa.String(8)))
    op.add_column("exercises", sa.Column("exam_percent", sa.Integer))
    op.create_table(
        "attempts",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("exercise_id", sa.Integer, sa.ForeignKey("exercises.id", ondelete="SET NULL")),
        sa.Column("title", sa.String(80), nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("level", sa.String(8), nullable=False),
        sa.Column("percent", sa.Integer, nullable=False),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("started_at", sa.DateTime, nullable=False),
        sa.Column("finished_at", sa.DateTime),
        sa.Column("right", sa.Integer),
        sa.Column("total", sa.Integer),
        sa.Column("stopped", sa.Boolean),
        sqlite_autoincrement=True,
    )
    op.create_index("ix_attempts_user_id", "attempts", ["user_id"])
    op.create_index("ix_attempts_exercise_id", "attempts", ["exercise_id"])


def downgrade() -> None:
    op.drop_table("attempts")
    for name in ("exam_percent", "exam_level", "version"):
        op.drop_column("exercises", name)
