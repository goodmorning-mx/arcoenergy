import importlib.util
from decimal import Decimal
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, select

from app.models import HistoryCard, HistoryCardReview, QuotePriceCatalog
from app.product_api import _serialize_quote_promotion


def test_promotion_values_calculate_down_payment_installments_and_cash_discount():
    promotion = QuotePriceCatalog(
        id="promo-4", panel_count=4, period_label="Noviembre 2026",
        generation_estimate_bimonthly=600, list_price_mxn=Decimal("38500.00"),
        down_payment_percent=50, term_months=6,
        bimonthly_savings_estimate=Decimal("3012.00"), cash_discount_percent=5,
        enabled=True,
    )

    result = _serialize_quote_promotion(promotion)

    assert result["initial_payment_mxn"] == Decimal("19250.00")
    assert result["monthly_payment_mxn"] == Decimal("3208.33")
    assert result["bimonthly_payment_mxn"] == Decimal("6416.67")
    assert result["bimonthly_payment_count"] == 3
    assert result["monthly_installments_total_mxn"] == Decimal("19250.00")
    assert result["cash_price_mxn"] == Decimal("36575.00")


def test_migration_seeds_all_promotions_and_records_literal_history_card():
    path = Path(__file__).parents[1] / "alembic/versions/202612020167_quote_promotion_catalog.py"
    spec = importlib.util.spec_from_file_location(path.stem, path)
    assert spec and spec.loader
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    engine = create_engine("sqlite://")
    HistoryCard.__table__.create(engine)
    HistoryCardReview.__table__.create(engine)
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        rows = connection.exec_driver_sql(
            "SELECT panel_count, list_price_mxn, bimonthly_savings_estimate FROM ae_quote_price_catalog ORDER BY panel_count"
        ).all()
        card = connection.execute(
            select(HistoryCard.__table__).where(HistoryCard.story_id == "US-69")
        ).mappings().one()
        review = connection.execute(
            select(HistoryCardReview.__table__).where(HistoryCardReview.story_id == "US-69")
        ).mappings().one()

    assert [row[0] for row in rows] == [4, 6, 8, 10, 12, 14, 15, 16, 18, 20]
    assert Decimal(str(rows[0][1])) == Decimal("38500.00")
    assert Decimal(str(rows[6][2])) == Decimal("11244.80")
    assert card["source_literal"] == migration.STORY["source_literal"]
    assert review["finished"] is False
    assert len(review["checklist"]) == len(migration.STORY["acceptance_criteria"])
