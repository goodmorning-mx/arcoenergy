"""Dashboard blocks and supplier subaccounts in the balance sheet.

Revision ID: 202611280166
Revises: 202611280165
"""
from datetime import datetime, timezone
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "202611280166"
down_revision = "202611280165"
branch_labels = None
depends_on = None

CARDS = [
    {
        "story_id": "US-65",
        "iteration": "CRM · Resumen de clientes y gastos",
        "source_literal": "en resume me gusto; ahora vamos a agregar el horizontal container de operaciones de clientes y de gastos",
        "normalized_story": "Como administrador, quiero contenedores horizontales para actividad de clientes y gastos del periodo dentro del Resumen, para seguir la operación comercial y financiera desde un solo lugar.",
        "acceptance_criteria": ["El Resumen agrega un contenedor de operaciones de clientes con indicadores de cartera y seguimientos.", "El Resumen agrega un contenedor de gastos con total mensual y desglose fijo/variable.", "Los importes provienen de los registros disponibles y los contenedores responden al ancho de pantalla."],
        "solution": "Se agregaron contenedores horizontales con métricas del periodo para cartera comercial, seguimientos y gastos fijos/variables, enlazados a sus módulos.",
    },
    {
        "story_id": "US-66",
        "iteration": "CRM · Resumen de cotizaciones y paquetes de muestra",
        "source_literal": "falta que agregues paquetes y cotizaciones porfavor.... /goal como mockup",
        "normalized_story": "Como administrador y equipo comercial, quiero visualizar paquetes solares y cotizaciones en el Resumen con datos de muestra identificables, para revisar cómo se presenta el catálogo y el pipeline comercial.",
        "acceptance_criteria": ["El Resumen muestra un contenedor de cotizaciones con estados, cantidad e importe abierto.", "El Resumen muestra paquetes activos con cantidad y potencia de paneles, inversor y precio o estado de aprobación.", "Los datos se cargan desde catálogo y cotizaciones DEMO existentes, sin crear información ficticia solo en la interfaz.", "Los contenedores tienen enlaces a Cotizaciones y Catálogo."],
        "solution": "Se añadieron resúmenes de cotizaciones y paquetes a partir de los datos del sistema; los registros DEMO conservan su folio de muestra y los paquetes usan el catálogo vigente.",
    },
    {
        "story_id": "US-67",
        "iteration": "CRM · Proveedores en tabla y subcuentas del balance",
        "source_literal": "proveedores tambien cambia su diseno debe ser una tabla, la tabla debe ser tipo material UI de google /goal ademas esos proveedores deben aparecer en balance general",
        "normalized_story": "Como contador y administrador, quiero consultar proveedores en una tabla clara y encontrar cada proveedor como subcuenta de pasivo en el balance general.",
        "acceptance_criteria": ["El directorio de proveedores se presenta en una tabla adaptable con búsqueda, contacto, condiciones, saldo y estado.", "La creación de proveedor se realiza desde un formulario claro y conserva los datos comerciales.", "Cada proveedor existente y nuevo se vincula a una subcuenta bajo Proveedores en Pasivo corriente.", "Las subcuentas permiten registrar y consultar movimientos contables por proveedor."],
        "solution": "Se rediseñó Proveedores como tabla estilo Material UI y se añadieron subcuentas contables vinculadas bajo Pasivo corriente > Proveedores.",
    },
    {
        "story_id": "US-68",
        "iteration": "CRM · Drive / Files con biblioteca privada",
        "source_literal": "vamos a cambiar drive integraciones por drive/files. y ahi vamos a agregar unos archivos; estos archivos estan en downloads/admin content; me encantaria que pudiera visualizarlos cuando le doy click",
        "normalized_story": "Como administrador, quiero una biblioteca Drive / Files privada para abrir y visualizar los archivos de administración desde el CRM.",
        "acceptance_criteria": ["La navegación administrativa muestra Drive / Files.", "Los archivos se guardan en la carpeta privada de Drive y la API solo permite acceder al equipo autorizado.", "Al seleccionar un PDF o DOCX se abre una vista previa dentro del CRM.", "El usuario puede agregar nuevos PDF y DOCX desde la biblioteca."],
        "solution": "Se agregó una biblioteca administrativa respaldada por Drive privado, con metadatos en el sistema, carga protegida y vista previa de PDF y DOCX.",
    },
]


def _record_history_cards(bind):
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_history_cards") or not inspector.has_table("ae_history_card_reviews"):
        return
    cards = sa.Table("ae_history_cards", sa.MetaData(), autoload_with=bind)
    reviews = sa.Table("ae_history_card_reviews", sa.MetaData(), autoload_with=bind)
    now = datetime.now(timezone.utc)
    for row in CARDS:
        version = (bind.execute(sa.select(sa.func.max(cards.c.version)).where(cards.c.story_id == row["story_id"])).scalar_one_or_none() or 0) + 1
        card_id = str(uuid4())
        bind.execute(cards.insert().values(
            id=card_id, story_id=row["story_id"], version=version, source_type="conversation", source_language="es",
            source_artifact={"type": "conversation", "captured_as": "literal", "reference": "Conversación Arco Energy · Iteración CRM · 28/11/2026"},
            source_attribution="Usuario Arco Energy · autor por confirmar", source_confidence="direct_quote", source_links=[],
            unresolved_questions=[], linked_cards=[], recorded_by="Codex · implementación", created_at=now,
            source_reference="Conversación Arco Energy · Iteración CRM · 28/11/2026",
            acceptance_criteria=row["acceptance_criteria"], source_literal=row["source_literal"],
            normalized_story=row["normalized_story"], stakeholder="Stakeholder Arco Energy · autor por confirmar",
            requested_by="Usuario Arco Energy · autor por confirmar", iteration=row["iteration"],
        ))
        review_version = (bind.execute(sa.select(sa.func.max(reviews.c.review_version)).where(reviews.c.story_id == row["story_id"])).scalar_one_or_none() or 0) + 1
        bind.execute(reviews.insert().values(
            id=str(uuid4()), story_id=row["story_id"], history_card_id=card_id, story_version=version,
            review_version=review_version, checklist=[{"criterion": item, "checked": False} for item in row["acceptance_criteria"]],
            observations="Pendiente de validación con usuarios de Arco Energy.", finished=False,
            solution_proposed=row["solution"], reviewed_by="Codex · implementación", created_at=now,
        ))


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("ae_accounting_accounts") and "linked_supplier_id" not in {column["name"] for column in inspector.get_columns("ae_accounting_accounts")}:
        with op.batch_alter_table("ae_accounting_accounts") as batch_op:
            batch_op.add_column(sa.Column("linked_supplier_id", sa.String(length=36), nullable=True))
            batch_op.create_index("ix_ae_accounting_accounts_linked_supplier_id", ["linked_supplier_id"], unique=True)
    inspector = sa.inspect(bind)
    if not inspector.has_table("ae_admin_files"):
        op.create_table(
            "ae_admin_files",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("filename", sa.String(length=240), nullable=False),
            sa.Column("content_type", sa.String(length=120), nullable=False),
            sa.Column("drive_file_id", sa.String(length=240), nullable=False, unique=True),
            sa.Column("byte_size", sa.Integer(), nullable=False),
            sa.Column("created_by", sa.String(length=180), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
    if inspector.has_table("ae_accounting_accounts") and inspector.has_table("ae_suppliers"):
        accounts = sa.Table("ae_accounting_accounts", sa.MetaData(), autoload_with=bind)
        suppliers = sa.Table("ae_suppliers", sa.MetaData(), autoload_with=bind)
        parent = bind.execute(sa.select(accounts.c.id).where(accounts.c.code == "2110")).scalar_one_or_none()
        if parent is None:
            current = bind.execute(sa.select(accounts.c.id).where(accounts.c.code == "2100")).scalar_one_or_none()
            if current is not None:
                parent = str(uuid4())
                bind.execute(accounts.insert().values(id=parent, code="2110", name="Proveedores", account_type="liability", parent_id=current, cash_flow_activity="operating", is_group=True, active=True, created_by="system", created_at=datetime.now(timezone.utc)))
        if parent:
            for supplier in bind.execute(sa.select(suppliers).order_by(suppliers.c.name)).mappings():
                exists = bind.execute(sa.select(accounts.c.id).where(accounts.c.linked_supplier_id == supplier["id"])).scalar_one_or_none()
                if exists:
                    continue
                account_id = bind.execute(sa.select(accounts.c.id).where(accounts.c.parent_id == parent, accounts.c.name == supplier["name"], accounts.c.account_type == "liability")).scalar_one_or_none()
                if account_id:
                    bind.execute(accounts.update().where(accounts.c.id == account_id).values(linked_supplier_id=supplier["id"]))
                else:
                    bind.execute(accounts.insert().values(
                        id=str(uuid4()), code=f"2110-{supplier['id'][:12]}", name=supplier["name"], account_type="liability",
                        parent_id=parent, linked_supplier_id=supplier["id"], cash_flow_activity="operating", is_group=False,
                        active=True, created_by="system", created_at=datetime.now(timezone.utc),
                    ))
    _record_history_cards(bind)


def downgrade():
    # Story cards and linked vendor account history are preserved on rollback.
    pass
