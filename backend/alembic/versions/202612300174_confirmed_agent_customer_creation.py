"""Persist the CRM agent intent on customer creation activities.

Revision ID: 202612300174
Revises: 202612300173
"""

from alembic import op
import sqlalchemy as sa


revision = "202612300174"
down_revision = "202612300173"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_activities"):
        return

    columns = {column["name"] for column in inspector.get_columns("ae_activities")}
    if "agent_intent_id" not in columns:
        op.add_column("ae_activities", sa.Column("agent_intent_id", sa.String(36), nullable=True))

    inspector = sa.inspect(bind)
    has_unique_intent = any(
        constraint.get("column_names") == ["agent_intent_id"]
        for constraint in inspector.get_unique_constraints("ae_activities")
    ) or any(
        index.get("column_names") == ["agent_intent_id"] and index.get("unique")
        for index in inspector.get_indexes("ae_activities")
    )
    if not has_unique_intent:
        op.create_index(
            "uq_ae_activities_agent_intent_id",
            "ae_activities",
            ["agent_intent_id"],
            unique=True,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_activities"):
        return
    columns = {column["name"] for column in inspector.get_columns("ae_activities")}
    if "agent_intent_id" not in columns:
        return
    for index in inspector.get_indexes("ae_activities"):
        if index.get("column_names") == ["agent_intent_id"] and index.get("unique"):
            op.drop_index(index["name"], table_name="ae_activities")
    for constraint in inspector.get_unique_constraints("ae_activities"):
        if constraint.get("column_names") == ["agent_intent_id"] and constraint.get("name"):
            op.drop_constraint(constraint["name"], "ae_activities", type_="unique")
    op.drop_column("ae_activities", "agent_intent_id")
