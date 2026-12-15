"""Record the compact always-visible agentic quote layout.

Revision ID: 202612150172
Revises: 202612150171
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612150172"
down_revision = "202612150171"
branch_labels = None
depends_on = None

STORY_ID = "US-71"
SOURCE_LITERAL = "si me gusto pero debe ir encima de la tabla no debe ir en otra pestana ademas quita todos los labels denuevo y explicaciones dejalo lo mas minimal posible"
NORMALIZED_STORY = "Como vendedor, quiero ver el cotizador agéntico encima de la tabla de cotizaciones, sin tener que cambiar de pestaña y con una interfaz mínima, para cargar el recibo y revisar la propuesta junto a mis cotizaciones."
ACCEPTANCE_CRITERIA = [
    "El cotizador aparece siempre encima de la tabla de cotizaciones.",
    "No hay pestaña o selector para mostrar el cotizador.",
    "Se conserva la carga PDF por selector y arrastrar/soltar, el panel derecho y el uso de promociones del catálogo.",
    "Se quitan explicaciones y etiquetas auxiliares; se conserva el texto necesario para usar los controles.",
]
SOLUTION = "Se quitó el selector por pestañas, se dejó el cotizador visible encima de la tabla y se compactaron la carga, la propuesta y los textos auxiliares."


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
    reference = "Conversación Arco Energy · cotizador sobre tabla · UI mínima · 15/12/2026"
    bind.execute(cards.insert().values(
        id=card_id,
        story_id=STORY_ID,
        version=version,
        iteration="CRM · cotizador visible y compacto encima de la tabla",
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
        observations="Pendiente de revisión funcional con los stakeholders de cotizaciones.",
        finished=False,
        solution_proposed=SOLUTION,
        reviewed_by="Codex · implementación local",
        created_at=now,
    ))


def downgrade():
    # Story-card versions are append-only and remain available after rollback.
    pass
