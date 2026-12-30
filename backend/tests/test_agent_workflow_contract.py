import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.product_api import WorkflowAgentDefinition


def test_every_pwa_module_has_executable_json_workflows_matching_api_contract() -> None:
    activity_dir = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities"
    manifests = [json.loads(path.read_text(encoding="utf-8")) for path in activity_dir.glob("*.json")]
    expected_modules = {"ventas", "obras", "gastos", "stock", "cobranza", "clientes", "proveedores"}

    assert {manifest["moduleId"] for manifest in manifests} == expected_modules
    workflow_ids: set[str] = set()
    for manifest in manifests:
        assert manifest["activities"], f"{manifest['moduleId']} has no executable activity workflow."
        for definition in manifest["activities"]:
            workflow = WorkflowAgentDefinition.model_validate(definition)
            assert workflow.id not in workflow_ids
            workflow_ids.add(workflow.id)


def test_workflow_contract_rejects_file_fields() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    slide = workflow["slides"][0]
    slide["fields"].append({"id": "attachment", "type": "file", "label": "Adjunto"})
    slide["tasks"][0]["fieldIds"].append("attachment")

    with pytest.raises(ValidationError):
        WorkflowAgentDefinition.model_validate(workflow)


def test_sales_manifest_workflow_matches_agent_api_contract() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    workflow = WorkflowAgentDefinition.model_validate(manifest["activities"][0])

    assert workflow.output.kind == "quote"
    assert workflow.output.fields["total"] == "derived:quoteTotal"
    round_trip = WorkflowAgentDefinition.model_validate(
        workflow.model_dump(by_alias=True, exclude_defaults=True, exclude_none=True)
    )
    assert round_trip.model_dump(by_alias=True, exclude_defaults=True, exclude_none=True) == workflow.model_dump(
        by_alias=True, exclude_defaults=True, exclude_none=True
    )


def test_quote_output_requires_canonical_business_mappings() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["fields"].pop("customerId")

    with pytest.raises(ValidationError, match="map exactly customerId"):
        WorkflowAgentDefinition.model_validate(workflow)


@pytest.mark.parametrize(
    ("output_key", "source", "expected_error"),
    [
        ("panelCount", "inverter", "correct business data types"),
        ("inverter", "panelCount", "correct business data types"),
        ("total", "panelCount", "derived:quoteTotal"),
    ],
)
def test_quote_output_rejects_mappings_with_invalid_business_sources(
    output_key: str,
    source: str,
    expected_error: str,
) -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["fields"][output_key] = source

    with pytest.raises(ValidationError, match=expected_error):
        WorkflowAgentDefinition.model_validate(workflow)


def test_workflow_output_rejects_unknown_non_derived_source() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["fields"]["total"] = "missingQuoteTotal"

    with pytest.raises(ValidationError, match="captured fields or a named derived value"):
        WorkflowAgentDefinition.model_validate(workflow)


@pytest.mark.parametrize("source", ["derived:", "derived:9total", "derived:quote total", "derived:subtotal"])
def test_workflow_output_rejects_malformed_derived_source(source: str) -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["fields"]["total"] = source

    with pytest.raises(ValidationError, match="captured fields or a named derived value"):
        WorkflowAgentDefinition.model_validate(workflow)


def test_workflow_output_rejects_quote_total_derived_for_non_quote_output() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["kind"] = "document"

    with pytest.raises(ValidationError, match="captured fields or a named derived value"):
        WorkflowAgentDefinition.model_validate(workflow)


def test_workflow_output_rejects_quote_total_derived_for_other_output_key() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "frontend/src/pwa-activities/ventas.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    workflow = manifest["activities"][0]
    workflow["output"]["fields"]["amount"] = workflow["output"]["fields"].pop("total")

    with pytest.raises(ValidationError, match="captured fields or a named derived value"):
        WorkflowAgentDefinition.model_validate(workflow)
