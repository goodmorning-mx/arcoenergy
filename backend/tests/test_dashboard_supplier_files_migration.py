from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from app.models import HistoryCard, HistoryCardReview, Supplier


def test_dashboard_supplier_files_migration_links_vendors_and_appends_cards():
    path = Path(__file__).parents[1] / "alembic" / "versions" / "202611280166_dashboard_suppliers_iteration.py"
    spec = spec_from_file_location("dashboard_supplier_files_migration", path)
    migration = module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(migration)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("""CREATE TABLE ae_accounting_accounts (
            id VARCHAR(36) PRIMARY KEY, code VARCHAR(40) NOT NULL UNIQUE, name VARCHAR(180) NOT NULL,
            account_type VARCHAR(20) NOT NULL, parent_id VARCHAR(36), linked_customer_id VARCHAR(36),
            linked_financial_account_id VARCHAR(36), cash_flow_activity VARCHAR(20) NOT NULL,
            is_group BOOLEAN NOT NULL, active BOOLEAN NOT NULL, created_by VARCHAR(180) NOT NULL,
            created_at DATETIME NOT NULL)"""))
        connection.execute(text("""CREATE TABLE ae_suppliers (
            id VARCHAR(36) PRIMARY KEY, name VARCHAR(180) NOT NULL, contact_name VARCHAR(180) NOT NULL DEFAULT '',
            rfc VARCHAR(20) NOT NULL DEFAULT '', phone VARCHAR(40) NOT NULL DEFAULT '', email VARCHAR(180) NOT NULL DEFAULT '',
            payment_terms VARCHAR(20) NOT NULL, credit_days INTEGER NOT NULL, active BOOLEAN NOT NULL,
            created_by VARCHAR(180) NOT NULL, created_at DATETIME NOT NULL)"""))
        connection.execute(text("INSERT INTO ae_accounting_accounts VALUES ('liab','2000','Pasivo','liability',NULL,NULL,NULL,'operating',1,1,'system',CURRENT_TIMESTAMP)"))
        connection.execute(text("INSERT INTO ae_accounting_accounts VALUES ('current','2100','Pasivo corriente','liability','liab',NULL,NULL,'operating',1,1,'system',CURRENT_TIMESTAMP)"))
        connection.execute(text("INSERT INTO ae_suppliers (id,name,payment_terms,credit_days,active,created_by,created_at) VALUES ('supplier-1','Proveedor Solar','credit',15,1,'admin',CURRENT_TIMESTAMP)"))
        HistoryCard.__table__.create(connection)
        HistoryCardReview.__table__.create(connection)
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert "linked_supplier_id" in {column["name"] for column in inspect(connection).get_columns("ae_accounting_accounts")}
        assert inspect(connection).has_table("ae_admin_files")
        assert connection.execute(text("SELECT COUNT(*) FROM ae_accounting_accounts WHERE linked_supplier_id='supplier-1' AND name='Proveedor Solar'")).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM ae_history_cards WHERE story_id IN ('US-65','US-66','US-67','US-68')")).scalar_one() == 4
        assert connection.execute(text("SELECT COUNT(*) FROM ae_history_card_reviews WHERE story_id IN ('US-65','US-66','US-67','US-68') AND finished=false")).scalar_one() == 4
