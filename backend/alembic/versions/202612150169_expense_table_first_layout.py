"""Append the expense table order and Material-style presentation request.

Revision ID: 202612150169
Revises: 202612140168
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612150169"
down_revision = "202612140168"
branch_labels = None
depends_on = None

STORY_ID = "US-70"
SOURCE_LITERAL = "si me gusto el de gastos pero cambia el orden la tabla debe ir primero y despues los proyectos, ademas haz su tarjeta mas angosta que quepan unas 3 en la row, ademas a la tabla agrega como que bolds a los titulos, hazla tipo material UI"
NORMALIZED_STORY = "Como administrador o contador, quiero consultar primero una tabla de gastos con encabezados destacados y después tarjetas de actividad compactas, para revisar movimientos y comparar costos de proyectos con rapidez."
ACCEPTANCE_CRITERIA = [
    "La tabla de gastos aparece antes de las tarjetas de proyectos y conserva sus columnas, acciones y permisos actuales.",
    "Los encabezados de columna tienen mayor peso tipográfico, contraste y separación con estilo Material UI.",
    "Las tarjetas de proyectos son compactas y muestran tres por fila en escritorio, dos en tablet y una en móvil.",
    "Cada tarjeta conserva los importes y conteos de gastos de hoy, semana, mes y total; al abrirla muestra el detalle completo en modal.",
    "El formulario de alta, las correcciones contables y el historial de US-70 continúan disponibles.",
]
SOLUTION = "La tabla y su acción Registrar gasto se movieron antes de la actividad por proyecto. Los encabezados ahora usan mayor peso, contraste y fondo sutil Material UI. La cuadrícula tiene tres columnas en escritorio, dos en tablet y una en móvil; los indicadores de periodo se ordenan en una cuadrícula compacta de dos por dos."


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
    bind.execute(cards.insert().values(
        id=card_id,
        story_id=STORY_ID,
        version=version,
        iteration="CRM · tabla de gastos primero y tarjetas compactas por proyecto",
        stakeholder="Stakeholder Arco Energy · autor por confirmar",
        requested_by="Usuario Arco Energy · autor por confirmar",
        source_literal=SOURCE_LITERAL,
        source_type="conversation",
        source_reference="Conversación Arco Energy · ajustes locales del módulo de gastos · 15/12/2026",
        source_artifact={"type": "conversation", "captured_as": "literal", "reference": "Conversación Arco Energy · ajustes locales del módulo de gastos · 15/12/2026"},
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
