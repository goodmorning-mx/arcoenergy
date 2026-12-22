"""Record the expense action in the module heading.

Revision ID: 202612150170
Revises: 202612150169
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612150170"
down_revision = "202612150169"
branch_labels = None
depends_on = None

STORY_ID = "US-70"
SOURCE_LITERAL = "a ver en gastos quita todo ese espacio que ocupa el boton de registrar gasto, el boton de registrar gasto debe ir en row con el label gastos operativos"
NORMALIZED_STORY = "Como usuario con permiso para registrar gastos, quiero tener la acción Registrar gasto en la misma fila que el título Gastos operativos, para aprovechar mejor el espacio y entrar al formulario desde el encabezado."
ACCEPTANCE_CRITERIA = [
    "El botón Registrar gasto aparece en la fila del título Gastos operativos.",
    "Se elimina el espacio vacío que ocupaba el botón encima de la tabla.",
    "El botón sigue abriendo el formulario actual de registro de gastos.",
    "En pantallas estrechas el encabezado y la acción se acomodan sin desbordar.",
]
SOLUTION = "Se movió el botón al encabezado junto al título, se retiró la barra vacía de la tabla y se conservó el mismo modal de registro."


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_history_cards") or not inspector.has_table("ae_history_card_reviews"):
        return
    cards = sa.Table("ae_history_cards", sa.MetaData(), autoload_with=bind)
    reviews = sa.Table("ae_history_card_reviews", sa.MetaData(), autoload_with=bind)
    latest = bind.execute(
        sa.select(cards).where(cards.c.story_id == STORY_ID).order_by(cards.c.version.desc()).limit(1)
    ).mappings().first()
    if not latest:
        return
    version = latest["version"] + 1
    card_id = str(uuid4())
    now = datetime.now(timezone.utc)
    reference = "Conversación Arco Energy · encabezado de gastos · 15/12/2026"
    bind.execute(cards.insert().values(
        id=card_id,
        story_id=STORY_ID,
        version=version,
        iteration="CRM · acción de gastos junto al título del módulo",
        stakeholder="Stakeholder Arco Energy · autor por confirmar",
        requested_by="Usuario Arco Energy · autor por confirmar",
        source_literal=SOURCE_LITERAL,
        source_type="conversation",
        source_reference=reference,
        source_artifact={"type": "conversation", "captured_as": "literal", "reference": reference},
        source_language="es",
        source_attribution="Usuario Arco Energy · autor por confirmar",
        source_confidence="direct_quote",
        source_links=[{"story_id": STORY_ID, "version": latest["version"], "relationship": "iteration"}],
        normalized_story=NORMALIZED_STORY,
        acceptance_criteria=ACCEPTANCE_CRITERIA,
        unresolved_questions=[],
        linked_cards=[],
        recorded_by="Codex · implementación local",
        created_at=now,
    ))
    review_version = (bind.execute(
        sa.select(sa.func.max(reviews.c.review_version)).where(reviews.c.story_id == STORY_ID)
    ).scalar_one_or_none() or 0) + 1
    bind.execute(reviews.insert().values(
        id=str(uuid4()),
        story_id=STORY_ID,
        history_card_id=card_id,
        story_version=version,
        review_version=review_version,
        checklist=[{"criterion": criterion, "checked": False} for criterion in ACCEPTANCE_CRITERIA],
        observations="Pendiente de revisión funcional con los stakeholders de gastos.",
        finished=False,
        solution_proposed=SOLUTION,
        reviewed_by="Codex · implementación local",
        created_at=now,
    ))


def downgrade():
    # Story-card versions are append-only and remain available after rollback.
    pass
