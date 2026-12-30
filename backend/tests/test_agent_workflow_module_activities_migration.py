import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect

from app.models import AgentWorkflowModuleActivity, Base


def test_migration_accepts_table_created_by_initial_metadata_migration() -> None:
    root = Path(__file__).resolve().parents[1]
    migration_path = (
        root
        / "alembic"
        / "versions"
        / "202612300173_agent_workflow_module_activities.py"
    )
    spec = importlib.util.spec_from_file_location(migration_path.stem, migration_path)
    assert spec and spec.loader
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    table_name = AgentWorkflowModuleActivity.__tablename__
    index_name = "ix_ae_agent_workflow_module_activities_org_module"

    with engine.begin() as connection:
        # The initial domain revision uses Base.metadata.create_all(), which
        # already creates this new model table on a fresh database.
        connection.exec_driver_sql(f"DROP INDEX {index_name}")
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()

        inspector = inspect(connection)
        assert inspector.has_table(table_name)
        assert index_name in {index["name"] for index in inspector.get_indexes(table_name)}

