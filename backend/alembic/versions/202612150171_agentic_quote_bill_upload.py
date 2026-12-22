"""Record the agentic electricity-bill quote flow.

Revision ID: 202612150171
Revises: 202612150170
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612150171"
down_revision = "202612150170"
branch_labels = None
depends_on = None

STORY_ID = "US-71"
SOURCE_LITERAL = "en el modulo de cotizaciones agrega un menu donde vamos a cotizar agenticamente un drag and drop donde se arrastra el recibo de luz, y a la derecha te genera la propuesta tipo agentical"
NORMALIZED_STORY = "Como vendedor, quiero cargar o arrastrar el recibo de luz desde Cotizaciones y ver a la derecha una propuesta solar clara, para orientar al cliente con una recomendación de sistema y opciones de inversión."
ACCEPTANCE_CRITERIA = [
    "Cotizaciones ofrece una opción separada para el flujo agéntico.",
    "El área de carga acepta recibos PDF mediante selector o arrastrar y soltar.",
    "La propuesta aparece a la derecha en escritorio y se reordena en móvil.",
    "La propuesta usa paquetes y promociones habilitados del catálogo.",
    "Se puede continuar al cotizador existente con el tamaño recomendado.",
    "Los valores demostrativos y la falta de interpretación real del recibo se identifican claramente.",
]
SOLUTION = "Se agregó una vista agéntica con menú de modos, carga PDF por selección o arrastre, panel de propuesta, tamaños y precios tomados del catálogo habilitado y continuación al formulario existente. La lectura automática del PDF queda pendiente de integrar el backend de IA."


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
    version = (latest["version"] + 1) if latest else 1
    card_id = str(uuid4())
    now = datetime.now(timezone.utc)
    reference = "Conversación Arco Energy · cotizador agéntico con recibo de luz · 15/12/2026"
    bind.execute(cards.insert().values(
        id=card_id,
        story_id=STORY_ID,
        version=version,
        iteration="CRM · cotización desde recibo de luz",
        stakeholder="Stakeholder Arco Energy · autor por confirmar",
        requested_by="Usuario Arco Energy · autor por confirmar",
        source_literal=SOURCE_LITERAL,
        source_type="conversation",
        source_reference=reference,
        source_artifact={"type": "conversation", "captured_as": "literal", "reference": reference},
        source_language="es",
        source_attribution="Usuario Arco Energy · autor por confirmar",
        source_confidence="direct_quote",
        source_links=[],
        normalized_story=NORMALIZED_STORY,
        acceptance_criteria=ACCEPTANCE_CRITERIA,
        unresolved_questions=["Qué campos del recibo se extraerán y con qué servicio de OCR/agente."],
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
        observations="Vista frontend local implementada; falta conectar la extracción y generación real del agente.",
        finished=False,
        solution_proposed=SOLUTION,
        reviewed_by="Codex · implementación local",
        created_at=now,
    ))


def downgrade():
    # Story-card versions are append-only and remain available after rollback.
    pass
