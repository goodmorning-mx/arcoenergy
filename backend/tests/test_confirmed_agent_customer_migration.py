import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import Column, DateTime, MetaData, String, Table, Text, create_engine, inspect


def test_confirmed_customer_migration_adds_unique_intent_audit_to_existing_activities() -> None:
    root = Path(__file__).resolve().parents[1]
    migration_path = root / "alembic/versions/202612300174_confirmed_agent_customer_creation.py"
    spec = importlib.util.spec_from_file_location(migration_path.stem, migration_path)
    assert spec and spec.loader
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    metadata = MetaData()
    Table(
        "ae_activities", metadata,
        Column("id", String(36), primary_key=True),
        Column("customer_id", String(36), nullable=False),
        Column("kind", String(60), nullable=False),
        Column("note", Text, nullable=False),
        Column("created_by", String(180), nullable=False),
        Column("created_at", DateTime(timezone=True), nullable=False),
    )
    engine = create_engine("sqlite://")
    metadata.create_all(engine)

    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()
        inspector = inspect(connection)
        assert "agent_intent_id" in {column["name"] for column in inspector.get_columns("ae_activities")}
        assert any(
            index.get("column_names") == ["agent_intent_id"] and index.get("unique")
            for index in inspector.get_indexes("ae_activities")
        ) or any(
            constraint.get("column_names") == ["agent_intent_id"]
            for constraint in inspector.get_unique_constraints("ae_activities")
        )
