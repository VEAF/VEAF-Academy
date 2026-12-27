"""Where the pilot stands in the lessons."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added as they are, without copying the table: the rows of today are not touched.
    op.add_column("users", sa.Column("progress", sa.String))
    op.add_column("users", sa.Column("progress_revision", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("users") as users:
        users.drop_column("progress_revision")
        users.drop_column("progress")
