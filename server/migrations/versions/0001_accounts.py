"""The first tables."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(32), nullable=False),
        sa.Column("name_key", sa.String(64), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(200)),
        sa.Column("discord_id", sa.String(32), unique=True),
        sa.Column("origin", sa.String(8), nullable=False),
        sa.Column("admin", sa.Boolean, nullable=False),
        sa.Column("settings", sa.String),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("last_login_at", sa.DateTime, nullable=False),
        sa.CheckConstraint("origin IN ('public', 'veaf', 'link', 'admin')", name="known_origin"),
        sa.CheckConstraint("password_hash IS NOT NULL OR discord_id IS NOT NULL", name="way_in"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "logins",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expires_at", sa.DateTime, nullable=False),
    )
    op.create_index("ix_logins_user_id", "logins", ["user_id"])
    op.create_table(
        "invites",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("label", sa.String(80), nullable=False),
        sa.Column("max_uses", sa.Integer, nullable=False),
        sa.Column("uses", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("expires_at", sa.DateTime, nullable=False),
        sa.CheckConstraint("uses <= max_uses", name="uses_left"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "password_links",
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime, nullable=False),
    )
    quota = op.create_table(
        "quota",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("places", sa.Integer, nullable=False),
        sa.CheckConstraint("id = 1", name="one_row"),
        sa.CheckConstraint("places >= 0", name="positive"),
    )
    # The public sign-up is closed until the administrator opens it.
    op.bulk_insert(quota, [{"id": 1, "places": 0}])


def downgrade() -> None:
    for table in ("quota", "password_links", "invites", "logins", "users"):
        op.drop_table(table)
