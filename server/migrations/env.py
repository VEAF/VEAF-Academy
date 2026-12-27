from alembic import context

from accounts.db import Base, engine

with engine().connect() as connection:
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        # SQLite cannot change a column: Alembic copies the table instead.
        render_as_batch=True,
        # `make_engine` opens real transactions: a migration that fails leaves nothing behind.
        transactional_ddl=True,
    )
    with context.begin_transaction():
        context.run_migrations()
