import asyncio

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app import product_api
from app.agent_intents import AgentActionIntentStore
from app.models import Activity, AgentActionIntent, Base, Customer
from gm_auth.models import AuthIdentity
from gm_mcp import RequestContext, ToolCall


def _setup(monkeypatch):
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    monkeypatch.setattr(product_api, "SessionLocal", factory)
    identity = AuthIdentity(
        "user-1", "arcoenergy", frozenset({"marketing"}),
        frozenset({"customers:read", "customers:write"}), "seller@example.test", "Seller",
    )
    context = RequestContext(
        identity.user_id, identity.organization_id, "arcoenergy",
        product_api._agent_request_permissions(identity),
        metadata={"conversation_id": "conversation-1", "user_email": identity.email, "user_name": identity.name},
        roles=identity.roles,
    )
    store = AgentActionIntentStore(factory)
    return factory, identity, context, store, product_api._agent_registry("internal", identity, store)


def _args():
    return {
        "name": "Rosa Martínez",
        "phone": "+52 833 555 0142",
        "email": "rosa@example.test",
        "city": "Tampico",
        "address": "Av. Hidalgo 120",
    }


def test_create_customer_preview_does_not_mutate_and_confirmation_creates_once(monkeypatch):
    factory, _, context, _, registry = _setup(monkeypatch)
    args = _args()
    preview = asyncio.run(registry.invoke(ToolCall("arcoenergy.create_customer", args), context))

    assert preview.requires_confirmation is True
    confirmation = preview.content
    assert confirmation["status"] == "pending"
    assert "Rosa Martínez" in confirmation["details"][0]
    with factory() as db:
        assert db.scalar(select(Customer)) is None
        assert db.scalar(select(Activity)) is None

    call = ToolCall(
        "arcoenergy.create_customer", args, confirmed=True,
        intent_id=confirmation["intent_id"],
        confirmation_token=confirmation["confirmation_token"],
        idempotency_key=confirmation["idempotency_key"],
    )
    first = asyncio.run(registry.invoke(call, context))
    second = asyncio.run(registry.invoke(call, context))

    assert first.content == second.content
    assert first.content["status"] == "created"
    with factory() as db:
        customer_rows = db.scalars(select(Customer)).all()
        activity_rows = db.scalars(select(Activity)).all()
        intent = db.get(AgentActionIntent, confirmation["intent_id"])
        assert len(customer_rows) == len(activity_rows) == 1
        assert activity_rows[0].customer_id == customer_rows[0].id
        assert activity_rows[0].agent_intent_id == confirmation["intent_id"]
        assert intent is not None and intent.status == "executed"


def test_create_customer_preview_rejects_invalid_contact_data_without_writes(monkeypatch):
    factory, _, context, _, registry = _setup(monkeypatch)
    args = {**_args(), "phone": "123", "email": "not-an-email"}

    preview = asyncio.run(registry.invoke(ToolCall("arcoenergy.create_customer", args), context))

    assert preview.content["status"] == "rejected"
    with factory() as db:
        assert db.scalar(select(Customer)) is None
        assert db.scalar(select(Activity)) is None
        assert db.scalar(select(AgentActionIntent)) is None
