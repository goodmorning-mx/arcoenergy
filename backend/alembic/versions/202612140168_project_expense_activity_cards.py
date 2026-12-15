"""Register project expense activity card requirements and solution.

Revision ID: 202612140168
Revises: 202612020167
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612140168"
down_revision = "202612020167"
branch_labels = None
depends_on = None

STORY = {
    "story_id": "US-70",
    "iteration": "CRM · Actividad de gastos por proyecto",
    "stakeholder": "Stakeholder Arco Energy · autor por confirmar",
    "requested_by": "Usuario Arco Energy · autor por confirmar",
    "source_literal": "ok entonces empeiza por modificar la tabla quita todos los Labels solamente quiero que dejes el label gastos operativos, a la tabla hazla mas rich con bolds semibolds que se vea tipo agentical UI, creo que los campos actualmente estan bien. pero tambien quita el buscador y los filtros ahorita decidimos como van a ser pero comienza por quita todo eso. ademas como actividad vas a poner tarjetas de gastos por proyecto, con tarjetas, que muestran en grande el nombre del proyecto y cuantos gastos lleva acumulados y cuantos hoy cuantos esta semana cuantos este mes y en total osea los 4 acumulaciones y cuando le damos click a esa tarjeta se abre un modal con todos los gastos de ese proyecto. tomalo como /goal se termina hasta que ya este integrado en dev",
    "normalized_story": "Como administrador o contador, quiero consultar los gastos en una tabla legible y revisar tarjetas de actividad por proyecto con importes y cantidades de hoy, esta semana, este mes y el acumulado, para entender los costos del proyecto y abrir su historial completo.",
    "acceptance_criteria": [
        "La pantalla deja como único encabezado de módulo ‘Gastos operativos’ y elimina etiquetas auxiliares, buscador y filtros.",
        "La tabla conserva sus campos actuales y mejora jerarquía tipográfica, pesos semibold/bold y espaciado sin desbordarse de su contenedor.",
        "Se presentan tarjetas para proyectos con gastos; cada tarjeta destaca el nombre del proyecto y muestra monto y número de gastos de hoy, semana, mes y acumulado.",
        "Al abrir una tarjeta se presenta en un modal amplio el historial completo de gastos de ese proyecto con los campos de la tabla.",
        "Los periodos se calculan desde la fecha local de negocio; correcciones contables se incluyen con signo en los montos y se distinguen del conteo de gastos.",
        "El registro de gastos, permisos, correcciones, comprobantes y vínculos contables existentes se conservan.",
    ],
    "solution": "Se quitó el encabezado auxiliar, la búsqueda y los filtros; se conservaron las columnas y acciones de la tabla con mayor jerarquía tipográfica. Se agregaron tarjetas por proyecto con importe y conteo diario, semanal, mensual y acumulado, y un modal de detalle que muestra el historial completo. Los datos se calculan desde gastos existentes y mantienen el signo de reversas contables.",
}


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_history_cards") or not inspector.has_table("ae_history_card_reviews"):
        return
    cards = sa.Table("ae_history_cards", sa.MetaData(), autoload_with=bind)
    reviews = sa.Table("ae_history_card_reviews", sa.MetaData(), autoload_with=bind)
    now = datetime.now(timezone.utc)
    existing = bind.execute(
        sa.select(cards).where(cards.c.story_id == STORY["story_id"])
        .order_by(cards.c.version.desc()).limit(1)
    ).mappings().first()
    if existing:
        card_id, version = existing["id"], existing["version"]
    else:
        card_id, version = str(uuid4()), 1
        bind.execute(cards.insert().values(
            id=card_id, version=version, source_type="conversation", source_language="es",
            source_artifact={"type": "conversation", "captured_as": "literal", "reference": "Conversación Arco Energy · Módulo de gastos · 14/12/2026"},
            source_attribution=STORY["stakeholder"], source_confidence="direct_quote", source_links=[],
            unresolved_questions=[], linked_cards=[], recorded_by="Codex · implementación", created_at=now,
            source_reference="Conversación Arco Energy · Módulo de gastos · 14/12/2026",
            acceptance_criteria=STORY["acceptance_criteria"], **{key: value for key, value in STORY.items() if key not in {"acceptance_criteria", "solution"}},
        ))
    reviewed = bind.execute(
        sa.select(reviews.c.id).where(reviews.c.story_id == STORY["story_id"], reviews.c.story_version == version).limit(1)
    ).first()
    if reviewed:
        return
    review_version = (bind.execute(
        sa.select(sa.func.max(reviews.c.review_version)).where(reviews.c.story_id == STORY["story_id"])
    ).scalar_one_or_none() or 0) + 1
    bind.execute(reviews.insert().values(
        id=str(uuid4()), story_id=STORY["story_id"], history_card_id=card_id,
        story_version=version, review_version=review_version,
        checklist=[{"criterion": criterion, "checked": False} for criterion in STORY["acceptance_criteria"]],
        observations="Pendiente de validación funcional con Josué y Mario.", finished=False,
        solution_proposed=STORY["solution"], reviewed_by="Codex · implementación", created_at=now,
    ))


def downgrade():
    # Story-card history is append-only and remains available after code rollback.
    pass
