from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_DOWN, ROUND_HALF_UP
import hashlib
import json
from io import BytesIO
import re
from threading import Lock
from typing import Literal
from urllib.parse import quote as urlquote, unquote
from uuid import uuid4
import xml.etree.ElementTree as ET

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased, sessionmaker
from gm_agent import AgentService, Conversation, Message, OpenAIProvider
from gm_mcp import Permission, RequestContext, ToolCall, ToolRegistry, tool
from openai import AsyncOpenAI
from gm_auth.dependencies import identity_dependency
from gm_auth.models import AuthIdentity
from gm_auth.models import memberships, users

from app.agent_intents import AgentActionIntentStore, current_agent_intent_id, validate_create_customer_arguments
from app.auth import auth_service
from app.config import get_settings
from app.database import create_database_engine
from app.drive_storage import download_private_file, folder_status, save_private_file, save_quote_pdf
from app.drive_archive import archive_business_snapshot
from app.models import AccountingAccount, AccountingEntry, AccountingLine, Activity, AdminFile, AgentWorkflowModuleActivity, BusinessSnapshotRun, CashMovement, Customer, CustomerPayment, FinancialAccount, FollowUp, HistoryCard, HistoryCardReview, Installation, InstallationAssignment, InventoryCategory, InventoryItem, InventoryMovement, OfflineOperation, Project, ProjectExpense, ProfitabilityAdjustment, Purchase, PurchaseCorrection, PurchaseLine, PushSubscription, Quote, QuotePackage, QuotePriceCatalog, Receivable, Sale, SaleCorrection, Supplier, SupplierPayment, WorkOrderMaterial
from app.reminders import send_due_followup_pushes
from app.roles import ROLE_LABELS, ROLE_PERMISSIONS, canonical_role
from app.time_utils import BUSINESS_TIMEZONE, business_today
from app.web_push import send_push, validate_push_endpoint, vapid_public_key

settings = get_settings()
engine = create_database_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
router = APIRouter(prefix="/v1", tags=["arcoenergy"])
_pdfium_lock = Lock()
_agent_providers: dict[str, OpenAIProvider] = {}
_agent_conversations: dict[tuple[str, str], Conversation] = {}


def require_permissions(service, *required: str):
    """Check current membership permissions so role changes apply immediately."""
    token_identity = identity_dependency(service)

    def dependency(identity: AuthIdentity = Depends(token_identity)):
        with service.engine.connect() as connection:
            row = connection.execute(
                select(users.c.email, users.c.name, memberships.c.roles, memberships.c.permissions)
                .join(memberships, memberships.c.user_id == users.c.id)
                .where(
                    users.c.id == identity.user_id,
                    users.c.is_active.is_(True),
                    memberships.c.organization_id == identity.organization_id,
                )
            ).mappings().first()
        if row is None:
            raise HTTPException(status_code=401, detail="Active organization membership required.")
        current = AuthIdentity(
            identity.user_id, identity.organization_id, frozenset(row["roles"] or []),
            frozenset(row["permissions"] or []), row["email"], row["name"],
        )
        if not set(required) <= current.permissions:
            raise HTTPException(status_code=403, detail="Insufficient permissions.")
        return current

    return dependency


def require_any_permission(service, *allowed: str):
    """Allow one of a small set of permissions, using the current membership."""
    token_identity = identity_dependency(service)

    def dependency(identity: AuthIdentity = Depends(token_identity)):
        with service.engine.connect() as connection:
            row = connection.execute(
                select(users.c.email, users.c.name, memberships.c.roles, memberships.c.permissions)
                .join(memberships, memberships.c.user_id == users.c.id)
                .where(
                    users.c.id == identity.user_id,
                    users.c.is_active.is_(True),
                    memberships.c.organization_id == identity.organization_id,
                )
            ).mappings().first()
        if row is None:
            raise HTTPException(status_code=401, detail="Active organization membership required.")
        current = AuthIdentity(
            identity.user_id, identity.organization_id, frozenset(row["roles"] or []),
            frozenset(row["permissions"] or []), row["email"], row["name"],
        )
        if not set(allowed).intersection(current.permissions):
            raise HTTPException(status_code=403, detail="Insufficient permissions.")
        return current

    return dependency


def _current_permissions(identity: AuthIdentity) -> frozenset[str]:
    """Read current grants for conditional record scoping, never stale token claims."""
    with auth_service.engine.connect() as connection:
        row = connection.execute(
            select(users.c.is_active, memberships.c.permissions)
            .join(memberships, memberships.c.user_id == users.c.id)
            .where(users.c.id == identity.user_id, memberships.c.organization_id == identity.organization_id)
        ).mappings().first()
    if row is None or not row["is_active"]:
        raise HTTPException(401, "Active organization membership required.")
    return frozenset(row["permissions"] or [])


def get_db():
    with SessionLocal() as session:
        yield session


def _serialize(row):
    if row is None:
        return None
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}


def _serialize_inventory_item(row: InventoryItem, identity: AuthIdentity) -> dict:
    result = _serialize(row)
    result.pop("low_stock_alert_active", None)
    if "inventory:manage" not in identity.permissions:
        result.pop("restock_responsible_email", None)
    if not ({"inventory:costs:read", "inventory:manage"} & identity.permissions):
        result.pop("unit_cost", None)
    return result


def _inventory_category_key(name: str) -> str:
    return " ".join(name.strip().casefold().split())[:120]


def _resolve_inventory_category(
    db: Session, identity: AuthIdentity, *, category_id: str | None, name: str, create: bool,
) -> InventoryCategory | None:
    if category_id:
        category = db.get(InventoryCategory, category_id)
        if category is None or not category.active:
            raise HTTPException(422, "Selecciona una categoría activa del inventario.")
        return category
    normalized_name = " ".join(name.strip().split())
    if not normalized_name:
        return None
    key = _inventory_category_key(normalized_name)
    category = db.scalar(select(InventoryCategory).where(InventoryCategory.name_key == key))
    if category is not None or not create:
        return category
    category = InventoryCategory(name=normalized_name, name_key=key, created_by=identity.email or "")
    db.add(category)
    db.flush()
    return category


@router.get("/inventory/categories")
def list_inventory_categories(
    include_inactive: bool = False,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:read")),
    db: Session = Depends(get_db),
):
    query = select(InventoryCategory).order_by(InventoryCategory.name)
    if not include_inactive or "inventory:manage" not in identity.permissions:
        query = query.where(InventoryCategory.active.is_(True))
    categories = db.scalars(query).all()
    return [{**_serialize(category), "product_count": db.scalar(
        select(func.count()).select_from(InventoryItem).where(InventoryItem.category_id == category.id)
    ) or 0} for category in categories]


@router.post("/inventory/categories", status_code=201)
def create_inventory_category(
    data: InventoryCategoryInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:manage")),
    db: Session = Depends(get_db),
):
    name = " ".join(data.name.strip().split())
    key = _inventory_category_key(name)
    if db.scalar(select(InventoryCategory.id).where(InventoryCategory.name_key == key)):
        raise HTTPException(409, "Ya existe una categoría con ese nombre.")
    row = InventoryCategory(name=name, name_key=key, description=data.description.strip(), active=data.active, created_by=identity.email or "")
    db.add(row)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Ya existe una categoría con ese nombre.") from error
    db.refresh(row)
    return {**_serialize(row), "product_count": 0}


@router.put("/inventory/categories/{category_id}")
def update_inventory_category(
    category_id: str,
    data: InventoryCategoryUpdateInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:manage")),
    db: Session = Depends(get_db),
):
    row = db.scalar(select(InventoryCategory).where(InventoryCategory.id == category_id).with_for_update())
    if row is None:
        raise HTTPException(404, "Categoría de inventario no encontrada.")
    name = " ".join(data.name.strip().split())
    key = _inventory_category_key(name)
    duplicate = db.scalar(select(InventoryCategory.id).where(InventoryCategory.name_key == key, InventoryCategory.id != category_id))
    if duplicate:
        raise HTTPException(409, "Ya existe una categoría con ese nombre.")
    row.name = name
    row.name_key = key
    row.description = data.description.strip()
    row.active = data.active
    # Keep the legacy display value in sync for existing integrations.
    db.query(InventoryItem).filter(InventoryItem.category_id == row.id).update({InventoryItem.category: name}, synchronize_session=False)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Ya existe una categoría con ese nombre.") from error
    db.refresh(row)
    count = db.scalar(select(func.count()).select_from(InventoryItem).where(InventoryItem.category_id == row.id)) or 0
    return {**_serialize(row), "product_count": count}


def _serialize_inventory_movement(row: InventoryMovement | None, identity: AuthIdentity) -> dict | None:
    """Hide historical and current unit costs from roles without cost access."""
    result = _serialize(row)
    if result is None:
        return None
    if not ({"inventory:costs:read", "inventory:manage"} & identity.permissions):
        result.pop("unit_cost", None)
    if row.project_id:
        result["project_name"] = row.project.name if row.project else None
    return result


def _serialize_work_order_material(row: WorkOrderMaterial, identity: AuthIdentity) -> dict:
    result = _serialize(row)
    if not ({"inventory:costs:read", "inventory:manage"} & identity.permissions):
        result.pop("unit_cost", None)
    return result


def _serialize_installation(row: Installation) -> dict:
    """Expose document availability without leaking the private Drive object ID."""
    result = _serialize(row)
    result.pop("material_request_drive_file_id", None)
    result["material_request_available"] = bool(row.material_request_drive_file_id)
    return result


def _serialize_quote(row: Quote) -> dict:
    """Keep private Drive identifiers server-side while preserving file status."""
    result = _serialize(row)
    result.pop("drive_file_id", None)
    result["drive_available"] = bool(row.drive_file_id)
    return result


def _serialize_purchase_invoice(row: Purchase) -> dict:
    """Expose invoice availability without exposing its private Drive ID."""
    result = _serialize(row)
    result.pop("invoice_drive_file_id", None)
    result["invoice_available"] = bool(row.invoice_drive_file_id)
    return result


def _serialize_followup(row: FollowUp) -> dict:
    result = _serialize(row)
    result.pop("push_claimed_at", None)
    result.pop("push_notified_at", None)
    return result


class CustomerInput(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    phone: str = ""
    email: str = ""
    city: str = ""
    address: str = ""


class QuoteInput(BaseModel):
    customer_id: str
    panel_count: int = Field(ge=4, le=20)
    installation_address: str = ""
    installation_city: str = ""
    inverter: str = ""
    payment_method: str = "Contado"


class InverterOptionInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    price_mxn: Decimal = Field(ge=0)


class QuotePackageInput(BaseModel):
    panel_brand: str = Field(min_length=2, max_length=100)
    panel_watts: int = Field(ge=100, le=1000)
    panel_unit_price: Decimal = Field(ge=0)
    structure_name: str = Field(min_length=2, max_length=120)
    structure_price: Decimal = Field(ge=0)
    inverter_options: list[InverterOptionInput] = Field(min_length=1, max_length=6)
    default_inverter: str = Field(min_length=2, max_length=120)
    payment_methods: list[str] = Field(min_length=1, max_length=6)
    enabled: bool = True
    approved_prices: bool = False

    @field_validator("payment_methods")
    @classmethod
    def payment_methods_are_supported(cls, values: list[str]) -> list[str]:
        supported = {"Contado", "Financiamiento", "Plan 24"}
        cleaned = list(dict.fromkeys(value.strip() for value in values if value.strip()))
        if not cleaned or not set(cleaned) <= supported:
            raise ValueError("Usa una o más formas de pago predefinidas.")
        return cleaned

    @field_validator("inverter_options")
    @classmethod
    def inverter_names_are_unique(cls, values: list[InverterOptionInput]) -> list[InverterOptionInput]:
        names = [value.name.strip().casefold() for value in values]
        if len(names) != len(set(names)):
            raise ValueError("No repitas el nombre de un inversor.")
        return values

    def validate_default_inverter(self) -> None:
        if self.default_inverter not in {item.name for item in self.inverter_options}:
            raise HTTPException(422, "El inversor predeterminado debe existir en las opciones del paquete.")


class QuotePriceCatalogInput(BaseModel):
    period_label: str = Field(min_length=1, max_length=80)
    generation_estimate_bimonthly: Decimal = Field(ge=0, le=1_000_000)
    list_price_mxn: Decimal = Field(gt=0, le=100_000_000)
    down_payment_percent: Decimal = Field(gt=0, le=100)
    term_months: int = Field(ge=1, le=60)
    bimonthly_savings_estimate: Decimal = Field(ge=0, le=100_000_000)
    cash_discount_percent: Decimal = Field(ge=0, le=100)
    enabled: bool = True


class FollowUpDoneInput(BaseModel):
    done: bool


class QuoteStatusInput(BaseModel):
    status: str


class PublicLeadInput(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    phone: str = Field(min_length=10, max_length=40)
    email: str = Field(default="", max_length=180)
    city: str = Field(min_length=2, max_length=120)
    address: str = Field(default="", max_length=500)
    privacy_consent: bool
    website: str = Field(default="", max_length=200)

    @field_validator("phone")
    @classmethod
    def phone_has_enough_digits(cls, value: str) -> str:
        if sum(character.isdigit() for character in value) < 10:
            raise ValueError("Captura un teléfono con al menos 10 dígitos.")
        return value.strip()


class AgentChatInput(BaseModel):
    prompt: str = Field(default="", max_length=4000)
    conversation_id: str | None = Field(default=None, max_length=80)
    confirmation: "AgentConfirmationInput | None" = None


WorkflowModuleId = Literal[
    "ventas", "obras", "gastos", "stock", "cobranza", "clientes", "proveedores"
]


class WorkflowDraftInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")
    prompt: str = Field(min_length=8, max_length=4000)
    module_id: WorkflowModuleId = Field(alias="moduleId")


class WorkflowAgentOption(BaseModel):
    model_config = ConfigDict(extra="forbid")
    value: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=160)


class WorkflowAgentField(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
    type: Literal["text", "textarea", "date", "number", "select", "checkbox"]
    label: str = Field(min_length=1, max_length=120)
    help: str | None = Field(default=None, max_length=300)
    required: bool = False
    min: float | None = None
    max: float | None = None
    step: float | None = None
    options: list[WorkflowAgentOption] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def validate_field_shape(self):
        if self.type != "select" and self.options:
            raise ValueError("Only select workflow fields can define options.")
        if self.type == "number":
            if self.min is not None and self.max is not None and self.min > self.max:
                raise ValueError("Workflow number minimum cannot exceed maximum.")
            if self.step is not None and self.step <= 0:
                raise ValueError("Workflow number step must be positive.")
        elif any(value is not None for value in (self.min, self.max, self.step)):
            raise ValueError("Only number workflow fields can define numeric bounds.")
        return self


class WorkflowAgentTask(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=300)
    fieldIds: list[str] = Field(max_length=1)


class WorkflowAgentSlide(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
    type: Literal["input", "review"]
    title: str = Field(min_length=1, max_length=120)
    prompt: str = Field(min_length=1, max_length=500)
    fields: list[WorkflowAgentField] = Field(max_length=1)
    tasks: list[WorkflowAgentTask] = Field(min_length=1, max_length=1)


class WorkflowAgentOutput(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    kind: Literal["quote", "document", "activity"]
    title: str = Field(min_length=1, max_length=120)
    template_id: str | None = Field(default=None, alias="templateId", pattern=r"^[A-Za-z0-9_-]{1,80}$")
    fields: dict[str, str] = Field(min_length=1, max_length=30)


class WorkflowAgentHome(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(min_length=1, max_length=80)
    summary: str = Field(min_length=1, max_length=180)
    icon: str = Field(min_length=1, max_length=8)


class WorkflowAgentDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
    title: str = Field(min_length=1, max_length=120)
    home: WorkflowAgentHome
    version: int = Field(ge=1)
    slides: list[WorkflowAgentSlide] = Field(min_length=1, max_length=12)
    output: WorkflowAgentOutput

    @model_validator(mode="after")
    def validate_references(self):
        slide_ids: set[str] = set()
        field_ids: set[str] = set()
        field_types: dict[str, str] = {}
        for index, slide in enumerate(self.slides):
            if slide.id in slide_ids:
                raise ValueError("Workflow slide IDs must be unique.")
            slide_ids.add(slide.id)
            if slide.type == "input":
                if len(slide.fields) != 1:
                    raise ValueError("Every input slide must capture exactly one field.")
            elif index != len(self.slides) - 1 or slide.fields:
                raise ValueError("A review slide must be the final slide and cannot capture fields.")
            current_fields = {field.id for field in slide.fields}
            if len(current_fields) != len(slide.fields) or current_fields & field_ids:
                raise ValueError("Workflow field IDs must be unique.")
            field_ids.update(current_fields)
            field_types.update({field.id: field.type for field in slide.fields})
            task_ids: set[str] = set()
            for task in slide.tasks:
                if task.id in task_ids:
                    raise ValueError("Workflow task IDs must be unique per slide.")
                task_ids.add(task.id)
                expected_field_ids = list(current_fields) if slide.type == "input" else []
                if task.fieldIds != expected_field_ids:
                    raise ValueError("Each slide task must reference its single input field or no fields on review.")
        if self.slides[-1].type != "review":
            raise ValueError("Workflow must end with one review slide.")
        invalid_output_sources = {
            key: source
            for key, source in self.output.fields.items()
            if source not in field_ids
            and not (
                self.output.kind == "quote"
                and key == "total"
                and source == "derived:quoteTotal"
            )
        }
        if invalid_output_sources:
            raise ValueError(
                "Workflow output mappings must reference captured fields or a named derived value."
            )
        if self.output.kind == "quote":
            required_quote_fields = {
                "customerId",
                "panelCount",
                "inverter",
                "paymentMethod",
                "total",
            }
            if self.output.fields.keys() != required_quote_fields:
                raise ValueError("Quote outputs must map exactly customerId, panelCount, inverter, paymentMethod, and total.")
            if self.output.fields["total"] != "derived:quoteTotal":
                raise ValueError("Quote total must use derived:quoteTotal.")
            quote_source_types = {
                "customerId": {"select"},
                "panelCount": {"number"},
                "inverter": {"select", "text"},
                "paymentMethod": {"select", "text"},
            }
            invalid_quote_sources = {
                key: self.output.fields[key]
                for key, allowed_types in quote_source_types.items()
                if field_types.get(self.output.fields[key]) not in allowed_types
            }
            if invalid_quote_sources:
                raise ValueError("Quote output mappings must reference fields with the correct business data types.")
        mapped_fields = {
            source
            for source in self.output.fields.values()
            if source in field_ids
        }
        if mapped_fields != field_ids:
            raise ValueError("Workflow review must map every captured field into its output.")
        if sum(len(slide.fields) for slide in self.slides) > 80:
            raise ValueError("Workflow contains too many fields.")
        return self


class WorkflowModuleActivityInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")
    module_id: WorkflowModuleId = Field(alias="moduleId")
    activity: WorkflowAgentDefinition


class AgentConfirmationInput(BaseModel):
    tool: str = Field(min_length=1, max_length=160)
    arguments: dict[str, object]
    intent_id: str = Field(min_length=1, max_length=80)
    confirmation_token: str = Field(min_length=32, max_length=128)
    idempotency_key: str = Field(min_length=1, max_length=80)
    summary: str | None = Field(default=None, max_length=500)
    details: list[str] = Field(default_factory=list, max_length=8)


def _agent_registry(audience: str, identity: AuthIdentity | None = None, intent_store=None) -> ToolRegistry:
    registry = ToolRegistry(intent_store=intent_store)
    if audience == "public":
        @tool(
            name="arcoenergy.public_system_sizes",
            description="Consulta los tamaños de sistema activos. Si hay precios aprobados, puede preparar una cotización estimada para el número de paneles solicitado y un inversor configurado. Nunca devuelve precios no aprobados.",
            input_schema={"type": "object", "properties": {"panel_count": {"type": "integer", "minimum": 4, "maximum": 20}, "inverter": {"type": "string", "maxLength": 120}}, "additionalProperties": False},
            permission=Permission.READ,
        )
        def public_system_sizes(*, context: RequestContext, panel_count: int | None = None, inverter: str = ""):
            with SessionLocal() as db:
                rows = db.scalars(select(QuotePackage).where(QuotePackage.enabled.is_(True)).order_by(QuotePackage.panel_count)).all()
                result = {
                    "available_panel_counts": [row.panel_count for row in rows],
                    "pricing_approved": bool(rows) and all(row.pricing_approved for row in rows),
                    "note": "No estimes ni inventes precios. Si el paquete elegido no está aprobado, pide los datos de contacto para que el equipo prepare la propuesta.",
                }
                if panel_count is None:
                    return result
                package = next((row for row in rows if row.panel_count == panel_count), None)
                if package is None:
                    return {**result, "quote": None, "note": "No hay un paquete activo para esa cantidad de paneles."}
                if not package.pricing_approved:
                    return {**result, "pricing_approved": False, "quote": None, "note": "El precio de este paquete aún no está aprobado. No proporciones una cantidad; ofrece que el equipo prepare la propuesta."}
                result["pricing_approved"] = True
                option = next((item for item in package.inverter_options if item.get("name") == inverter), None) if inverter else next((item for item in package.inverter_options if item.get("name") == package.default_inverter), None)
                if option is None:
                    return {**result, "quote": None, "available_inverters": [item.get("name") for item in package.inverter_options], "note": "El inversor solicitado no está configurado para este paquete."}
                total = Decimal(package.panel_unit_price) * panel_count + Decimal(package.structure_price) + Decimal(str(option["price_mxn"]))
                result["quote"] = {"panel_count": package.panel_count, "panel_brand": package.panel_brand, "panel_watts": package.panel_watts, "system_kw": round(package.panel_count * package.panel_watts / 1000, 2), "structure": package.structure_name, "inverter": option["name"], "total_mxn": str(total), "payment_methods": package.payment_methods, "note": "Estimación del catálogo aprobado, sujeta a evaluación técnica y propuesta formal del equipo."}
                return result

        registry.register(public_system_sizes)
    elif identity is not None:
        if "customers:read" in identity.permissions:
            @tool(
                name="arcoenergy.crm_summary",
                description="Consulta conteos agregados de prospectos, cotizaciones y seguimientos abiertos; nunca devuelve datos personales.",
                input_schema={"type": "object", "properties": {}, "additionalProperties": False},
                permission=Permission.READ,
                permissions={"customers:read"},
            )
            def crm_summary(*, context: RequestContext):
                with SessionLocal() as db:
                    return {
                        "customers": db.scalar(select(func.count()).select_from(Customer)) or 0,
                        "quotes": db.scalar(select(func.count()).select_from(Quote)) or 0,
                        "open_followups": db.scalar(select(func.count()).select_from(FollowUp).where(FollowUp.done.is_(False))) or 0,
                    }

            registry.register(crm_summary)

        if "quotes:read" in identity.permissions:
            @tool(
                name="arcoenergy.crm_catalog",
                description="Consulta paquetes, opciones de inversor y el estado de aprobación de precios de Arco Energy.",
                input_schema={"type": "object", "properties": {}, "additionalProperties": False},
                permission=Permission.READ,
                permissions={"quotes:read"},
            )
            def crm_catalog(*, context: RequestContext):
                with SessionLocal() as db:
                    rows = db.scalars(select(QuotePackage).where(QuotePackage.enabled.is_(True)).order_by(QuotePackage.panel_count)).all()
                    return [{"panel_count": row.panel_count, "panel_brand": row.panel_brand, "panel_watts": row.panel_watts,
                             "inverters": row.inverter_options, "default_inverter": row.default_inverter,
                             "pricing_approved": row.pricing_approved} for row in rows]

            registry.register(crm_catalog)

        if "customers:write" in identity.permissions:
            @tool(
                name="arcoenergy.schedule_followup",
                description="Propone programar un seguimiento para un cliente por nombre exacto y, si hace falta, ciudad, fecha y nota. Siempre requiere confirmación explícita antes de guardar.",
                input_schema={"type": "object", "properties": {
                    "customer_name": {"type": "string", "minLength": 2, "maxLength": 180},
                    "customer_city": {"type": "string", "maxLength": 120},
                    "due_date": {"type": "string", "format": "date"},
                    "note": {"type": "string", "maxLength": 5000},
                }, "required": ["customer_name", "due_date", "note"], "additionalProperties": False},
                permission=Permission.WRITE, write=True, requires_confirmation=True,
                permissions={"customers:write"},
            )
            def schedule_followup(*, context: RequestContext, customer_name: str, due_date: str, note: str, customer_city: str = ""):
                with SessionLocal() as db:
                    query = select(Customer).where(func.lower(Customer.name) == customer_name.strip().lower())
                    if customer_city.strip():
                        query = query.where(func.lower(Customer.city) == customer_city.strip().lower())
                    matches = db.scalars(query.limit(2)).all()
                    if len(matches) != 1:
                        return {"status": "rejected", "message": "No hay un cliente único con ese nombre; no se creó ningún seguimiento."}
                    agent_identity = AuthIdentity(
                        context.user_id, context.organization_id, context.roles, context.permissions,
                        context.metadata.get("user_email", ""), context.metadata.get("user_name", ""),
                    )
                    row = _create_followup_record(
                        FollowUpInput(customer_id=matches[0].id, due_date=date.fromisoformat(due_date), note=note),
                        agent_identity, db, agent_intent_id=current_agent_intent_id(),
                    )
                    return {"status": "scheduled", "followup_id": row.id, "due_date": row.due_date.isoformat()}

            registry.register(schedule_followup)

            @tool(
                name="arcoenergy.create_customer",
                description="Propone agregar un cliente al CRM. Valida nombre y los datos de contacto disponibles, presenta el resumen y no guarda nada hasta que la persona confirme explícitamente.",
                input_schema={"type": "object", "properties": {
                    "name": {"type": "string", "minLength": 2, "maxLength": 180},
                    "phone": {"type": "string", "maxLength": 40},
                    "email": {"type": "string", "maxLength": 180},
                    "city": {"type": "string", "maxLength": 120},
                    "address": {"type": "string", "maxLength": 500},
                }, "required": ["name"], "additionalProperties": False},
                permission=Permission.WRITE, write=True, requires_confirmation=True,
                permissions={"customers:write"},
            )
            def create_customer(*, context: RequestContext, name: str, phone: str = "", email: str = "", city: str = "", address: str = ""):
                values = validate_create_customer_arguments({
                    "name": name, "phone": phone, "email": email, "city": city, "address": address,
                })
                if values is None:
                    return {"status": "rejected", "message": "Los datos del cliente no pasaron la validación; no se creó ningún registro."}

                intent_id = current_agent_intent_id()
                with SessionLocal.begin() as db:
                    if intent_id:
                        existing_activity = db.scalar(
                            select(Activity).where(Activity.agent_intent_id == intent_id)
                        )
                        if existing_activity is not None:
                            existing_customer = db.get(Customer, existing_activity.customer_id)
                            if existing_customer is not None:
                                return {"status": "created", "customer_id": existing_customer.id, "name": existing_customer.name}
                    customer = Customer(**values, source="crm")
                    db.add(customer)
                    db.flush()
                    db.add(Activity(
                        customer_id=customer.id,
                        kind="cliente creado",
                        note="Registro inicial del cliente por GM Agent.",
                        created_by=context.metadata.get("user_email", ""),
                        agent_intent_id=intent_id,
                    ))
                    db.flush()
                    result = {"status": "created", "customer_id": customer.id, "name": customer.name}
                return result

            registry.register(create_customer)
    return registry


def _agent_request_permissions(identity: AuthIdentity) -> frozenset[str]:
    grants = set(identity.permissions)
    permissions = {"read", *grants}
    if "*" in grants or "write" in grants or any(permission.endswith(":write") for permission in grants):
        permissions.add("write")
    return frozenset(permissions)


def _agent_service(audience: str, identity: AuthIdentity | None = None) -> AgentService:
    if not settings.openai_api_key:
        raise HTTPException(503, "El asistente no está configurado en este entorno.")
    if audience not in _agent_providers:
        client = AsyncOpenAI(api_key=settings.openai_api_key)
        _agent_providers[audience] = OpenAIProvider(client)
    intent_store = AgentActionIntentStore(SessionLocal) if audience == "internal" else None
    return AgentService(_agent_providers[audience], _agent_registry(audience, identity, intent_store))


async def _run_agent_chat(data: AgentChatInput, audience: str, owner: str, identity: AuthIdentity | None = None):
    conversation_id = data.conversation_id or str(uuid4())
    if data.confirmation is not None:
        if audience != "internal" or identity is None or not data.conversation_id:
            raise HTTPException(403, "No se permite confirmar esta acción.")
        context = RequestContext(
            identity.user_id, identity.organization_id, "arcoenergy",
            _agent_request_permissions(identity),
            metadata={"conversation_id": conversation_id, "user_email": identity.email or "", "user_name": identity.name or ""},
            roles=identity.roles,
        )
        store = AgentActionIntentStore(SessionLocal)
        store.validate_confirmation(
            context=context, tool_name=data.confirmation.tool, arguments=data.confirmation.arguments,
            intent_id=data.confirmation.intent_id, confirmation_token=data.confirmation.confirmation_token,
            idempotency_key=data.confirmation.idempotency_key,
        )
        registry = _agent_registry("internal", identity, store)
        try:
            result = await registry.invoke(ToolCall(
                name=data.confirmation.tool, arguments=data.confirmation.arguments, confirmed=True,
                intent_id=data.confirmation.intent_id, confirmation_token=data.confirmation.confirmation_token,
                idempotency_key=data.confirmation.idempotency_key,
            ), context)
        except (KeyError, PermissionError):
            raise HTTPException(403, "Ya no tienes permiso para ejecutar esta operación.") from None
        content = result.content
        if isinstance(content, dict) and content.get("status") == "scheduled":
            message = f"Seguimiento programado para el {content['due_date']}."
        elif isinstance(content, dict) and content.get("status") == "created":
            message = f"Cliente {content['name']} agregado."
        elif isinstance(content, dict) and content.get("status") == "rejected":
            message = content.get("message", "No se realizó ningún cambio.")
        else:
            message = "La acción ya había sido confirmada y no se duplicó."
        return {"conversationId": conversation_id, "content": message}

    prompt = data.prompt.strip()
    if not prompt:
        raise HTTPException(422, "Escribe una pregunta para el asistente.")
    service = _agent_service(audience, identity) if identity is not None else _agent_service(audience)
    key = (owner, conversation_id)
    conversation = _agent_conversations.get(key)
    if conversation is None:
        conversation = Conversation(id=conversation_id)
        if audience == "internal":
            system_message = (
                "Eres el asistente interno autenticado de Arco Energy. Responde en español y no inventes datos. "
                "Usa solo las herramientas habilitadas para la identidad actual. Para programar seguimientos, confirma el nombre exacto del cliente, la fecha y la nota. "
                "Si la persona pide agregar un cliente, recopila el nombre y cualquier dato disponible de teléfono, correo, ciudad y domicilio; presenta la propuesta de alta con esos datos y espera la confirmación explícita de la herramienta antes de decir que quedó creado. "
                "Nunca afirmes que una escritura terminó hasta que la herramienta la confirme. Toda mutación requiere que el usuario revise el resumen y presione ‘Confirmar y ejecutar’. "
                "Limita los datos personales a lo indispensable para la operación solicitada; no repitas teléfono, correo o domicilio."
            )
        else:
            system_message = (
                "Eres el asistente público de Arco Energy. Responde en español, con claridad y sin inventar datos, precios, ahorros, "
                "especificaciones ni compromisos. Si la persona pide cotizar, pregunta cuántos paneles desea y consulta la herramienta disponible. "
                "Si el catálogo dice que el precio aún no está aprobado, no proporciones una cantidad. "
                "No solicites datos personales por el chat ni afirmes que guardaste o enviaste una solicitud: este chat no registra prospectos. "
                "Remite al formulario visible ‘Contacto comercial’ con aviso y consentimiento. "
                "Si comparte datos personales aquí, no los repitas ni prometas transmitirlos; explica que debe usar ese formulario. "
                "No tienes permiso para crear ni modificar registros; solo puedes consultar datos públicos permitidos."
            )
        conversation.messages.append(Message("system", system_message))
        _agent_conversations[key] = conversation
        if len(_agent_conversations) > 1000:
            _agent_conversations.pop(next(iter(_agent_conversations)))
    if identity:
        context = RequestContext(
            identity.user_id, identity.organization_id, "arcoenergy", _agent_request_permissions(identity),
            metadata={"conversation_id": conversation_id, "user_email": identity.email or "", "user_name": identity.name or ""},
            roles=identity.roles,
        )
    else:
        context = RequestContext(f"public:{conversation_id}", settings.organization_id, "arcoenergy", frozenset({"read"}), roles=frozenset({"prospect"}))
    try:
        response = await service.respond(conversation=conversation, prompt=prompt, context=context, model="gpt-4o-mini")
    except Exception as exc:
        # Do not expose provider messages, request payloads, or credentials to the browser.
        raise HTTPException(502, "El asistente no pudo responder en este momento.") from exc
    confirmation = getattr(response, "confirmation", None)
    if confirmation:
        if confirmation.get("status") == "rejected":
            details = " ".join(confirmation.get("details", []))
            content = f"{confirmation.get('summary', 'No se puede preparar la acción.')} {details}".strip()
            return {"conversationId": conversation.id, "content": content}
        for message in reversed(conversation.messages):
            if message.role == "tool":
                message.content = json.dumps({"status": "confirmation_required", "tool": confirmation.get("tool")})
                break
        return {"conversationId": conversation.id, "confirmation": confirmation}
    return {"conversationId": conversation.id, "content": response.content}


class FollowUpInput(BaseModel):
    customer_id: str
    due_date: date
    note: str = ""
    quote_id: str | None = None
    assigned_to: str | None = None


class NoteInput(BaseModel):
    note: str = Field(min_length=1, max_length=5000)
    kind: str = "nota"


class InstallationInput(BaseModel):
    customer_id: str
    project_id: str | None = None
    quote_id: str | None = None
    scheduled_at: datetime | None = None
    lead_installer: str = ""
    assigned_installers: list[str] = Field(default_factory=list, max_length=10)
    notes: str = ""


class InstallationStatusInput(BaseModel):
    status: Literal["assigned", "in_progress", "cfe_in_progress"]


class PushSubscriptionInput(BaseModel):
    endpoint: str = Field(min_length=16, max_length=4096)
    keys: dict[str, str]

    @field_validator("keys")
    @classmethod
    def validate_keys(cls, value: dict[str, str]) -> dict[str, str]:
        if set(value) != {"p256dh", "auth"} or not value.get("p256dh") or len(value["p256dh"]) > 200 or not value.get("auth") or len(value["auth"]) > 100:
            raise ValueError("La suscripción push no contiene claves válidas.")
        return value

    @field_validator("endpoint")
    @classmethod
    def validate_endpoint(cls, value: str) -> str:
        return validate_push_endpoint(value)


class PushSubscriptionDeleteInput(BaseModel):
    endpoint: str = Field(min_length=16, max_length=4096)

    @field_validator("endpoint")
    @classmethod
    def validate_endpoint(cls, value: str) -> str:
        return validate_push_endpoint(value)


class InstallationChecklistItemInput(BaseModel):
    task: str = Field(min_length=2, max_length=120)
    done: bool


class InstallationChecklistInput(BaseModel):
    checklist: list[InstallationChecklistItemInput] = Field(min_length=1, max_length=20)


class SaleMaterialInput(BaseModel):
    item_id: str
    quantity: Decimal = Field(gt=0)


class SaleInput(BaseModel):
    quote_id: str
    sale_type: Literal["cash", "credit"]
    account_id: str | None = None
    due_date: date | None = None
    installment_count: int = Field(default=1, ge=1, le=60)
    installment_frequency: Literal["weekly", "biweekly", "monthly"] = "monthly"
    scheduled_at: datetime | None = None
    lead_installer: str = Field(min_length=1, max_length=180)
    assigned_installers: list[str] = Field(default_factory=list, max_length=10)
    notes: str = Field(default="", max_length=5000)
    materials: list[SaleMaterialInput] = Field(min_length=1, max_length=100)


class StockInput(BaseModel):
    item_id: str
    quantity: float = Field(gt=0)
    reason: str = "consumo en instalación"
    installation_id: str | None = None
    operation_id: str | None = Field(default=None, min_length=8, max_length=80)


class StockIssueLineInput(BaseModel):
    work_order_material_id: str
    quantity: Decimal = Field(gt=0)


class StockIssueInput(BaseModel):
    installation_id: str
    document_reference: str = Field(default="", max_length=80)
    lines: list[StockIssueLineInput] = Field(min_length=1, max_length=100)

    @field_validator("lines")
    @classmethod
    def material_lines_are_unique(cls, values: list[StockIssueLineInput]) -> list[StockIssueLineInput]:
        ids = [line.work_order_material_id for line in values]
        if len(ids) != len(set(ids)):
            raise ValueError("Cada material de la orden debe aparecer una sola vez.")
        return values


class InventoryReturnInput(BaseModel):
    out_movement_id: str
    quantity: float = Field(gt=0)
    condition: Literal["usable", "damaged"] = "usable"
    reason: str = Field(default="Devolución de material sobrante", max_length=180)
    operation_id: str | None = Field(default=None, min_length=8, max_length=80)


class StockReceiptInput(BaseModel):
    item_id: str
    quantity: float = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)
    supplier_id: str | None = None
    invoice_number: str = Field(default="", max_length=100)
    reason: str = "entrada de almacén"


class InventoryDispatchInput(BaseModel):
    item_id: str
    quantity: Decimal = Field(gt=0)
    installation_id: str | None = None
    department: str = Field(default="", max_length=100)
    document_reference: str = Field(default="", max_length=120)
    reason: str = Field(default="Salida de almacén", min_length=3, max_length=180)


class InventoryCategoryInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=500)
    active: bool = True

    @field_validator("name")
    @classmethod
    def normalize_inventory_category_name(cls, value: str) -> str:
        value = " ".join(value.strip().split())
        if len(value) < 2:
            raise ValueError("Escribe un nombre de categoría.")
        return value


class InventoryCategoryUpdateInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=500)
    active: bool = True

    @field_validator("name")
    @classmethod
    def normalize_inventory_category_name(cls, value: str) -> str:
        value = " ".join(value.strip().split())
        if len(value) < 2:
            raise ValueError("Escribe un nombre de categoría.")
        return value


class InventoryMovementCorrectionInput(BaseModel):
    reason: str = Field(min_length=5, max_length=120)

    @field_validator("reason")
    @classmethod
    def reason_must_contain_text(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 5:
            raise ValueError("Describe el motivo de la corrección (mínimo 5 caracteres).")
        return normalized


class InventoryItemInput(BaseModel):
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=1000)
    category: str = Field(default="", max_length=100)
    category_id: str | None = None
    subcategory: str = Field(default="", max_length=100)
    brand: str = Field(default="", max_length=100)
    model: str = Field(default="", max_length=120)
    supplier_id: str | None = None
    barcode: str | None = Field(default=None, max_length=120)
    image_url: str = Field(default="", max_length=1000)
    location: str = Field(default="", max_length=120)
    active: bool = True
    unit: str = Field(default="pieza", max_length=40)
    minimum_quantity: float = Field(default=0, ge=0)
    restock_responsible_email: str = Field(default="", max_length=180)
    initial_quantity: float = Field(default=0, ge=0)
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)

    @field_validator("code")
    @classmethod
    def normalize_product_code(cls, value: str | None) -> str | None:
        normalized = value.strip().upper() if value else None
        return normalized or None


class InventoryItemUpdateInput(BaseModel):
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=1000)
    category: str = Field(default="", max_length=100)
    category_id: str | None = None
    subcategory: str = Field(default="", max_length=100)
    brand: str = Field(default="", max_length=100)
    model: str = Field(default="", max_length=120)
    supplier_id: str | None = None
    barcode: str | None = Field(default=None, max_length=120)
    image_url: str = Field(default="", max_length=1000)
    location: str = Field(default="", max_length=120)
    active: bool = True
    unit: str = Field(default="pieza", max_length=40)
    minimum_quantity: float = Field(default=0, ge=0)
    restock_responsible_email: str = Field(default="", max_length=180)
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)

    @field_validator("name", "unit")
    @classmethod
    def trim_required_catalog_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo es obligatorio.")
        return value

    @field_validator("code")
    @classmethod
    def normalize_product_code(cls, value: str | None) -> str | None:
        normalized = value.strip().upper() if value else None
        return normalized or None


class PurchaseCatalogItemInput(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    category: str = Field(default="", max_length=100)
    subcategory: str = Field(default="", max_length=100)
    brand: str = Field(default="", max_length=100)
    model: str = Field(default="", max_length=120)
    supplier_id: str | None = None
    barcode: str | None = Field(default=None, max_length=120)
    unit: str = Field(default="pieza", min_length=1, max_length=40)

    @field_validator("name", "unit")
    @classmethod
    def trim_required_catalog_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Este campo es obligatorio.")
        return value


class ExpenseInput(BaseModel):
    installation_id: str | None = None
    project_id: str | None = None
    account_id: str | None = None
    category: str = "Viáticos"
    expense_type: Literal["fixed", "variable", "unclassified"] = "unclassified"
    description: str = Field(min_length=2, max_length=240)
    amount: Decimal = Field(gt=0)
    receipt_url: str = ""
    occurred_on: date = Field(default_factory=business_today)
    operation_id: str | None = Field(default=None, min_length=8, max_length=80)


class ProjectInput(BaseModel):
    customer_id: str
    name: str = Field(min_length=2, max_length=180)
    notes: str = Field(default="", max_length=5000)

    @field_validator("name")
    @classmethod
    def normalize_project_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Escribe un nombre para el proyecto.")
        return value


class ProjectUpdateInput(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    notes: str | None = Field(default=None, max_length=5000)


class FinancialAccountInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    account_type: Literal["cash", "bank"]
    opening_balance: Decimal = Field(ge=0)
    opening_balance_date: date


class CashMovementInput(BaseModel):
    account_id: str
    direction: Literal["in", "out"]
    amount: Decimal = Field(gt=0)
    category: str = Field(min_length=2, max_length=80)
    description: str = Field(min_length=2, max_length=2000)
    occurred_on: date = Field(default_factory=business_today)


class CashTransferInput(BaseModel):
    source_account_id: str
    destination_account_id: str
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    description: str = Field(min_length=2, max_length=2000)
    occurred_on: date = Field(default_factory=business_today)


class AccountingAccountInput(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=2, max_length=180)
    account_type: Literal["asset", "liability", "equity", "income", "expense"]
    parent_id: str | None = None
    linked_customer_id: str | None = None
    linked_supplier_id: str | None = None
    linked_financial_account_id: str | None = None
    cash_flow_activity: Literal["operating", "investing", "financing", "exclude"] = "operating"
    is_group: bool = False


class AccountingLineInput(BaseModel):
    account_id: str
    customer_id: str | None = None
    memo: str = Field(default="", max_length=240)
    debit: Decimal = Field(default=Decimal("0"), ge=0, max_digits=14, decimal_places=2)
    credit: Decimal = Field(default=Decimal("0"), ge=0, max_digits=14, decimal_places=2)

    @model_validator(mode="after")
    def one_side_only(self):
        if (self.debit > 0) == (self.credit > 0):
            raise ValueError("Cada renglón debe tener un cargo o un abono, pero no ambos.")
        return self


class AccountingEntryInput(BaseModel):
    occurred_on: date = Field(default_factory=business_today)
    description: str = Field(min_length=3, max_length=500)
    reference: str = Field(default="", max_length=180)
    project_id: str | None = None
    lines: list[AccountingLineInput] = Field(min_length=2, max_length=40)

    @model_validator(mode="after")
    def balanced(self):
        debit = sum((line.debit for line in self.lines), Decimal("0"))
        credit = sum((line.credit for line in self.lines), Decimal("0"))
        if debit <= 0 or debit != credit:
            raise ValueError("Los cargos y abonos deben ser iguales y mayores a cero.")
        return self


class SupplierInput(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    contact_name: str = Field(default="", max_length=180)
    rfc: str = Field(default="", max_length=20)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=180)
    payment_terms: Literal["cash", "credit"] = "cash"
    credit_days: int = Field(default=0, ge=0, le=365)

    @field_validator("credit_days")
    @classmethod
    def credit_days_required_for_credit_terms(cls, value: int, info):
        if info.data.get("payment_terms") == "credit" and value < 1:
            raise ValueError("Indica los días de crédito acordados con el proveedor.")
        return value


class PurchaseLineInput(BaseModel):
    item_id: str
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(gt=0)


class PurchaseInput(BaseModel):
    supplier_id: str
    invoice_number: str = Field(default="", max_length=100)
    payment_terms: Literal["cash", "credit"]
    purchase_date: date = Field(default_factory=business_today)
    due_date: date | None = None
    lines: list[PurchaseLineInput] = Field(min_length=1, max_length=100)
    initial_payment: Decimal = Field(default=Decimal("0"), ge=0)
    payment_account_id: str | None = None
    payment_reference: str = Field(default="", max_length=180)

    @model_validator(mode="after")
    def purchase_items_are_unique(self):
        item_ids = [line.item_id for line in self.lines]
        if len(item_ids) != len(set(item_ids)):
            raise ValueError("Cada artículo debe aparecer una sola vez en la compra.")
        return self


class PurchaseInvoiceXmlInput(BaseModel):
    xml: str = Field(min_length=1, max_length=2_097_152)


class SupplierPaymentInput(BaseModel):
    amount: Decimal = Field(gt=0)
    account_id: str
    paid_on: date = Field(default_factory=business_today)
    reference: str = Field(default="", max_length=180)


class PaymentCorrectionInput(BaseModel):
    reason: str = Field(min_length=5, max_length=120)

    @field_validator("reason")
    @classmethod
    def reason_must_contain_text(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 5:
            raise ValueError("Describe el motivo de la corrección (mínimo 5 caracteres).")
        return normalized


class ProfitabilityAdjustmentInput(BaseModel):
    installation_id: str | None = None
    adjustment_type: Literal["return", "bonification"]
    description: str = Field(min_length=3, max_length=240)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    occurred_on: date = Field(default_factory=business_today)

    @field_validator("description")
    @classmethod
    def adjustment_description_has_text(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("Describe la devolución o bonificación.")
        return normalized


class ReceivableInput(BaseModel):
    customer_id: str
    due_date: date
    amount: Decimal = Field(gt=0)
    installment_number: int = Field(default=1, ge=1)
    quote_id: str | None = None
    payment_method: str = "Transferencia"


class PaymentInput(BaseModel):
    amount: Decimal = Field(gt=0)
    account_id: str
    paid_on: date = Field(default_factory=business_today)
    reference: str = Field(default="", max_length=180)


class TeamMemberInput(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    email: str
    password: str = Field(min_length=12)
    role: str


class TeamRoleInput(BaseModel):
    role: str


class HistorySourceArtifactInput(BaseModel):
    artifact_type: str = Field(min_length=1, max_length=60)
    reference: str = Field(min_length=1, max_length=1000)
    channel: str = Field(default="", max_length=80)
    location: str = Field(default="", max_length=240)
    sha256: str | None = Field(default=None, pattern=r"^[a-fA-F0-9]{64}$")

    @field_validator("artifact_type", "reference")
    @classmethod
    def required_artifact_fields_have_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Indica el tipo y la referencia durable de la fuente.")
        return value


class HistorySourceLinkInput(BaseModel):
    artifact_index: int = Field(ge=0, le=19)
    relation: Literal["literal", "transcription", "paraphrase", "inference", "validation", "reconstruction"]
    location: str = Field(default="", max_length=240)


class HistoryCardInput(BaseModel):
    story_id: str = Field(min_length=1, max_length=30)
    version: int = Field(ge=1)
    iteration: str = Field(min_length=1, max_length=80)
    stakeholder: str = Field(min_length=1, max_length=180)
    requested_by: str = Field(default="", max_length=180)
    source_literal: str = Field(min_length=1)
    source_type: str = Field(min_length=1, max_length=40)
    source_reference: str = Field(min_length=1, max_length=1000)
    source_artifacts: list[HistorySourceArtifactInput] = Field(default_factory=list, max_length=20)
    source_links: list[HistorySourceLinkInput] = Field(default_factory=list, max_length=20)
    source_language: str = Field(default="es", min_length=2, max_length=20)
    source_attribution: str = Field(default="", max_length=180)
    source_occurred_at: str | None = Field(default=None, max_length=80)
    source_confidence: Literal["verbatim", "transcription", "paraphrase", "reconstruction", "needs_validation"] = "needs_validation"
    normalized_story: str = Field(min_length=1)
    acceptance_criteria: list[str] = Field(default_factory=list)
    unresolved_questions: list[str] = Field(default_factory=list)
    linked_cards: list[str] = Field(default_factory=list)

    @field_validator("source_literal")
    @classmethod
    def source_literal_is_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Conserva el relato literal o la transcripción fuente.")
        return value

    @field_validator("source_reference")
    @classmethod
    def source_reference_is_durable(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Registra una referencia durable al artefacto fuente.")
        return value

    @field_validator("requested_by")
    @classmethod
    def normalize_requested_by(cls, value: str) -> str:
        return value.strip()


class HistoryCardReviewCheckInput(BaseModel):
    criterion: str = Field(min_length=1, max_length=10000)
    checked: bool

    @field_validator("criterion")
    @classmethod
    def criterion_is_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("El criterio no puede quedar vacío.")
        return value


class HistoryCardReviewInput(BaseModel):
    story_version: int = Field(ge=1)
    checklist: list[HistoryCardReviewCheckInput] = Field(max_length=100)
    observations: str = Field(default="", max_length=5000)
    finished: bool | None = None
    solution_proposed: str = Field(default="", max_length=5000)

    @field_validator("observations")
    @classmethod
    def trim_observations(cls, value: str) -> str:
        return value.strip()

    @field_validator("solution_proposed")
    @classmethod
    def trim_solution_proposed(cls, value: str) -> str:
        return value.strip()


@router.get("/history-cards", dependencies=[Depends(require_permissions(auth_service, "history_cards:review"))])
def list_history_cards(db: Session = Depends(get_db)):
    return [_serialize(row) for row in db.scalars(select(HistoryCard).order_by(HistoryCard.story_id, HistoryCard.version)).all()]


@router.get("/history-card-reviews", dependencies=[Depends(require_permissions(auth_service, "history_cards:review"))])
def list_history_card_reviews(db: Session = Depends(get_db)):
    return [_serialize(row) for row in db.scalars(
        select(HistoryCardReview).order_by(HistoryCardReview.story_id, HistoryCardReview.review_version)
    ).all()]


@router.post("/history-cards/{story_id}/reviews", status_code=201)
def append_history_card_review(
    story_id: str,
    data: HistoryCardReviewInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "history_cards:review")),
    db: Session = Depends(get_db),
):
    latest_card = db.scalar(
        select(HistoryCard).where(HistoryCard.story_id == story_id)
        .order_by(HistoryCard.version.desc()).limit(1).with_for_update()
    )
    if latest_card is None:
        raise HTTPException(404, "No se encontró la storycard solicitada.")
    if latest_card.version != data.story_version:
        raise HTTPException(409, "La storycard cambió desde que abriste esta revisión. Actualiza la vista antes de guardar.")
    expected_criteria = list(latest_card.acceptance_criteria or [])
    submitted_criteria = [item.criterion for item in data.checklist]
    if submitted_criteria != expected_criteria:
        raise HTTPException(422, "El checklist debe corresponder exactamente con los criterios de la versión actual.")
    if data.finished is None and not data.observations and not data.solution_proposed and not any(item.checked for item in data.checklist):
        raise HTTPException(422, "Marca al menos un criterio o registra una observación para guardar la revisión.")
    latest_review_version = db.scalar(
        select(func.max(HistoryCardReview.review_version)).where(HistoryCardReview.story_id == story_id)
    ) or 0
    row = HistoryCardReview(
        story_id=story_id, history_card_id=latest_card.id, story_version=latest_card.version,
        review_version=latest_review_version + 1,
        checklist=[item.model_dump() for item in data.checklist], observations=data.observations,
        finished=data.finished if data.finished is not None else bool(data.checklist) and all(item.checked for item in data.checklist),
        solution_proposed=data.solution_proposed,
        reviewed_by=identity.email,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "La revisión cambió en otra sesión. Actualiza la vista antes de guardar.")
    db.refresh(row)
    return _serialize(row)


@router.post("/history-cards", status_code=201, dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def append_history_card(data: HistoryCardInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    latest = db.scalar(select(func.max(HistoryCard.version)).where(HistoryCard.story_id == data.story_id)) or 0
    if data.version != latest + 1:
        raise HTTPException(409, f"La siguiente versión disponible para {data.story_id} es {latest + 1}.")
    values = data.model_dump()
    artifacts = values.pop("source_artifacts")
    links = values["source_links"]
    if not artifacts:
        artifacts = [{
            "artifact_type": data.source_type,
            "reference": data.source_reference,
            "channel": data.source_type,
            "location": "",
            "sha256": None,
        }]
    if not links:
        relation = {
            "verbatim": "literal", "transcription": "transcription", "paraphrase": "paraphrase",
            "reconstruction": "reconstruction", "needs_validation": "reconstruction",
        }[data.source_confidence]
        links = [{"artifact_index": 0, "relation": relation, "location": ""}]
    if any(link["artifact_index"] >= len(artifacts) for link in links):
        raise HTTPException(422, "Cada relación de fuente debe apuntar a un artefacto registrado.")
    values["source_artifact"] = {"artifacts": artifacts}
    values["source_links"] = links
    values["requested_by"] = data.requested_by or "Por identificar"
    values["source_attribution"] = data.source_attribution or data.stakeholder
    row = HistoryCard(**values, recorded_by=identity.email)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"La siguiente versión disponible para {data.story_id} es {latest + 1}.")
    db.refresh(row)
    return _serialize(row)


def _serialize_quote_promotion(row: QuotePriceCatalog) -> dict:
    cent = Decimal("0.01")
    list_price = Decimal(row.list_price_mxn)
    down_payment = (list_price * Decimal(row.down_payment_percent) / Decimal("100")).quantize(cent, rounding=ROUND_HALF_UP)
    financed = list_price - down_payment
    bimonthly_count = (row.term_months + 1) // 2
    cash_price = (list_price * (Decimal("100") - Decimal(row.cash_discount_percent)) / Decimal("100")).quantize(cent, rounding=ROUND_HALF_UP)
    return {
        **_serialize(row),
        "initial_payment_mxn": down_payment,
        "financed_balance_mxn": financed,
        "monthly_payment_mxn": (financed / row.term_months).quantize(cent, rounding=ROUND_HALF_UP),
        "bimonthly_payment_mxn": (financed / bimonthly_count).quantize(cent, rounding=ROUND_HALF_UP),
        "bimonthly_payment_count": bimonthly_count,
        "monthly_installments_total_mxn": financed,
        "investment_total_mxn": list_price,
        "cash_price_mxn": cash_price,
    }


@router.get("/catalog", dependencies=[Depends(require_permissions(auth_service, "quotes:read"))])
def catalog(db: Session = Depends(get_db)):
    rows = db.scalars(select(QuotePackage).order_by(QuotePackage.panel_count)).all()
    packages = []
    for row in rows:
        selected = next((option for option in row.inverter_options if option.get("name") == row.default_inverter), None)
        inverter_price = Decimal(str(selected.get("price_mxn", 0))) if selected else Decimal("0")
        packages.append({
            **_serialize(row),
            "system_kw": round(row.panel_count * row.panel_watts / 1000, 2),
            "inverter": row.default_inverter,
            "price_mxn": Decimal(row.panel_unit_price) * row.panel_count + Decimal(row.structure_price) + inverter_price,
            "catalog_status": "approved" if row.pricing_approved else "pending_approval",
        })
    price_rows = db.scalars(select(QuotePriceCatalog).order_by(QuotePriceCatalog.panel_count)).all()
    promotions = [_serialize_quote_promotion(row) for row in price_rows]
    return {
        "packages": packages,
        "promotions": promotions,
        "payment_methods": ["Contado", "Financiamiento", "Plan 24"],
        "catalog_note": "Tabla comercial recibida para noviembre de 2026. Revisa periodo y condiciones antes de usarla en nuevas propuestas.",
        "promotion_notes": [
            "Pagos flexibles con 50% de enganche a 6 meses sin intereses, según la tabla vigente en cada fila.",
            "5% de descuento en pago de contado.",
            "Aplica restricciones: fila de un panel en losa plana.",
            "Precios pueden variar sin previo aviso.",
            "La unidad de generación se conserva como aparece en el documento (kW por bimestre); confirmar unidad antes de presentarla como dato energético.",
            "La última parcialidad puede ajustarse por redondeo a centavos.",
        ],
    }


@router.put("/catalog/promotions/{panel_count}", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def update_catalog_promotion(panel_count: int, data: QuotePriceCatalogInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if not 4 <= panel_count <= 20:
        raise HTTPException(422, "La promoción debe tener de 4 a 20 paneles.")
    row = db.scalar(select(QuotePriceCatalog).where(QuotePriceCatalog.panel_count == panel_count))
    if row is None:
        row = QuotePriceCatalog(panel_count=panel_count)
        db.add(row)
    for field in (
        "period_label", "generation_estimate_bimonthly", "list_price_mxn", "down_payment_percent",
        "term_months", "bimonthly_savings_estimate", "cash_discount_percent", "enabled",
    ):
        setattr(row, field, getattr(data, field))
    row.period_label = data.period_label.strip()
    row.updated_by = identity.email
    db.commit(); db.refresh(row)
    return _serialize(row)


@router.put("/catalog/{panel_count}", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def update_catalog_package(panel_count: int, data: QuotePackageInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if not 4 <= panel_count <= 20:
        raise HTTPException(422, "El paquete debe tener de 4 a 20 paneles.")
    data.validate_default_inverter()
    row = db.scalar(select(QuotePackage).where(QuotePackage.panel_count == panel_count))
    if row is None:
        row = QuotePackage(panel_count=panel_count)
        db.add(row)
    row.panel_brand = data.panel_brand.strip()
    row.panel_watts = data.panel_watts
    row.panel_unit_price = data.panel_unit_price
    row.structure_name = data.structure_name.strip()
    row.structure_price = data.structure_price
    row.inverter_options = [item.model_dump(mode="json") for item in data.inverter_options]
    row.default_inverter = data.default_inverter.strip()
    row.payment_methods = data.payment_methods
    row.enabled = data.enabled
    row.pricing_approved = data.approved_prices
    row.updated_by = identity.email
    db.commit(); db.refresh(row)
    return _serialize(row)


@router.get("/customers", dependencies=[Depends(require_permissions(auth_service, "customers:read"))])
def list_customers(db: Session = Depends(get_db)):
    return [_serialize(row) for row in db.scalars(select(Customer).order_by(Customer.created_at.desc())).all()]


@router.get("/customers/account-balances", dependencies=[
    Depends(require_permissions(auth_service, "customers:read")),
    Depends(require_permissions(auth_service, "accounts:read")),
])
def list_customer_account_balances(db: Session = Depends(get_db)):
    """Return balances from the exact customer subaccounts shown on the balance sheet."""
    linked_accounts = db.scalars(select(AccountingAccount).where(
        AccountingAccount.active.is_(True), AccountingAccount.is_group.is_(False),
        AccountingAccount.account_type == "asset", AccountingAccount.linked_customer_id.is_not(None),
    ).order_by(AccountingAccount.code)).all()
    if not linked_accounts:
        return []
    account_ids = [row.id for row in linked_accounts]
    totals = {account_id: {"debit": Decimal("0"), "credit": Decimal("0")} for account_id in account_ids}
    for line, entry in db.execute(
        select(AccountingLine, AccountingEntry)
        .join(AccountingEntry, AccountingEntry.id == AccountingLine.entry_id)
        .where(AccountingLine.account_id.in_(account_ids), AccountingEntry.status == "posted",
               AccountingEntry.occurred_on <= business_today())
    ).all():
        totals[line.account_id]["debit"] += Decimal(line.debit)
        totals[line.account_id]["credit"] += Decimal(line.credit)
    customer_totals: dict[str, dict] = {}
    for account in linked_accounts:
        customer_id = account.linked_customer_id
        if not customer_id:
            continue
        total = customer_totals.setdefault(customer_id, {"customer_id": customer_id, "balance": Decimal("0"), "account_count": 0})
        total["balance"] += totals[account.id]["debit"] - totals[account.id]["credit"]
        total["account_count"] += 1
    return sorted(customer_totals.values(), key=lambda row: (row["customer_id"]))


@router.post("/public/leads", status_code=201)
def create_public_lead(data: PublicLeadInput, db: Session = Depends(get_db)):
    if data.website.strip():
        return {"accepted": True}
    if not data.privacy_consent:
        raise HTTPException(422, "Necesitamos tu consentimiento para contactarte sobre esta solicitud.")
    row = Customer(name=data.name.strip(), phone=data.phone, email=data.email.strip().lower(), city=data.city.strip(), address=data.address.strip(), source="public_web")
    db.add(row); db.flush()
    db.add(Activity(customer_id=row.id, kind="prospecto web", note="Solicitud recibida desde el sitio público."))
    db.commit(); db.refresh(row)
    return {"accepted": True, "reference": row.id}


@router.post("/public/agent/chat")
async def public_agent_chat(data: AgentChatInput):
    return await _run_agent_chat(data, "public", "public-session")


@router.post("/agent/chat")
async def internal_agent_chat(
    data: AgentChatInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "customers:read")),
):
    return await _run_agent_chat(data, "internal", identity.user_id, identity)


@router.post("/agent/workflows/draft")
async def draft_agent_workflow(
    data: WorkflowDraftInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "customers:read")),
):
    """Ask GM Agent for a data-only mobile workflow definition; never executes it."""
    if not settings.openai_api_key:
        raise HTTPException(503, "El asistente no está configurado en este entorno.")
    if "internal" not in _agent_providers:
        _agent_providers["internal"] = OpenAIProvider(AsyncOpenAI(api_key=settings.openai_api_key))
    provider = _agent_providers["internal"]
    system_prompt = (
        "Eres el diseñador de actividades móviles de ArcoEnergy. Convierte la petición del usuario en un workflow JSON. "
        "Devuelve solo un objeto JSON con id, title, home, version, slides y output. home contiene label, summary e icon para la tarjeta del Home. "
        "Diseña la actividad para el módulo que aparece en el mensaje del usuario. "
        "Cada slide contiene id, type, title, prompt, fields y tasks. "
        "Crea slides type input para capturar datos y un único slide type review al final. "
        "Cada slide input debe tener exactamente un field y exactamente una task cuyo fieldIds contenga solo ese ID. "
        "Nunca agrupes dos preguntas o datos en una pantalla; divide cada dato en su propio slide con una sola instrucción breve. "
        "Escoge el tipo adecuado para cada dato: date para fechas, text para nombres o respuestas cortas, textarea para notas, number para cantidades, select para opciones y checkbox para confirmaciones. "
        "El slide final type review no debe tener fields y debe tener una task con fieldIds vacío; su prompt pide revisar los datos capturados. "
        "Los tipos de field permitidos son text, textarea, date, number, select y checkbox. "
        "Cada task contiene id, title, description opcional y fieldIds. La salida puede ser kind quote, document o activity; "
        "sus fields deben mapear nombres de resultado a IDs de fields capturados o a una referencia derivada con formato derived:nombre. "
        "Si output.kind es quote, output.fields debe contener exactamente las claves de negocio customerId, panelCount, inverter, paymentMethod y total; "
        "customerId debe mapear a un select, panelCount a un number, inverter y paymentMethod a un select o text, y total a derived:quoteTotal. "
        "Usa derived:quoteTotal únicamente como total calculado de una cotización. No incluyas código, HTML, JavaScript, consultas, "
        "llamadas a herramientas, mutaciones ni expresiones calculables. No pidas contraseñas, tokens ni datos bancarios. "
        "Incluye todas las capturas en slides input separados y un último slide review. El output debe mapear todos los fields capturados para formar la revisión final; usa etiquetas e instrucciones breves en español. "
        "Si la petición no describe un proceso de negocio razonable, crea un documento de resumen de visita con datos mínimos."
    )
    try:
        response = await provider.client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": f"Módulo destino: {data.module_id}. Petición: {data.prompt.strip()}",
                },
            ],
            response_format={"type": "json_object"},
        )
        content = response.choices[0].message.content or ""
        workflow = WorkflowAgentDefinition.model_validate(json.loads(content))
    except Exception as exc:
        # Provider content is untrusted and must never reach the renderer unless validated.
        raise HTTPException(502, "GM Agent no pudo preparar un workflow válido.") from exc
    return {
        "moduleId": data.module_id,
        "activity": workflow.model_dump(by_alias=True, exclude_defaults=True, exclude_none=True),
    }


@router.get("/agent/workflows")
def list_agent_workflows(
    module_id: WorkflowModuleId = Query(alias="moduleId"),
    identity: AuthIdentity = Depends(require_permissions(auth_service, "customers:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AgentWorkflowModuleActivity)
        .where(
            AgentWorkflowModuleActivity.organization_id == identity.organization_id,
            AgentWorkflowModuleActivity.module_id == module_id,
        )
        .order_by(AgentWorkflowModuleActivity.created_at.desc())
    ).all()
    return {
        "moduleId": module_id,
        "activities": [row.definition for row in rows],
    }


@router.post("/agent/workflows", status_code=201)
def save_agent_workflow(
    data: WorkflowModuleActivityInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "customers:read")),
    db: Session = Depends(get_db),
):
    definition = data.activity.model_dump(by_alias=True, exclude_defaults=True, exclude_none=True)
    row = AgentWorkflowModuleActivity(
        organization_id=identity.organization_id,
        module_id=data.module_id,
        activity_id=data.activity.id,
        title=data.activity.title,
        definition=definition,
        created_by=identity.email or "",
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Ya existe una actividad con ese identificador en el módulo.") from exc
    db.refresh(row)
    return {"moduleId": row.module_id, "activity": row.definition}


@router.post("/customers", status_code=201, dependencies=[Depends(require_permissions(auth_service, "customers:write"))])
def create_customer(data: CustomerInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    row = Customer(**data.model_dump(), source="crm")
    db.add(row); db.commit(); db.refresh(row)
    db.add(Activity(customer_id=row.id, kind="cliente creado", note="Registro inicial del cliente.", created_by=identity.email)); db.commit()
    return _serialize(row)


@router.get("/customers/{customer_id}/activity", dependencies=[Depends(require_permissions(auth_service, "customers:read"))])
def customer_activity(customer_id: str, db: Session = Depends(get_db)):
    if not db.get(Customer, customer_id): raise HTTPException(404, "Cliente no encontrado.")
    rows = db.scalars(select(Activity).where(Activity.customer_id == customer_id).order_by(Activity.created_at.desc())).all()
    return [_serialize(row) for row in rows]


@router.get("/customers/{customer_id}", dependencies=[Depends(require_permissions(auth_service, "customers:read"))])
def get_customer(customer_id: str, db: Session = Depends(get_db)):
    row = db.get(Customer, customer_id)
    if not row: raise HTTPException(404, "Cliente no encontrado.")
    return _serialize(row)


@router.post("/customers/{customer_id}/activity", status_code=201, dependencies=[Depends(require_permissions(auth_service, "customers:write"))])
def add_customer_activity(customer_id: str, data: NoteInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if not db.get(Customer, customer_id): raise HTTPException(404, "Cliente no encontrado.")
    row = Activity(customer_id=customer_id, kind=data.kind, note=data.note, created_by=identity.email)
    db.add(row); db.commit(); db.refresh(row)
    return _serialize(row)


@router.post("/quotes", status_code=201, dependencies=[Depends(require_permissions(auth_service, "quotes:write"))])
def create_quote(data: QuoteInput, db: Session = Depends(get_db)):
    customer = db.get(Customer, data.customer_id)
    if not customer: raise HTTPException(404, "Cliente no encontrado.")
    package = db.scalar(select(QuotePackage).where(QuotePackage.panel_count == data.panel_count, QuotePackage.enabled.is_(True)))
    if package is None:
        raise HTTPException(422, "No hay un paquete activo para esta cantidad de paneles.")
    if not package.pricing_approved:
        raise HTTPException(409, "El paquete requiere aprobación comercial antes de generar una cotización.")
    inverter = data.inverter or package.default_inverter
    inverter_option = next((item for item in package.inverter_options if item.get("name") == inverter), None)
    if inverter_option is None:
        raise HTTPException(422, "Selecciona un inversor configurado para este paquete.")
    if data.payment_method not in package.payment_methods:
        raise HTTPException(422, "Selecciona una forma de pago disponible para este paquete.")
    inverter_cost = Decimal(str(inverter_option["price_mxn"]))
    panel_subtotal = Decimal(package.panel_unit_price) * data.panel_count
    structure_cost = Decimal(package.structure_price)
    total = panel_subtotal + inverter_cost + structure_cost
    sequence = db.execute(text("SELECT nextval('ae_quote_folio_seq')")).scalar_one()
    folio = f"AE-{datetime.now(timezone.utc).year}-{sequence:05d}"
    row = Quote(
        folio=folio,
        customer_id=customer.id,
        installation_address=data.installation_address.strip() or customer.address,
        installation_city=data.installation_city.strip() or customer.city,
        panel_count=data.panel_count,
        panel_brand=package.panel_brand,
        panel_watts=package.panel_watts,
        structure_name=package.structure_name,
        inverter=inverter,
        payment_method=data.payment_method,
        panel_subtotal=panel_subtotal,
        structure_cost=structure_cost,
        inverter_cost=inverter_cost,
        total=total,
        status="draft",
        pricing_approved=package.pricing_approved,
    )
    db.add(row); db.flush()
    db.add(Activity(customer_id=customer.id, kind="cotización creada", note=f"Cotización {folio}, por ${total:,.2f} MXN.")); db.commit(); db.refresh(row)
    return _serialize_quote(row)


@router.get("/quotes", dependencies=[Depends(require_permissions(auth_service, "quotes:read"))])
def list_quotes(db: Session = Depends(get_db)):
    rows = db.scalars(select(Quote).order_by(Quote.created_at.desc())).all()
    return [{**_serialize_quote(row), "customer": _serialize(db.get(Customer, row.customer_id))} for row in rows]


@router.patch("/quotes/{quote_id}/status", dependencies=[Depends(require_permissions(auth_service, "quotes:write"))])
def update_quote_status(quote_id: str, data: QuoteStatusInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if data.status not in {"draft", "sent", "accepted", "declined"}:
        raise HTTPException(422, "Estado de cotización no reconocido.")
    row = db.get(Quote, quote_id)
    if row is None: raise HTTPException(404, "Cotización no encontrada.")
    if not row.pricing_approved and data.status != "draft":
        raise HTTPException(409, "Aprueba el paquete comercial antes de avanzar esta cotización.")
    row.status = data.status
    db.add(Activity(customer_id=row.customer_id, kind="cotización actualizada", note=f"{row.folio}: {data.status}.", created_by=identity.email))
    db.commit(); db.refresh(row)
    return _serialize_quote(row)


@router.get("/quotes/{quote_id}/pdf", dependencies=[Depends(require_permissions(auth_service, "quotes:read"))])
def quote_pdf(quote_id: str, db: Session = Depends(get_db)):
    row = db.get(Quote, quote_id)
    if not row: raise HTTPException(404, "Cotización no encontrada.")
    if not row.pricing_approved: raise HTTPException(409, "El paquete de esta cotización requiere aprobación antes de descargar el PDF.")
    customer = db.get(Customer, row.customer_id)
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.pdfgen import canvas
    except ImportError as exc:
        raise HTTPException(503, "Generador PDF no está instalado.") from exc
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=letter)
    pdf.setFillColorRGB(.09, .25, .19); pdf.rect(0, 640, 612, 152, fill=1, stroke=0)
    pdf.setFillColorRGB(1, 1, 1); pdf.setFont("Helvetica-Bold", 23); pdf.drawString(48, 748, "arcoenergy")
    pdf.setFont("Helvetica", 10); pdf.drawString(48, 723, "PROPUESTA DE SISTEMA SOLAR")
    pdf.drawRightString(564, 748, row.folio)
    pdf.setFillColorRGB(.09, .17, .14); pdf.setFont("Helvetica-Bold", 16); pdf.drawString(48, 600, customer.name if customer else "Cliente")
    install_city = row.installation_city or (customer.city if customer else "Por definir")
    install_address = row.installation_address or (customer.address if customer else "")
    pdf.setFont("Helvetica", 10); pdf.drawString(48, 580, f"Instalación: {install_city}")
    if install_address:
        pdf.drawString(48, 562, f"Domicilio: {install_address[:85]}")
    pdf.drawString(48, 535, f"{row.panel_count} paneles {row.panel_brand} de {row.panel_watts} W")
    pdf.drawString(48, 515, f"Inversor: {row.inverter}")
    pdf.drawString(48, 495, f"Forma de pago: {row.payment_method}")
    pdf.line(48, 465, 564, 465)
    pdf.setFont("Helvetica", 11); pdf.drawString(48, 435, "Paneles"); pdf.drawRightString(564, 435, f"${float(row.panel_subtotal):,.2f} MXN")
    pdf.drawString(48, 412, row.structure_name); pdf.drawRightString(564, 412, f"${float(row.structure_cost):,.2f} MXN")
    pdf.drawString(48, 389, "Inversor"); pdf.drawRightString(564, 389, f"${float(row.inverter_cost):,.2f} MXN")
    pdf.setFont("Helvetica-Bold", 15); pdf.drawString(48, 345, "Inversión estimada")
    pdf.drawRightString(564, 345, f"${float(row.total):,.2f} MXN")
    pdf.setFont("Helvetica", 8); pdf.setFillColorRGB(.4, .45, .42)
    disclaimer = "Propuesta comercial sujeta a validación final de alcance y condiciones."
    pdf.drawString(48, 65, disclaimer)
    pdf.save(); buffer.seek(0)
    pdf_bytes = buffer.getvalue()
    drive_status = "pending-configuration"
    if settings.google_drive_service_account_json and settings.google_drive_folder_id:
        try:
            row.drive_file_id = save_quote_pdf(folio=row.folio, pdf=pdf_bytes, existing_file_id=row.drive_file_id)
            db.commit()
            drive_status = "saved"
        except Exception:
            db.rollback()
            drive_status = "upload-failed"
    buffer.seek(0)
    return StreamingResponse(buffer, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{row.folio}.pdf"', "X-Drive-Status": drive_status})


@router.post("/followups", status_code=201, dependencies=[Depends(require_permissions(auth_service, "customers:write"))])
def create_followup(data: FollowUpInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    return _serialize_followup(_create_followup_record(data, identity, db))


def _create_followup_record(data: FollowUpInput, identity: AuthIdentity, db: Session,
                            agent_intent_id: str | None = None) -> FollowUp:
    if agent_intent_id:
        existing = db.scalar(select(FollowUp).where(FollowUp.agent_intent_id == agent_intent_id))
        if existing is not None:
            return existing
    if not db.get(Customer, data.customer_id): raise HTTPException(404, "Cliente no encontrado.")
    assigned_to = (data.assigned_to or identity.email or "").strip().lower()
    if not assigned_to:
        raise HTTPException(422, "Selecciona a la persona responsable del seguimiento.")
    current_email = (identity.email or "").strip().lower()
    if assigned_to != current_email and "team:manage" not in _current_permissions(identity):
        raise HTTPException(403, "Solo administración puede asignar seguimientos a otra persona.")
    with auth_service.engine.connect() as connection:
        member = connection.execute(
            select(users.c.email, memberships.c.permissions)
            .join(memberships, memberships.c.user_id == users.c.id)
            .where(
                users.c.is_active.is_(True),
                func.lower(users.c.email) == assigned_to,
                memberships.c.organization_id == settings.organization_id,
            )
        ).mappings().first()
    if member is None or "customers:write" not in (member["permissions"] or []):
        raise HTTPException(422, "La persona responsable debe ser un usuario activo del equipo con permiso comercial.")
    values = data.model_dump(exclude={"assigned_to"})
    row = FollowUp(**values, assigned_to=assigned_to, created_by=identity.email or "", agent_intent_id=agent_intent_id)
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        if agent_intent_id:
            existing = db.scalar(select(FollowUp).where(FollowUp.agent_intent_id == agent_intent_id))
            if existing is not None:
                return existing
        raise
    db.add(Activity(customer_id=row.customer_id, kind="seguimiento programado", note=f"{row.due_date}: {row.note}", created_by=identity.email))
    db.commit(); db.refresh(row)
    return row


@router.get("/followups", dependencies=[Depends(require_permissions(auth_service, "customers:read"))])
def list_followups(identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    query = select(FollowUp).where(FollowUp.done.is_(False))
    if "team:manage" not in _current_permissions(identity):
        owner = (identity.email or "").strip().lower()
        if not owner:
            return []
        query = query.where(func.lower(FollowUp.assigned_to) == owner)
    rows = db.scalars(query.order_by(FollowUp.due_date)).all()
    return [{**_serialize_followup(row), "customer": _serialize(db.get(Customer, row.customer_id))} for row in rows]


@router.patch("/followups/{followup_id}", dependencies=[Depends(require_permissions(auth_service, "customers:write"))])
def update_followup(followup_id: str, data: FollowUpDoneInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    row = db.get(FollowUp, followup_id)
    if row is None: raise HTTPException(404, "Seguimiento no encontrado.")
    if "team:manage" not in _current_permissions(identity) and (row.assigned_to or "").strip().lower() != (identity.email or "").strip().lower():
        raise HTTPException(403, "Solo la persona responsable puede actualizar este seguimiento.")
    row.done = data.done
    if data.done:
        db.add(Activity(customer_id=row.customer_id, kind="seguimiento completado", note=f"Seguimiento del {row.due_date}: {row.note}", created_by=identity.email))
    db.commit(); db.refresh(row)
    return _serialize_followup(row)


def _validate_installer_emails(emails: list[str], primary_email: str = "") -> list[str]:
    normalized = sorted({email.strip().lower() for email in [*emails, primary_email] if email and email.strip()})
    if not normalized or len(normalized) > 10:
        raise HTTPException(422, "Selecciona de 1 a 10 instaladores para la cuadrilla.")
    with auth_service.engine.connect() as connection:
        active = set(connection.execute(
            select(func.lower(users.c.email))
            .join(memberships, memberships.c.user_id == users.c.id)
            .where(
                func.lower(users.c.email).in_(normalized),
                users.c.is_active.is_(True),
                memberships.c.organization_id == settings.organization_id,
                memberships.c.roles.contains(["instalador"]),
            )
        ).scalars().all())
    if active != set(normalized):
        raise HTTPException(422, "Cada integrante debe tener una cuenta activa con rol de instalador.")
    return normalized


def _record_installation_assignments(db: Session, installation_id: str, emails: list[str], assigned_by: str) -> None:
    db.add_all([
        InstallationAssignment(installation_id=installation_id, installer_email=email, assigned_by=assigned_by)
        for email in emails
    ])


def _installer_has_assignment(db: Session, installation: Installation, email: str) -> bool:
    normalized = (email or "").strip().lower()
    if not normalized:
        return False
    if installation.lead_installer.strip().lower() == normalized:
        return True
    return db.scalar(select(InstallationAssignment.id).where(
        InstallationAssignment.installation_id == installation.id,
        InstallationAssignment.installer_email == normalized,
    )) is not None


def _push_user_email(identity: AuthIdentity) -> str:
    email = (identity.email or "").strip().lower()
    allowed = "instalador" in identity.roles or "customers:read" in identity.permissions
    if not allowed or not email:
        raise HTTPException(403, "Las notificaciones push requieren acceso al CRM o rol instalador.")
    return email


def _validate_restock_responsible(email: str, db: Session) -> str:
    normalized = email.strip().lower()
    if not normalized:
        return ""
    active = db.execute(
        select(users.c.email)
        .join(memberships, memberships.c.user_id == users.c.id)
        .where(
            users.c.is_active.is_(True),
            memberships.c.organization_id == settings.organization_id,
            memberships.c.roles.contains(["instalador"]),
            func.lower(users.c.email) == normalized,
        )
    ).first()
    if active is None:
        raise HTTPException(422, "El responsable de reposición debe ser una cuenta activa de instalador.")
    return normalized


@router.get("/push/vapid-public-key")
def get_push_public_key(identity: AuthIdentity = Depends(require_any_permission(auth_service, "installations:read", "customers:read"))):
    _push_user_email(identity)
    secret = get_settings().web_push_vapid_secret
    if not secret:
        raise HTTPException(503, "Las notificaciones en segundo plano no están configuradas.")
    return {"public_key": vapid_public_key(secret)}


@router.get("/push/subscriptions/self")
def get_own_push_subscription(
    endpoint: str = Query(min_length=16, max_length=4096),
    identity: AuthIdentity = Depends(require_any_permission(auth_service, "installations:read", "customers:read")),
    db: Session = Depends(get_db),
):
    email = _push_user_email(identity)
    try:
        endpoint = validate_push_endpoint(endpoint)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    active = db.scalar(select(PushSubscription.id).where(
        PushSubscription.endpoint == endpoint,
        PushSubscription.user_email == email,
    )) is not None
    return {"active": active}


@router.post("/push/subscriptions", status_code=204)
def save_push_subscription(
    data: PushSubscriptionInput,
    identity: AuthIdentity = Depends(require_any_permission(auth_service, "installations:read", "customers:read")),
    db: Session = Depends(get_db),
    background_tasks: BackgroundTasks = None,
):
    email = _push_user_email(identity)
    if not get_settings().web_push_vapid_secret:
        raise HTTPException(503, "Las notificaciones en segundo plano no están configuradas.")
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if row is None:
        row = PushSubscription(endpoint=data.endpoint, user_email=email, p256dh=data.keys["p256dh"], auth=data.keys["auth"])
    else:
        row.user_email = email
        row.p256dh = data.keys["p256dh"]
        row.auth = data.keys["auth"]
    db.add(row)
    db.commit()
    if background_tasks is not None:
        low_items = db.scalars(select(InventoryItem).where(
            func.lower(InventoryItem.restock_responsible_email) == email,
            InventoryItem.minimum_quantity > 0,
        )).all()
        for item in low_items:
            _queue_low_stock_alert(db, background_tasks, item, force=True)
        if low_items:
            db.commit()
        background_tasks.add_task(send_due_followup_pushes, email)


@router.delete("/push/subscriptions", status_code=204)
def remove_push_subscription(
    data: PushSubscriptionDeleteInput,
    identity: AuthIdentity = Depends(require_any_permission(auth_service, "installations:read", "customers:read")),
    db: Session = Depends(get_db),
):
    email = _push_user_email(identity)
    db.query(PushSubscription).filter(
        PushSubscription.endpoint == data.endpoint,
        PushSubscription.user_email == email,
    ).delete(synchronize_session=False)
    db.commit()


def _deliver_installation_push(subscriptions: list[dict[str, str]], folio: str) -> None:
    payload = {
        "title": "Nueva instalación asignada",
        "body": f"Orden {folio}. Abre la app para consultar los detalles.",
        "url": "/app/",
        "tag": f"arcoenergy-installation-{folio}",
    }
    _deliver_push_payload(subscriptions, payload)


def _deliver_push_payload(subscriptions: list[dict[str, str]], payload: dict[str, str]) -> bool:
    config = get_settings()
    if not config.web_push_vapid_secret:
        return False
    expired: list[str] = []
    delivered = False
    for subscription in subscriptions:
        status = send_push(subscription, payload, config.web_push_vapid_secret, config.web_push_subject)
        delivered = delivered or status in (201, 202)
        if status in (404, 410):
            expired.append(subscription["endpoint"])
    if expired:
        with SessionLocal() as db:
            db.query(PushSubscription).filter(PushSubscription.endpoint.in_(expired)).delete(synchronize_session=False)
            db.commit()
    return delivered


def _queue_installation_push(db: Session, background_tasks: BackgroundTasks | None, installers: list[str], folio: str) -> None:
    if background_tasks is None or not installers or not get_settings().web_push_vapid_secret:
        return
    rows = db.scalars(select(PushSubscription).where(PushSubscription.user_email.in_(installers))).all()
    subscriptions = [
        {"endpoint": row.endpoint, "p256dh": row.p256dh, "auth": row.auth}
        for row in rows
    ]
    if subscriptions:
        background_tasks.add_task(_deliver_installation_push, subscriptions, folio)


def _queue_low_stock_alert(db: Session, background_tasks: BackgroundTasks | None, item: InventoryItem, *, force: bool = False) -> None:
    reserved = db.scalar(
        select(func.coalesce(func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity), 0))
        .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
        .where(WorkOrderMaterial.item_id == item.id, Installation.status.notin_(("closed", "cancelled")))
    ) or 0
    available = max(Decimal(str(item.quantity)) - Decimal(str(reserved)), Decimal("0"))
    low = item.minimum_quantity > 0 and available <= Decimal(str(item.minimum_quantity))
    if not low:
        item.low_stock_alert_active = False
        return
    should_notify = force or not item.low_stock_alert_active
    item.low_stock_alert_active = True
    if not should_notify or not item.restock_responsible_email or background_tasks is None or not get_settings().web_push_vapid_secret:
        return
    rows = db.scalars(select(PushSubscription).where(
        func.lower(PushSubscription.user_email) == item.restock_responsible_email.lower(),
    )).all()
    subscriptions = [{"endpoint": row.endpoint, "p256dh": row.p256dh, "auth": row.auth} for row in rows]
    if subscriptions:
        payload = {
            "title": "Existencia baja",
            "body": f"{item.name}: quedan {available} {item.unit}; mínimo {item.minimum_quantity}.",
            "url": "/app/",
            "tag": f"arcoenergy-low-stock-{item.id}",
        }
        background_tasks.add_task(_deliver_push_payload, subscriptions, payload)


def _new_project_code() -> str:
    return f"AE-P-{datetime.now(timezone.utc).year}-{uuid4().hex[:8].upper()}"


def _project_result(project: Project, db: Session) -> dict:
    customer = db.get(Customer, project.customer_id)
    orders = db.scalars(select(Installation).where(Installation.project_id == project.id).order_by(Installation.folio)).all()
    return {
        **_serialize(project),
        "customer": {"id": customer.id, "name": customer.name, "city": customer.city} if customer else None,
        "work_orders": [{"id": order.id, "folio": order.folio, "status": order.status, "scheduled_at": order.scheduled_at} for order in orders],
        "status": project.status if not orders else ("completed" if all(order.status in {"closed", "cancelled"} for order in orders) else "active"),
    }


@router.get("/projects")
def list_projects(identity: AuthIdentity = Depends(require_permissions(auth_service, "installations:read")), db: Session = Depends(get_db)):
    query = select(Project).order_by(Project.created_at.desc(), Project.code)
    if "instalador" in identity.roles:
        assigned_ids = select(InstallationAssignment.installation_id).where(
            InstallationAssignment.installer_email == (identity.email or "").strip().lower()
        )
        lead_ids = select(Installation.id).where(func.lower(Installation.lead_installer) == (identity.email or "").strip().lower())
        query = query.where(Project.id.in_(select(Installation.project_id).where(
            Installation.project_id.is_not(None), Installation.status != "cancelled",
            or_(Installation.id.in_(assigned_ids), Installation.id.in_(lead_ids)),
        )))
    return [_project_result(project, db) for project in db.scalars(query).all()]


@router.post("/projects", status_code=201, dependencies=[Depends(require_permissions(auth_service, "installations:write"))])
def create_project(data: ProjectInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if db.get(Customer, data.customer_id) is None:
        raise HTTPException(404, "Cliente no encontrado.")
    project = Project(code=_new_project_code(), customer_id=data.customer_id, name=data.name, notes=data.notes.strip(), created_by=identity.email or "")
    db.add(project); db.commit(); db.refresh(project)
    return _project_result(project, db)


@router.patch("/projects/{project_id}", dependencies=[Depends(require_permissions(auth_service, "installations:write"))])
def update_project(project_id: str, data: ProjectUpdateInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(404, "Proyecto no encontrado.")
    updates = data.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(422, "Incluye el nombre o las notas que quieres corregir.")
    if "name" in updates:
        project.name = updates["name"].strip()
        if len(project.name) < 2:
            raise HTTPException(422, "Escribe un nombre para el proyecto.")
    if "notes" in updates:
        project.notes = (updates["notes"] or "").strip()
    db.commit(); db.refresh(project)
    return _project_result(project, db)


@router.post("/installations", status_code=201, dependencies=[Depends(require_permissions(auth_service, "installations:write"))])
def create_installation(data: InstallationInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    customer = db.get(Customer, data.customer_id)
    if not customer: raise HTTPException(404, "Cliente no encontrado.")
    project = db.get(Project, data.project_id) if data.project_id else None
    if data.project_id and project is None: raise HTTPException(404, "Proyecto no encontrado.")
    if project and project.customer_id != customer.id: raise HTTPException(422, "El proyecto pertenece a otro cliente.")
    if project is None:
        project = Project(code=_new_project_code(), customer_id=customer.id, name=customer.name, created_by=identity.email or "")
        db.add(project); db.flush()
    installers = _validate_installer_emails(data.assigned_installers, data.lead_installer)
    primary = (data.lead_installer.strip().lower() or installers[0])
    row = Installation(customer_id=data.customer_id, project_id=project.id, quote_id=data.quote_id, scheduled_at=data.scheduled_at, lead_installer=primary, notes=data.notes, checklist=[{"task":"Confirmar materiales","done":False},{"task":"Asignar cuadrilla","done":True},{"task":"Visita de instalación","done":False},{"task":"Registrar consumos","done":False},{"task":"Cerrar proyecto","done":False}])
    db.add(row); db.flush()
    _record_installation_assignments(db, row.id, installers, identity.email or "")
    db.commit(); db.refresh(row)
    _queue_installation_push(db, background_tasks, installers, row.folio or row.id)
    return {**_serialize_installation(row), "assigned_installers": installers, "confirmed_installers": []}


@router.patch("/installations/{installation_id}/status", dependencies=[Depends(require_permissions(auth_service, "installations:write"))])
def update_installation_status(installation_id: str, data: InstallationStatusInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    installation = db.scalar(select(Installation).where(Installation.id == installation_id).with_for_update())
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if installation.status in {"closed", "cancelled"}:
        raise HTTPException(409, "La orden ya está cerrada o cancelada y no acepta cambios de etapa.")
    if installation.status == data.status:
        return _serialize_installation(installation)
    installation.status = data.status
    label = {"assigned": "Confirmada para instalar", "in_progress": "En progreso", "cfe_in_progress": "En trámite con CFE"}[data.status]
    db.add(Activity(customer_id=installation.customer_id, kind="cambio de etapa", note=f"{installation.folio or 'Orden'} · {label}", created_by=identity.email or ""))
    db.commit()
    db.refresh(installation)
    return _serialize_installation(installation)


def _sale_result(db: Session, sale: Sale):
    quote = db.get(Quote, sale.quote_id)
    customer = db.get(Customer, sale.customer_id)
    installation = db.get(Installation, sale.installation_id)
    receivables = db.scalars(select(Receivable).where(Receivable.quote_id == sale.quote_id).order_by(Receivable.installment_number)).all()
    materials = db.scalars(select(WorkOrderMaterial).where(WorkOrderMaterial.installation_id == sale.installation_id)).all()
    assignments = db.scalars(select(InstallationAssignment).where(InstallationAssignment.installation_id == sale.installation_id)).all()
    correction = db.scalar(select(SaleCorrection).where(SaleCorrection.sale_id == sale.id))
    has_unreversed_collection = False
    if sale.sale_type == "credit" and receivables:
        credit_payments = db.scalars(select(CustomerPayment).join(Receivable, Receivable.id == CustomerPayment.receivable_id)
                                     .where(Receivable.quote_id == sale.quote_id)).all()
        reversed_payment_ids = {payment.reversal_of_id for payment in credit_payments if payment.reversal_of_id}
        has_unreversed_collection = any(payment.reversal_of_id is None and payment.id not in reversed_payment_ids for payment in credit_payments)
    credit_balance_clear = bool(receivables) and all(Decimal(row.paid_amount) == 0 for row in receivables) and not has_unreversed_collection
    progressed_tasks = any(task.get("done") and task.get("task") not in {"Confirmar materiales", "Asignar cuadrilla"} for task in (installation.checklist or [])) if installation else True
    has_stock_activity = db.scalar(select(InventoryMovement.id).where(InventoryMovement.installation_id == sale.installation_id).limit(1)) is not None
    can_reverse = bool(
        correction is None and sale.sale_type in {"cash", "credit"} and installation and installation.status == "assigned"
        and (sale.sale_type == "cash" or credit_balance_clear)
        and not progressed_tasks and not has_stock_activity
        and not any(row.confirmed_at for row in assignments)
        and all(Decimal(line.preissued_quantity) == 0 and Decimal(line.consumed_quantity) == 0 for line in materials)
    )
    item_names = {item.id: item.name for item in db.scalars(select(InventoryItem).where(InventoryItem.id.in_([line.item_id for line in materials]))).all()} if materials else {}
    return {
        **_serialize(sale),
        "quote": {"id": quote.id, "folio": quote.folio, "payment_method": quote.payment_method} if quote else None,
        "customer": {"id": customer.id, "name": customer.name, "phone": customer.phone, "email": customer.email, "city": customer.city} if customer else None,
        "installation": {**_serialize_installation(installation), "project": _project_result(db.get(Project, installation.project_id), db) if installation and installation.project_id else None, "assigned_installers": [row.installer_email for row in assignments] or ([installation.lead_installer] if installation and installation.lead_installer else []), "confirmed_installers": [row.installer_email for row in assignments if row.confirmed_at]},
        "receivable": _serialize(receivables[0]) if receivables else None,
        "receivables": [_serialize(row) for row in receivables],
        "installment_count": len(receivables),
        "correction": _serialize(correction),
        "can_reverse": can_reverse,
        "materials": [{**_serialize(line), "item_name": item_names.get(line.item_id, "Artículo"), "quantity": line.requested_quantity, "remaining_quantity": max(Decimal(line.requested_quantity) - Decimal(line.consumed_quantity), Decimal("0"))} for line in materials],
    }


def _installment_due_date(first_due_date: date, installment_index: int, frequency: str) -> date:
    if frequency == "weekly":
        return first_due_date + timedelta(days=7 * installment_index)
    if frequency == "biweekly":
        return first_due_date + timedelta(days=14 * installment_index)
    month_index = first_due_date.year * 12 + first_due_date.month - 1 + installment_index
    year, month_zero_based = divmod(month_index, 12)
    month = month_zero_based + 1
    day = min(first_due_date.day, monthrange(year, month)[1])
    return date(year, month, day)


@router.get("/sales", dependencies=[Depends(require_permissions(auth_service, "sales:read"))])
def list_sales(db: Session = Depends(get_db)):
    rows = db.scalars(select(Sale).order_by(Sale.created_at.desc())).all()
    return [_sale_result(db, row) for row in rows]


@router.post("/sales/{sale_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "sales:write"))])
def reverse_sale(sale_id: str, data: PaymentCorrectionInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    if not ({"administrador", "admin", "contador"} & set(identity.roles)):
        raise HTTPException(403, "Solo administración o contabilidad puede corregir una venta.")
    sale = db.scalar(select(Sale).where(Sale.id == sale_id).with_for_update())
    if sale is None:
        raise HTTPException(404, "Venta no encontrada.")
    if sale.sale_type not in {"cash", "credit"}:
        raise HTTPException(409, "El tipo de venta no permite este flujo de corrección.")
    if db.scalar(select(SaleCorrection.id).where(SaleCorrection.sale_id == sale.id)):
        raise HTTPException(409, "Esta venta ya tiene una corrección registrada.")
    installation = db.scalar(select(Installation).where(Installation.id == sale.installation_id).with_for_update())
    if installation is None:
        raise HTTPException(409, "La venta no conserva su orden de trabajo relacionada.")
    assignments = db.scalars(select(InstallationAssignment).where(InstallationAssignment.installation_id == installation.id).with_for_update()).all()
    materials = db.scalars(select(WorkOrderMaterial).where(WorkOrderMaterial.installation_id == installation.id).with_for_update()).all()
    progressed_tasks = any(task.get("done") and task.get("task") not in {"Confirmar materiales", "Asignar cuadrilla"} for task in (installation.checklist or []))
    has_stock_activity = db.scalar(select(InventoryMovement.id).where(InventoryMovement.installation_id == installation.id).limit(1)) is not None
    if installation.status != "assigned" or progressed_tasks or has_stock_activity or any(row.confirmed_at for row in assignments) or any(
        Decimal(line.preissued_quantity) != 0 or Decimal(line.consumed_quantity) != 0 for line in materials
    ):
        raise HTTPException(409, "No se puede revertir: la orden ya inició o tiene materiales emitidos, consumidos o confirmados.")

    receivables = db.scalars(select(Receivable).where(Receivable.quote_id == sale.quote_id).with_for_update()).all()
    credit_payments = db.scalars(select(CustomerPayment).join(Receivable, Receivable.id == CustomerPayment.receivable_id)
                                 .where(Receivable.quote_id == sale.quote_id).with_for_update()).all()
    reversed_payment_ids = {payment.reversal_of_id for payment in credit_payments if payment.reversal_of_id}
    has_unreversed_collection = any(payment.reversal_of_id is None and payment.id not in reversed_payment_ids for payment in credit_payments)
    if sale.sale_type == "credit" and not receivables:
        raise HTTPException(409, "La venta a crédito no conserva sus cuotas enlazadas; revisa la cartera antes de corregirla.")
    if sale.sale_type == "credit" and (any(Decimal(row.paid_amount) != 0 for row in receivables) or has_unreversed_collection):
        raise HTTPException(409, "Revierte primero los cobros netos de la venta desde la bitácora de cada cuota.")

    cash_rows = db.scalars(select(CashMovement).where(
        CashMovement.source_type == "sale", CashMovement.source_id == sale.id,
    ).with_for_update()).all()
    reversal = None
    if sale.sale_type == "cash":
        if len(cash_rows) != 1:
            raise HTTPException(409, "La venta no conserva exactamente un ingreso de caja/banco enlazado; revisa el historial.")
        cash = cash_rows[0]
        if cash.reversal_of_id is not None or db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == cash.id)):
            raise HTTPException(409, "El ingreso de esta venta ya tiene una corrección registrada.")
        reversal = CashMovement(
            account_id=cash.account_id, direction="out", amount=cash.amount,
            category="Corrección de venta", description=f"Corrección de venta {sale.folio}: {data.reason}",
            occurred_on=business_today(), source_type="sale_reversal", source_id=sale.id,
            reversal_of_id=cash.id, created_by=identity.email or "",
        )
        db.add(reversal); db.flush()
    elif cash_rows:
        raise HTTPException(409, "La venta a crédito tiene un movimiento de contado inesperado; revisa la cuenta antes de corregirla.")
    db.add(SaleCorrection(
        sale_id=sale.id, cash_movement_id=reversal.id if reversal else None, amount=sale.total,
        reason=data.reason, created_by=identity.email or "",
    ))
    accounting_sale = db.scalar(select(AccountingEntry).where(AccountingEntry.source_type == "sale", AccountingEntry.source_id == sale.id))
    if accounting_sale:
        original_lines = db.scalars(select(AccountingLine).where(AccountingLine.entry_id == accounting_sale.id)).all()
        db.add(_make_accounting_entry(
            description=f"Reversa contable de venta {sale.folio}: {data.reason}", occurred_on=business_today(),
            reference=sale.folio, source_type="sale_reversal", source_id=sale.id,
            project_id=accounting_sale.project_id, created_by=identity.email or "",
            lines=[AccountingLine(account_id=line.account_id, customer_id=line.customer_id, memo=f"Reversa · {line.memo}" if line.memo else "Reversa de venta", debit=line.credit, credit=line.debit) for line in original_lines],
        ))
    installation.status = "cancelled"
    for material in materials:
        item = db.get(InventoryItem, material.item_id)
        if item is not None:
            _queue_low_stock_alert(db, background_tasks, item)
    db.add(Activity(
        customer_id=sale.customer_id, kind="corrección de venta",
        note=f"{sale.folio} · orden {installation.folio or installation.id} cancelada: {data.reason}",
        created_by=identity.email or "",
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Esta venta ya tiene una corrección registrada.")
    db.refresh(sale)
    return _sale_result(db, sale)


@router.post("/sales", status_code=201, dependencies=[Depends(require_permissions(auth_service, "sales:write"))])
def create_sale(data: SaleInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    quote = db.scalar(select(Quote).where(Quote.id == data.quote_id).with_for_update())
    if quote is None: raise HTTPException(404, "Cotización no encontrada.")
    if quote.status != "accepted": raise HTTPException(422, "Registra primero que el cliente aceptó la cotización.")
    if not quote.pricing_approved: raise HTTPException(422, "La propuesta requiere aprobación comercial antes de registrarse como venta.")
    if quote.payment_method == "Plan 24":
        raise HTTPException(422, "Plan 24 (tanda de paneles) requiere reglas de calendario y cobranza aprobadas; conserva la propuesta y define el plan con contabilidad antes de registrarla como venta.")
    if db.scalar(select(Sale.id).where(Sale.quote_id == quote.id)):
        raise HTTPException(409, "Esta cotización ya fue registrada como venta.")
    customer = db.get(Customer, quote.customer_id)
    if customer is None: raise HTTPException(409, "El cliente de la cotización ya no está disponible.")

    installer_emails = _validate_installer_emails(data.assigned_installers, data.lead_installer)
    installer_email = data.lead_installer.strip().lower()

    account = None
    if data.sale_type == "cash":
        if not data.account_id or data.due_date:
            raise HTTPException(422, "Una venta de contado requiere una cuenta receptora y no lleva vencimiento de crédito.")
        if data.installment_count != 1:
            raise HTTPException(422, "Una venta de contado no puede incluir un plan de cuotas.")
        account = db.scalar(select(FinancialAccount).where(
            FinancialAccount.id == data.account_id,
            FinancialAccount.active.is_(True),
        ).with_for_update())
        if account is None: raise HTTPException(404, "Selecciona una cuenta de caja o banco activa.")
    else:
        if data.account_id or not data.due_date:
            raise HTTPException(422, "Una venta a crédito requiere fecha de vencimiento y no debe seleccionar cuenta de cobro todavía.")
        total_due = Decimal(quote.total).quantize(Decimal("0.01"))
        if total_due < Decimal(data.installment_count) * Decimal("0.01"):
            raise HTTPException(422, "El total no alcanza para generar el número de cuotas solicitado.")
        if db.scalar(select(Receivable.id).where(Receivable.quote_id == quote.id)):
            raise HTTPException(409, "Esta cotización ya tiene cuentas por cobrar registradas.")

    material_totals: dict[str, Decimal] = {}
    for line in data.materials:
        material_totals[line.item_id] = material_totals.get(line.item_id, Decimal("0")) + line.quantity
    locked_items = []
    for item_id, quantity in material_totals.items():
        item = db.scalar(select(InventoryItem).where(InventoryItem.id == item_id).with_for_update())
        if item is None: raise HTTPException(404, "Uno de los materiales de la orden ya no existe en el almacén.")
        reserved = db.scalar(select(func.coalesce(func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity), 0))
            .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
            .where(WorkOrderMaterial.item_id == item_id, Installation.status.notin_(("closed", "cancelled")))) or 0
        available = Decimal(str(item.quantity)) - Decimal(str(reserved))
        if available < quantity:
            raise HTTPException(409, f"Existencia disponible insuficiente de {item.name}: disponibles {available}, requeridos {quantity}.")
        locked_items.append((item, quantity))

    if db.get_bind().dialect.name == "postgresql":
        sale_number = db.execute(text("SELECT nextval('ae_sale_folio_seq')")).scalar_one()
        work_number = db.execute(text("SELECT nextval('ae_work_order_folio_seq')")).scalar_one()
    else:
        sale_number = (db.scalar(select(func.count()).select_from(Sale)) or 0) + 1
        work_number = (db.scalar(select(func.count()).select_from(Installation).where(Installation.folio.is_not(None))) or 0) + 1
    year = datetime.now(timezone.utc).year
    sale_folio = f"AE-V-{year}-{sale_number:05d}"
    work_folio = f"AE-OT-{year}-{work_number:05d}"
    project = Project(code=_new_project_code(), customer_id=customer.id, name=customer.name, created_by=identity.email or "")
    db.add(project); db.flush()
    installation = Installation(
        folio=work_folio,
        customer_id=customer.id,
        project_id=project.id,
        quote_id=quote.id,
        scheduled_at=data.scheduled_at,
        lead_installer=installer_email,
        status="assigned",
        notes=data.notes.strip(),
        checklist=[{"task":"Confirmar materiales","done":True},{"task":"Asignar cuadrilla","done":True},{"task":"Visita de instalación","done":False},{"task":"Registrar consumos","done":False},{"task":"Cerrar proyecto","done":False}],
    )
    db.add(installation); db.flush()
    _record_installation_assignments(db, installation.id, installer_emails, identity.email or "")
    sale = Sale(folio=sale_folio, customer_id=customer.id, quote_id=quote.id, installation_id=installation.id,
        sale_type=data.sale_type, total=quote.total, created_by=identity.email or "")
    db.add(sale); db.flush()
    for item, quantity in locked_items:
        db.add(WorkOrderMaterial(
            installation_id=installation.id,
            item_id=item.id,
            requested_quantity=quantity,
            preissued_quantity=Decimal("0"),
            consumed_quantity=Decimal("0"),
            unit_cost=item.unit_cost,
            created_by=identity.email or "",
        ))
    db.flush()
    for item, _quantity in locked_items:
        _queue_low_stock_alert(db, background_tasks, item)
    if data.sale_type == "cash" and account is not None:
        db.add(CashMovement(account_id=account.id, direction="in", amount=quote.total,
            category="Venta de contado", description=f"{customer.name} · {sale_folio}",
            occurred_on=business_today(), source_type="sale", source_id=sale.id, created_by=identity.email or ""))
        bank_ledger = _ensure_accounting_bank_account(db, account, identity.email or "")
        revenue_ledger = _ensure_accounting_revenue_account(db, identity.email or "")
        if bank_ledger and revenue_ledger:
            db.add(_make_accounting_entry(
                description=f"Venta de contado · {customer.name}", occurred_on=business_today(), reference=sale_folio,
                source_type="sale", source_id=sale.id, project_id=project.id, created_by=identity.email or "",
                lines=[AccountingLine(account_id=bank_ledger.id, debit=quote.total, credit=0), AccountingLine(account_id=revenue_ledger.id, debit=0, credit=quote.total)],
            ))
    elif data.due_date is not None:
        receivable_ledger = _ensure_accounting_customer_account(db, customer, identity.email or "")
        revenue_ledger = _ensure_accounting_revenue_account(db, identity.email or "")
        total_due = Decimal(quote.total).quantize(Decimal("0.01"))
        if receivable_ledger and revenue_ledger:
            db.add(_make_accounting_entry(
                description=f"Venta a crédito · {customer.name}", occurred_on=business_today(), reference=sale_folio,
                source_type="sale", source_id=sale.id, project_id=project.id, created_by=identity.email or "",
                lines=[AccountingLine(account_id=receivable_ledger.id, customer_id=customer.id, debit=total_due, credit=0), AccountingLine(account_id=revenue_ledger.id, debit=0, credit=total_due)],
            ))
        regular_amount = (total_due / data.installment_count).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
        for installment_number in range(1, data.installment_count + 1):
            amount = regular_amount if installment_number < data.installment_count else total_due - regular_amount * (data.installment_count - 1)
            due_date = _installment_due_date(data.due_date, installment_number - 1, data.installment_frequency)
            db.add(Receivable(
                customer_id=customer.id, quote_id=quote.id, installment_number=installment_number,
                due_date=due_date, amount=amount, paid_amount=Decimal("0"),
                status="overdue" if due_date < business_today() else "pending",
                payment_method=quote.payment_method,
            ))
    db.commit(); db.refresh(sale)
    _queue_installation_push(db, background_tasks, installer_emails, work_folio)
    return _sale_result(db, sale)


# Keep the previous callable name for internal integrations while the route
# remains the single source-linked correction endpoint for both sale types.
reverse_cash_sale = reverse_sale


@router.get("/installations")
def list_installations(identity: AuthIdentity = Depends(require_permissions(auth_service, "installations:read")), db: Session = Depends(get_db)):
    query = select(Installation).order_by(Installation.scheduled_at)
    if "instalador" in identity.roles:
        assigned_ids = select(InstallationAssignment.installation_id).where(
            InstallationAssignment.installer_email == (identity.email or "").strip().lower()
        )
        query = query.where(Installation.status != "cancelled").where(or_(func.lower(Installation.lead_installer) == (identity.email or "").strip().lower(), Installation.id.in_(assigned_ids)))
    rows = db.scalars(query).all()
    reserved_by_item = {
        item_id: Decimal(quantity or 0)
        for item_id, quantity in db.execute(
            select(WorkOrderMaterial.item_id, func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity))
            .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
            .where(Installation.status.notin_(("closed", "cancelled")))
            .group_by(WorkOrderMaterial.item_id)
        ).all()
    }
    visible_materials = db.scalars(select(WorkOrderMaterial).where(
        WorkOrderMaterial.installation_id.in_([row.id for row in rows]),
    )).all() if rows else []
    materials_by_installation: dict[str, list[WorkOrderMaterial]] = {}
    for material in visible_materials:
        materials_by_installation.setdefault(material.installation_id, []).append(material)
    item_ids = {material.item_id for material in visible_materials}
    inventory_by_id = {item.id: item for item in db.scalars(
        select(InventoryItem).where(InventoryItem.id.in_(item_ids)),
    ).all()} if item_ids else {}
    result = []
    for row in rows:
        customer = db.get(Customer, row.customer_id)
        materials = materials_by_installation.get(row.id, [])
        assignments = db.scalars(select(InstallationAssignment).where(InstallationAssignment.installation_id == row.id)).all()
        serialized_materials = []
        for material in materials:
            item = inventory_by_id.get(material.item_id)
            remaining_to_issue = max(Decimal(material.requested_quantity) - Decimal(material.preissued_quantity), Decimal("0"))
            active = row.status not in {"closed", "cancelled"}
            other_reserved = max(reserved_by_item.get(material.item_id, Decimal("0")) - (remaining_to_issue if active else Decimal("0")), Decimal("0"))
            available_for_order = max(Decimal(str(item.quantity)) - other_reserved, Decimal("0")) if item and active else None
            shortage = max(remaining_to_issue - available_for_order, Decimal("0")) if available_for_order is not None else Decimal("0")
            serialized_materials.append({
                **_serialize_work_order_material(material, identity),
                "item_name": item.name if item else "Artículo",
                "remaining_quantity": max(Decimal(material.requested_quantity) - Decimal(material.consumed_quantity), Decimal("0")),
                "remaining_to_issue": remaining_to_issue,
                "available_for_order": available_for_order,
                "shortage_quantity": shortage,
            })
        project = db.get(Project, row.project_id) if row.project_id else None
        result.append({**_serialize_installation(row),
            "assigned_installers": [assignment.installer_email for assignment in assignments] or ([row.lead_installer] if row.lead_installer else []),
            "confirmed_installers": [assignment.installer_email for assignment in assignments if assignment.confirmed_at],
            # Installation readers need field contact details, not the full CRM
            # customer record (status/source and other private metadata).
            "customer": ({"id": customer.id, "name": customer.name, "city": customer.city,
                          "address": customer.address, "phone": customer.phone, "email": customer.email}
                         if customer else None),
            "project": {"id": project.id, "code": project.code, "name": project.name} if project else None,
            "materials": serialized_materials})
    return result


_MATERIAL_REQUEST_TYPES = {
    "application/pdf": (".pdf", b"%PDF-"),
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", b"RIFF"),
}
_MAX_MATERIAL_REQUEST_BYTES = 12 * 1024 * 1024
_EXPENSE_RECEIPT_TYPES = {
    "application/pdf": (".pdf", b"%PDF-"),
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", b"RIFF"),
}


@router.put("/installations/{installation_id}/material-request-file")
async def upload_material_request_file(
    installation_id: str,
    request: Request,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:issue")),
    db: Session = Depends(get_db),
):
    installation = db.get(Installation, installation_id)
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if "instalador" in identity.roles and not _installer_has_assignment(db, installation, identity.email or ""):
        raise HTTPException(403, "Solo puedes adjuntar solicitudes de materiales a órdenes asignadas a tu cuenta.")
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    file_type = _MATERIAL_REQUEST_TYPES.get(content_type)
    if file_type is None:
        raise HTTPException(415, "Usa PDF, JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    if declared_length > _MAX_MATERIAL_REQUEST_BYTES:
        raise HTTPException(413, "El archivo debe pesar 12 MB o menos.")
    collected = bytearray()
    async for chunk in request.stream():
        if len(collected) + len(chunk) > _MAX_MATERIAL_REQUEST_BYTES:
            raise HTTPException(413, "El archivo debe pesar 12 MB o menos.")
        collected.extend(chunk)
    content = bytes(collected)
    if not content:
        raise HTTPException(400, "El archivo está vacío.")
    if not content.startswith(file_type[1]) or (content_type == "image/webp" and content[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del archivo no coincide con su formato.")
    raw_name = unquote(request.headers.get("x-document-name", "solicitud"))
    raw_name = raw_name.replace("\\", "/").split("/")[-1]
    filename = re.sub(r"[^\w.() -]", "_", raw_name, flags=re.UNICODE).strip(" .")[:220]
    expected_extension = file_type[0]
    if not filename.lower().endswith(expected_extension):
        filename = f"{filename.rsplit('.', 1)[0] if '.' in filename else filename}{expected_extension}"
    try:
        drive_id = save_private_file(
            filename=f"orden-{installation.folio or installation.id}-{filename}",
            content=content,
            content_type=content_type,
            existing_file_id=installation.material_request_drive_file_id,
        )
    except RuntimeError as error:
        if str(error) == "not_configured":
            raise HTTPException(503, "drive_not_configured") from None
        raise HTTPException(502, "No se pudo archivar el documento en Drive.") from None
    except Exception:
        raise HTTPException(502, "No se pudo archivar el documento en Drive.") from None
    installation.material_request_drive_file_id = drive_id
    installation.material_request_filename = filename
    installation.material_request_content_type = content_type
    installation.material_request_updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "saved": True,
        "filename": filename,
        "content_type": content_type,
        "updated_at": installation.material_request_updated_at.isoformat(),
    }


@router.get("/installations/{installation_id}/material-request-file")
def get_material_request_file(
    installation_id: str,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:issue")),
    db: Session = Depends(get_db),
):
    installation = db.get(Installation, installation_id)
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if "instalador" in identity.roles and not _installer_has_assignment(db, installation, identity.email or ""):
        raise HTTPException(403, "Solo puedes descargar solicitudes de materiales de órdenes asignadas a tu cuenta.")
    if not installation.material_request_drive_file_id:
        raise HTTPException(404, "Esta orden no tiene una solicitud archivada.")
    try:
        stored = download_private_file(installation.material_request_drive_file_id)
    except Exception:
        raise HTTPException(502, "No se pudo recuperar el documento archivado.") from None
    filename = installation.material_request_filename or "solicitud-materiales"
    return Response(
        content=stored.content,
        media_type=installation.material_request_content_type or "application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{urlquote(filename)}"},
    )


@router.post("/installations/{installation_id}/confirm")
def confirm_installation_assignment(
    installation_id: str,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "installations:read")),
    db: Session = Depends(get_db),
):
    if "instalador" not in identity.roles or not identity.email:
        raise HTTPException(403, "Solo un instalador asignado puede confirmar la orden.")
    installation = db.scalar(select(Installation).where(Installation.id == installation_id).with_for_update())
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if installation.status == "cancelled":
        raise HTTPException(409, "La orden fue cancelada y ya no acepta confirmaciones.")
    email = identity.email.strip().lower()
    assignment = db.scalar(select(InstallationAssignment).where(
        InstallationAssignment.installation_id == installation_id,
        InstallationAssignment.installer_email == email,
    ).with_for_update())
    if assignment is None and installation.lead_installer.strip().lower() == email:
        assignment = InstallationAssignment(installation_id=installation.id, installer_email=email, assigned_by="")
        db.add(assignment); db.flush()
    if assignment is None:
        raise HTTPException(403, "Esta orden no está asignada a tu cuenta.")
    if assignment.confirmed_at is None:
        assignment.confirmed_at = datetime.now(timezone.utc)
        db.add(Activity(customer_id=installation.customer_id, kind="orden confirmada por instalador", note=f"{installation.folio or 'Orden'} · {email}", created_by=email))
        db.commit()
    return {"installation_id": installation.id, "installer_email": email, "confirmed_at": assignment.confirmed_at}


def _offline_operation_owner(identity: AuthIdentity) -> str:
    return (identity.email or identity.user_id).strip().casefold()


def _find_offline_operation(data: BaseModel, operation_type: str, identity: AuthIdentity, db: Session) -> OfflineOperation | None:
    operation_id = getattr(data, "operation_id", None)
    if not operation_id:
        return None
    owner = _offline_operation_owner(identity)
    payload = data.model_dump(mode="json", exclude={"operation_id"})
    payload_hash = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    existing = db.scalar(select(OfflineOperation).where(
        OfflineOperation.owner_email == owner,
        OfflineOperation.operation_id == operation_id,
    ))
    if existing and (existing.operation_type != operation_type or existing.payload_hash != payload_hash):
        raise HTTPException(409, "El identificador de operación ya se usó con otros datos.")
    return existing


def _record_offline_operation(data: BaseModel, operation_type: str, result_id: str, identity: AuthIdentity, db: Session) -> None:
    operation_id = getattr(data, "operation_id", None)
    if not operation_id:
        return
    payload = data.model_dump(mode="json", exclude={"operation_id"})
    payload_hash = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    db.add(OfflineOperation(
        owner_email=_offline_operation_owner(identity),
        operation_id=operation_id,
        operation_type=operation_type,
        payload_hash=payload_hash,
        result_id=result_id,
    ))


@router.patch("/installations/{installation_id}/checklist")
def update_installation_checklist(
    installation_id: str,
    data: InstallationChecklistInput,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "installations:read")),
    db: Session = Depends(get_db),
):
    installation = db.scalar(select(Installation).where(Installation.id == installation_id).with_for_update())
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if installation.status == "cancelled":
        raise HTTPException(409, "La orden fue cancelada y ya no acepta cambios de checklist.")
    if "instalador" in identity.roles:
        if not _installer_has_assignment(db, installation, identity.email or ""):
            raise HTTPException(403, "Solo puedes actualizar la lista de una orden asignada a tu cuenta.")
    elif "installations:write" not in identity.permissions:
        raise HTTPException(403, "No tienes permiso para actualizar órdenes de trabajo.")
    current = installation.checklist or []
    incoming = [item.model_dump() for item in data.checklist]
    incoming_names = [item["task"] for item in incoming]
    existing_names = [item.get("task", "") for item in current]
    if len(set(incoming_names)) != len(incoming_names) or set(incoming_names) != set(existing_names):
        raise HTTPException(422, "Actualiza únicamente las tareas que ya pertenecen a esta orden.")
    states = {item["task"]: item["done"] for item in incoming}
    updated = [{**item, "done": states[item["task"]]} for item in current]
    changed = [(old, new) for old, new in zip(current, updated) if old.get("done") != new["done"]]
    installation.checklist = updated
    for old, new in changed:
        db.add(Activity(
            customer_id=installation.customer_id,
            kind="orden de trabajo",
            note=f"{installation.folio or 'Orden'} · {new['task']}: {'completada' if new['done'] else 'reabierta'}",
            created_by=identity.email or "",
        ))
    db.commit(); db.refresh(installation)
    return _serialize_installation(installation)


@router.get("/installers", dependencies=[Depends(require_permissions(auth_service, "installations:read"))])
def list_installers():
    with auth_service.engine.connect() as connection:
        rows = connection.execute(select(users.c.email, users.c.name).join(memberships, memberships.c.user_id == users.c.id).where(
            users.c.is_active.is_(True),
            memberships.c.organization_id == settings.organization_id,
            memberships.c.roles.contains(["instalador"]),
        ).order_by(users.c.name)).mappings().all()
    return [{"email": row["email"], "name": row["name"]} for row in rows]


@router.get("/inventory")
def list_inventory(
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:read")),
    db: Session = Depends(get_db),
    q: str = "",
    category_id: str | None = None,
    active: bool | None = None,
):
    if active is False and "inventory:manage" not in identity.permissions:
        raise HTTPException(403, "No tienes permiso para consultar artículos inactivos.")
    query = select(InventoryItem).order_by(InventoryItem.name)
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(or_(InventoryItem.name.ilike(pattern), InventoryItem.code.ilike(pattern), InventoryItem.barcode.ilike(pattern), InventoryItem.category.ilike(pattern)))
    if category_id:
        query = query.where(InventoryItem.category_id == category_id)
    if active is not None:
        query = query.where(InventoryItem.active.is_(active))
    elif "inventory:manage" not in identity.permissions:
        query = query.where(InventoryItem.active.is_(True))
    items = db.scalars(query).all()
    reserved = {row[0]: Decimal(row[1] or 0) for row in db.execute(
        select(WorkOrderMaterial.item_id, func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity))
        .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
        .where(Installation.status.notin_(("closed", "cancelled")))
        .group_by(WorkOrderMaterial.item_id)
    ).all()}
    rows = []
    for row in items:
        held = reserved.get(row.id, Decimal("0"))
        rows.append({**_serialize_inventory_item(row, identity), "reserved_quantity": held, "available_quantity": max(Decimal(row.quantity) - held, Decimal("0"))})
    return rows


@router.get("/inventory/report")
def inventory_report(
    month: str | None = None,
    category_id: str | None = None,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:read")),
    db: Session = Depends(get_db),
):
    selected_month = month or business_today().strftime("%Y-%m")
    try:
        report_year, report_month = (int(part) for part in selected_month.split("-", 1))
        period_start = date(report_year, report_month, 1)
    except (TypeError, ValueError):
        raise HTTPException(422, "El periodo debe tener formato AAAA-MM.")
    period_end = date(report_year + (report_month == 12), 1 if report_month == 12 else report_month + 1, 1)
    start_at = datetime.combine(period_start, datetime.min.time(), tzinfo=timezone.utc)
    end_at = datetime.combine(period_end, datetime.min.time(), tzinfo=timezone.utc)
    cost_visible = bool({"inventory:costs:read", "inventory:manage"} & identity.permissions)
    product_query = select(InventoryItem).where(InventoryItem.active.is_(True)).order_by(InventoryItem.name)
    if category_id:
        product_query = product_query.where(InventoryItem.category_id == category_id)
    products = db.scalars(product_query).all()
    reservations_query = select(
        WorkOrderMaterial.item_id,
        func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity),
    ).join(Installation, Installation.id == WorkOrderMaterial.installation_id).where(
        Installation.status.notin_(("closed", "cancelled")),
    ).group_by(WorkOrderMaterial.item_id)
    reserved = {item_id: Decimal(str(quantity or 0)) for item_id, quantity in db.execute(reservations_query).all()}
    low_stock = []
    out_of_stock = 0
    inventory_value = Decimal("0")
    categories: dict[str, dict] = {}
    general = []
    for item in products:
        quantity = Decimal(str(item.quantity or 0))
        available = max(quantity - reserved.get(item.id, Decimal("0")), Decimal("0"))
        if available <= 0:
            out_of_stock += 1
        if available <= 0 or (item.minimum_quantity > 0 and available <= Decimal(str(item.minimum_quantity))):
            low_stock.append({
                "id": item.id, "code": item.code, "name": item.name, "unit": item.unit,
                "quantity": quantity, "available_quantity": available,
                "minimum_quantity": Decimal(str(item.minimum_quantity)),
            })
        value = quantity * Decimal(str(item.unit_cost or 0))
        inventory_value += value
        key = item.category_id or f"legacy:{item.category or 'sin-categoria'}"
        group = categories.setdefault(key, {"category_id": item.category_id, "category": item.category or "Sin categoría", "product_count": 0, "quantity": Decimal("0"), "value": Decimal("0")})
        group["product_count"] += 1
        group["quantity"] += quantity
        group["value"] += value
        general.append({
            "id": item.id, "code": item.code, "name": item.name, "category": item.category,
            "category_id": item.category_id, "quantity": quantity, "unit": item.unit,
            "location": item.location, "active": item.active,
            **({"unit_cost": Decimal(str(item.unit_cost or 0)), "value": value} if cost_visible else {}),
        })
    event_rows = db.execute(select(
        InventoryMovement.created_at,
        InventoryMovement.movement_type,
        InventoryMovement.item_id,
        InventoryMovement.quantity,
        InventoryMovement.unit_cost,
    ).join(InventoryItem, InventoryItem.id == InventoryMovement.item_id).where(
        InventoryMovement.created_at >= start_at,
        InventoryMovement.created_at < end_at,
        *( [InventoryItem.category_id == category_id] if category_id else [] ),
    )).all()
    entries = 0
    exits = 0
    exit_totals: dict[str, Decimal] = {}
    item_by_id = {item.id: item for item in products}
    for created_at, movement_type_value, item_id, quantity, _unit_cost in event_rows:
        if movement_type_value in {"in", "purchase", "return"}:
            entries += 1
        elif movement_type_value in {"out", "damage", "waste", "receipt_reversal", "purchase_reversal"}:
            exits += 1
            exit_totals[item_id] = exit_totals.get(item_id, Decimal("0")) + Decimal(str(quantity or 0))
    max_month_day = period_end - timedelta(days=1)
    today = business_today()
    daily_start = today - timedelta(days=6)
    daily_query_start = datetime.combine(daily_start, datetime.min.time(), tzinfo=timezone.utc)
    movement_days = db.execute(select(
        InventoryMovement.created_at, InventoryMovement.movement_type,
    ).join(InventoryItem, InventoryItem.id == InventoryMovement.item_id).where(
        InventoryMovement.created_at >= daily_query_start,
        *( [InventoryItem.category_id == category_id] if category_id else [] ),
    )).all()
    entries_today = 0
    exits_today = 0
    daily = {daily_start + timedelta(days=offset): {"entries": 0, "exits": 0} for offset in range(7)}
    for created_at, movement_type_value in movement_days:
        if isinstance(created_at, datetime):
            instant = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
            day = instant.astimezone(BUSINESS_TIMEZONE).date()
        else:
            day = date.fromisoformat(str(created_at)[:10])
        if day not in daily:
            continue
        if movement_type_value in {"in", "purchase", "return"}:
            daily[day]["entries"] += 1
            if day == today:
                entries_today += 1
        elif movement_type_value in {"out", "damage", "waste", "receipt_reversal", "purchase_reversal"}:
            daily[day]["exits"] += 1
            if day == today:
                exits_today += 1
    top_out = [
        {"item_id": item_id, "code": item_by_id[item_id].code, "name": item_by_id[item_id].name, "quantity": quantity, "unit": item_by_id[item_id].unit}
        for item_id, quantity in sorted(exit_totals.items(), key=lambda row: (-row[1], row[0]))
        if item_id in item_by_id
    ][:10]
    return {
        "period": selected_month, "category_id": category_id,
        "totals": {
            "total_products": len(products), "low_stock": len(low_stock), "out_of_stock": out_of_stock,
            "entries": entries, "exits": exits,
            "entries_today": entries_today, "exits_today": exits_today,
            "inventory_value": inventory_value if cost_visible else None,
        },
        "low_stock_items": low_stock,
        "activity_7d": [{"date": day.isoformat(), **daily[day]} for day in daily],
        "category_distribution": [
            {**group, "value": group["value"] if cost_visible else None}
            for group in sorted(categories.values(), key=lambda value: value["category"].casefold())
        ],
        "top_outgoing": top_out,
        "inventory_general": general,
        "costs_visible": cost_visible,
        "period_start": period_start.isoformat(), "period_end": max_month_day.isoformat(),
    }


@router.post("/inventory/dispatch", status_code=201, dependencies=[Depends(require_permissions(auth_service, "inventory:manage"))])
def dispatch_inventory(data: InventoryDispatchInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    item = db.scalar(select(InventoryItem).where(InventoryItem.id == data.item_id).with_for_update())
    if item is None or not item.active:
        raise HTTPException(404, "Artículo activo no encontrado.")
    installation = None
    if data.installation_id:
        installation = db.scalar(select(Installation).where(Installation.id == data.installation_id).with_for_update())
        if installation is None:
            raise HTTPException(404, "Orden de trabajo no encontrada.")
        if installation.status in {"closed", "cancelled"}:
            raise HTTPException(409, "No se puede entregar material a una orden cerrada o cancelada.")
    reserved_query = (
        select(func.coalesce(func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity), 0))
        .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
        .where(WorkOrderMaterial.item_id == item.id, Installation.status.notin_(("closed", "cancelled")))
    )
    if installation is not None:
        reserved_query = reserved_query.where(WorkOrderMaterial.installation_id != installation.id)
    reserved_elsewhere = db.scalar(reserved_query) or 0
    available = Decimal(str(item.quantity)) - Decimal(str(reserved_elsewhere))
    if data.quantity > available:
        raise HTTPException(409, f"Existencia disponible: {max(available, Decimal('0'))} {item.unit}.")
    material = db.scalar(select(WorkOrderMaterial).where(
        WorkOrderMaterial.installation_id == data.installation_id,
        WorkOrderMaterial.item_id == item.id,
    ).with_for_update()) if data.installation_id else None
    if material is not None:
        remaining = Decimal(str(material.requested_quantity)) - Decimal(str(material.preissued_quantity))
        if data.quantity > remaining:
            raise HTTPException(409, f"La salida excede lo solicitado. Restante: {remaining} {item.unit}.")
        material.preissued_quantity = Decimal(str(material.preissued_quantity)) + data.quantity
    item.quantity = Decimal(str(item.quantity)) - data.quantity
    movement = InventoryMovement(
        item_id=item.id, installation_id=installation.id if installation else None,
        work_order_material_id=material.id if material else None,
        quantity=data.quantity, movement_type="out", unit_cost=item.unit_cost,
        source_type="work_order" if installation else "manual",
        source_reference=(data.document_reference.strip() or (installation.folio if installation else "")),
        department=data.department.strip(), reason=data.reason.strip(), created_by=identity.email or "",
    )
    db.add(movement)
    _queue_low_stock_alert(db, background_tasks, item)
    db.commit(); db.refresh(movement)
    return {"movement": _serialize_inventory_movement(movement, identity), "item": _serialize_inventory_item(item, identity)}


@router.post("/inventory/issue", status_code=201)
def issue_work_order_materials(data: StockIssueInput, identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:issue")), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    installation = db.scalar(select(Installation).where(Installation.id == data.installation_id).with_for_update())
    if installation is None:
        raise HTTPException(404, "Orden de trabajo no encontrada.")
    if installation.status in {"closed", "cancelled"}:
        raise HTTPException(409, "No se puede emitir material para una orden cerrada o cancelada.")

    issued = []
    for line in data.lines:
        material = db.scalar(select(WorkOrderMaterial).where(
            WorkOrderMaterial.id == line.work_order_material_id,
            WorkOrderMaterial.installation_id == installation.id,
        ).with_for_update())
        if material is None:
            raise HTTPException(422, "El material indicado no pertenece a esta orden.")
        remaining = Decimal(str(material.requested_quantity)) - Decimal(str(material.preissued_quantity))
        if line.quantity > remaining:
            raise HTTPException(409, f"La salida excede lo solicitado para este artículo. Restante por entregar: {remaining}.")

        item = db.scalar(select(InventoryItem).where(InventoryItem.id == material.item_id).with_for_update())
        if item is None:
            raise HTTPException(404, "El artículo solicitado ya no existe en el catálogo.")
        reserved_for_other_orders = db.scalar(
            select(func.coalesce(func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity), 0))
            .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
            .where(
                WorkOrderMaterial.item_id == item.id,
                WorkOrderMaterial.installation_id != installation.id,
                Installation.status.notin_(("closed", "cancelled")),
            )
        ) or 0
        available_for_this_order = Decimal(str(item.quantity)) - Decimal(str(reserved_for_other_orders))
        if line.quantity > available_for_this_order:
            raise HTTPException(409, f"Existencia disponible para esta orden: {max(available_for_this_order, Decimal('0'))} {item.unit}.")

        item.quantity = Decimal(str(item.quantity)) - line.quantity
        material.preissued_quantity = Decimal(str(material.preissued_quantity)) + line.quantity
        reference = data.document_reference.strip()
        reason = f"Salida de solicitud {reference}" if reference else "Salida desde solicitud de materiales"
        movement = InventoryMovement(
            item_id=item.id,
            installation_id=installation.id,
            work_order_material_id=material.id,
            quantity=line.quantity,
            movement_type="out",
            unit_cost=item.unit_cost,
            reason=reason,
            created_by=identity.email or "",
        )
        db.add(movement)
        db.flush()
        issued.append({"item_id": item.id, "item_name": item.name, "quantity": float(line.quantity), "unit": item.unit, "movement_id": movement.id})

    db.commit()
    return {"installation_id": installation.id, "folio": installation.folio, "issued": issued}


@router.post("/inventory/items", status_code=201, dependencies=[Depends(require_permissions(auth_service, "inventory:manage"))])
def create_inventory_item(data: InventoryItemInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    if data.supplier_id and not db.get(Supplier, data.supplier_id):
        raise HTTPException(422, "Selecciona un proveedor registrado.")
    barcode = data.barcode.strip() if data.barcode else None
    if barcode and db.scalar(select(InventoryItem.id).where(InventoryItem.barcode == barcode)):
        raise HTTPException(409, "Ese código ya está asignado a otro artículo.")
    code = data.code or f"AE-{uuid4().hex[:10].upper()}"
    if db.scalar(select(InventoryItem.id).where(func.upper(InventoryItem.code) == code.upper())):
        raise HTTPException(409, "Ese código de producto ya está asignado.")
    category = _resolve_inventory_category(db, identity, category_id=data.category_id, name=data.category, create=True)
    responsible = _validate_restock_responsible(data.restock_responsible_email, db)
    row = InventoryItem(code=code, name=data.name.strip(), description=data.description.strip(), category=category.name if category else data.category.strip(), category_id=category.id if category else None,
        subcategory=data.subcategory.strip(), brand=data.brand.strip(), model=data.model.strip(), supplier_id=data.supplier_id, barcode=barcode,
        image_url=data.image_url.strip(), location=data.location.strip(), active=data.active,
        unit=data.unit.strip(), quantity=data.initial_quantity, minimum_quantity=data.minimum_quantity,
        restock_responsible_email=responsible, unit_cost=data.unit_cost)
    db.add(row); db.flush()
    if data.initial_quantity:
        db.add(InventoryMovement(item_id=row.id, quantity=data.initial_quantity, movement_type="in", unit_cost=data.unit_cost, reason="existencia inicial", created_by=identity.email))
    _queue_low_stock_alert(db, background_tasks, row)
    db.commit(); db.refresh(row)
    return _serialize_inventory_item(row, identity)


@router.post("/purchases/catalog-items", status_code=201, dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def create_purchase_catalog_item(data: PurchaseCatalogItemInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    """Create a zero-stock inventory record from an authorized purchase entry."""
    if data.supplier_id and db.get(Supplier, data.supplier_id) is None:
        raise HTTPException(422, "Selecciona un proveedor registrado.")
    barcode = data.barcode.strip() if data.barcode else None
    if barcode and db.scalar(select(InventoryItem.id).where(InventoryItem.barcode == barcode)):
        raise HTTPException(409, "Ese código ya está asignado a otro artículo.")
    category = _resolve_inventory_category(db, identity, category_id=None, name=data.category, create=False)
    row = InventoryItem(
        code=f"AE-{uuid4().hex[:10].upper()}", name=data.name.strip(), category=category.name if category else data.category.strip(), category_id=category.id if category else None, subcategory=data.subcategory.strip(),
        brand=data.brand.strip(), model=data.model.strip(), supplier_id=data.supplier_id,
        barcode=barcode, unit=data.unit.strip(), quantity=0, minimum_quantity=0, unit_cost=0,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Ese código ya está asignado a otro artículo.") from error
    db.refresh(row)
    return _serialize_inventory_item(row, identity)


@router.put("/inventory/items/{item_id}")
def update_inventory_item(item_id: str, data: InventoryItemUpdateInput,
                          identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:manage")),
                          db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    row = db.scalar(select(InventoryItem).where(InventoryItem.id == item_id).with_for_update())
    if row is None:
        raise HTTPException(404, "Artículo de inventario no encontrado.")
    if data.supplier_id and not db.get(Supplier, data.supplier_id):
        raise HTTPException(422, "Selecciona un proveedor registrado.")
    responsible = _validate_restock_responsible(data.restock_responsible_email, db)
    responsible_changed = responsible != row.restock_responsible_email
    barcode = data.barcode.strip() if data.barcode else None
    if barcode and db.scalar(select(InventoryItem.id).where(
        InventoryItem.barcode == barcode, InventoryItem.id != item_id,
    )):
        raise HTTPException(409, "Ese código ya está asignado a otro artículo.")
    code = data.code or row.code or f"AE-{uuid4().hex[:10].upper()}"
    if db.scalar(select(InventoryItem.id).where(func.upper(InventoryItem.code) == code.upper(), InventoryItem.id != item_id)):
        raise HTTPException(409, "Ese código de producto ya está asignado.")
    category = _resolve_inventory_category(db, identity, category_id=data.category_id, name=data.category, create=True)

    row.code = code
    row.name = data.name.strip()
    row.description = data.description.strip()
    row.category = category.name if category else data.category.strip()
    row.category_id = category.id if category else None
    row.subcategory = data.subcategory.strip()
    row.brand = data.brand.strip()
    row.model = data.model.strip()
    row.supplier_id = data.supplier_id
    row.barcode = barcode
    row.image_url = data.image_url.strip()
    row.location = data.location.strip()
    row.active = data.active
    row.unit = data.unit.strip()
    row.minimum_quantity = data.minimum_quantity
    row.restock_responsible_email = responsible
    row.unit_cost = data.unit_cost
    _queue_low_stock_alert(db, background_tasks, row, force=responsible_changed)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Ese código ya está asignado a otro artículo.") from error
    db.refresh(row)
    return _serialize_inventory_item(row, identity)


@router.post("/inventory/consume", status_code=201)
def consume_inventory(data: StockInput, identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:write")), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    if "instalador" in identity.roles:
        installation = db.get(Installation, data.installation_id) if data.installation_id else None
        if installation is None or not _installer_has_assignment(db, installation, identity.email or ""):
            raise HTTPException(403, "Solo puedes registrar consumos en una orden asignada a tu cuenta.")
    operation = _find_offline_operation(data, "consume", identity, db)
    if operation:
        movement = db.get(InventoryMovement, operation.result_id)
        item = db.get(InventoryItem, movement.item_id) if movement else None
        if movement is None or item is None:
            raise HTTPException(409, "El registro original de esta operación ya no está disponible.")
        physical_issue = db.get(InventoryMovement, movement.related_movement_id) if movement.related_movement_id else None
        serialized_item = _serialize_inventory_item(item, identity)
        return {"movement": _serialize_inventory_movement(movement, identity), "physical_issue": _serialize_inventory_movement(physical_issue, identity) if physical_issue else None, "item": serialized_item}
    if data.installation_id:
        installation = db.scalar(select(Installation).where(Installation.id == data.installation_id).with_for_update())
        if installation is None:
            raise HTTPException(404, "Orden de trabajo no encontrada.")
        if installation.status in {"closed", "cancelled"}:
            raise HTTPException(409, "No se puede registrar consumo en una orden cerrada o cancelada.")
    item = db.scalar(select(InventoryItem).where(InventoryItem.id == data.item_id).with_for_update())
    if not item: raise HTTPException(404, "Artículo no encontrado.")
    material = db.scalar(select(WorkOrderMaterial).where(
        WorkOrderMaterial.installation_id == data.installation_id,
        WorkOrderMaterial.item_id == data.item_id,
    ).with_for_update()) if data.installation_id else None
    if data.installation_id and material is None and db.scalar(select(func.count()).select_from(WorkOrderMaterial).where(WorkOrderMaterial.installation_id == data.installation_id)):
        raise HTTPException(422, "Este material no está solicitado en la orden de trabajo.")
    stock_out = Decimal(str(data.quantity))
    if material:
        remaining = Decimal(str(material.requested_quantity)) - Decimal(str(material.consumed_quantity))
        if stock_out > remaining:
            raise HTTPException(409, f"El consumo excede lo solicitado en la orden. Restante: {remaining}.")
        from_reserved_issue = min(stock_out, max(Decimal(str(material.preissued_quantity)) - Decimal(str(material.consumed_quantity)), Decimal("0")))
        stock_out -= from_reserved_issue
        material.consumed_quantity = Decimal(str(material.consumed_quantity)) + Decimal(str(data.quantity))
        material.preissued_quantity = Decimal(str(material.preissued_quantity)) + stock_out
    if Decimal(str(item.quantity)) < stock_out:
        raise HTTPException(409, "Existencia insuficiente para este consumo.")
    item.quantity = Decimal(str(item.quantity)) - stock_out
    physical_issue = None
    if stock_out > 0:
        physical_issue = InventoryMovement(
            item_id=data.item_id, installation_id=data.installation_id,
            quantity=stock_out, movement_type="out",
            work_order_material_id=material.id if material else None,
            unit_cost=item.unit_cost, reason="Salida para consumo en orden de trabajo",
            created_by=identity.email or "",
        )
        db.add(physical_issue); db.flush()
    movement = InventoryMovement(
        item_id=data.item_id, installation_id=data.installation_id,
        quantity=data.quantity, movement_type="consumption",
        related_movement_id=physical_issue.id if physical_issue else None,
        work_order_material_id=material.id if material else None,
        unit_cost=item.unit_cost,
        reason=(data.reason.strip() or "Consumo confirmado en orden de trabajo"),
        created_by=identity.email or "",
    )
    db.add(movement); db.flush()
    _record_offline_operation(data, "consume", movement.id, identity, db)
    _queue_low_stock_alert(db, background_tasks, item)
    db.commit(); db.refresh(movement)
    serialized_item = _serialize_inventory_item(item, identity)
    return {"movement": _serialize_inventory_movement(movement, identity), "physical_issue": _serialize_inventory_movement(physical_issue, identity), "item": serialized_item}


@router.post("/inventory/receive", status_code=201)
def receive_inventory(data: StockReceiptInput, identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:manage")), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    item = db.scalar(select(InventoryItem).where(InventoryItem.id == data.item_id).with_for_update())
    if not item: raise HTTPException(404, "Artículo no encontrado.")
    if data.supplier_id and db.get(Supplier, data.supplier_id) is None:
        raise HTTPException(422, "Selecciona un proveedor registrado.")
    item.quantity = float(item.quantity) + data.quantity
    item.unit_cost = data.unit_cost
    movement = InventoryMovement(item_id=data.item_id, supplier_id=data.supplier_id, invoice_reference=data.invoice_number.strip(), quantity=data.quantity, movement_type="in", unit_cost=data.unit_cost, reason=data.reason, created_by=identity.email)
    db.add(movement); _queue_low_stock_alert(db, background_tasks, item); db.commit(); db.refresh(movement)
    return {"movement": _serialize(movement), "item": _serialize_inventory_item(item, identity)}


@router.post("/inventory/movements/{movement_id}/reverse", status_code=201)
def reverse_manual_inventory_receipt(movement_id: str, data: InventoryMovementCorrectionInput, identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:manage")), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    source = db.scalar(select(InventoryMovement).where(InventoryMovement.id == movement_id).with_for_update())
    if source is None:
        raise HTTPException(404, "No se encontró el movimiento de almacén.")
    if source.movement_type == "receipt_reversal":
        raise HTTPException(409, "Una reversa no se puede volver a corregir.")
    if source.movement_type != "in" or source.installation_id or source.purchase_line_id or source.reason.strip().lower() == "existencia inicial":
        raise HTTPException(409, "Solo se pueden revertir entradas manuales; compras, órdenes y existencias iniciales se corrigen desde su origen.")
    existing = db.scalar(select(InventoryMovement).where(
        InventoryMovement.related_movement_id == source.id,
        InventoryMovement.movement_type == "receipt_reversal",
    ))
    if existing is not None:
        raise HTTPException(409, "Esta entrada ya fue corregida; consulta la reversa enlazada en el kardex.")
    later_movement = db.scalar(select(InventoryMovement.id).where(
        InventoryMovement.item_id == source.item_id,
        InventoryMovement.created_at > source.created_at,
        InventoryMovement.reason != "existencia inicial",
    ).limit(1))
    if later_movement is not None:
        raise HTTPException(409, "El artículo tiene movimientos posteriores; requiere conciliación para conservar el costeo del almacén.")
    item = db.scalar(select(InventoryItem).where(InventoryItem.id == source.item_id).with_for_update())
    if item is None:
        raise HTTPException(409, "El artículo de la entrada ya no existe en el catálogo.")
    if Decimal(str(item.quantity)) < Decimal(str(source.quantity)):
        raise HTTPException(409, "La existencia actual es menor que la entrada; requiere conciliación antes de corregirla.")
    item.quantity = Decimal(str(item.quantity)) - Decimal(str(source.quantity))
    reversal = InventoryMovement(
        item_id=source.item_id, related_movement_id=source.id,
        quantity=source.quantity, movement_type="receipt_reversal", unit_cost=source.unit_cost,
        reason=data.reason, created_by=identity.email or "",
    )
    db.add(reversal)
    _queue_low_stock_alert(db, background_tasks, item)
    db.commit(); db.refresh(reversal)
    return {"movement": _serialize_inventory_movement(reversal, identity), "item": _serialize_inventory_item(item, identity)}


@router.post("/inventory/returns", status_code=201)
def return_inventory(data: InventoryReturnInput, identity: AuthIdentity = Depends(require_any_permission(auth_service, "inventory:write", "inventory:issue")), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    source = db.scalar(select(InventoryMovement).where(InventoryMovement.id == data.out_movement_id).with_for_update())
    if source is None or source.movement_type != "out" or not source.installation_id:
        raise HTTPException(404, "No se encontró una salida de instalación válida para devolver.")
    if "instalador" in identity.roles:
        installation = db.get(Installation, source.installation_id)
        if installation is None or not _installer_has_assignment(db, installation, identity.email or ""):
            raise HTTPException(403, "Solo puedes devolver material de una orden asignada a tu cuenta.")
    operation = _find_offline_operation(data, "return", identity, db)
    if operation:
        movement = db.get(InventoryMovement, operation.result_id)
        item = db.get(InventoryItem, movement.item_id) if movement else None
        if movement is None or item is None:
            raise HTTPException(409, "El registro original de esta operación ya no está disponible.")
        serialized_item = _serialize_inventory_item(item, identity)
        serialized_movement = _serialize_inventory_movement(movement, identity)
        return {"movement": serialized_movement, "item": serialized_item}
    returned = db.scalar(select(func.coalesce(func.sum(InventoryMovement.quantity), 0)).where(
        InventoryMovement.related_movement_id == source.id,
        InventoryMovement.movement_type.in_(["return", "damage"]),
    )) or 0
    if Decimal(str(returned)) + Decimal(str(data.quantity)) > Decimal(str(source.quantity)):
        raise HTTPException(409, "La cantidad devuelta o marcada como merma excede el material retirado en esa salida.")
    material = db.get(WorkOrderMaterial, source.work_order_material_id) if source.work_order_material_id else db.scalar(select(WorkOrderMaterial).where(
        WorkOrderMaterial.installation_id == source.installation_id,
        WorkOrderMaterial.item_id == source.item_id,
    ))
    if material:
        if source.reason.startswith("Salida para consumo"):
            returnable_planned = Decimal(str(material.consumed_quantity))
        else:
            returnable_planned = Decimal(str(material.preissued_quantity)) - Decimal(str(material.consumed_quantity))
        if Decimal(str(data.quantity)) > returnable_planned:
            raise HTTPException(409, "La devolución excede el material no consumido disponible en la orden.")
    item = db.get(InventoryItem, source.item_id)
    if item is None:
        raise HTTPException(409, "El artículo de la salida ya no existe en el catálogo.")
    is_damaged = data.condition == "damaged"
    if not is_damaged:
        item.quantity = Decimal(str(item.quantity)) + Decimal(str(data.quantity))
    movement = InventoryMovement(
        item_id=source.item_id,
        installation_id=source.installation_id,
        related_movement_id=source.id,
        work_order_material_id=material.id if material else None,
        quantity=data.quantity,
        movement_type="damage" if is_damaged else "return",
        unit_cost=source.unit_cost,
        reason=data.reason.strip() or ("Merma de material dañado" if is_damaged else "Devolución de material sobrante"),
        created_by=identity.email or "",
    )
    if is_damaged and not source.reason.startswith("Salida para consumo"):
        if material:
            material.consumed_quantity = Decimal(str(material.consumed_quantity)) + Decimal(str(data.quantity))
        db.add(InventoryMovement(
            item_id=source.item_id,
            installation_id=source.installation_id,
            related_movement_id=source.id,
            work_order_material_id=material.id if material else None,
            quantity=data.quantity,
            movement_type="consumption",
            unit_cost=source.unit_cost,
            reason="Consumo por merma de material dañado",
            created_by=identity.email or "",
        ))
    if material:
        if not is_damaged:
            material.preissued_quantity = Decimal(str(material.preissued_quantity)) - Decimal(str(data.quantity))
        if source.reason.startswith("Salida para consumo") and not is_damaged:
            material.consumed_quantity = Decimal(str(material.consumed_quantity)) - Decimal(str(data.quantity))
            consumption = db.scalar(select(InventoryMovement).where(
                InventoryMovement.related_movement_id == source.id,
                InventoryMovement.movement_type == "consumption",
            ).with_for_update())
            if consumption is not None:
                db.add(InventoryMovement(
                    item_id=source.item_id,
                    installation_id=source.installation_id,
                    related_movement_id=consumption.id,
                    work_order_material_id=material.id,
                    quantity=data.quantity,
                    movement_type="consumption_return",
                    unit_cost=source.unit_cost,
                    reason="Consumo corregido por devolución de sobrante",
                    created_by=identity.email or "",
                ))
    db.add(movement); db.flush()
    _record_offline_operation(data, "return", movement.id, identity, db)
    _queue_low_stock_alert(db, background_tasks, item)
    db.commit(); db.refresh(movement)
    serialized_item = _serialize_inventory_item(item, identity)
    serialized_movement = _serialize_inventory_movement(movement, identity)
    return {"movement": serialized_movement, "item": serialized_item}


@router.get("/inventory/movements")
def list_inventory_movements(
    item_id: str | None = None,
    movement_type: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    q: str = "",
    department: str | None = None,
    limit: int = 500,
    offset: int = 0,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "inventory:read")),
    db: Session = Depends(get_db),
):
    if limit < 1 or limit > 500 or offset < 0:
        raise HTTPException(422, "La página debe tener entre 1 y 500 movimientos y un desplazamiento no negativo.")
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, "La fecha inicial debe ser anterior a la fecha final.")
    supported_types = {"in", "purchase", "out", "return", "damage", "waste", "receipt_reversal", "purchase_reversal", "consumption", "consumption_return"}
    if movement_type and movement_type not in supported_types:
        raise HTTPException(422, "El tipo de movimiento no es válido.")
    return_rows = aliased(InventoryMovement)
    returned_total = select(func.coalesce(func.sum(return_rows.quantity), 0)).where(
        return_rows.related_movement_id == InventoryMovement.id,
        return_rows.movement_type.in_(["return", "damage"]),
    ).correlate(InventoryMovement).scalar_subquery()
    reversal_rows = aliased(InventoryMovement)
    has_reversal = select(reversal_rows.id).where(
        reversal_rows.related_movement_id == InventoryMovement.id,
        reversal_rows.movement_type == "receipt_reversal",
    ).correlate(InventoryMovement).exists()
    later_rows = aliased(InventoryMovement)
    has_later_movement = select(later_rows.id).where(
        later_rows.item_id == InventoryMovement.item_id,
        later_rows.created_at > InventoryMovement.created_at,
        later_rows.reason != "existencia inicial",
    ).correlate(InventoryMovement).exists()
    purchase_supplier = aliased(Supplier)
    direct_supplier = aliased(Supplier)
    query = select(
        InventoryMovement,
        InventoryItem.name,
        InventoryItem.unit,
        returned_total.label("returned_quantity"),
        InventoryItem.quantity.label("current_quantity"),
        func.coalesce(direct_supplier.name, purchase_supplier.name, "").label("supplier_name"),
        func.coalesce(func.nullif(InventoryMovement.invoice_reference, ""), Purchase.invoice_number, "").label("invoice_reference"),
    ).join(
        InventoryItem, InventoryItem.id == InventoryMovement.item_id
    ).outerjoin(PurchaseLine, PurchaseLine.id == InventoryMovement.purchase_line_id
    ).outerjoin(Purchase, Purchase.id == PurchaseLine.purchase_id
    ).outerjoin(purchase_supplier, purchase_supplier.id == Purchase.supplier_id
    ).outerjoin(direct_supplier, direct_supplier.id == InventoryMovement.supplier_id)
    if item_id:
        query = query.where(InventoryMovement.item_id == item_id)
    if movement_type:
        query = query.where(InventoryMovement.movement_type == movement_type)
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(or_(
            InventoryMovement.folio.ilike(pattern), InventoryMovement.reason.ilike(pattern),
            InventoryMovement.source_reference.ilike(pattern), InventoryItem.name.ilike(pattern),
        ))
    if department:
        query = query.where(InventoryMovement.department.ilike(f"%{department.strip()}%"))
    if from_date:
        query = query.where(InventoryMovement.created_at >= datetime.combine(from_date, datetime.min.time(), tzinfo=timezone.utc))
    if to_date:
        query = query.where(InventoryMovement.created_at < datetime.combine(to_date + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc))
    if "instalador" in identity.roles:
        assigned_ids = select(InstallationAssignment.installation_id).where(
            func.lower(InstallationAssignment.installer_email) == (identity.email or "").strip().lower()
        )
        query = query.join(Installation, Installation.id == InventoryMovement.installation_id).where(or_(
            func.lower(Installation.lead_installer) == (identity.email or "").strip().lower(),
            Installation.id.in_(assigned_ids),
        ))
    query = query.order_by(InventoryMovement.created_at.desc(), InventoryMovement.id.desc()).limit(limit).offset(offset)
    rows = db.execute(query).all()
    result = []
    for movement, item_name, unit, returned_quantity, current_quantity, supplier_name, invoice_reference in rows:
        line = _serialize(movement)
        line.update({
            "item_name": item_name, "unit": unit,
            "signed_quantity": -float(movement.quantity) if movement.movement_type in {"out", "waste", "purchase_reversal", "receipt_reversal"} else (0.0 if movement.movement_type in {"consumption", "consumption_return", "damage"} else float(movement.quantity)),
            "supplier_name": supplier_name or "", "invoice_reference": invoice_reference or "",
        })
        is_manual_receipt = bool(
            movement.movement_type == "in"
            and not movement.installation_id
            and not movement.purchase_line_id
            and movement.reason.strip().lower() != "existencia inicial"
        )
        if is_manual_receipt:
            already_reversed = bool(db.scalar(select(has_reversal).where(InventoryMovement.id == movement.id)))
            has_later_activity = bool(db.scalar(select(has_later_movement).where(InventoryMovement.id == movement.id)))
            enough_stock = Decimal(str(current_quantity or 0)) >= Decimal(str(movement.quantity))
            line["can_reverse"] = not already_reversed and not has_later_activity and enough_stock
            if already_reversed:
                line["correction_note"] = "Esta entrada ya tiene una corrección enlazada en el kardex."
            elif has_later_activity:
                line["correction_note"] = "Hay movimientos posteriores; requiere conciliación de existencia y costeo antes de corregir."
            elif not enough_stock:
                line["correction_note"] = "La existencia actual es menor que esta entrada; requiere conteo y conciliación antes de corregir."
        else:
            line["can_reverse"] = False
        if movement.movement_type == "out":
            line["returnable_quantity"] = max(0.0, float(movement.quantity) - float(returned_quantity or 0))
        if not ({"inventory:costs:read", "inventory:manage"} & identity.permissions):
            line.pop("unit_cost", None)
        result.append(line)
    return result


@router.post("/expenses", status_code=201)
def add_expense(data: ExpenseInput, identity: AuthIdentity = Depends(require_permissions(auth_service, "expenses:write")), db: Session = Depends(get_db)):
    installation = db.get(Installation, data.installation_id) if data.installation_id else None
    if data.installation_id and not installation: raise HTTPException(404, "Instalación no encontrada.")
    if "instalador" in identity.roles and (installation is None or not _installer_has_assignment(db, installation, identity.email or "")):
        raise HTTPException(403, "Selecciona una orden asignada a tu cuenta para registrar gastos de campo.")
    project = db.get(Project, data.project_id) if data.project_id else None
    if data.project_id and project is None: raise HTTPException(404, "Proyecto no encontrado.")
    if installation and data.project_id and installation.project_id != data.project_id:
        raise HTTPException(422, "El proyecto seleccionado no corresponde a la orden de trabajo.")
    if installation:
        data.project_id = installation.project_id
    elif project is None and "instalador" in identity.roles:
        raise HTTPException(422, "Selecciona una orden asignada para vincular el gasto a su proyecto.")
    if installation and installation.status == "cancelled": raise HTTPException(409, "No se puede registrar un gasto en una orden cancelada.")
    operation = _find_offline_operation(data, "expense", identity, db)
    if operation:
        row = db.get(ProjectExpense, operation.result_id)
        if row is None:
            raise HTTPException(409, "El registro original de esta operación ya no está disponible.")
        account = db.get(FinancialAccount, row.account_id) if row.account_id else None
        result = _serialize(row)
        result.pop("receipt_drive_file_id", None)
        result["receipt_available"] = bool(row.receipt_drive_file_id or row.receipt_url)
        result["receipt_drive_available"] = bool(row.receipt_drive_file_id)
        result["receipt_filename"] = row.receipt_filename or None
        result["account_name"] = account.name if account else None
        return result
    if not data.account_id:
        raise HTTPException(422, "Selecciona la cuenta de caja o banco que pagó este gasto.")
    account = None
    if data.account_id:
        account = db.scalar(select(FinancialAccount).where(FinancialAccount.id == data.account_id, FinancialAccount.active.is_(True)).with_for_update())
        if account is None: raise HTTPException(404, "Selecciona una cuenta de caja o banco activa.")
    row = ProjectExpense(**data.model_dump(exclude={"operation_id"}), created_by=identity.email); db.add(row); db.flush()
    if account:
        movement = CashMovement(account_id=account.id, direction="out", amount=data.amount,
            category=f"Gasto · {data.category}", description=data.description,
            occurred_on=data.occurred_on, source_type="expense", source_id=row.id,
            created_by=identity.email or "")
        db.add(movement)
        cash_ledger = _ensure_accounting_bank_account(db, account, identity.email or "")
        root_code = "5000" if data.category.casefold() == "materiales" else "6100" if data.category.casefold() == "intereses" else "6200" if data.category.casefold() in {"otro", "préstamos"} else "6000"
        expense_root = db.scalar(select(AccountingAccount).where(AccountingAccount.code == root_code, AccountingAccount.is_group.is_(True)))
        if expense_root is None:
            expense_names={"5000":"Costo de venta","6000":"Gastos de operación","6100":"Gastos financieros","6200":"Gastos personales y otros"}
            expense_root=AccountingAccount(code=root_code,name=expense_names[root_code],account_type="expense",is_group=True,created_by=identity.email or "")
            db.add(expense_root); db.flush()
        if cash_ledger is None:
            raise HTTPException(409, "No se pudo vincular la cuenta financiera con su subcuenta contable.")
        expense_ledger = db.scalar(select(AccountingAccount).where(AccountingAccount.parent_id == expense_root.id, AccountingAccount.name == data.category, AccountingAccount.is_group.is_(False)))
        if expense_ledger is None:
            expense_ledger = AccountingAccount(
                code=f"{root_code}-{row.id[:12]}", name=data.category, account_type="expense",
                parent_id=expense_root.id, cash_flow_activity="operating", created_by=identity.email or "",
            )
            db.add(expense_ledger); db.flush()
        db.add(_make_accounting_entry(
            description=f"Gasto · {data.category}: {data.description}", occurred_on=data.occurred_on,
            reference=row.id, source_type="expense", source_id=row.id, project_id=row.project_id,
            created_by=identity.email or "",
            lines=[AccountingLine(account_id=expense_ledger.id, debit=data.amount, credit=0), AccountingLine(account_id=cash_ledger.id, debit=0, credit=data.amount)],
        ))
    _record_offline_operation(data, "expense", row.id, identity, db)
    db.commit(); db.refresh(row)
    result = _serialize(row)
    result.pop("receipt_drive_file_id", None)
    result["receipt_available"] = bool(row.receipt_drive_file_id or row.receipt_url)
    result["receipt_drive_available"] = bool(row.receipt_drive_file_id)
    result["receipt_filename"] = row.receipt_filename or None
    result["account_name"] = account.name if account else None
    return result


@router.get("/expenses", dependencies=[Depends(require_permissions(auth_service, "expenses:read"))])
def list_expenses(db: Session = Depends(get_db)):
    rows = db.scalars(select(ProjectExpense).order_by(ProjectExpense.occurred_on.desc(), ProjectExpense.created_at.desc())).all()
    result = []
    for row in rows:
        item = _serialize(row)
        account = db.get(FinancialAccount, row.account_id) if row.account_id else None
        item["account_name"] = account.name if account else None
        item["can_reverse"] = row.reversal_of_id is None and db.scalar(
            select(ProjectExpense.id).where(ProjectExpense.reversal_of_id == row.id)
        ) is None
        item["receipt_available"] = bool(row.receipt_drive_file_id or row.receipt_url)
        item["receipt_drive_available"] = bool(row.receipt_drive_file_id)
        item["receipt_filename"] = row.receipt_filename or None
        item.pop("receipt_drive_file_id", None)
        installation = db.get(Installation, row.installation_id) if row.installation_id else None
        customer = db.get(Customer, installation.customer_id) if installation else None
        linked_project_id = row.project_id or (installation.project_id if installation else None)
        project = db.get(Project, linked_project_id) if linked_project_id else None
        item["project_customer"] = project.name if project else (customer.name if customer else "Gasto operativo")
        item["project_code"] = project.code if project else ""
        item["project_city"] = customer.city if customer else ""
        result.append(item)
    return result


@router.get("/expenses/payment-accounts", dependencies=[Depends(require_permissions(auth_service, "expenses:write"))])
def list_expense_payment_accounts(db: Session = Depends(get_db)):
    """Expose only selectable account labels to field expense entry; omit balances."""
    return [
        {"id": row.id, "name": row.name, "account_type": row.account_type}
        for row in db.scalars(select(FinancialAccount).where(FinancialAccount.active.is_(True)).order_by(FinancialAccount.account_type, FinancialAccount.name)).all()
    ]


@router.put("/expenses/{expense_id}/receipt-file")
async def upload_expense_receipt_file(
    expense_id: str,
    request: Request,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "expenses:write")),
    db: Session = Depends(get_db),
):
    expense = db.get(ProjectExpense, expense_id)
    if expense is None:
        raise HTTPException(404, "Gasto no encontrado.")
    if "instalador" in identity.roles:
        installation = db.get(Installation, expense.installation_id) if expense.installation_id else None
        if installation is None or not _installer_has_assignment(db, installation, identity.email or ""):
            raise HTTPException(403, "Solo puedes adjuntar comprobantes a gastos de tus órdenes asignadas.")
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    file_type = _EXPENSE_RECEIPT_TYPES.get(content_type)
    if file_type is None:
        raise HTTPException(415, "Adjunta un comprobante PDF, JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    if declared_length > _MAX_MATERIAL_REQUEST_BYTES:
        raise HTTPException(413, "El comprobante debe pesar 12 MB o menos.")
    collected = bytearray()
    async for chunk in request.stream():
        if len(collected) + len(chunk) > _MAX_MATERIAL_REQUEST_BYTES:
            raise HTTPException(413, "El comprobante debe pesar 12 MB o menos.")
        collected.extend(chunk)
    content = bytes(collected)
    if not content:
        raise HTTPException(400, "El archivo está vacío.")
    if not content.startswith(file_type[1]) or (content_type == "image/webp" and content[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del comprobante no coincide con su formato.")
    raw_name = unquote(request.headers.get("x-document-name", "comprobante"))
    raw_name = raw_name.replace("\\", "/").split("/")[-1]
    filename = re.sub(r"[^\w.() -]", "_", raw_name, flags=re.UNICODE).strip(" .")[:220] or "comprobante"
    extension = file_type[0]
    if not filename.lower().endswith(extension):
        filename = f"{filename.rsplit('.', 1)[0] if '.' in filename else filename}{extension}"
    try:
        drive_id = save_private_file(
            filename=f"gasto-{expense.id}-{filename}", content=content,
            content_type=content_type, existing_file_id=expense.receipt_drive_file_id,
        )
    except RuntimeError as error:
        if str(error) == "not_configured":
            raise HTTPException(503, "drive_not_configured") from None
        raise HTTPException(502, "No se pudo archivar el comprobante en Drive.") from None
    except Exception:
        raise HTTPException(502, "No se pudo archivar el comprobante en Drive.") from None
    expense.receipt_drive_file_id = drive_id
    expense.receipt_filename = filename
    expense.receipt_content_type = content_type
    expense.receipt_updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"saved": True, "filename": filename, "content_type": content_type, "updated_at": expense.receipt_updated_at.isoformat()}


@router.get("/expenses/{expense_id}/receipt-file")
def get_expense_receipt_file(
    expense_id: str,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "expenses:read")),
    db: Session = Depends(get_db),
):
    expense = db.get(ProjectExpense, expense_id)
    if expense is None:
        raise HTTPException(404, "Gasto no encontrado.")
    if not expense.receipt_drive_file_id:
        raise HTTPException(404, "Este gasto no tiene un comprobante archivado.")
    try:
        stored = download_private_file(expense.receipt_drive_file_id)
    except Exception:
        raise HTTPException(502, "No se pudo recuperar el comprobante archivado.") from None
    filename = expense.receipt_filename or "comprobante"
    return Response(
        content=stored.content, media_type=expense.receipt_content_type or "application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{urlquote(filename)}"},
    )


@router.post("/expenses/{expense_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "expenses:write"))])
def reverse_expense(expense_id: str, data: PaymentCorrectionInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if "instalador" in identity.roles:
        raise HTTPException(403, "Solo administración o contabilidad puede corregir gastos registrados.")
    original = db.scalar(select(ProjectExpense).where(ProjectExpense.id == expense_id).with_for_update())
    if original is None:
        raise HTTPException(404, "Gasto no encontrado.")
    if original.reversal_of_id is not None:
        raise HTTPException(409, "Una corrección no puede revertirse; registra un nuevo gasto si corresponde.")
    if db.scalar(select(ProjectExpense.id).where(ProjectExpense.reversal_of_id == original.id)):
        raise HTTPException(409, "Este gasto ya tiene una corrección registrada.")

    original_cash = db.scalars(select(CashMovement).where(
        CashMovement.source_type == "expense", CashMovement.source_id == original.id,
    ).with_for_update()).all()
    if original.account_id and len(original_cash) != 1:
        raise HTTPException(409, "No se puede corregir: el gasto no tiene exactamente un movimiento de caja/banco relacionado.")
    if not original.account_id and original_cash:
        raise HTTPException(409, "El gasto de campo tiene un movimiento de caja inesperado; revisa el origen antes de corregirlo.")
    if original_cash and db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == original_cash[0].id)):
        raise HTTPException(409, "El movimiento de cuenta ya tiene una reversa registrada; revisa el historial.")

    correction = ProjectExpense(
        installation_id=original.installation_id,
        project_id=original.project_id,
        category=original.category,
        expense_type=original.expense_type,
        description=f"Corrección del gasto {original.id}: {data.reason}",
        amount=-Decimal(original.amount),
        occurred_on=business_today(),
        receipt_url="",
        account_id=original.account_id,
        created_by=identity.email or "",
        reversal_of_id=original.id,
    )
    db.add(correction)
    db.flush()
    if original_cash:
        movement = original_cash[0]
        db.add(CashMovement(
            account_id=movement.account_id,
            direction="in",
            amount=movement.amount,
            category="Corrección de gasto",
            description=f"Corrección del gasto {original.id}: {data.reason}",
            occurred_on=business_today(),
            source_type="expense_reversal",
            source_id=original.id,
            reversal_of_id=movement.id,
            created_by=identity.email or "",
        ))
    original_entry = db.scalar(select(AccountingEntry).where(AccountingEntry.source_type == "expense", AccountingEntry.source_id == original.id))
    if original_entry:
        original_lines = db.scalars(select(AccountingLine).where(AccountingLine.entry_id == original_entry.id)).all()
        db.add(_make_accounting_entry(
            description=f"Reversa contable de gasto {original.id}: {data.reason}", occurred_on=business_today(),
            reference=original.id, source_type="expense_reversal", source_id=original.id,
            project_id=original.project_id, created_by=identity.email or "",
            lines=[AccountingLine(account_id=line.account_id, customer_id=line.customer_id, memo=f"Reversa · {line.memo}" if line.memo else "Reversa de gasto", debit=line.credit, credit=line.debit) for line in original_lines],
        ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Este gasto ya tiene una corrección registrada.")
    db.refresh(correction)
    account = db.get(FinancialAccount, correction.account_id) if correction.account_id else None
    result = _serialize(correction)
    result["account_name"] = account.name if account else None
    return result


@router.get("/accounts", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def list_financial_accounts(db: Session = Depends(get_db)):
    result = []
    for account in db.scalars(select(FinancialAccount).where(FinancialAccount.active.is_(True)).order_by(FinancialAccount.name)).all():
        movements = db.scalars(select(CashMovement).where(CashMovement.account_id == account.id)).all()
        balance = Decimal(account.opening_balance) + sum(
            (Decimal(movement.amount) if movement.direction == "in" else -Decimal(movement.amount) for movement in movements),
            Decimal("0"),
        )
        result.append({**_serialize(account), "current_balance": balance, "movement_count": len(movements)})
    return result


def _accounting_account_row(account: AccountingAccount, accounts_by_id: dict[str, AccountingAccount]):
    parent = accounts_by_id.get(account.parent_id or "")
    return {
        **_serialize(account),
        "parent_name": parent.name if parent else None,
        "customer_name": None,
        "supplier_name": None,
        "financial_account_name": None,
    }


def _ensure_accounting_customer_account(db: Session, customer: Customer, email: str) -> AccountingAccount | None:
    parent = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "1120"))
    if parent is None:
        return None
    existing = db.scalar(select(AccountingAccount).where(AccountingAccount.linked_customer_id == customer.id))
    if existing:
        return existing
    account = AccountingAccount(
        code=f"1120-{customer.id[:12]}", name=customer.name, account_type="asset",
        parent_id=parent.id, linked_customer_id=customer.id, cash_flow_activity="operating",
        created_by=email,
    )
    db.add(account)
    db.flush()
    return account


def _ensure_accounting_supplier_account(db: Session, supplier: Supplier, email: str) -> AccountingAccount | None:
    existing = db.scalar(select(AccountingAccount).where(AccountingAccount.linked_supplier_id == supplier.id))
    if existing:
        return existing
    parent = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "2110"))
    if parent is None:
        current = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "2100"))
        if current is None:
            liabilities = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "2000"))
            if liabilities is None:
                liabilities = AccountingAccount(code="2000", name="Pasivo", account_type="liability", is_group=True, created_by=email)
                db.add(liabilities); db.flush()
            current = AccountingAccount(code="2100", name="Pasivo corriente", account_type="liability", parent_id=liabilities.id, is_group=True, created_by=email)
            db.add(current); db.flush()
        parent = AccountingAccount(code="2110", name="Proveedores", account_type="liability", parent_id=current.id, is_group=True, created_by=email)
        db.add(parent); db.flush()
    account = AccountingAccount(
        code=f"2110-{supplier.id[:12]}", name=supplier.name, account_type="liability",
        parent_id=parent.id, linked_supplier_id=supplier.id, cash_flow_activity="operating",
        created_by=email,
    )
    db.add(account); db.flush()
    return account


def _ensure_accounting_bank_account(db: Session, account: FinancialAccount, email: str) -> AccountingAccount | None:
    existing = db.scalar(select(AccountingAccount).where(AccountingAccount.linked_financial_account_id == account.id))
    if existing:
        return existing
    parent = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "1110"))
    if parent is None:
        assets = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "1000"))
        if assets is None:
            assets = AccountingAccount(code="1000", name="Activo", account_type="asset", is_group=True, created_by=email)
            db.add(assets); db.flush()
        parent = AccountingAccount(code="1110", name="Caja y bancos", account_type="asset", parent_id=assets.id, is_group=True, created_by=email)
        db.add(parent); db.flush()
    row = AccountingAccount(
        code=f"1110-{account.id[:12]}", name=account.name, account_type="asset", parent_id=parent.id,
        linked_financial_account_id=account.id, cash_flow_activity="exclude", created_by=email,
    )
    db.add(row); db.flush()
    return row


def _ensure_accounting_revenue_account(db: Session, email: str) -> AccountingAccount | None:
    existing = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "4100"))
    if existing:
        return existing
    parent = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "4000"))
    if parent is None:
        return None
    row = AccountingAccount(code="4100", name="Ventas de sistemas solares", account_type="income", parent_id=parent.id, cash_flow_activity="operating", created_by=email)
    db.add(row); db.flush()
    return row


def _make_accounting_entry(*, description: str, occurred_on: date, reference: str, source_type: str, source_id: str, project_id: str | None, created_by: str, lines: list[AccountingLine]) -> AccountingEntry:
    return AccountingEntry(
        folio=f"ASI-{occurred_on:%y%m%d}-{uuid4().hex[:6].upper()}", occurred_on=occurred_on,
        description=description, reference=reference, source_type=source_type, source_id=source_id,
        project_id=project_id, created_by=created_by, lines=lines,
    )


@router.get("/accounting/accounts", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def list_accounting_accounts(db: Session = Depends(get_db)):
    rows = db.scalars(select(AccountingAccount).where(AccountingAccount.active.is_(True)).order_by(AccountingAccount.code)).all()
    by_id = {row.id: row for row in rows}
    customer_ids = {row.linked_customer_id for row in rows if row.linked_customer_id}
    supplier_ids = {row.linked_supplier_id for row in rows if row.linked_supplier_id}
    financial_ids = {row.linked_financial_account_id for row in rows if row.linked_financial_account_id}
    customers = {row.id: row.name for row in db.scalars(select(Customer).where(Customer.id.in_(customer_ids))).all()} if customer_ids else {}
    suppliers = {row.id: row.name for row in db.scalars(select(Supplier).where(Supplier.id.in_(supplier_ids))).all()} if supplier_ids else {}
    financials = {row.id: row.name for row in db.scalars(select(FinancialAccount).where(FinancialAccount.id.in_(financial_ids))).all()} if financial_ids else {}
    result = []
    for row in rows:
        payload = _accounting_account_row(row, by_id)
        payload["customer_name"] = customers.get(row.linked_customer_id)
        payload["supplier_name"] = suppliers.get(row.linked_supplier_id)
        payload["financial_account_name"] = financials.get(row.linked_financial_account_id)
        result.append(payload)
    return result


@router.post("/accounting/accounts", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:manage"))])
def create_accounting_account(data: AccountingAccountInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    parent = db.get(AccountingAccount, data.parent_id) if data.parent_id else None
    if data.parent_id and parent is None:
        raise HTTPException(404, "La cuenta superior no existe.")
    if parent and (not parent.is_group or parent.account_type != data.account_type):
        raise HTTPException(422, "El padre debe ser una sección del mismo tipo contable.")
    if not data.is_group and not parent:
        raise HTTPException(422, "Selecciona la sección donde se agregará la cuenta.")
    if data.is_group and (data.linked_customer_id or data.linked_supplier_id or data.linked_financial_account_id):
        raise HTTPException(422, "Una sección no puede vincularse a cliente, proveedor ni cuenta bancaria.")
    if data.linked_customer_id and db.get(Customer, data.linked_customer_id) is None:
        raise HTTPException(404, "El cliente relacionado no existe.")
    if data.linked_financial_account_id and db.get(FinancialAccount, data.linked_financial_account_id) is None:
        raise HTTPException(404, "La cuenta de caja o banco relacionada no existe.")
    if data.linked_customer_id and data.account_type != "asset":
        raise HTTPException(422, "Las subcuentas de clientes por cobrar deben ser de activo.")
    if data.linked_supplier_id and db.get(Supplier, data.linked_supplier_id) is None:
        raise HTTPException(404, "El proveedor relacionado no existe.")
    if data.linked_supplier_id and data.account_type != "liability":
        raise HTTPException(422, "Las subcuentas de proveedores deben ser de pasivo.")
    if db.scalar(select(AccountingAccount.id).where(AccountingAccount.code == data.code.strip())):
        raise HTTPException(409, "El código contable ya está en uso.")
    if data.linked_financial_account_id and db.scalar(select(AccountingAccount.id).where(AccountingAccount.linked_financial_account_id == data.linked_financial_account_id)):
        raise HTTPException(409, "Esta cuenta de caja o banco ya está vinculada a una subcuenta contable.")
    if data.linked_supplier_id and db.scalar(select(AccountingAccount.id).where(AccountingAccount.linked_supplier_id == data.linked_supplier_id)):
        raise HTTPException(409, "Este proveedor ya tiene una subcuenta contable.")
    account_values = {**data.model_dump(), "code": data.code.strip(), "name": data.name.strip()}
    if data.linked_financial_account_id:
        account_values["cash_flow_activity"] = "exclude"
    row = AccountingAccount(**account_values, created_by=identity.email or "")
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "No se pudo agregar la cuenta por un conflicto con otra cuenta.")
    db.refresh(row)
    all_accounts = {item.id: item for item in db.scalars(select(AccountingAccount)).all()}
    return _accounting_account_row(row, all_accounts)


@router.get("/accounting/accounts/{account_id}/movements", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def accounting_account_movements(account_id: str, customer_id: str | None = None, db: Session = Depends(get_db)):
    account = db.get(AccountingAccount, account_id)
    if account is None:
        raise HTTPException(404, "Cuenta contable no encontrada.")
    if account.linked_customer_id and customer_id and account.linked_customer_id != customer_id:
        raise HTTPException(422, "El cliente no corresponde a esta subcuenta.")
    effective_customer = account.linked_customer_id or customer_id
    query = select(AccountingLine, AccountingEntry).join(AccountingEntry, AccountingEntry.id == AccountingLine.entry_id).where(
        AccountingLine.account_id == account_id, AccountingEntry.status == "posted",
    )
    if effective_customer:
        query = query.where(AccountingLine.customer_id == effective_customer)
    rows = db.execute(query.order_by(AccountingEntry.occurred_on, AccountingEntry.created_at, AccountingEntry.folio)).all()
    running = Decimal("0")
    natural_debit = account.account_type in ("asset", "expense")
    movements = []
    for line, entry in rows:
        running += Decimal(line.debit) - Decimal(line.credit) if natural_debit else Decimal(line.credit) - Decimal(line.debit)
        movements.append({"folio": entry.folio, "entry_id": entry.id, "occurred_on": entry.occurred_on, "description": entry.description, "reference": entry.reference, "debit": line.debit, "credit": line.credit, "balance": running, "memo": line.memo, "project_id": entry.project_id})
    customer = db.get(Customer, effective_customer) if effective_customer else None
    return {"account": {"id": account.id, "code": account.code, "name": account.name}, "customer": {"id": customer.id, "name": customer.name} if customer else None, "balance": running, "movements": movements}


@router.get("/accounting/entries", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def list_accounting_entries(limit: int = Query(default=100, ge=1, le=500), db: Session = Depends(get_db)):
    entries = db.scalars(select(AccountingEntry).where(AccountingEntry.status == "posted").order_by(AccountingEntry.occurred_on.desc(), AccountingEntry.created_at.desc()).limit(limit)).all()
    result = []
    for entry in entries:
        lines = db.scalars(select(AccountingLine).where(AccountingLine.entry_id == entry.id)).all()
        result.append({**_serialize(entry), "debit_total": sum((Decimal(line.debit) for line in lines), Decimal("0")), "credit_total": sum((Decimal(line.credit) for line in lines), Decimal("0")), "line_count": len(lines)})
    return result


@router.post("/accounting/entries", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:write"))])
def create_accounting_entry(data: AccountingEntryInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    accounts = {row.id: row for row in db.scalars(select(AccountingAccount).where(AccountingAccount.active.is_(True))).all()}
    if any(line.account_id not in accounts or accounts[line.account_id].is_group for line in data.lines):
        raise HTTPException(422, "Selecciona únicamente cuentas contables activas que permitan registrar movimientos.")
    for line in data.lines:
        account = accounts[line.account_id]
        if line.customer_id and db.get(Customer, line.customer_id) is None:
            raise HTTPException(404, "Un cliente de la póliza no existe.")
        if account.linked_customer_id and line.customer_id != account.linked_customer_id:
            raise HTTPException(422, "Selecciona el cliente asociado a la subcuenta por cobrar.")
        if line.customer_id and account.account_type != "asset":
            raise HTTPException(422, "El cliente solo puede asociarse a una cuenta de activo.")
    if data.project_id and db.get(Project, data.project_id) is None:
        raise HTTPException(404, "El proyecto relacionado no existe.")
    entry = AccountingEntry(
        folio=f"ASI-{data.occurred_on:%y%m%d}-{uuid4().hex[:6].upper()}",
        occurred_on=data.occurred_on, description=data.description.strip(), reference=data.reference.strip(),
        project_id=data.project_id, source_type="manual", created_by=identity.email or "",
        lines=[AccountingLine(**line.model_dump()) for line in data.lines],
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {**_serialize(entry), "lines": [_serialize(line) for line in entry.lines]}


def _account_root_code(account: AccountingAccount, by_id: dict[str, AccountingAccount]) -> str:
    current = account
    while current.parent_id and current.parent_id in by_id:
        current = by_id[current.parent_id]
    return current.code


@router.get("/accounting/statements", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def accounting_statements(from_date: date | None = None, to_date: date | None = None, project_id: str | None = None, db: Session = Depends(get_db)):
    end_date = to_date or business_today()
    start_date = from_date or end_date.replace(day=1)
    if start_date > end_date:
        raise HTTPException(422, "La fecha inicial debe ser anterior o igual a la final.")
    accounts = db.scalars(select(AccountingAccount).where(AccountingAccount.active.is_(True)).order_by(AccountingAccount.code)).all()
    by_id = {account.id: account for account in accounts}
    all_rows = db.execute(
        select(AccountingLine, AccountingEntry).join(AccountingEntry, AccountingEntry.id == AccountingLine.entry_id)
        .where(AccountingEntry.status == "posted", AccountingEntry.occurred_on <= end_date)
    ).all()
    period_rows = [(line, entry) for line, entry in all_rows if entry.occurred_on >= start_date and (project_id is None or entry.project_id == project_id)]
    activity_totals = {key: {"inflows": Decimal("0"), "outflows": Decimal("0")} for key in ("operating", "investing", "financing")}
    account_period: dict[str, dict[str, Decimal]] = {}
    for line, entry in all_rows:
        totals = account_period.setdefault(line.account_id, {"debit": Decimal("0"), "credit": Decimal("0")})
        totals["debit"] += Decimal(line.debit)
        totals["credit"] += Decimal(line.credit)
    account_period_scope: dict[str, dict[str, Decimal]] = {}
    for line, entry in period_rows:
        totals = account_period_scope.setdefault(line.account_id, {"debit": Decimal("0"), "credit": Decimal("0")})
        totals["debit"] += Decimal(line.debit)
        totals["credit"] += Decimal(line.credit)
    cash_accounts = {account.id for account in accounts if account.account_type == "asset" and not account.is_group and _has_ancestor_code(account, by_id, "1110")}
    entries: dict[str, list[AccountingLine]] = {}
    for line, entry in period_rows:
        # Opening balances establish the starting position; they are not period cash flows.
        if entry.source_type == "financial_account_opening":
            continue
        entries.setdefault(entry.id, []).append(line)
    for lines in entries.values():
        cash_lines = [line for line in lines if line.account_id in cash_accounts]
        counterpart_lines = [line for line in lines if line.account_id not in cash_accounts]
        if not cash_lines or not counterpart_lines:
            continue
        counterpart_debit = sum((Decimal(line.debit) for line in counterpart_lines), Decimal("0"))
        counterpart_credit = sum((Decimal(line.credit) for line in counterpart_lines), Decimal("0"))
        for line in counterpart_lines:
            account = by_id[line.account_id]
            if account.cash_flow_activity not in activity_totals:
                continue
            weight_debit = Decimal(line.debit) / counterpart_debit if counterpart_debit else Decimal("0")
            weight_credit = Decimal(line.credit) / counterpart_credit if counterpart_credit else Decimal("0")
            cash_in = sum((Decimal(item.debit) for item in cash_lines), Decimal("0"))
            cash_out = sum((Decimal(item.credit) for item in cash_lines), Decimal("0"))
            activity_totals[account.cash_flow_activity]["inflows"] += cash_in * weight_credit
            activity_totals[account.cash_flow_activity]["outflows"] += cash_out * weight_debit
    def normalized_balance(account: AccountingAccount, totals: dict[str, Decimal]) -> Decimal:
        return totals["debit"] - totals["credit"] if account.account_type in ("asset", "expense") else totals["credit"] - totals["debit"]
    account_rows = []
    for account in accounts:
        totals = account_period.get(account.id, {"debit": Decimal("0"), "credit": Decimal("0")})
        balance = normalized_balance(account, totals)
        if not account.is_group and balance:
            account_rows.append({"id": account.id, "code": account.code, "name": account.name, "account_type": account.account_type, "parent_id": account.parent_id, "balance": balance})
    totals_by_type = {key: sum((row["balance"] for row in account_rows if row["account_type"] == key), Decimal("0")) for key in ("asset", "liability", "equity", "income", "expense")}
    net_result = totals_by_type["income"] - totals_by_type["expense"]
    period_account_rows = []
    for account in accounts:
        totals = account_period_scope.get(account.id, {"debit": Decimal("0"), "credit": Decimal("0")})
        balance = normalized_balance(account, totals)
        if not account.is_group and balance and account.account_type in ("income", "expense"):
            period_account_rows.append({"id": account.id, "code": account.code, "name": account.name, "account_type": account.account_type, "parent_id": account.parent_id, "balance": balance})
    result_by_class = {key: Decimal("0") for key in ("income", "cost_of_sales", "operating_expenses", "financial_expenses", "personal_other")}
    for row in period_account_rows:
        account = by_id[row["id"]]
        root = _account_root_code(account, by_id)
        if account.account_type == "income":
            result_by_class["income"] += row["balance"]
        elif account.account_type == "expense":
            bucket = {"5000": "cost_of_sales", "6100": "financial_expenses", "6200": "personal_other"}.get(root, "operating_expenses")
            result_by_class[bucket] += row["balance"]
    operating_result = result_by_class["income"] - result_by_class["cost_of_sales"] - result_by_class["operating_expenses"]
    period_result = operating_result - result_by_class["financial_expenses"] - result_by_class["personal_other"]
    cash_opening = Decimal("0")
    cash_closing = Decimal("0")
    for account_id in cash_accounts:
        end_totals = account_period.get(account_id, {"debit": Decimal("0"), "credit": Decimal("0")})
        start_totals = {"debit": Decimal("0"), "credit": Decimal("0")}
        for line, entry in all_rows:
            if line.account_id == account_id and (
                entry.occurred_on < start_date
                or (entry.source_type == "financial_account_opening" and entry.occurred_on <= end_date)
            ):
                start_totals["debit"] += Decimal(line.debit)
                start_totals["credit"] += Decimal(line.credit)
        cash_opening += normalized_balance(by_id[account_id], start_totals)
        cash_closing += normalized_balance(by_id[account_id], end_totals)
    return {
        "from_date": start_date, "to_date": end_date, "project_id": project_id,
        "balance_sheet": {"assets": totals_by_type["asset"], "liabilities": totals_by_type["liability"], "equity_accounts": totals_by_type["equity"], "retained_result": net_result, "liabilities_and_equity": totals_by_type["liability"] + totals_by_type["equity"] + net_result, "rows": [row for row in account_rows if row["account_type"] in ("asset", "liability", "equity")]},
        "income_statement": {**result_by_class, "operating_result": operating_result, "period_result": period_result, "rows": period_account_rows},
        "cash_flow": {"opening_cash": cash_opening, "closing_cash": cash_closing, "net_change": cash_closing - cash_opening, "activities": {key: {**value, "net": value["inflows"] - value["outflows"]} for key, value in activity_totals.items()}},
        "basis": "Solo incluye pólizas contables publicadas. Las operaciones de ventas, cobranza, compras e inventario no se modifican desde este libro.",
    }


def _has_ancestor_code(account: AccountingAccount, by_id: dict[str, AccountingAccount], code: str) -> bool:
    current = account
    while current:
        if current.code == code:
            return True
        current = by_id.get(current.parent_id or "")
    return False


@router.post("/accounts", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:manage"))])
def create_financial_account(data: FinancialAccountInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    row = FinancialAccount(**data.model_dump(), created_by=identity.email or "")
    db.add(row); db.flush()
    bank_group = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "1110"))
    equity_group = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "3000"))
    if bank_group and equity_group:
        bank_subaccount = AccountingAccount(
            code=f"1110-{row.id[:12]}", name=row.name, account_type="asset", parent_id=bank_group.id,
            linked_financial_account_id=row.id, cash_flow_activity="exclude", created_by=identity.email or "",
        )
        db.add(bank_subaccount)
        if Decimal(row.opening_balance) > 0:
            opening_equity = db.scalar(select(AccountingAccount).where(AccountingAccount.code == "3001"))
            if opening_equity is None:
                opening_equity = AccountingAccount(code="3001", name="Saldos iniciales y aportaciones", account_type="equity", parent_id=equity_group.id, cash_flow_activity="exclude", created_by="system")
                db.add(opening_equity); db.flush()
            db.add(AccountingEntry(
                folio=f"ASI-{row.opening_balance_date:%y%m%d}-{uuid4().hex[:6].upper()}",
                occurred_on=row.opening_balance_date, description=f"Saldo inicial de {row.name}",
                reference="Apertura de cuenta financiera", source_type="financial_account_opening", source_id=row.id,
                created_by=identity.email or "", lines=[
                    AccountingLine(account=bank_subaccount, debit=Decimal(row.opening_balance), credit=Decimal("0")),
                    AccountingLine(account=opening_equity, debit=Decimal("0"), credit=Decimal(row.opening_balance)),
                ],
            ))
    db.commit(); db.refresh(row)
    return {**_serialize(row), "current_balance": Decimal(row.opening_balance), "movement_count": 0}


@router.get("/accounts/{account_id}/movements", dependencies=[Depends(require_permissions(auth_service, "accounts:read"))])
def list_account_movements(account_id: str, db: Session = Depends(get_db)):
    account = db.get(FinancialAccount, account_id)
    if account is None:
        raise HTTPException(404, "Cuenta financiera no encontrada.")
    movements = db.scalars(select(CashMovement).where(CashMovement.account_id == account_id).order_by(CashMovement.occurred_on.desc(), CashMovement.created_at.desc())).all()
    return {
        "account": _serialize(account),
        "opening_balance": Decimal(account.opening_balance),
        "opening_balance_date": account.opening_balance_date,
        "movements": [_serialize(item) for item in movements],
    }


@router.post("/cash-movements", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:write"))])
def create_cash_movement(data: CashMovementInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    account = db.get(FinancialAccount, data.account_id)
    if account is None or not account.active:
        raise HTTPException(404, "Selecciona una cuenta activa.")
    row = CashMovement(**data.model_dump(), source_type="manual", created_by=identity.email or "")
    db.add(row); db.commit(); db.refresh(row)
    return _serialize(row)


@router.post("/cash-transfers", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:write"))])
def create_cash_transfer(data: CashTransferInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if data.source_account_id == data.destination_account_id:
        raise HTTPException(422, "Selecciona dos cuentas distintas para la transferencia.")
    accounts = db.scalars(select(FinancialAccount).where(
        FinancialAccount.id.in_([data.source_account_id, data.destination_account_id]),
    ).order_by(FinancialAccount.id).with_for_update()).all()
    by_id = {account.id: account for account in accounts}
    source = by_id.get(data.source_account_id)
    destination = by_id.get(data.destination_account_id)
    if source is None or destination is None or not source.active or not destination.active:
        raise HTTPException(404, "Selecciona dos cuentas activas.")
    if data.occurred_on < max(source.opening_balance_date, destination.opening_balance_date):
        raise HTTPException(422, "La fecha no puede ser anterior al saldo inicial de ambas cuentas.")
    transfer_id = str(uuid4())
    rows = [
        CashMovement(
            account_id=source.id, direction="out", amount=data.amount,
            category=f"Transferencia a {destination.name}", description=data.description,
            occurred_on=data.occurred_on, source_type="transfer", source_id=transfer_id,
            created_by=identity.email or "",
        ),
        CashMovement(
            account_id=destination.id, direction="in", amount=data.amount,
            category=f"Transferencia desde {source.name}", description=data.description,
            occurred_on=data.occurred_on, source_type="transfer", source_id=transfer_id,
            created_by=identity.email or "",
        ),
    ]
    db.add_all(rows); db.commit()
    for row in rows:
        db.refresh(row)
    return {"transfer_id": transfer_id, "movements": [_serialize(row) for row in rows]}


@router.post("/cash-movements/{movement_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:write"))])
def reverse_cash_movement(movement_id: str, data: PaymentCorrectionInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    original = db.scalar(select(CashMovement).where(CashMovement.id == movement_id).with_for_update())
    if original is None:
        raise HTTPException(404, "Movimiento de cuenta no encontrado.")
    if original.source_type in {"supplier_payment", "customer_payment"}:
        raise HTTPException(409, "Corrige este pago desde su compra o cuenta por cobrar para actualizar también el saldo relacionado.")
    if original.source_type not in {"manual", "transfer"}:
        raise HTTPException(409, "Este movimiento está ligado a otra operación; corrígelo desde su origen para conservar sus efectos relacionados.")
    if original.reversal_of_id is not None:
        raise HTTPException(409, "Una reversa no puede revertirse; registra un nuevo movimiento de corrección.")
    if original.source_type == "transfer":
        pair = db.scalars(select(CashMovement).where(
            CashMovement.source_type == "transfer", CashMovement.source_id == original.source_id,
        ).with_for_update()).all()
        if len(pair) != 2:
            raise HTTPException(409, "La transferencia no conserva sus dos movimientos relacionados.")
        if any(db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == row.id)) for row in pair):
            raise HTTPException(409, "Esta transferencia ya tiene una reversa registrada.")
        reversals = [CashMovement(
            account_id=row.account_id,
            direction="out" if row.direction == "in" else "in",
            amount=row.amount,
            category="Reversa de transferencia",
            description=f"Reversa de transferencia {original.source_id}: {data.reason}",
            occurred_on=business_today(), source_type="transfer_reversal", source_id=original.source_id,
            reversal_of_id=row.id, created_by=identity.email or "",
        ) for row in pair]
        db.add_all(reversals); db.commit()
        for row in reversals:
            db.refresh(row)
        return {"transfer_id": original.source_id, "movements": [_serialize(row) for row in reversals]}
    if db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == movement_id)):
        raise HTTPException(409, "Este movimiento ya tiene una reversa registrada.")
    reversal = CashMovement(
        account_id=original.account_id,
        direction="out" if original.direction == "in" else "in",
        amount=original.amount,
        category="Corrección",
        description=f"Reversa del movimiento {original.id}: {data.reason}",
        occurred_on=business_today(),
        source_type="reversal",
        source_id=original.id,
        reversal_of_id=original.id,
        created_by=identity.email or "",
    )
    db.add(reversal); db.commit(); db.refresh(reversal)
    return _serialize(reversal)


@router.get("/suppliers", dependencies=[Depends(require_permissions(auth_service, "suppliers:read"))])
def list_suppliers(db: Session = Depends(get_db)):
    rows = db.scalars(select(Supplier).order_by(Supplier.name)).all()
    results = []
    for row in rows:
        gross = Decimal(db.scalar(select(func.coalesce(func.sum(Purchase.total - Purchase.paid_amount), 0)).where(Purchase.supplier_id == row.id)) or 0)
        corrected = Decimal(db.scalar(select(func.coalesce(func.sum(PurchaseCorrection.amount), 0))
            .join(Purchase, Purchase.id == PurchaseCorrection.purchase_id).where(Purchase.supplier_id == row.id)) or 0)
        results.append({**_serialize(row), "current_balance": gross - corrected})
    return results


@router.post("/suppliers", status_code=201, dependencies=[Depends(require_permissions(auth_service, "suppliers:manage"))])
def create_supplier(data: SupplierInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    values = data.model_dump()
    values["name"] = values["name"].strip()
    values["rfc"] = values["rfc"].strip().upper()
    values["email"] = values["email"].strip().lower()
    if values["payment_terms"] == "cash":
        values["credit_days"] = 0
    row = Supplier(**values, created_by=identity.email or "")
    db.add(row); db.flush()
    _ensure_accounting_supplier_account(db, row, identity.email or "")
    db.commit(); db.refresh(row)
    return {**_serialize(row), "current_balance": Decimal("0")}


@router.get("/admin-files", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def list_admin_files(db: Session = Depends(get_db)):
    rows = db.scalars(select(AdminFile).order_by(AdminFile.filename, AdminFile.created_at)).all()
    return [{"id": row.id, "filename": row.filename, "content_type": row.content_type,
             "byte_size": row.byte_size, "created_by": row.created_by, "created_at": row.created_at}
            for row in rows]


@router.put("/admin-files", status_code=201, dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
async def upload_admin_file(
    request: Request,
    x_file_name: str = Header(alias="X-File-Name"),
    x_content_type: str = Header(alias="X-Content-Type"),
    identity: AuthIdentity = Depends(identity_dependency(auth_service)),
    db: Session = Depends(get_db),
):
    filename = unquote(x_file_name).replace("\\", "/").rsplit("/", 1)[-1].strip()
    content_type = x_content_type.strip().lower()
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    allowed = {"pdf": "application/pdf", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
    if not filename or len(filename) > 240 or extension not in allowed or content_type != allowed[extension]:
        raise HTTPException(415, "Solo se permiten archivos PDF y DOCX con su tipo de contenido correcto.")
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > 20 * 1024 * 1024:
            raise HTTPException(413, "El archivo supera el límite de 20 MB.")
    if not content or (extension == "pdf" and not content.startswith(b"%PDF")) or (extension == "docx" and not content.startswith(b"PK")):
        raise HTTPException(422, "El contenido no coincide con el archivo PDF o DOCX seleccionado.")
    try:
        drive_id = await run_in_threadpool(save_private_file, filename=f"ArcoEnergy · Admin Files · {filename}", content=bytes(content), content_type=content_type)
    except Exception:
        raise HTTPException(503, "No se pudo guardar el archivo en el Drive privado configurado.") from None
    row = AdminFile(filename=filename, content_type=content_type, drive_file_id=drive_id,
                    byte_size=len(content), created_by=identity.email or "")
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "No se pudo registrar el archivo por un conflicto de datos.") from None
    db.refresh(row)
    return {"id": row.id, "filename": row.filename, "content_type": row.content_type,
            "byte_size": row.byte_size, "created_by": row.created_by, "created_at": row.created_at}


@router.get("/admin-files/{file_id}/content", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def get_admin_file_content(file_id: str, db: Session = Depends(get_db)):
    row = db.get(AdminFile, file_id)
    if row is None:
        raise HTTPException(404, "Archivo administrativo no encontrado.")
    try:
        stored = download_private_file(row.drive_file_id)
    except Exception:
        raise HTTPException(502, "No se pudo recuperar el archivo del Drive privado.") from None
    return Response(content=stored.content, media_type=row.content_type,
                    headers={"Content-Disposition": f"inline; filename*=UTF-8''{urlquote(row.filename)}", "X-Content-Type-Options": "nosniff"})


def _purchase_result(db: Session, purchase: Purchase):
    supplier = db.get(Supplier, purchase.supplier_id)
    lines = db.scalars(select(PurchaseLine).where(PurchaseLine.purchase_id == purchase.id)).all()
    inventory_items = {item.id: item.name for item in db.scalars(
        select(InventoryItem).where(InventoryItem.id.in_([line.item_id for line in lines]))
    ).all()} if lines else {}
    payments = db.scalars(select(SupplierPayment).where(SupplierPayment.purchase_id == purchase.id).order_by(SupplierPayment.paid_on, SupplierPayment.created_at)).all()
    correction = db.scalar(select(PurchaseCorrection).where(PurchaseCorrection.purchase_id == purchase.id))
    reversed_payment_ids = {row[0] for row in db.execute(select(SupplierPayment.reversal_of_id).where(SupplierPayment.reversal_of_id.is_not(None))).all()}
    return {
        **_serialize_purchase_invoice(purchase),
        "status": "corrected" if correction else purchase.status,
        "supplier": {"id": supplier.id, "name": supplier.name} if supplier else None,
        "balance": Decimal("0") if correction else Decimal(purchase.total) - Decimal(purchase.paid_amount),
        "correction": _serialize(correction) if correction else None,
        "can_reverse": correction is None,
        "lines": [
            {**_serialize(line), "item_name": inventory_items.get(line.item_id, "Artículo")}
            for line in lines
        ],
        "payments": [{**_serialize(payment), "is_reversal": payment.reversal_of_id is not None,
            "can_reverse": payment.reversal_of_id is None and payment.id not in reversed_payment_ids}
            for payment in payments],
    }


def _record_supplier_payment(db: Session, purchase: Purchase, amount: Decimal, account_id: str, paid_on: date, reference: str, email: str):
    account = db.scalar(select(FinancialAccount).where(FinancialAccount.id == account_id, FinancialAccount.active.is_(True)).with_for_update())
    if account is None:
        raise HTTPException(404, "Selecciona una cuenta de caja o banco activa para registrar el pago.")
    cash = CashMovement(
        account_id=account.id,
        direction="out",
        amount=amount,
        category="Pago a proveedor",
        description=f"Pago a {db.get(Supplier, purchase.supplier_id).name} · {purchase.folio}",
        occurred_on=paid_on,
        source_type="supplier_payment",
        created_by=email,
    )
    db.add(cash); db.flush()
    payment = SupplierPayment(
        purchase_id=purchase.id,
        account_id=account.id,
        cash_movement_id=cash.id,
        amount=amount,
        paid_on=paid_on,
        reference=reference.strip(),
        created_by=email,
    )
    db.add(payment); db.flush()
    cash.source_id = payment.id
    purchase.paid_amount = Decimal(purchase.paid_amount) + amount
    purchase.status = "paid" if purchase.paid_amount >= purchase.total else "partially_paid"
    return payment


def _parse_purchase_cfdi_xml(raw_xml: str) -> dict:
    """Parse a CFDI invoice into a review proposal only; never persist source XML or post inventory here."""
    if len(raw_xml.encode("utf-8")) > 2 * 1024 * 1024:
        raise HTTPException(413, "El XML excede el límite de 2 MiB.")
    if re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", raw_xml, re.IGNORECASE):
        raise HTTPException(422, "El XML no debe declarar DTD ni entidades externas.")
    try:
        root = ET.fromstring(raw_xml)
    except ET.ParseError as exc:
        raise HTTPException(422, "El archivo no contiene un XML CFDI válido.") from exc
    if root.tag.rsplit("}", 1)[-1] != "Comprobante":
        raise HTTPException(422, "El XML debe tener un comprobante CFDI como raíz.")

    def attribute(node: ET.Element | None, name: str, default: str = "") -> str:
        if node is None:
            return default
        return node.attrib.get(name, node.attrib.get(name.lower(), default))

    def first(local_name: str, parent: ET.Element = root) -> ET.Element | None:
        return next((node for node in parent.iter() if node.tag.rsplit("}", 1)[-1] == local_name), None)

    version = attribute(root, "Version")
    if version not in {"3.3", "4.0"}:
        raise HTTPException(422, "Se admiten CFDI 3.3 y 4.0.")
    if attribute(root, "TipoDeComprobante").upper() != "I":
        raise HTTPException(422, "Solo se admiten CFDI de ingreso por compra; no notas de crédito ni complementos de pago.")
    currency = attribute(root, "Moneda", "MXN").upper()
    if currency != "MXN":
        raise HTTPException(422, "La compra solo se puede prellenar con facturas en MXN.")

    emitter = first("Emisor")
    issuer_rfc = attribute(emitter, "Rfc", attribute(emitter, "rfc")).strip().upper()
    issuer_name = attribute(emitter, "Nombre", attribute(emitter, "nombre")).strip()
    if not issuer_rfc:
        raise HTTPException(422, "El XML no incluye el RFC del proveedor emisor.")

    stamp = first("TimbreFiscalDigital")
    invoice_reference = attribute(stamp, "UUID").strip().upper()
    if not invoice_reference:
        series, folio = attribute(root, "Serie").strip(), attribute(root, "Folio").strip()
        invoice_reference = f"{series}-{folio}".strip("-")
    if not invoice_reference:
        raise HTTPException(422, "El CFDI no tiene UUID ni referencia de serie/folio.")

    raw_date = attribute(root, "Fecha")
    try:
        purchase_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00")).date().isoformat()
    except ValueError as exc:
        raise HTTPException(422, "La fecha de emisión del CFDI no es válida.") from exc

    def decimal_attr(node: ET.Element, name: str, *, required: bool = True) -> Decimal:
        raw_value = attribute(node, name)
        if not raw_value and not required:
            return Decimal("0")
        try:
            value = Decimal(raw_value)
        except (InvalidOperation, ValueError) as exc:
            raise HTTPException(422, f"El campo {name} no contiene un importe válido.") from exc
        if not value.is_finite() or len(value.as_tuple().digits) > 24 or value.adjusted() > 14 or value.as_tuple().exponent < -8:
            raise HTTPException(422, f"El campo {name} no contiene un importe válido.")
        return value

    concepts = [node for node in root.iter() if node.tag.rsplit("}", 1)[-1] == "Concepto"]
    if not concepts or len(concepts) > 100:
        raise HTTPException(422, "El CFDI debe contener entre 1 y 100 conceptos.")
    lines = []
    for concept in concepts:
        quantity = decimal_attr(concept, "Cantidad")
        amount = decimal_attr(concept, "Importe", required=False)
        discount = decimal_attr(concept, "Descuento", required=False)
        unit_price = decimal_attr(concept, "ValorUnitario", required=False)
        if quantity <= 0:
            raise HTTPException(422, "El CFDI contiene una cantidad no válida.")
        # Import is the source line amount; subtract its explicit line discount.
        net_amount = amount - discount if amount else quantity * unit_price - discount
        if net_amount <= 0:
            raise HTTPException(422, "El CFDI contiene un concepto con importe neto no positivo.")
        unit_cost = (net_amount / quantity).quantize(Decimal("0.01"))
        lines.append({
            "identifier": attribute(concept, "NoIdentificacion").strip(),
            "product_service_key": attribute(concept, "ClaveProdServ").strip(),
            "description": attribute(concept, "Descripcion").strip(),
            "quantity": quantity,
            "unit": attribute(concept, "Unidad", attribute(concept, "ClaveUnidad", "pieza")).strip() or "pieza",
            "net_line_amount": net_amount,
            "unit_cost_before_global_adjustments": unit_cost,
        })

    subtotal = decimal_attr(root, "SubTotal", required=False)
    global_discount = decimal_attr(root, "Descuento", required=False)
    invoice_total = decimal_attr(root, "Total")
    if subtotal < 0 or global_discount < 0 or invoice_total < 0:
        raise HTTPException(422, "El CFDI contiene totales negativos no admitidos.")
    return {
        "version": version,
        "invoice_reference": invoice_reference,
        "purchase_date": purchase_date,
        "currency": currency,
        "supplier_rfc": issuer_rfc,
        "supplier_name": issuer_name,
        "declared_subtotal": subtotal,
        "global_discount": global_discount,
        "declared_total": invoice_total,
        "concepts": lines,
        "review_only": True,
        "source_xml_stored": False,
        "requires_accounting_review": bool(global_discount or invoice_total != subtotal - global_discount),
    }


@router.post("/purchases/parse-cfdi", dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def parse_purchase_cfdi(data: PurchaseInvoiceXmlInput):
    """Read a local user's CFDI into a proposal that must be reviewed before posting a purchase."""
    return _parse_purchase_cfdi_xml(data.xml)


@router.get("/purchases", dependencies=[Depends(require_permissions(auth_service, "purchases:read"))])
def list_purchases(db: Session = Depends(get_db)):
    return [_purchase_result(db, row) for row in db.scalars(select(Purchase).order_by(Purchase.purchase_date.desc(), Purchase.created_at.desc())).all()]


_PURCHASE_INVOICE_TYPES = {
    "application/pdf": (".pdf", b"%PDF-"),
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", b"RIFF"),
}
_PURCHASE_INVOICE_MAX_BYTES = 12 * 1024 * 1024


def _extract_purchase_invoice_text(content: bytes, content_type: str) -> tuple[str, str]:
    """Extract invoice text for review without persisting the uploaded source."""
    import pypdfium2 as pdfium
    import pytesseract
    from PIL import Image, ImageOps

    if content_type == "application/pdf":
        try:
            with _pdfium_lock:
                document = pdfium.PdfDocument(content)
                if len(document) > 20:
                    document.close()
                    raise HTTPException(413, "La lectura admite hasta 20 páginas por factura.")
                searchable = "\n".join(document[index].get_textpage().get_text_range() for index in range(len(document)))
                if len(searchable.strip()) >= 40:
                    document.close()
                    return searchable.strip(), "texto_pdf"
                if len(document) > 8:
                    document.close()
                    raise HTTPException(413, "El OCR admite hasta 8 páginas escaneadas por factura.")
                images = []
                for index in range(len(document)):
                    page = document[index]
                    width, height = page.get_size()
                    scale = min(2.0, (2_000_000 / max(width * height, 1.0)) ** 0.5)
                    images.append(page.render(scale=scale).to_pil().copy())
                document.close()
        except Exception as exc:
            if isinstance(exc, HTTPException):
                raise
            raise HTTPException(422, "No se pudo abrir el PDF de la factura.") from exc
    else:
        try:
            image = Image.open(BytesIO(content))
        except Exception as exc:
            raise HTTPException(422, "No se pudo abrir la fotografía de la factura.") from exc
        if image.width * image.height > 20_000_000:
            raise HTTPException(413, "La imagen de la factura excede 20 megapíxeles.")
        try:
            image = ImageOps.exif_transpose(image)
            image.load()
        except Exception as exc:
            raise HTTPException(422, "No se pudo decodificar la fotografía de la factura.") from exc
        images = iter((image,))

    try:
        extracted = "\n\n".join(
            pytesseract.image_to_string(image.convert("RGB"), lang="spa+eng", config="--psm 6", timeout=12).strip()
            for image in images
        ).strip()
    except pytesseract.TesseractNotFoundError as exc:
        raise HTTPException(503, "El servicio OCR no está disponible temporalmente.") from exc
    except pytesseract.TesseractError as exc:
        raise HTTPException(503, "No está disponible el idioma requerido para OCR.") from exc
    except RuntimeError as exc:
        raise HTTPException(504, "La lectura OCR excedió el tiempo permitido.") from exc
    if not extracted:
        raise HTTPException(422, "No se detectó texto legible. Captura los datos manualmente y adjunta el archivo.")
    return extracted, "ocr"


def _suggest_purchase_invoice_fields(text: str) -> dict[str, list[dict[str, str]]]:
    """Extract reviewable invoice field candidates; these values never post accounting entries."""
    from datetime import date

    suggestions: dict[str, list[dict[str, str]]] = {
        "supplier_rfc": [], "invoice_reference": [], "purchase_date": [], "declared_total": [],
    }
    seen: dict[str, set[str]] = {key: set() for key in suggestions}

    def add(field: str, value: str, source: str) -> None:
        normalized = value.strip()
        key = normalized.casefold()
        if normalized and key not in seen[field] and len(suggestions[field]) < 8:
            seen[field].add(key)
            suggestions[field].append({"value": normalized, "source": source.strip()[:240]})

    date_pattern = re.compile(r"(?<!\d)(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})(?!\d)")
    amount_pattern = re.compile(r"(?<!\d)(?:\$\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)")
    for raw_line in text.splitlines()[:2000]:
        line = raw_line.strip()
        if not line:
            continue
        upper = line.upper()
        for match in re.finditer(r"\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b", upper):
            add("supplier_rfc", match.group(0), line)
        if re.search(r"\b(folio|factura|uuid|folio fiscal|no\.?\s*(?:de\s*)?factura|serie)\b", upper, re.I):
            candidate = re.search(r"(?:folio\s*fiscal|folio|factura|uuid|no\.?\s*(?:de\s*)?factura|serie)\s*[:#-]?\s*([A-Z0-9][A-Z0-9./_-]{2,})", line, re.I)
            if candidate:
                value = candidate.group(1).rstrip(".,;:")
                if value.casefold() not in {"electronica", "electrónica", "de", "fecha"}:
                    add("invoice_reference", value, line)
        if re.search(r"\b(fecha|date)\b", upper, re.I) and not re.search(r"\b(vencimiento|pago|limite|l[ií]mite)\b", upper, re.I):
            for match in date_pattern.finditer(line):
                value = match.group(1)
                try:
                    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                        parsed = date.fromisoformat(value)
                    else:
                        day, month, year = re.split(r"[/-]", value)
                        parsed = date(int(year), int(month), int(day))
                    add("purchase_date", parsed.isoformat(), line)
                except ValueError:
                    continue
        if re.search(r"\b(total|importe total|total a pagar|gran total|amount due)\b", upper, re.I) and not re.search(r"\b(subtotal|impuesto|iva|traslado|retenci[oó]n|descuento)\b", upper, re.I):
            for match in amount_pattern.finditer(line):
                value = match.group(1).replace(",", "")
                try:
                    amount = float(value)
                except ValueError:
                    continue
                if amount >= 0:
                    add("declared_total", f"{amount:.2f}", line)
    return suggestions


@router.post("/inventory/read-material-request", dependencies=[Depends(require_permissions(auth_service, "inventory:issue"))])
async def read_material_request_document(request: Request):
    """Read a service-order attachment transiently so staff can review it before issuing stock."""
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    expected = _PURCHASE_INVOICE_TYPES.get(content_type)
    if expected is None:
        raise HTTPException(415, "Selecciona un PDF o fotografía JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    if declared_length > _PURCHASE_INVOICE_MAX_BYTES:
        raise HTTPException(413, "La solicitud debe pesar 12 MB o menos.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > _PURCHASE_INVOICE_MAX_BYTES:
            raise HTTPException(413, "La solicitud debe pesar 12 MB o menos.")
        content.extend(chunk)
    raw = bytes(content)
    if not raw or not raw.startswith(expected[1]) or (content_type == "image/webp" and raw[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del archivo no coincide con su formato.")
    extracted_text, extraction_method = await run_in_threadpool(_extract_purchase_invoice_text, raw, content_type)
    raw_name = unquote(request.headers.get("x-document-name", "solicitud-materiales")).replace("\\", "/").split("/")[-1]
    return {
        "filename": re.sub(r"[^\w.() -]", "_", raw_name).strip(" .")[:220] or "solicitud-materiales",
        "extraction_method": extraction_method,
        "extracted_text": extracted_text[:40_000],
        "review_only": True,
        "source_stored": False,
        "inventory_changed": False,
    }


@router.post("/purchases/read-invoice-document", dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
async def read_purchase_invoice_document(request: Request):
    """Return a transient OCR/text proposal; never create a purchase or store the document."""
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    formats = {
        "application/pdf": (".pdf", b"%PDF-"),
        "image/jpeg": (".jpg", b"\xff\xd8\xff"),
        "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
        "image/webp": (".webp", b"RIFF"),
    }

    expected = formats.get(content_type)
    if expected is None:
        raise HTTPException(415, "Selecciona un PDF o fotografía JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    if declared_length > _PURCHASE_INVOICE_MAX_BYTES:
        raise HTTPException(413, "La factura debe pesar 12 MB o menos.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > _PURCHASE_INVOICE_MAX_BYTES:
            raise HTTPException(413, "La factura debe pesar 12 MB o menos.")
        content.extend(chunk)
    raw = bytes(content)
    if not raw or not raw.startswith(expected[1]) or (content_type == "image/webp" and raw[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del archivo no coincide con su formato.")
    text, extraction_method = await run_in_threadpool(_extract_purchase_invoice_text, raw, content_type)
    raw_name = unquote(request.headers.get("x-document-name", "factura")).replace("\\", "/").split("/")[-1]
    return {
        "filename": re.sub(r"[^\w.() -]", "_", raw_name).strip(" .")[:220] or "factura",
        "extraction_method": extraction_method,
        "extracted_text": text[:40_000],
        "suggestions": _suggest_purchase_invoice_fields(text[:40_000]),
        "review_only": True,
        "source_stored": False,
        "purchase_created": False,
    }


def _suggest_cfe_bill_fields(text: str) -> dict[str, list[dict[str, str]]]:
    """Suggest CFE fields for human review; never treats OCR output as a quote input."""
    normalized = re.sub(r"\s+", " ", text).strip()
    suggestions: dict[str, list[dict[str, str | float]]] = {
        "customer_name": [], "consumption_kwh": [], "billing_period": [], "tariff": [], "service_number": [], "total_mxn": [],
    }
    month = r"(?:ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:tiembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)"
    patterns = {
        "customer_name": re.compile(r"(?:nombre(?:\s+del\s+(?:servicio|titular|cliente))?|titular|usuario)\s*[:\-]\s*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑa-záéíóúüñ .,'-]{2,80}?)(?=\s+(?:no\.?\s*de\s*servicio|numero\s+de\s+servicio|tarifa|periodo|consumo|medidor|domicilio|calle|total|fecha|lectura)\b|$)", re.I),
        "consumption_kwh": re.compile(r"(?:consumo(?:\s+del\s+periodo)?\s*\(kwh\)\s*[:\-]?\s*([\d,]+(?:\.\d+)?)|consumo\s+kwh\s*[:\-]?\s*([\d,]+(?:\.\d+)?)\s*kwh?\b|kwh\s+consumidos?\s*[:\-]?\s*([\d,]+(?:\.\d+)?))", re.I),
        "billing_period": re.compile(rf"(?:(?:periodo\s+(?:facturado|de\s+consumo)\s*[:\-]?\s*)?(\d{{1,2}}\s+{month}\s+\d{{2,4}}\s*(?:al|a|[-–])\s*\d{{1,2}}\s+{month}\s+\d{{2,4}}))", re.I),
        "tariff": re.compile(r"\b(1A|1B|1C|1D|1E|1F|DAC|PDBT|GDBT)\b", re.I),
        "service_number": re.compile(r"(?:no\.?\s*de\s*servicio|numero\s+de\s+servicio|servicio)\s*[:\-]?\s*(\d{10,14})", re.I),
        "total_mxn": re.compile(r"(?:total\s+a\s+pagar|importe\s+a\s+pagar|total\s+del\s+recibo|total\s+facturado|total)\s*[:$\s]*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+(?:\.\d{2}))", re.I),
    }
    for field_name, pattern in patterns.items():
        for match in pattern.finditer(normalized):
            value = re.sub(r"\s+", " ", next((group for group in match.groups() if group is not None), match.group(0))).strip()
            if field_name == "service_number":
                value = f"••••{value[-4:]}"
            if not any(item["value"] == value for item in suggestions[field_name]):
                # The score is a deterministic extraction heuristic, not model confidence.
                confidence = 0.82 if field_name in {"service_number", "total_mxn"} else 0.78
                if field_name == "customer_name":
                    confidence = 0.68
                if field_name == "billing_period":
                    confidence = 0.76
                if field_name == "tariff":
                    confidence = 0.72
                suggestions[field_name].append({"value": value, "confidence": confidence})
            if len(suggestions[field_name]) >= 5:
                break
    return suggestions


@router.post("/quotes/read-electric-bill", dependencies=[Depends(require_permissions(auth_service, "quotes:write"))])
async def read_electric_bill_for_quote(request: Request):
    """OCR a CFE bill transiently and return reviewable candidates, never persist the source."""
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    expected = _PURCHASE_INVOICE_TYPES.get(content_type)
    if expected is None:
        raise HTTPException(415, "Selecciona un recibo CFE en PDF o imagen JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    if declared_length > _PURCHASE_INVOICE_MAX_BYTES:
        raise HTTPException(413, "El recibo debe pesar 12 MB o menos.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > _PURCHASE_INVOICE_MAX_BYTES:
            raise HTTPException(413, "El recibo debe pesar 12 MB o menos.")
        content.extend(chunk)
    raw = bytes(content)
    if not raw or not raw.startswith(expected[1]) or (content_type == "image/webp" and raw[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del archivo no coincide con su formato.")
    extracted_text, extraction_method = await run_in_threadpool(_extract_purchase_invoice_text, raw, content_type)
    # Do not return/store raw bill text: it commonly contains customer name, address and service number.
    return {
        "filename": "recibo-cfe",
        "extraction_method": extraction_method,
        "suggestions": _suggest_cfe_bill_fields(extracted_text[:40_000]),
        "review_only": True,
        "source_stored": False,
        "quote_created": False,
        "notice": "Confirma los datos antes de usarlos para dimensionar el sistema.",
    }

@router.put("/purchases/{purchase_id}/invoice-file")
async def upload_purchase_invoice_file(
    purchase_id: str,
    request: Request,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "purchases:write")),
    db: Session = Depends(get_db),
):
    purchase = db.get(Purchase, purchase_id)
    if purchase is None:
        raise HTTPException(404, "Compra no encontrada.")
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    invoice_type = _PURCHASE_INVOICE_TYPES.get(content_type)
    if content_type in {"application/xml", "text/xml"}:
        invoice_type = (".xml", b"")
    if invoice_type is None:
        raise HTTPException(415, "Adjunta el XML CFDI, un PDF o una foto JPG, PNG o WebP.")
    try:
        declared_length = int(request.headers.get("content-length", "0"))
    except ValueError:
        raise HTTPException(400, "Tamaño de archivo no válido.") from None
    max_bytes = 2 * 1024 * 1024 if invoice_type[0] == ".xml" else _PURCHASE_INVOICE_MAX_BYTES
    if declared_length > max_bytes:
        raise HTTPException(413, "El XML debe pesar hasta 2 MiB; PDF y fotos hasta 12 MiB.")
    collected = bytearray()
    async for chunk in request.stream():
        if len(collected) + len(chunk) > max_bytes:
            raise HTTPException(413, "El XML debe pesar hasta 2 MiB; PDF y fotos hasta 12 MiB.")
        collected.extend(chunk)
    content = bytes(collected)
    if not content:
        raise HTTPException(400, "El archivo está vacío.")
    if invoice_type[0] == ".xml":
        try:
            xml_text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise HTTPException(415, "El XML CFDI debe estar codificado en UTF-8.") from None
        if "<!DOCTYPE" in xml_text.upper() or "<!ENTITY" in xml_text.upper():
            raise HTTPException(415, "El XML CFDI contiene declaraciones no permitidas.")
        _parse_purchase_cfdi_xml(xml_text)
    elif not content.startswith(invoice_type[1]) or (content_type == "image/webp" and content[8:12] != b"WEBP"):
        raise HTTPException(415, "El contenido del archivo no coincide con su formato.")
    raw_name = unquote(request.headers.get("x-document-name", "factura"))
    raw_name = raw_name.replace("\\", "/").split("/")[-1]
    filename = re.sub(r"[^\w.() -]", "_", raw_name, flags=re.UNICODE).strip(" .")[:220]
    if not filename:
        filename = "factura"
    extension = invoice_type[0]
    if not filename.lower().endswith(extension):
        filename = f"{filename.rsplit('.', 1)[0] if '.' in filename else filename}{extension}"
    try:
        drive_id = save_private_file(
            filename=f"{purchase.folio}-{filename}",
            content=content,
            content_type=content_type,
            existing_file_id=purchase.invoice_drive_file_id,
        )
    except RuntimeError as error:
        if str(error) == "not_configured":
            raise HTTPException(503, "drive_not_configured") from None
        raise HTTPException(502, "No se pudo archivar la factura en Drive.") from None
    except Exception:
        raise HTTPException(502, "No se pudo archivar la factura en Drive.") from None
    purchase.invoice_drive_file_id = drive_id
    purchase.invoice_filename = filename
    purchase.invoice_content_type = content_type
    purchase.invoice_updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"saved": True, "filename": filename, "content_type": content_type, "updated_at": purchase.invoice_updated_at.isoformat()}


@router.get("/purchases/{purchase_id}/invoice-file")
def get_purchase_invoice_file(
    purchase_id: str,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "purchases:read")),
    db: Session = Depends(get_db),
):
    purchase = db.get(Purchase, purchase_id)
    if purchase is None:
        raise HTTPException(404, "Compra no encontrada.")
    if not purchase.invoice_drive_file_id:
        raise HTTPException(404, "Esta compra no tiene una factura archivada.")
    try:
        stored = download_private_file(purchase.invoice_drive_file_id)
    except Exception:
        raise HTTPException(502, "No se pudo recuperar la factura archivada.") from None
    filename = purchase.invoice_filename or "factura"
    return Response(
        content=stored.content,
        media_type=purchase.invoice_content_type or "application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{urlquote(filename)}"},
    )


@router.post("/purchases", status_code=201, dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def create_purchase(data: PurchaseInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None):
    supplier = db.scalar(select(Supplier).where(Supplier.id == data.supplier_id, Supplier.active.is_(True)))
    if supplier is None:
        raise HTTPException(404, "Selecciona un proveedor activo.")
    if data.payment_terms == "credit" and supplier.credit_days < 1:
        raise HTTPException(422, "El proveedor debe tener días de crédito configurados para registrar esta compra a crédito.")
    due_date = data.due_date
    if data.payment_terms == "credit":
        due_date = due_date or date.fromordinal(data.purchase_date.toordinal() + supplier.credit_days)
        if due_date < data.purchase_date:
            raise HTTPException(422, "La fecha de vencimiento no puede ser anterior a la compra.")
    elif due_date is not None:
        raise HTTPException(422, "Una compra de contado no lleva fecha de vencimiento.")

    locked_lines = []
    total = Decimal("0")
    for line in data.lines:
        item = db.scalar(select(InventoryItem).where(InventoryItem.id == line.item_id).with_for_update())
        if item is None:
            raise HTTPException(404, "Uno de los artículos seleccionados ya no existe en almacén.")
        line_total = (line.quantity * line.unit_cost).quantize(Decimal("0.01"))
        total += line_total
        locked_lines.append((line, item, line_total))
    total = total.quantize(Decimal("0.01"))
    if data.initial_payment > total:
        raise HTTPException(422, "El pago inicial excede el total de la compra.")
    if data.payment_terms == "cash" and data.initial_payment != total:
        raise HTTPException(422, "Una compra de contado debe quedar pagada al registrarse; indica el total y la cuenta usada.")
    if data.initial_payment and not data.payment_account_id:
        raise HTTPException(422, "Selecciona la cuenta usada para el pago inicial.")
    if not data.initial_payment and data.payment_account_id:
        raise HTTPException(422, "No indiques una cuenta bancaria si no se registrará un pago inicial.")
    if data.initial_payment:
        payment_account = db.scalar(select(FinancialAccount).where(
            FinancialAccount.id == data.payment_account_id,
            FinancialAccount.active.is_(True),
        ).with_for_update())
        if payment_account is None:
            raise HTTPException(404, "Selecciona una cuenta de caja o banco activa para registrar el pago inicial.")

    if db.get_bind().dialect.name == "postgresql":
        sequence = db.execute(text("SELECT nextval('ae_purchase_folio_seq')")).scalar_one()
    else:
        sequence = (db.scalar(select(func.count()).select_from(Purchase)) or 0) + 1
    purchase = Purchase(
        folio=f"AE-C-{datetime.now(timezone.utc).year}-{sequence:05d}",
        supplier_id=supplier.id,
        invoice_number=data.invoice_number.strip(),
        payment_terms=data.payment_terms,
        purchase_date=data.purchase_date,
        due_date=due_date,
        total=total,
        paid_amount=Decimal("0"),
        status="open",
        created_by=identity.email or "",
    )
    db.add(purchase); db.flush()
    for line, item, line_total in locked_lines:
        purchase_line = PurchaseLine(purchase_id=purchase.id, item_id=item.id, quantity=line.quantity,
            unit_cost=line.unit_cost, line_total=line_total, previous_unit_cost=item.unit_cost)
        db.add(purchase_line); db.flush()
        item.quantity = Decimal(item.quantity) + line.quantity
        item.unit_cost = line.unit_cost
        db.add(InventoryMovement(
            item_id=item.id,
            purchase_line_id=purchase_line.id,
            quantity=line.quantity,
            movement_type="purchase",
            unit_cost=line.unit_cost,
            reason=f"Compra {purchase.folio}" + (f" · Factura {purchase.invoice_number}" if purchase.invoice_number else ""),
            created_by=identity.email or "",
            created_at=datetime.combine(data.purchase_date, datetime.min.time(), tzinfo=timezone.utc),
        ))
        _queue_low_stock_alert(db, background_tasks, item)
    if data.initial_payment:
        _record_supplier_payment(db, purchase, data.initial_payment, data.payment_account_id or "", data.purchase_date, data.payment_reference, identity.email or "")
    db.commit(); db.refresh(purchase)
    return _purchase_result(db, purchase)


@router.post("/purchases/{purchase_id}/payments", status_code=201, dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def add_supplier_payment(purchase_id: str, data: SupplierPaymentInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    purchase = db.scalar(select(Purchase).where(Purchase.id == purchase_id).with_for_update())
    if purchase is None:
        raise HTTPException(404, "Compra no encontrada.")
    if db.scalar(select(PurchaseCorrection.id).where(PurchaseCorrection.purchase_id == purchase.id)):
        raise HTTPException(409, "La compra ya fue corregida y no admite nuevos pagos.")
    balance = Decimal(purchase.total) - Decimal(purchase.paid_amount)
    if data.amount > balance:
        raise HTTPException(409, "El pago excede el saldo pendiente de esta compra.")
    _record_supplier_payment(db, purchase, data.amount, data.account_id, data.paid_on, data.reference, identity.email or "")
    db.commit(); db.refresh(purchase)
    return _purchase_result(db, purchase)


@router.post("/purchases/{purchase_id}/payments/{payment_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def reverse_supplier_payment(
    purchase_id: str, payment_id: str, data: PaymentCorrectionInput,
    identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db),
):
    purchase = db.scalar(select(Purchase).where(Purchase.id == purchase_id).with_for_update())
    if purchase is None:
        raise HTTPException(404, "Compra no encontrada.")
    original = db.scalar(select(SupplierPayment).where(
        SupplierPayment.id == payment_id, SupplierPayment.purchase_id == purchase_id,
    ).with_for_update())
    if original is None:
        raise HTTPException(404, "Pago de proveedor no encontrado en esta compra.")
    if original.reversal_of_id is not None:
        raise HTTPException(409, "Una corrección no puede revertirse; registra un nuevo pago correcto si corresponde.")
    if db.scalar(select(SupplierPayment.id).where(SupplierPayment.reversal_of_id == original.id)):
        raise HTTPException(409, "Este pago ya tiene una corrección registrada.")
    if Decimal(purchase.paid_amount) < Decimal(original.amount):
        raise HTTPException(409, "El saldo pagado de la compra no coincide con el pago seleccionado; requiere conciliación.")
    cash_original = db.scalar(select(CashMovement).where(CashMovement.id == original.cash_movement_id).with_for_update())
    if cash_original is None:
        raise HTTPException(409, "El pago no tiene movimiento de caja/banco relacionado.")
    if db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == cash_original.id)):
        raise HTTPException(409, "El movimiento de caja ya fue revertido; requiere conciliación antes de corregir el pago.")
    cash_reversal = CashMovement(
        account_id=cash_original.account_id, direction="in" if cash_original.direction == "out" else "out",
        amount=cash_original.amount, category="Corrección de pago a proveedor",
        description=f"Reversa del pago {original.id} · {data.reason.strip()}", occurred_on=business_today(),
        source_type="supplier_payment_reversal", source_id=original.id, reversal_of_id=cash_original.id,
        created_by=identity.email or "",
    )
    db.add(cash_reversal); db.flush()
    correction = SupplierPayment(
        purchase_id=purchase.id, account_id=original.account_id, cash_movement_id=cash_reversal.id,
        amount=original.amount, paid_on=business_today(), reference=f"Corrección de pago {original.id}: {data.reason}",
        reversal_of_id=original.id, created_by=identity.email or "",
    )
    db.add(correction); db.flush(); cash_reversal.source_id = correction.id
    purchase.paid_amount = Decimal(purchase.paid_amount) - Decimal(original.amount)
    purchase.status = "paid" if purchase.paid_amount >= purchase.total else "partially_paid" if purchase.paid_amount > 0 else "open"
    db.commit(); db.refresh(purchase)
    return _purchase_result(db, purchase)


@router.post("/purchases/{purchase_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "purchases:write"))])
def reverse_purchase(
    purchase_id: str, data: PaymentCorrectionInput,
    identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db), background_tasks: BackgroundTasks = None,
):
    if not ({"administrador", "admin", "contador"} & set(identity.roles)):
        raise HTTPException(403, "Solo administración o contabilidad puede corregir una compra.")
    purchase = db.scalar(select(Purchase).where(Purchase.id == purchase_id).with_for_update())
    if purchase is None:
        raise HTTPException(404, "Compra no encontrada.")
    if db.scalar(select(PurchaseCorrection.id).where(PurchaseCorrection.purchase_id == purchase.id)):
        raise HTTPException(409, "Esta compra ya tiene una corrección registrada.")
    payments = db.scalars(select(SupplierPayment).where(SupplierPayment.purchase_id == purchase.id).with_for_update()).all()
    reversed_payment_ids = {payment.reversal_of_id for payment in payments if payment.reversal_of_id}
    if Decimal(purchase.paid_amount) != 0 or any(payment.reversal_of_id is None and payment.id not in reversed_payment_ids for payment in payments):
        raise HTTPException(409, "Revierte primero los pagos activos a proveedor desde el historial de la compra.")
    lines = db.scalars(select(PurchaseLine).where(PurchaseLine.purchase_id == purchase.id).order_by(PurchaseLine.item_id, PurchaseLine.id)).all()
    if not lines:
        raise HTTPException(409, "La compra no tiene renglones de inventario para corregir.")
    if len({line.item_id for line in lines}) != len(lines):
        raise HTTPException(409, "La compra tiene artículos repetidos; consolida sus renglones antes de corregirla.")

    receipts_by_line: dict[str, InventoryMovement] = {}
    items: dict[str, InventoryItem] = {}
    previous_cost_by_item: dict[str, Decimal] = {}
    for line in lines:
        if line.previous_unit_cost is None:
            raise HTTPException(409, "Esta compra es anterior al registro del costo previo; requiere conciliación manual antes de corregirla.")
        receipts = db.scalars(select(InventoryMovement).where(
            InventoryMovement.purchase_line_id == line.id,
            InventoryMovement.movement_type == "purchase",
        ).with_for_update()).all()
        if len(receipts) != 1:
            raise HTTPException(409, "Un renglón de compra no conserva exactamente una entrada de almacén; requiere conciliación.")
        receipt = receipts[0]
        receipts_by_line[line.id] = receipt
        previous_cost_by_item[line.item_id] = Decimal(line.previous_unit_cost)
        item = items.get(line.item_id)
        if item is None:
            item = db.scalar(select(InventoryItem).where(InventoryItem.id == line.item_id).with_for_update())
            if item is None:
                raise HTTPException(409, "Un artículo de la compra ya no existe en el catálogo.")
            items[line.item_id] = item
        if Decimal(item.quantity) < Decimal(line.quantity):
            raise HTTPException(409, f"No se puede revertir: el almacén ya no conserva {line.quantity} {item.unit} de {item.name}.")
        later_movement = db.scalar(select(InventoryMovement.id).where(
            InventoryMovement.item_id == item.id,
            InventoryMovement.id != receipt.id,
            InventoryMovement.created_at > receipt.created_at,
            InventoryMovement.reason != "existencia inicial",
        ).limit(1))
        later_purchase = db.scalar(select(InventoryMovement.id)
            .join(PurchaseLine, PurchaseLine.id == InventoryMovement.purchase_line_id)
            .join(Purchase, Purchase.id == PurchaseLine.purchase_id)
            .where(InventoryMovement.item_id == item.id, Purchase.id != purchase.id, Purchase.created_at > purchase.created_at)
            .limit(1))
        if later_movement or later_purchase:
            raise HTTPException(409, f"No se puede revertir: {items[line.item_id].name} tuvo movimientos de almacén posteriores a esta compra.")

    for line in lines:
        receipt = receipts_by_line[line.id]
        item = items[line.item_id]
        db.add(InventoryMovement(
            item_id=item.id, purchase_line_id=line.id, quantity=line.quantity,
            movement_type="purchase_reversal", unit_cost=line.unit_cost,
            related_movement_id=receipt.id,
            reason=f"Corrección de compra {purchase.folio}: {data.reason.strip()}",
            created_by=identity.email or "",
        ))
        item.quantity = Decimal(item.quantity) - Decimal(line.quantity)
        item.unit_cost = previous_cost_by_item[item.id]
        _queue_low_stock_alert(db, background_tasks, item)

    db.add(PurchaseCorrection(
        purchase_id=purchase.id, amount=purchase.total, reason=data.reason.strip(),
        created_by=identity.email or "",
    ))
    purchase.status = "corrected"
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Esta compra ya tiene una corrección registrada.")
    db.refresh(purchase)
    return _purchase_result(db, purchase)


@router.post("/receivables", status_code=201, dependencies=[Depends(require_permissions(auth_service, "receivables:write"))])
def add_receivable(data: ReceivableInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    customer = db.get(Customer, data.customer_id)
    if not customer: raise HTTPException(404, "Cliente no encontrado.")
    receivable_ledger = _ensure_accounting_customer_account(db, customer, identity.email or "")
    row = Receivable(**data.model_dump(), status="overdue" if data.due_date < business_today() else "pending")
    db.add(row); db.flush()
    revenue_ledger = _ensure_accounting_revenue_account(db, identity.email or "")
    if receivable_ledger and revenue_ledger:
        db.add(_make_accounting_entry(
            description=f"Cuenta por cobrar · {customer.name}", occurred_on=business_today(), reference=row.quote_id or row.id,
            source_type="receivable", source_id=row.id, project_id=None, created_by=identity.email or "",
            lines=[AccountingLine(account_id=receivable_ledger.id, customer_id=customer.id, debit=row.amount, credit=0), AccountingLine(account_id=revenue_ledger.id, debit=0, credit=row.amount)],
        ))
    db.commit(); db.refresh(row)
    return _receivable_result(db, row)


@router.get("/receivables", dependencies=[Depends(require_permissions(auth_service, "receivables:read"))])
def list_receivables(db: Session = Depends(get_db)):
    rows = db.scalars(select(Receivable).where(_uncorrected_receivable_filter()).order_by(Receivable.due_date)).all()
    return [_receivable_result(db, row) for row in rows]


def _uncorrected_receivable_filter():
    corrected_ids = (select(Receivable.id).join(Sale, Sale.quote_id == Receivable.quote_id)
        .join(SaleCorrection, SaleCorrection.sale_id == Sale.id))
    return Receivable.id.not_in(corrected_ids)


def _receivable_result(db: Session, row: Receivable):
    balance = Decimal(row.amount) - Decimal(row.paid_amount)
    status = "paid" if balance <= 0 else "overdue" if row.due_date < business_today() else "partial" if row.paid_amount > 0 else "pending"
    payments = db.scalars(select(CustomerPayment).where(CustomerPayment.receivable_id == row.id).order_by(CustomerPayment.paid_on.desc(), CustomerPayment.created_at.desc())).all()
    account_names = {account.id: account.name for account in db.scalars(select(FinancialAccount).where(FinancialAccount.id.in_([payment.account_id for payment in payments]))).all()} if payments else {}
    reversed_payment_ids = {entry[0] for entry in db.execute(select(CustomerPayment.reversal_of_id).where(CustomerPayment.reversal_of_id.is_not(None))).all()}
    return {**_serialize(row), "customer": _serialize(db.get(Customer, row.customer_id)), "balance": balance, "status": status,
        "payments": [{**_serialize(payment), "account_name": account_names.get(payment.account_id, "Cuenta"),
            "is_reversal": payment.reversal_of_id is not None,
            "can_reverse": payment.reversal_of_id is None and payment.id not in reversed_payment_ids}
            for payment in payments]}


@router.post("/receivables/{receivable_id}/payments", status_code=201, dependencies=[Depends(require_permissions(auth_service, "receivables:write"))])
def record_payment(receivable_id: str, data: PaymentInput, identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    row = db.scalar(select(Receivable).where(Receivable.id == receivable_id).with_for_update())
    if not row: raise HTTPException(404, "Cuenta por cobrar no encontrada.")
    if db.scalar(select(SaleCorrection.id).join(Sale, Sale.id == SaleCorrection.sale_id)
                 .where(Sale.quote_id == row.quote_id).limit(1)):
        raise HTTPException(409, "Esta venta fue corregida; no se pueden registrar cobros sobre sus cuotas canceladas.")
    balance = Decimal(row.amount) - Decimal(row.paid_amount)
    if data.amount > balance: raise HTTPException(409, "El pago excede el saldo pendiente.")
    account = db.scalar(select(FinancialAccount).where(FinancialAccount.id == data.account_id, FinancialAccount.active.is_(True)).with_for_update())
    if account is None: raise HTTPException(404, "Selecciona una cuenta de caja o banco activa para recibir el pago.")
    customer = db.get(Customer, row.customer_id)
    movement = CashMovement(account_id=account.id, direction="in", amount=data.amount,
        category="Cobranza de cliente", description=f"{customer.name if customer else 'Cliente'} · {row.payment_method}",
        occurred_on=data.paid_on, source_type="customer_payment", created_by=identity.email or "")
    db.add(movement); db.flush()
    payment = CustomerPayment(receivable_id=row.id, account_id=account.id, cash_movement_id=movement.id,
        amount=data.amount, paid_on=data.paid_on, reference=data.reference.strip(), created_by=identity.email or "")
    db.add(payment); db.flush(); movement.source_id = payment.id
    bank_ledger = _ensure_accounting_bank_account(db, account, identity.email or "")
    receivable_ledger = _ensure_accounting_customer_account(db, customer, identity.email or "") if customer else None
    if bank_ledger and receivable_ledger and customer:
        sale = db.scalar(select(Sale).where(Sale.quote_id == row.quote_id)) if row.quote_id else None
        installation = db.get(Installation, sale.installation_id) if sale else None
        db.add(_make_accounting_entry(
            description=f"Cobranza de {customer.name}", occurred_on=data.paid_on, reference=data.reference.strip(),
            source_type="customer_payment", source_id=payment.id, project_id=installation.project_id if installation else None,
            created_by=identity.email or "",
            lines=[AccountingLine(account_id=bank_ledger.id, debit=data.amount, credit=0), AccountingLine(account_id=receivable_ledger.id, customer_id=customer.id, debit=0, credit=data.amount)],
        ))
    row.paid_amount = Decimal(row.paid_amount) + data.amount
    row.status = "paid" if row.paid_amount >= row.amount else "partial"
    db.commit(); db.refresh(row)
    return {**_receivable_result(db, row), "payment": _serialize(payment), "account_name": account.name}


@router.post("/receivables/{receivable_id}/payments/{payment_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "receivables:write"))])
def reverse_customer_payment(
    receivable_id: str, payment_id: str, data: PaymentCorrectionInput,
    identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db),
):
    receivable = db.scalar(select(Receivable).where(Receivable.id == receivable_id).with_for_update())
    if receivable is None:
        raise HTTPException(404, "Cuenta por cobrar no encontrada.")
    original = db.scalar(select(CustomerPayment).where(
        CustomerPayment.id == payment_id, CustomerPayment.receivable_id == receivable_id,
    ).with_for_update())
    if original is None:
        raise HTTPException(404, "Pago de cliente no encontrado en esta cuenta por cobrar.")
    if original.reversal_of_id is not None:
        raise HTTPException(409, "Una corrección no puede revertirse; registra un nuevo pago correcto si corresponde.")
    if db.scalar(select(CustomerPayment.id).where(CustomerPayment.reversal_of_id == original.id)):
        raise HTTPException(409, "Este pago ya tiene una corrección registrada.")
    if Decimal(receivable.paid_amount) < Decimal(original.amount):
        raise HTTPException(409, "El saldo pagado no coincide con el pago seleccionado; requiere conciliación.")
    cash_original = db.scalar(select(CashMovement).where(CashMovement.id == original.cash_movement_id).with_for_update())
    if cash_original is None:
        raise HTTPException(409, "El pago no tiene movimiento de caja/banco relacionado.")
    if db.scalar(select(CashMovement.id).where(CashMovement.reversal_of_id == cash_original.id)):
        raise HTTPException(409, "El movimiento de caja ya fue revertido; requiere conciliación antes de corregir el pago.")
    customer = db.get(Customer, receivable.customer_id)
    cash_reversal = CashMovement(
        account_id=cash_original.account_id, direction="out" if cash_original.direction == "in" else "in",
        amount=cash_original.amount, category="Corrección de cobranza",
        description=f"Reversa del pago {original.id} · {data.reason.strip()}", occurred_on=business_today(),
        source_type="customer_payment_reversal", source_id=original.id, reversal_of_id=cash_original.id,
        created_by=identity.email or "",
    )
    db.add(cash_reversal); db.flush()
    correction = CustomerPayment(
        receivable_id=receivable.id, account_id=original.account_id, cash_movement_id=cash_reversal.id,
        amount=original.amount, paid_on=business_today(), reference=f"Corrección de pago {original.id}: {data.reason}",
        reversal_of_id=original.id, created_by=identity.email or "",
    )
    db.add(correction); db.flush(); cash_reversal.source_id = correction.id
    accounting_payment = db.scalar(select(AccountingEntry).where(AccountingEntry.source_type == "customer_payment", AccountingEntry.source_id == original.id))
    if accounting_payment:
        original_lines = db.scalars(select(AccountingLine).where(AccountingLine.entry_id == accounting_payment.id)).all()
        db.add(_make_accounting_entry(
            description=f"Reversa contable de cobranza {original.id}: {data.reason.strip()}", occurred_on=business_today(),
            reference=original.reference, source_type="customer_payment_reversal", source_id=original.id,
            project_id=accounting_payment.project_id, created_by=identity.email or "",
            lines=[AccountingLine(account_id=line.account_id, customer_id=line.customer_id, memo=f"Reversa · {line.memo}" if line.memo else "Reversa de cobranza", debit=line.credit, credit=line.debit) for line in original_lines],
        ))
    receivable.paid_amount = Decimal(receivable.paid_amount) - Decimal(original.amount)
    receivable.status = "paid" if receivable.paid_amount >= receivable.amount else "partial" if receivable.paid_amount > 0 else "overdue" if receivable.due_date < business_today() else "pending"
    db.commit(); db.refresh(receivable)
    return _receivable_result(db, receivable)


@router.get("/integrations", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def integration_status(db: Session = Depends(get_db)):
    drive = folder_status(settings)
    latest_snapshot = db.scalar(select(BusinessSnapshotRun).order_by(BusinessSnapshotRun.started_at.desc()).limit(1))
    last_success = db.scalar(select(BusinessSnapshotRun).where(BusinessSnapshotRun.status == "succeeded").order_by(BusinessSnapshotRun.completed_at.desc()).limit(1))
    snapshot_configured = bool(settings.google_drive_folder_id and settings.google_drive_service_account_json)
    snapshot_status = "waiting_for_drive_configuration" if not snapshot_configured else (
        latest_snapshot.status if latest_snapshot else "waiting_for_first_snapshot"
    )
    return {
        "google_drive": {
            **drive,
            "folder_configured": bool(settings.google_drive_folder_id),
            "service_account_configured": bool(getattr(settings, "google_drive_service_account_json", "")),
            "stored_file_types": ["quotes", "service_order_requests", "purchase_invoices", "expense_receipts", "business_data_snapshot"],
            "planned_file_types": ["contracts", "identity_documents"],
            "business_snapshot_available": bool(drive.get("connected")),
            "business_snapshot_limit_mb": 64,
            "business_snapshot_schedule": {
                "enabled": snapshot_configured,
                "interval_hours": settings.business_snapshot_interval_hours,
                "status": snapshot_status,
                "last_attempt_at": latest_snapshot.started_at.isoformat() if latest_snapshot else None,
                "last_success_at": last_success.completed_at.isoformat() if last_success and last_success.completed_at else None,
                "next_due_at": (last_success.completed_at + timedelta(hours=settings.business_snapshot_interval_hours)).isoformat() if last_success and last_success.completed_at else None,
                "last_filename": last_success.filename if last_success else None,
                "last_error_code": latest_snapshot.error_code if latest_snapshot and latest_snapshot.status == "failed" else None,
            },
        },
        "whatsapp": {
            "connected": False,
            "mode": "click_to_chat",
            "status": "click_to_chat_only",
            "business_phone_configured": bool(settings.whatsapp_phone),
        },
        "contract_signing": {"connected": False, "status": "provider_and_legal_review_required"},
        "electric_bill_analysis": {"connected": False, "status": "future_phase"},
    }


@router.post("/integrations/google-drive/business-snapshot", status_code=201,
             dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def export_business_snapshot(identity: AuthIdentity = Depends(identity_dependency(auth_service)), db: Session = Depends(get_db)):
    if not ({"administrador", "admin"} & set(identity.roles)):
        raise HTTPException(403, "Solo administración puede exportar el archivo empresarial a Drive.")
    status = folder_status(settings)
    if not status.get("connected"):
        raise HTTPException(503, "Google Drive no está conectado; configura la carpeta privada y las credenciales de servicio.")
    try:
        result = archive_business_snapshot(db)
    except ValueError as exc:
        raise HTTPException(413, str(exc)) from None
    except Exception:
        raise HTTPException(502, "No se pudo guardar el archivo empresarial en Drive. No se confirmó la exportación.") from None
    return {
        "saved": True,
        "filename": result["filename"],
        "bytes": result["bytes"],
        "record_count": result["record_count"],
        "storage": "private_google_drive",
    }


@router.get("/team", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def team_list(db: Session = Depends(get_db)):
    with auth_service.engine.connect() as connection:
        rows = connection.execute(select(users.c.id, users.c.email, users.c.name, memberships.c.roles, memberships.c.permissions).join(memberships, users.c.id == memberships.c.user_id).where(memberships.c.organization_id == settings.organization_id)).mappings().all()
    return [{"id": row["id"], "email": row["email"], "name": row["name"], "roles": sorted({canonical_role(role) for role in row["roles"]}), "permissions": row["permissions"]} for row in rows]


@router.get("/team/roles", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def team_roles():
    return [{"id": role, "label": label, "permissions": sorted(ROLE_PERMISSIONS[role])} for role, label in ROLE_LABELS.items()]


@router.post("/team", status_code=201, dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def team_create(data: TeamMemberInput):
    role = canonical_role(data.role)
    if role not in ROLE_PERMISSIONS: raise HTTPException(422, "Rol no permitido.")
    email = data.email.strip().lower()
    if role == "cliente":
        with SessionLocal() as db:
            if not db.scalar(select(Customer.id).where(func.lower(Customer.email) == email)):
                raise HTTPException(422, "Registra primero al cliente con este correo en la cartera.")
    identity = auth_service.create_user(email=email, name=data.name.strip(), password=data.password, organization_id=settings.organization_id, roles={role}, permissions=set(ROLE_PERMISSIONS[role]))
    return {"id": identity.user_id, "email": identity.email, "name": identity.name, "roles": sorted(identity.roles), "permissions": sorted(identity.permissions)}


@router.patch("/team/{user_id}", dependencies=[Depends(require_permissions(auth_service, "team:manage"))])
def team_update_role(user_id: str, data: TeamRoleInput):
    role = canonical_role(data.role)
    if role not in ROLE_PERMISSIONS: raise HTTPException(422, "Rol no permitido.")
    with auth_service.engine.connect() as connection:
        member = connection.execute(select(memberships.c.user_id).where(memberships.c.user_id == user_id, memberships.c.organization_id == settings.organization_id)).first()
    if not member: raise HTTPException(404, "Usuario no encontrado.")
    if role == "cliente":
        with auth_service.engine.connect() as connection:
            email = connection.execute(select(users.c.email).where(users.c.id == user_id)).scalar_one_or_none()
        with SessionLocal() as db:
            if not email or not db.scalar(select(Customer.id).where(func.lower(Customer.email) == email.lower())):
                raise HTTPException(422, "Registra primero al cliente con este correo en la cartera.")
    auth_service.set_membership(user_id=user_id, organization_id=settings.organization_id, roles={role}, permissions=set(ROLE_PERMISSIONS[role]))
    return {"id": user_id, "roles": [role], "permissions": sorted(ROLE_PERMISSIONS[role])}


@router.get("/client/portal")
def client_portal(identity: AuthIdentity = Depends(require_permissions(auth_service, "client:portal")), db: Session = Depends(get_db)):
    return client_portal_data(identity, db)


def client_portal_data(identity: AuthIdentity, db: Session):
    if not identity.email:
        raise HTTPException(403, "La cuenta cliente necesita un correo asociado.")
    customers = db.scalars(select(Customer).where(func.lower(Customer.email) == identity.email.lower())).all()
    if not customers:
        raise HTTPException(404, "No hay una cuenta de cliente asociada a este correo.")
    customer_ids = [customer.id for customer in customers]
    quotes = db.scalars(select(Quote).where(Quote.customer_id.in_(customer_ids)).order_by(Quote.created_at.desc())).all()
    installations = db.scalars(select(Installation).where(Installation.customer_id.in_(customer_ids)).order_by(Installation.scheduled_at)).all()
    # Return a customer-facing projection. Never serialize internal cost fields,
    # customer links, installer emails, work notes or private Drive file IDs.
    return {
        "customers": [{"id": row.id, "name": row.name, "city": row.city, "status": row.status} for row in customers],
        "quotes": [{
            "id": row.id, "folio": row.folio, "panel_count": row.panel_count,
            "panel_brand": row.panel_brand, "panel_watts": row.panel_watts,
            "inverter": row.inverter, "total": row.total, "status": row.status,
            "created_at": row.created_at,
        } for row in quotes],
        "installations": [{
            "folio": row.folio, "scheduled_at": row.scheduled_at,
            "status": row.status,
            "checklist": [{"task": item.get("task", ""), "done": bool(item.get("done"))}
                          for item in (row.checklist or []) if isinstance(item, dict)],
        } for row in installations],
        "payments": [{"installment_number": row.installment_number, "due_date": row.due_date, "amount": row.amount, "paid_amount": row.paid_amount, "balance": float(row.amount) - float(row.paid_amount), "status": row.status, "payment_method": row.payment_method} for row in db.scalars(select(Receivable).where(Receivable.customer_id.in_(customer_ids), _uncorrected_receivable_filter()).order_by(Receivable.due_date)).all()],
    }


@router.get("/whatsapp-link", dependencies=[Depends(require_permissions(auth_service, "customers:read"))])
def whatsapp_link(phone: str, message: str):
    digits = "".join(character for character in phone if character.isdigit())
    if len(digits) < 10: raise HTTPException(422, "El teléfono debe incluir al menos 10 dígitos.")
    return {"url": f"https://wa.me/{digits}?text={urlquote(message)}", "automatic_sending": False}


def _profitability_adjustment_result(row: ProfitabilityAdjustment, db: Session) -> dict:
    installation = db.get(Installation, row.installation_id) if row.installation_id else None
    customer = db.get(Customer, installation.customer_id) if installation else None
    reversed_by = db.scalar(select(ProfitabilityAdjustment.id).where(ProfitabilityAdjustment.reversal_of_id == row.id))
    return {
        **_serialize(row),
        "project": customer.name if customer else ("Sin proyecto" if row.installation_id is None else "Proyecto"),
        "folio": installation.folio if installation else None,
        "can_reverse": row.reversal_of_id is None and reversed_by is None,
    }


@router.get("/profitability-adjustments", dependencies=[Depends(require_permissions(auth_service, "reports:read"))])
def list_profitability_adjustments(
    month: str | None = None,
    installation_id: str | None = None,
    project_id: str | None = None,
    db: Session = Depends(get_db),
):
    query = select(ProfitabilityAdjustment).order_by(ProfitabilityAdjustment.occurred_on.desc(), ProfitabilityAdjustment.created_at.desc())
    if month:
        try:
            year, month_number = (int(value) for value in month.split("-", maxsplit=1))
            start = date(year, month_number, 1)
            end = date(year + (month_number == 12), 1 if month_number == 12 else month_number + 1, 1)
        except (ValueError, TypeError):
            raise HTTPException(422, "El periodo debe tener formato AAAA-MM.")
        query = query.where(ProfitabilityAdjustment.occurred_on >= start, ProfitabilityAdjustment.occurred_on < end)
    if installation_id:
        query = query.where(ProfitabilityAdjustment.installation_id == installation_id)
    if project_id:
        if db.get(Project, project_id) is None:
            raise HTTPException(404, "Proyecto no encontrado.")
        query = query.join(Installation, Installation.id == ProfitabilityAdjustment.installation_id).where(
            Installation.project_id == project_id,
        )
    return [_profitability_adjustment_result(row, db) for row in db.scalars(query).all()]


@router.post("/profitability-adjustments", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:manage"))])
def create_profitability_adjustment(
    data: ProfitabilityAdjustmentInput,
    identity: AuthIdentity = Depends(identity_dependency(auth_service)),
    db: Session = Depends(get_db),
):
    if data.installation_id and db.get(Installation, data.installation_id) is None:
        raise HTTPException(404, "Proyecto u orden de trabajo no encontrado.")
    row = ProfitabilityAdjustment(
        installation_id=data.installation_id, adjustment_type=data.adjustment_type,
        description=data.description, amount=data.amount, occurred_on=data.occurred_on,
        created_by=identity.email or "",
    )
    db.add(row); db.commit(); db.refresh(row)
    return _profitability_adjustment_result(row, db)


@router.post("/profitability-adjustments/{adjustment_id}/reverse", status_code=201, dependencies=[Depends(require_permissions(auth_service, "accounts:manage"))])
def reverse_profitability_adjustment(
    adjustment_id: str,
    data: PaymentCorrectionInput,
    identity: AuthIdentity = Depends(identity_dependency(auth_service)),
    db: Session = Depends(get_db),
):
    original = db.get(ProfitabilityAdjustment, adjustment_id)
    if original is None:
        raise HTTPException(404, "Devolución o bonificación no encontrada.")
    if original.reversal_of_id is not None or db.scalar(select(ProfitabilityAdjustment.id).where(ProfitabilityAdjustment.reversal_of_id == original.id)):
        raise HTTPException(409, "El registro ya fue corregido.")
    reversal = ProfitabilityAdjustment(
        installation_id=original.installation_id, adjustment_type=original.adjustment_type,
        description=f"Corrección: {data.reason}", amount=-Decimal(original.amount),
        occurred_on=business_today(), reversal_of_id=original.id, created_by=identity.email or "",
    )
    db.add(reversal); db.commit(); db.refresh(reversal)
    return _profitability_adjustment_result(reversal, db)


@router.get("/reports/profitability", dependencies=[Depends(require_permissions(auth_service, "reports:read"))])
def profitability_report(
    month: str | None = None,
    installation_id: str | None = None,
    project_id: str | None = None,
    db: Session = Depends(get_db),
):
    """Show a preliminary operating result using recorded sales, material-use events, and expenses."""
    if month is not None:
        try:
            year_text, month_text = month.split("-", maxsplit=1)
            year, month_number = int(year_text), int(month_text)
            period_start = date(year, month_number, 1)
        except (ValueError, TypeError):
            raise HTTPException(422, "El periodo debe tener formato AAAA-MM.")
        if len(year_text) != 4 or len(month_text) != 2 or not 2000 <= year <= 2200:
            raise HTTPException(422, "El periodo debe tener formato AAAA-MM.")
        period_end = date(year + (month_number == 12), 1 if month_number == 12 else month_number + 1, 1)
        start_at = datetime.combine(period_start, datetime.min.time(), tzinfo=timezone.utc)
        end_at = datetime.combine(period_end, datetime.min.time(), tzinfo=timezone.utc)
    elif installation_id is None:
        today = business_today()
        period_start = date(today.year, today.month, 1)
        period_end = date(today.year + (today.month == 12), 1 if today.month == 12 else today.month + 1, 1)
        month = f"{today.year:04d}-{today.month:02d}"
        start_at = datetime.combine(period_start, datetime.min.time(), tzinfo=timezone.utc)
        end_at = datetime.combine(period_end, datetime.min.time(), tzinfo=timezone.utc)
    else:
        period_start = period_end = None
        start_at = end_at = None

    if installation_id and db.get(Installation, installation_id) is None:
        raise HTTPException(404, "Proyecto u orden de trabajo no encontrado.")
    if project_id and db.get(Project, project_id) is None:
        raise HTTPException(404, "Proyecto no encontrado.")

    grouped: dict[str | None, dict] = {}

    def project_row(key: str | None, installation: Installation | None = None) -> dict:
        project = db.get(Project, key) if key else None
        if project is None and installation and installation.project_id:
            project = db.get(Project, installation.project_id)
            key = installation.project_id
        if key not in grouped:
            customer = db.get(Customer, project.customer_id) if project else (db.get(Customer, installation.customer_id) if installation else None)
            grouped[key] = {
                "project_id": key,
                "installation_id": installation.id if installation else None,
                "folio": installation.folio if installation else None,
                "project_code": project.code if project else "",
                "project": project.name if project else (customer.name if customer else ("Gastos sin proyecto" if key is None else "Proyecto")),
                "city": customer.city if customer else "",
                "sales": Decimal("0"),
                "materials_cost": Decimal("0"),
                "expenses": Decimal("0"),
                "expenses_by_category": {},
                "expenses_by_type": {"fixed": Decimal("0"), "variable": Decimal("0"), "unclassified": Decimal("0")},
                "returns_and_bonifications": Decimal("0"),
                "adjustments_by_type": {"return": Decimal("0"), "bonification": Decimal("0")},
                "missing_cost_movements": 0,
                "material_events": 0,
            }
        row = grouped[key]
        if installation and row["installation_id"] is None:
            row["installation_id"] = installation.id
            row["folio"] = installation.folio
        return row

    sales_query = select(Sale, Installation, Customer).join(Installation, Installation.id == Sale.installation_id).join(Customer, Customer.id == Sale.customer_id)
    if installation_id:
        sales_query = sales_query.where(Sale.installation_id == installation_id)
    elif project_id:
        sales_query = sales_query.where(Installation.project_id == project_id)
    if start_at is not None and end_at is not None:
        sales_query = sales_query.where(Sale.created_at >= start_at, Sale.created_at < end_at)
    for sale, installation, customer in db.execute(sales_query).all():
        row = project_row(installation.project_id or installation.id, installation)
        row["project"] = db.get(Project, installation.project_id).name if installation.project_id else customer.name
        row["city"] = customer.city
        row["sales"] += Decimal(sale.total)

    corrections_query = select(SaleCorrection, Sale, Installation, Customer).join(
        Sale, Sale.id == SaleCorrection.sale_id,
    ).join(Installation, Installation.id == Sale.installation_id).join(Customer, Customer.id == Sale.customer_id)
    if installation_id:
        corrections_query = corrections_query.where(Sale.installation_id == installation_id)
    elif project_id:
        corrections_query = corrections_query.where(Installation.project_id == project_id)
    if start_at is not None and end_at is not None:
        corrections_query = corrections_query.where(SaleCorrection.created_at >= start_at, SaleCorrection.created_at < end_at)
    for correction, sale, installation, customer in db.execute(corrections_query).all():
        row = project_row(installation.project_id or installation.id, installation)
        row["project"] = db.get(Project, installation.project_id).name if installation.project_id else customer.name
        row["city"] = customer.city
        row["sales"] -= Decimal(correction.amount)

    material_query = select(InventoryMovement).where(InventoryMovement.movement_type.in_(["consumption", "consumption_return"]))
    if installation_id:
        material_query = material_query.where(InventoryMovement.installation_id == installation_id)
    elif project_id:
        material_query = material_query.join(Installation, Installation.id == InventoryMovement.installation_id).where(Installation.project_id == project_id)
    if start_at is not None and end_at is not None:
        material_query = material_query.where(InventoryMovement.created_at >= start_at, InventoryMovement.created_at < end_at)
    for movement in db.scalars(material_query).all():
        installation = db.get(Installation, movement.installation_id) if movement.installation_id else None
        row = project_row(installation.project_id if installation and installation.project_id else (installation.id if installation else None), installation)
        row["material_events"] += 1
        if movement.unit_cost is None:
            row["missing_cost_movements"] += 1
            continue
        quantity = Decimal(movement.quantity)
        cost = quantity * Decimal(movement.unit_cost)
        if movement.movement_type == "consumption_return":
            row["materials_cost"] -= cost
        else:
            row["materials_cost"] += cost

    expenses_query = select(ProjectExpense)
    if installation_id:
        expenses_query = expenses_query.where(ProjectExpense.installation_id == installation_id)
    elif project_id:
        expenses_query = expenses_query.where(ProjectExpense.project_id == project_id)
    if period_start is not None and period_end is not None:
        expenses_query = expenses_query.where(ProjectExpense.occurred_on >= period_start, ProjectExpense.occurred_on < period_end)
    for expense in db.scalars(expenses_query).all():
        installation = db.get(Installation, expense.installation_id) if expense.installation_id else None
        row = project_row(expense.project_id or ((installation.project_id or installation.id) if installation else None), installation)
        amount = Decimal(expense.amount)
        row["expenses"] += amount
        categories = row["expenses_by_category"]
        categories[expense.category] = categories.get(expense.category, Decimal("0")) + amount
        expense_type = expense.expense_type if expense.expense_type in {"fixed", "variable"} else "unclassified"
        row["expenses_by_type"][expense_type] += amount

    adjustments_query = select(ProfitabilityAdjustment)
    if installation_id:
        adjustments_query = adjustments_query.where(ProfitabilityAdjustment.installation_id == installation_id)
    elif project_id:
        adjustments_query = adjustments_query.join(Installation, Installation.id == ProfitabilityAdjustment.installation_id).where(Installation.project_id == project_id)
    if period_start is not None and period_end is not None:
        adjustments_query = adjustments_query.where(ProfitabilityAdjustment.occurred_on >= period_start, ProfitabilityAdjustment.occurred_on < period_end)
    adjustment_rows = db.scalars(adjustments_query).all()
    for adjustment in adjustment_rows:
        installation = db.get(Installation, adjustment.installation_id) if adjustment.installation_id else None
        row = project_row(installation.project_id if installation and installation.project_id else (installation.id if installation else None), installation)
        amount = Decimal(adjustment.amount)
        row["returns_and_bonifications"] += amount
        row["adjustments_by_type"][adjustment.adjustment_type] += amount

    rows = []
    for row in grouped.values():
        known_material_cost = row["materials_cost"] if row["missing_cost_movements"] == 0 else None
        rows.append({
            **row,
            "materials_cost": known_material_cost,
            "preliminary_result": row["sales"] - known_material_cost - row["expenses"] + row["returns_and_bonifications"] if known_material_cost is not None else None,
            "expenses_by_category": row["expenses_by_category"],
            "expenses_by_type": row["expenses_by_type"],
            "returns_and_bonifications": row["returns_and_bonifications"],
            "adjustments_by_type": row["adjustments_by_type"],
        })
    rows.sort(key=lambda row: (row["project"].casefold(), row["folio"] or ""))
    missing_costs = sum(row["missing_cost_movements"] for row in rows)
    sales_total = sum((row["sales"] for row in rows), Decimal("0"))
    expenses_total = sum((row["expenses"] for row in rows), Decimal("0"))
    expenses_by_type = {
        expense_type: sum((row["expenses_by_type"][expense_type] for row in rows), Decimal("0"))
        for expense_type in ("fixed", "variable", "unclassified")
    }
    adjustments_total = sum((row["returns_and_bonifications"] for row in rows), Decimal("0"))
    adjustments_by_type = {
        adjustment_type: sum((row["adjustments_by_type"][adjustment_type] for row in rows), Decimal("0"))
        for adjustment_type in ("return", "bonification")
    }
    material_cost_total = sum((row["materials_cost"] or Decimal("0") for row in rows), Decimal("0")) if missing_costs == 0 else None
    return {
        "period": month or (f"Proyecto · {project_id or installation_id}" if project_id or installation_id else "Todos los periodos"),
        "basis": "Ventas por fecha de registro; costo de materiales por fecha de consumo confirmado; gastos por fecha capturada.",
        "rows": rows,
        "totals": {
            "sales": sales_total,
            "materials_cost": material_cost_total,
            "expenses": expenses_total,
            "expenses_by_type": expenses_by_type,
            "returns_and_bonifications": adjustments_total,
            "adjustments_by_type": adjustments_by_type,
            "preliminary_result": sales_total - material_cost_total - expenses_total + adjustments_total if material_cost_total is not None else None,
            "missing_cost_movements": missing_costs,
        },
        "returns_and_bonifications": {"recorded": bool(adjustment_rows), "included": True, "total": adjustments_total},
        "complete_financial_statement": False,
    }


@router.get("/reports/operations")
def operations_report(
    from_date: date | None = None,
    to_date: date | None = None,
    limit: int = 500,
    offset: int = 0,
    identity: AuthIdentity = Depends(require_permissions(auth_service, "reports:read")),
    db: Session = Depends(get_db),
):
    """Summarize current stock and recorded operational activity without inferred accounting rules."""
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, "La fecha inicial debe ser anterior a la fecha final.")
    if limit < 1 or limit > 500 or offset < 0:
        raise HTTPException(422, "La página debe tener entre 1 y 500 movimientos y un desplazamiento no negativo.")
    start_at = datetime.combine(from_date, datetime.min.time(), tzinfo=timezone.utc) if from_date else None
    end_at = datetime.combine(to_date + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc) if to_date else None

    reserved = {row[0]: Decimal(row[1] or 0) for row in db.execute(
        select(WorkOrderMaterial.item_id, func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity))
        .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
        .where(Installation.status.notin_(("closed", "cancelled")))
        .group_by(WorkOrderMaterial.item_id)
    ).all()}
    can_read_costs = bool({"inventory:costs:read", "inventory:manage"} & identity.permissions)
    stock_rows = []
    stock_value = Decimal("0")
    for item in db.scalars(select(InventoryItem).order_by(InventoryItem.name)).all():
        held = reserved.get(item.id, Decimal("0"))
        available = max(Decimal(item.quantity) - held, Decimal("0"))
        stock_rows.append({
            "id": item.id, "name": item.name, "category": item.category, "unit": item.unit,
            "quantity": item.quantity, "reserved_quantity": held, "available_quantity": available,
            "minimum_quantity": item.minimum_quantity, "low_stock": item.minimum_quantity > 0 and available <= Decimal(item.minimum_quantity),
            **({"unit_cost": item.unit_cost} if can_read_costs else {}),
        })
        if can_read_costs:
            stock_value += Decimal(item.quantity) * Decimal(item.unit_cost or 0)

    movement_filters = []
    if start_at:
        movement_filters.append(InventoryMovement.created_at >= start_at)
    if end_at:
        movement_filters.append(InventoryMovement.created_at < end_at)
    movement_total = db.scalar(
        select(func.count(InventoryMovement.id)).where(*movement_filters)
    ) or 0
    movement_query = select(InventoryMovement, InventoryItem.name, InventoryItem.unit, Installation.folio).join(
        InventoryItem, InventoryItem.id == InventoryMovement.item_id
    ).outerjoin(Installation, Installation.id == InventoryMovement.installation_id)
    if movement_filters:
        movement_query = movement_query.where(*movement_filters)
    movement_rows = db.execute(
        movement_query.order_by(InventoryMovement.created_at.desc(), InventoryMovement.id.desc())
        .limit(limit).offset(offset)
    ).all()
    has_more = offset + len(movement_rows) < movement_total
    inventory_movement_items = []
    movement_totals: dict[str, Decimal] = {}
    for movement, item_name, unit, folio in movement_rows:
        movement_totals[movement.movement_type] = movement_totals.get(movement.movement_type, Decimal("0")) + Decimal(movement.quantity)
        row = {
            "id": movement.id, "created_at": movement.created_at, "item_name": item_name,
            "unit": unit, "movement_type": movement.movement_type, "quantity": movement.quantity,
            "installation_folio": folio, "reason": movement.reason, "created_by": movement.created_by,
        }
        if can_read_costs:
            row["unit_cost"] = movement.unit_cost
        inventory_movement_items.append(row)

    def status_counts(rows):
        counts: dict[str, int] = {}
        for row in rows:
            counts[row.status or "sin_estatus"] = counts.get(row.status or "sin_estatus", 0) + 1
        return [{"status": status, "count": count} for status, count in sorted(counts.items())]

    customers = db.scalars(select(Customer).order_by(Customer.created_at.desc(), Customer.id)).all()
    suppliers = db.scalars(select(Supplier).order_by(Supplier.name, Supplier.id)).all()
    installation_rows = db.execute(
        select(Installation, Customer.name, Customer.city)
        .outerjoin(Customer, Customer.id == Installation.customer_id)
        .order_by(Installation.scheduled_at.desc(), Installation.folio, Installation.id)
    ).all()
    installations = [row[0] for row in installation_rows]
    expense_filters = []
    if from_date:
        expense_filters.append(ProjectExpense.occurred_on >= from_date)
    if to_date:
        expense_filters.append(ProjectExpense.occurred_on <= to_date)
    expense_rows = db.execute(
        select(ProjectExpense, Installation.folio, Customer.name, Customer.city, FinancialAccount.name)
        .outerjoin(Installation, Installation.id == ProjectExpense.installation_id)
        .outerjoin(Customer, Customer.id == Installation.customer_id)
        .outerjoin(FinancialAccount, FinancialAccount.id == ProjectExpense.account_id)
        .where(*expense_filters)
        .order_by(ProjectExpense.occurred_on.desc(), ProjectExpense.created_at.desc(), ProjectExpense.id)
    ).all()
    expenses = [row[0] for row in expense_rows]
    expense_totals: dict[str, Decimal] = {}
    expense_type_totals = {"fixed": Decimal("0"), "variable": Decimal("0"), "unclassified": Decimal("0")}
    for expense in expenses:
        expense_totals[expense.category] = expense_totals.get(expense.category, Decimal("0")) + Decimal(expense.amount)
        expense_type = expense.expense_type if expense.expense_type in {"fixed", "variable"} else "unclassified"
        expense_type_totals[expense_type] += Decimal(expense.amount)

    cash_flow = None
    if "accounts:read" in identity.permissions:
        accounts = db.scalars(select(FinancialAccount).where(FinancialAccount.active.is_(True)).order_by(FinancialAccount.name)).all()
        account_ids = [account.id for account in accounts]
        cash_movements = db.scalars(select(CashMovement).where(CashMovement.account_id.in_(account_ids))).all() if account_ids else []
        account_rows = []
        total_opening = Decimal("0")
        total_opening_entries = Decimal("0")
        total_inflows = Decimal("0")
        total_outflows = Decimal("0")
        total_transfers_in = Decimal("0")
        total_transfers_out = Decimal("0")
        total_closing = Decimal("0")
        for account in accounts:
            seed = Decimal(account.opening_balance or 0)
            seed_date = account.opening_balance_date
            account_movements = [row for row in cash_movements if row.account_id == account.id and row.occurred_on >= seed_date]
            if from_date:
                if seed_date < from_date:
                    opening = seed + sum((Decimal(row.amount) if row.direction == "in" else -Decimal(row.amount)
                                          for row in account_movements if row.occurred_on < from_date), Decimal("0"))
                    opening_entry = Decimal("0")
                else:
                    opening = Decimal("0")
                    opening_entry = seed if seed_date <= (to_date or date.max) else Decimal("0")
                period_start = max(from_date, seed_date)
            elif to_date and seed_date > to_date:
                opening = Decimal("0")
                opening_entry = Decimal("0")
                period_start = seed_date
            else:
                opening = seed
                opening_entry = Decimal("0")
                period_start = seed_date
            in_period = [row for row in account_movements
                         if row.occurred_on >= period_start and (to_date is None or row.occurred_on <= to_date)]
            transfer_movements = [row for row in in_period if row.source_type in {"transfer", "transfer_reversal"}]
            transfers_in = sum((Decimal(row.amount) for row in transfer_movements if row.direction == "in"), Decimal("0"))
            transfers_out = sum((Decimal(row.amount) for row in transfer_movements if row.direction == "out"), Decimal("0"))
            inflows = sum((Decimal(row.amount) for row in in_period if row.direction == "in" and row.source_type not in {"transfer", "transfer_reversal"}), Decimal("0"))
            outflows = sum((Decimal(row.amount) for row in in_period if row.direction == "out" and row.source_type not in {"transfer", "transfer_reversal"}), Decimal("0"))
            closing = opening + opening_entry + inflows - outflows + transfers_in - transfers_out
            account_rows.append({
                "id": account.id, "name": account.name, "account_type": account.account_type,
                "opening_balance": opening, "opening_entries": opening_entry,
                "inflows": inflows, "outflows": outflows, "transfers_in": transfers_in,
                "transfers_out": transfers_out, "closing_balance": closing,
            })
            total_opening += opening
            total_opening_entries += opening_entry
            total_inflows += inflows
            total_outflows += outflows
            total_transfers_in += transfers_in
            total_transfers_out += transfers_out
            total_closing += closing
        cash_flow = {
            "from_date": from_date, "to_date": to_date,
            "opening_balance": total_opening, "opening_entries": total_opening_entries,
            "inflows": total_inflows, "outflows": total_outflows,
            "transfers_in": total_transfers_in, "transfers_out": total_transfers_out,
            "closing_balance": total_closing,
            "accounts": account_rows,
            "basis": "Cuentas activas; entradas y salidas excluyen transferencias internas, mostradas aparte. El saldo incluye ambos lados de cada transferencia por fecha capturada. No incluye proyecciones ni conciliación bancaria.",
        }

    return {
        "period": {"from_date": from_date, "to_date": to_date},
        "basis": "Existencia y reservas actuales; movimientos de almacén por fecha de registro; gastos por fecha capturada. Los totales no son una póliza contable.",
        "stock": {
            "items": stock_rows, "item_count": len(stock_rows),
            "low_stock_count": sum(1 for row in stock_rows if row["low_stock"]),
            "estimated_value": stock_value if can_read_costs else None,
        },
        "movements": {
            "items": inventory_movement_items, "total": movement_total, "offset": offset,
            "limit": limit, "has_more": has_more, "truncated": has_more,
            "totals_by_type": [{"movement_type": key, "quantity": quantity} for key, quantity in sorted(movement_totals.items())],
        },
        "customers_by_status": status_counts(customers),
        "suppliers": {"total": len(suppliers), "active": sum(1 for supplier in suppliers if supplier.active), "inactive": sum(1 for supplier in suppliers if not supplier.active)},
        "installations_by_status": status_counts(installations),
        "expenses": {"total": sum(expense_totals.values(), Decimal("0")), "by_category": [{"category": key, "amount": amount} for key, amount in sorted(expense_totals.items())], "by_type": expense_type_totals, "count": len(expenses)},
        "details": {
            "customers": [{
                "id": customer.id, "name": customer.name, "city": customer.city,
                "status": customer.status, "created_at": customer.created_at,
            } for customer in customers],
            "suppliers": [{
                "id": supplier.id, "name": supplier.name, "payment_terms": supplier.payment_terms,
                "credit_days": supplier.credit_days, "active": supplier.active, "created_at": supplier.created_at,
            } for supplier in suppliers],
            "installations": [{
                "id": installation.id, "folio": installation.folio, "customer": customer_name or "Cliente sin ficha",
                "city": customer_city or "", "scheduled_at": installation.scheduled_at,
                "status": installation.status,
            } for installation, customer_name, customer_city in installation_rows],
            "expenses": [{
                "id": expense.id, "occurred_on": expense.occurred_on, "category": expense.category,
                "expense_type": expense.expense_type,
                "description": expense.description, "amount": expense.amount,
                "project_folio": folio, "project_customer": customer_name or "Gasto operativo",
                "project_city": customer_city or "", "account": account_name or "Sin cuenta vinculada",
                "created_by": expense.created_by, "is_correction": expense.reversal_of_id is not None,
            } for expense, folio, customer_name, customer_city, account_name in expense_rows],
        },
        "cash_flow": cash_flow,
    }


@router.get("/dashboard")
def dashboard(identity: AuthIdentity = Depends(require_permissions(auth_service, "customers:read")), db: Session = Depends(get_db)):
    active_quotes = Quote.status.in_(["draft", "sent"])
    result = {
        "customers": 0,
        "quotes_open": 0,
        "quotes_amount": 0.0,
        "quotes_pending_approval": 0,
        "installations_active": 0,
        "receivables_open": 0.0,
        "receivables_overdue": {"count": 0, "amount": 0.0},
        "due_receivables": [],
        "low_stock_items": [],
        "inventory_summary": {"total_items": 0, "available_items": 0, "low_stock_items": 0, "out_of_stock_items": 0},
        "inventory_activity_7d": [],
        "account_balances": [],
    }
    if "customers:read" in identity.permissions:
        result["customers"] = db.scalar(select(func.count()).select_from(Customer)) or 0
    if "quotes:read" in identity.permissions:
        result["quotes_open"] = db.scalar(select(func.count()).select_from(Quote).where(active_quotes)) or 0
        result["quotes_amount"] = float(db.scalar(select(func.coalesce(func.sum(Quote.total), 0)).where(active_quotes)) or 0)
        result["quotes_pending_approval"] = db.scalar(select(func.count()).select_from(Quote).where(active_quotes, Quote.pricing_approved.is_(False))) or 0
    if "installations:read" in identity.permissions:
        result["installations_active"] = db.scalar(select(func.count()).select_from(Installation).where(Installation.status.notin_(("closed", "cancelled")))) or 0
    if "receivables:read" in identity.permissions:
        result["receivables_open"] = float(db.scalar(select(func.coalesce(func.sum(Receivable.amount-Receivable.paid_amount), 0)).where(Receivable.status != "paid", _uncorrected_receivable_filter())) or 0)
        overdue_count, overdue_amount = db.execute(select(
            func.count(Receivable.id),
            func.coalesce(func.sum(Receivable.amount - Receivable.paid_amount), 0),
        ).where(Receivable.status != "paid", Receivable.due_date < business_today(), _uncorrected_receivable_filter())).one()
        result["receivables_overdue"] = {"count": overdue_count or 0, "amount": float(overdue_amount or 0)}
        due_rows = db.execute(select(Receivable, Customer.name).join(Customer, Customer.id == Receivable.customer_id)
            .where(Receivable.status != "paid", Receivable.due_date <= business_today() + timedelta(days=7), _uncorrected_receivable_filter())
            .order_by(Receivable.due_date).limit(10)).all()
        result["due_receivables"] = [{"id": row.id, "customer": name, "due_date": row.due_date, "balance": max(Decimal(row.amount) - Decimal(row.paid_amount), Decimal("0")), "status": "overdue" if row.due_date < business_today() else "due"} for row, name in due_rows]
    if "inventory:read" in identity.permissions:
        reserved = {item_id: Decimal(quantity or 0) for item_id, quantity in db.execute(
            select(WorkOrderMaterial.item_id, func.sum(WorkOrderMaterial.requested_quantity - WorkOrderMaterial.preissued_quantity))
            .join(Installation, Installation.id == WorkOrderMaterial.installation_id)
            .where(Installation.status.notin_(("closed", "cancelled"))).group_by(WorkOrderMaterial.item_id)
        ).all()}
        inventory_items = db.scalars(select(InventoryItem).order_by(InventoryItem.name)).all()
        counts = result["inventory_summary"]
        counts["total_items"] = len(inventory_items)
        low_stock_items = []
        for item in inventory_items:
            available = max(Decimal(item.quantity) - reserved.get(item.id, Decimal("0")), Decimal("0"))
            if available <= 0:
                counts["out_of_stock_items"] += 1
            elif item.minimum_quantity > 0 and available <= Decimal(item.minimum_quantity):
                counts["low_stock_items"] += 1
            else:
                counts["available_items"] += 1
            if item.minimum_quantity > 0 and available <= Decimal(item.minimum_quantity):
                low_stock_items.append({"id": item.id, "name": item.name, "unit": item.unit,
                    "available_quantity": available, "minimum_quantity": Decimal(item.minimum_quantity)})
        result["low_stock_items"] = low_stock_items[:10]
        start_day = business_today() - timedelta(days=6)
        start_at = datetime.combine(start_day, datetime.min.time(), tzinfo=timezone.utc)
        grouped_movements = db.execute(select(
            func.date(InventoryMovement.created_at), InventoryMovement.movement_type, func.count(InventoryMovement.id),
        ).where(InventoryMovement.created_at >= start_at).group_by(
            func.date(InventoryMovement.created_at), InventoryMovement.movement_type,
        )).all()
        daily = {start_day + timedelta(days=offset): {"entries": 0, "exits": 0} for offset in range(7)}
        for movement_day, movement_type, count in grouped_movements:
            if isinstance(movement_day, str):
                movement_day = date.fromisoformat(movement_day)
            if movement_day not in daily:
                continue
            if movement_type in {"in", "purchase", "return"}:
                daily[movement_day]["entries"] += count
            elif movement_type in {"out", "damage", "purchase_reversal", "receipt_reversal"}:
                daily[movement_day]["exits"] += count
        result["inventory_activity_7d"] = [
            {"date": day.isoformat(), **daily[day]} for day in daily
        ]
    if "accounts:read" in identity.permissions:
        accounts = db.scalars(select(FinancialAccount).where(FinancialAccount.active.is_(True)).order_by(FinancialAccount.name)).all()
        result["account_balances"] = [{"id": account.id, "name": account.name, "account_type": account.account_type,
            "balance": Decimal(account.opening_balance) + sum((Decimal(row.amount) if row.direction == "in" else -Decimal(row.amount) for row in db.scalars(select(CashMovement).where(CashMovement.account_id == account.id)).all()), Decimal("0"))} for account in accounts]
    return result
