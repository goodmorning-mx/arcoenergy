"""Store reusable GM Agent activity definitions per organization and module.

Revision ID: 202612300173
Revises: 202612150172
"""

from alembic import op
import sqlalchemy as sa


revision = "202612300173"
down_revision = "202612150172"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ae_agent_workflow_module_activities",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=80), nullable=False),
        sa.Column("module_id", sa.String(length=40), nullable=False),
        sa.Column("activity_id", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.String(length=180), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "organization_id",
            "module_id",
            "activity_id",
            name="uq_ae_agent_workflow_module_activity",
        ),
    )
    op.create_index(
        "ix_ae_agent_workflow_module_activities_org_module",
        "ae_agent_workflow_module_activities",
        ["organization_id", "module_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_ae_agent_workflow_module_activities_org_module",
        table_name="ae_agent_workflow_module_activities",
    )
    op.drop_table("ae_agent_workflow_module_activities")
