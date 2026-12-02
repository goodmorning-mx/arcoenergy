"""Create an editable commercial promotion catalog from the November 2026 PDF.

Revision ID: 202612020167
Revises: 202611280166
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202612020167"
down_revision = "202611280166"
branch_labels = None
depends_on = None

PROMOTIONS = [
    (4, 600, "38500.00", "3012.00"),
    (6, 900, "54500.00", "4518.00"),
    (8, 1200, "65500.00", "6024.00"),
    (10, 1500, "81500.00", "7530.00"),
    (12, 1800, "95500.00", "9036.00"),
    (14, 2100, "110500.00", "10542.00"),
    (15, 2240, "119500.00", "11244.80"),
    (16, 2400, "127500.00", "12048.00"),
    (18, 2700, "139500.00", "13554.00"),
    (20, 3000, "149500.00", "15060.00"),
]

STORY = {
    "story_id": "US-69",
    "iteration": "CRM · Catálogo editable de promociones para cotizaciones",
    "stakeholder": "Stakeholder Arco Energy · autor por confirmar",
    "requested_by": "Usuario Arco Energy · autor por confirmar",
    "source_literal": "okay mira ahorita lo que necesitamos es la tabla, que pueda hacerse como catalogo en el CRM y que quede como tabla, y que pueda modificarse.",
    "normalized_story": "Como administrador y equipo comercial, quiero consultar y modificar desde el CRM las filas de la tabla de precios y promociones que usa el equipo para preparar cotizaciones.",
    "acceptance_criteria": [
        "El catálogo comercial presenta las diez configuraciones del documento en una tabla adaptable.",
        "La tabla muestra paneles, generación estimada, precio de lista, enganche, plazo, pagos calculados, ahorro bimestral, inversión y precio de contado.",
        "Un usuario con permiso de administración puede editar una fila y agregar otra configuración de 4 a 20 paneles.",
        "Los importes derivados se recalculan desde los valores editables y los precios se almacenan como datos, no como texto de interfaz.",
        "Las notas conservan el periodo de origen, el descuento de contado, las restricciones y el aviso de variación de precio.",
    ],
    "solution": "Se creó una tabla comercial persistente con las diez filas del PDF, edición por fila, alta de cantidades faltantes, cálculos de enganche/cuotas/descuento y notas del documento; la configuración técnica de marca, potencia e inversores continúa separada porque no aparece en esta tabla.",
}


def _record_history_card(bind):
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_history_cards") or not inspector.has_table("ae_history_card_reviews"):
        return
    cards = sa.Table("ae_history_cards", sa.MetaData(), autoload_with=bind)
    reviews = sa.Table("ae_history_card_reviews", sa.MetaData(), autoload_with=bind)
    now = datetime.now(timezone.utc)
    existing = bind.execute(sa.select(cards).where(cards.c.story_id == STORY["story_id"]).order_by(cards.c.version.desc()).limit(1)).mappings().first()
    if existing:
        card_id, version = existing["id"], existing["version"]
    else:
        card_id, version = str(uuid4()), 1
        bind.execute(cards.insert().values(
            id=card_id, version=version, source_type="conversation", source_language="es",
            source_artifact={"type": "conversation", "captured_as": "literal", "reference": "Conversación Arco Energy · Catálogo de promociones · 02/12/2026"},
            source_attribution=STORY["stakeholder"], source_confidence="direct_quote", source_links=[],
            unresolved_questions=[], linked_cards=[], recorded_by="Codex · implementación", created_at=now,
            source_reference="Conversación Arco Energy · Catálogo de promociones · 02/12/2026",
            acceptance_criteria=STORY["acceptance_criteria"], **{key: value for key, value in STORY.items() if key not in {"acceptance_criteria", "solution"}},
        ))
    reviewed = bind.execute(sa.select(reviews.c.id).where(reviews.c.story_id == STORY["story_id"], reviews.c.story_version == version).limit(1)).first()
    if reviewed:
        return
    review_version = (bind.execute(sa.select(sa.func.max(reviews.c.review_version)).where(reviews.c.story_id == STORY["story_id"])).scalar_one_or_none() or 0) + 1
    bind.execute(reviews.insert().values(
        id=str(uuid4()), story_id=STORY["story_id"], history_card_id=card_id, story_version=version,
        review_version=review_version,
        checklist=[{"criterion": criterion, "checked": False} for criterion in STORY["acceptance_criteria"]],
        observations="Pendiente de validación por los stakeholders de cotizaciones y precios.", finished=False,
        solution_proposed=STORY["solution"], reviewed_by="Codex · implementación", created_at=now,
    ))


def upgrade():
    bind = op.get_bind()
    if not sa.inspect(bind).has_table("ae_quote_price_catalog"):
        op.create_table(
            "ae_quote_price_catalog",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("panel_count", sa.Integer(), nullable=False, unique=True),
            sa.Column("period_label", sa.String(length=80), nullable=False, server_default="Noviembre 2026"),
            sa.Column("generation_estimate_bimonthly", sa.Numeric(12, 2), nullable=False),
            sa.Column("list_price_mxn", sa.Numeric(12, 2), nullable=False),
            sa.Column("down_payment_percent", sa.Numeric(5, 2), nullable=False, server_default="50"),
            sa.Column("term_months", sa.Integer(), nullable=False, server_default="6"),
            sa.Column("bimonthly_savings_estimate", sa.Numeric(12, 2), nullable=False),
            sa.Column("cash_discount_percent", sa.Numeric(5, 2), nullable=False, server_default="5"),
            sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("updated_by", sa.String(length=180), nullable=False, server_default=""),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )

    table = sa.Table("ae_quote_price_catalog", sa.MetaData(), autoload_with=bind)
    now = datetime.now(timezone.utc)
    for panel_count, generation, list_price, savings in PROMOTIONS:
        if bind.execute(sa.select(table.c.id).where(table.c.panel_count == panel_count).limit(1)).first():
            continue
        bind.execute(table.insert().values(
            id=str(uuid4()), panel_count=panel_count, period_label="Noviembre 2026",
            generation_estimate_bimonthly=generation, list_price_mxn=list_price,
            down_payment_percent="50", term_months=6,
            bimonthly_savings_estimate=savings, cash_discount_percent="5",
            enabled=True, updated_by="Importación desde tabla proporcionada por Arco Energy", updated_at=now,
        ))
    _record_history_card(bind)


def downgrade():
    # Keep the user-provided price table and discovery history recoverable on rollback.
    pass
