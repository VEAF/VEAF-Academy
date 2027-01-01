"""The exercises of the instructors."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added as it is, without copying the table: see 0002.
    op.add_column("users", sa.Column("instructor", sa.Boolean, nullable=False, server_default="0"))
    op.create_table(
        "exercises",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("author_id", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("scenario", sa.String, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
        # A number is never given twice: the link of a withdrawn exercise must not open another one.
        sqlite_autoincrement=True,
    )
    op.create_index("ix_exercises_author_id", "exercises", ["author_id"])


def downgrade() -> None:
    op.drop_table("exercises")
    op.drop_column("users", "instructor")
