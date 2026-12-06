from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent

DATA = ROOT / "data/market-intelligence"

FORECAST_DIR = DATA / "forecasts"
EVALUATION_DIR = DATA / "evaluations"
SNAPSHOT_FILE = DATA / "forecast-performance/forecast_snapshots.jsonl"
ARCHIVE_FILE = DATA / "monthly/agmarknet_monthly_prices.jsonl"

OUTPUT_DIR = DATA / "forecast-audit"

MODULE = "module_12_forecast_audit_monitor"
EXPECTED_MARKET = "APMC THIRTHAHALLI"
EXPECTED_COMMODITY = "ARECANUT"

HASH_PATTERN = re.compile(r"^[a-fA-F0-9]{64}$")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def timestamp() -> str:
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()

    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def read_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as file:
        value = json.load(file)

    if not isinstance(value, dict):
        raise ValueError(f"Expected JSON object: {path}")

    return value


def read_jsonl(path: Path) -> tuple[list[dict], int]:
    records = []
    invalid = 0

    with path.open("r", encoding="utf-8") as file:
        for line in file:
            if not line.strip():
                continue

            try:
                value = json.loads(line)

                if isinstance(value, dict):
                    records.append(value)
                else:
                    invalid += 1

            except json.JSONDecodeError:
                invalid += 1

    return records, invalid


def text(value: Any) -> str:
    return str(value or "").strip()


def normalize(value: Any) -> str:
    return " ".join(text(value).upper().split())


def normalize_commodity(value: Any) -> str:
    value = normalize(value)

    if "ARECANUT" in value or "BETELNUT" in value:
        return EXPECTED_COMMODITY

    return value


def get_first(data: dict, *keys: str) -> Any:
    for key in keys:
        value = data.get(key)

        if value is not None and value != "":
            return value

    return None


def collect_hashes(value: Any) -> set[str]:
    found = set()

    if isinstance(value, dict):
        for item in value.values():
            found.update(collect_hashes(item))

    elif isinstance(value, list):
        for item in value:
            found.update(collect_hashes(item))

    elif isinstance(value, str):
        candidate = value.strip()

        if HASH_PATTERN.fullmatch(candidate):
            found.add(candidate.lower())

    return found


def collect_strings(value: Any) -> set[str]:
    found = set()

    if isinstance(value, dict):
        for item in value.values():
            found.update(collect_strings(item))

    elif isinstance(value, list):
        for item in value:
            found.update(collect_strings(item))

    elif isinstance(value, str):
        found.add(value.strip())

    return found


def discover_evaluations() -> tuple[list[dict], list[str]]:
    reports = []
    errors = []

    if not EVALUATION_DIR.exists():
        return reports, ["Evaluation directory missing"]

    for path in sorted(EVALUATION_DIR.rglob("*.json")):
        try:
            data = read_json(path)

            evaluation_id = text(
                get_first(
                    data,
                    "evaluation_id",
                    "evaluationId",
                    "report_id",
                    "reportId",
                )
            )

            if not evaluation_id:
                continue

            reports.append({
                "path": path,
                "data": data,
                "evaluation_id": evaluation_id,
                "hashes": collect_hashes(data),
                "strings": collect_strings(data),
            })

        except Exception as exc:
            errors.append(f"{path}: {exc}")

    return reports, errors


def main_audit() -> dict:
    required = [
        FORECAST_DIR,
        SNAPSHOT_FILE,
        ARCHIVE_FILE,
    ]

    for path in required:
        if not path.exists():
            raise FileNotFoundError(
                f"Required source missing: {path}"
            )

    archive_hash_before = sha256_file(ARCHIVE_FILE)
    snapshot_hash_before = sha256_file(SNAPSHOT_FILE)

    snapshot_records, invalid_snapshot_lines = read_jsonl(
        SNAPSHOT_FILE
    )

    evaluation_reports, evaluation_read_errors = (
        discover_evaluations()
    )

    evaluation_index = defaultdict(list)

    for report in evaluation_reports:
        evaluation_index[report["evaluation_id"]].append(report)

    forecast_paths = sorted(
        FORECAST_DIR.glob("monthly_forecast_*.json")
    )

    forecasts = []
    forecast_errors = []

    for path in forecast_paths:
        try:
            data = read_json(path)

            forecasts.append({
                "path": path,
                "data": data,
                "file_name": path.name,
            })

        except Exception as exc:
            forecast_errors.append({
                "file": str(path.relative_to(ROOT)),
                "error": str(exc),
            })

    snapshot_index = defaultdict(list)

    for item in snapshot_records:
        forecast_file = text(item.get("forecast_file"))

        if forecast_file:
            snapshot_index[forecast_file].append(item)

    audit_items = []
    issue_counts = Counter()

    for entry in forecasts:
        path = entry["path"]
        forecast = entry["data"]

        run_id = text(
            get_first(
                forecast,
                "forecast_run_id",
                "forecastRunId",
            )
        )

        evaluation_id = text(
            get_first(
                forecast,
                "evaluation_id",
                "evaluationId",
            )
        )

        archive_hash = text(
            get_first(
                forecast,
                "archive_sha256",
                "archiveSha256",
            )
        ).lower()

        market = normalize(forecast.get("market"))
        commodity = normalize_commodity(
            forecast.get("commodity")
        )

        series_records = (
            forecast.get("forecasts")
            or forecast.get("series")
            or []
        )

        if not isinstance(series_records, list):
            series_records = []

        forecast_count = len(series_records)

        matching_snapshots = snapshot_index.get(
            path.name,
            [],
        )

        if not matching_snapshots:
            matching_snapshots = [
                item for item in snapshot_records
                if text(item.get("forecast_run_id")) == run_id
            ]

        snapshot_run_ids = {
            text(item.get("forecast_run_id"))
            for item in matching_snapshots
            if text(item.get("forecast_run_id"))
        }

        snapshot_evaluation_ids = {
            text(item.get("evaluation_id"))
            for item in matching_snapshots
            if text(item.get("evaluation_id"))
        }

        matched_snapshot_count = len(matching_snapshots)

        run_id_match = (
            bool(run_id)
            and (
                not snapshot_run_ids
                or snapshot_run_ids == {run_id}
            )
        )

        evaluation_id_match = (
            not snapshot_evaluation_ids
            or evaluation_id in snapshot_evaluation_ids
        )

        evaluation_matches = evaluation_index.get(
            evaluation_id,
            [],
        )

        evaluation_found = bool(
            evaluation_id and evaluation_matches
        )

        evaluation_hash_match = False
        evaluation_archive_reference_found = False
        evaluation_reference_path = None

        if evaluation_found:
            matching_evaluation = evaluation_matches[0]
            evaluation_reference_path = str(
                matching_evaluation["path"].relative_to(ROOT)
            )

            evaluation_hash_match = (
                archive_hash in matching_evaluation["hashes"]
                if archive_hash
                else False
            )

            evaluation_archive_reference_found = (
                archive_hash in matching_evaluation["hashes"]
                if archive_hash
                else False
            )

        forecast_archive_hash_valid = bool(
            HASH_PATTERN.fullmatch(archive_hash)
        )

        current_archive_match = (
            forecast_archive_hash_valid
            and archive_hash == archive_hash_before
        )

        forecast_market_match = market == EXPECTED_MARKET
        forecast_commodity_match = (
            commodity == EXPECTED_COMMODITY
        )

        forecast_schema_valid = (
            bool(run_id)
            and bool(evaluation_id)
            and forecast_count > 0
            and forecast_archive_hash_valid
            and forecast_market_match
            and forecast_commodity_match
        )

        issues = []

        if not run_id:
            issues.append("missing_forecast_run_id")

        if not evaluation_id:
            issues.append("missing_evaluation_id")

        if not forecast_count:
            issues.append("missing_forecast_series")

        if not forecast_archive_hash_valid:
            issues.append("invalid_or_missing_archive_hash")

        if not forecast_market_match:
            issues.append("market_mismatch")

        if not forecast_commodity_match:
            issues.append("commodity_mismatch")

        if not matched_snapshot_count:
            issues.append("no_matching_snapshot")

        if not run_id_match:
            issues.append("snapshot_run_id_mismatch")

        if not evaluation_id_match:
            issues.append("snapshot_evaluation_id_mismatch")

        if not evaluation_found:
            issues.append("evaluation_report_not_found")

        if evaluation_found and not evaluation_hash_match:
            issues.append("evaluation_archive_hash_not_verified")

        if not current_archive_match:
            issues.append("forecast_archive_differs_from_current_archive")

        for issue in issues:
            issue_counts[issue] += 1

        audit_items.append({
            "forecast_file": path.name,
            "forecast_run_id": run_id,
            "evaluation_id": evaluation_id,
            "evaluation_report": evaluation_reference_path,
            "market": market,
            "commodity": commodity,
            "forecast_series_count": forecast_count,
            "matching_snapshot_count": matched_snapshot_count,
            "snapshot_run_ids": sorted(snapshot_run_ids),
            "snapshot_evaluation_ids": sorted(
                snapshot_evaluation_ids
            ),
            "forecast_archive_sha256": archive_hash or None,
            "evaluation_archive_hash_match": (
                evaluation_hash_match
            ),
            "current_archive_hash_match": current_archive_match,
            "forecast_schema_valid": forecast_schema_valid,
            "snapshot_run_id_match": run_id_match,
            "snapshot_evaluation_id_match": (
                evaluation_id_match
            ),
            "evaluation_report_found": evaluation_found,
            "audit_issues": issues,
            "audit_status": (
                "PASS" if not issues else "REVIEW_REQUIRED"
            ),
        })

    archive_hash_after = sha256_file(ARCHIVE_FILE)
    snapshot_hash_after = sha256_file(SNAPSHOT_FILE)

    source_integrity = (
        archive_hash_before == archive_hash_after
        and snapshot_hash_before == snapshot_hash_after
    )

    passed = sum(
        1 for item in audit_items
        if item["audit_status"] == "PASS"
    )

    review_required = len(audit_items) - passed

    all_clear = (
        source_integrity
        and not forecast_errors
        and not evaluation_read_errors
        and invalid_snapshot_lines == 0
        and review_required == 0
        and bool(audit_items)
    )

    generated = utc_now()

    return {
        "schema_version": 1,
        "module": MODULE,
        "report_type": "forecast_audit_trail_and_reproducibility",
        "generated_at_utc": generated.isoformat(),
        "status": (
            "AUDIT_PASSED"
            if all_clear
            else "AUDIT_REVIEW_REQUIRED"
        ),
        "market": EXPECTED_MARKET,
        "commodity": EXPECTED_COMMODITY,
        "production_approved": False,
        "automatic_model_promotion": False,
        "farmer_facing_release_authorized": False,
        "source_integrity": {
            "archive_path": str(
                ARCHIVE_FILE.relative_to(ROOT)
            ),
            "snapshots_path": str(
                SNAPSHOT_FILE.relative_to(ROOT)
            ),
            "archive_sha256_before": archive_hash_before,
            "archive_sha256_after": archive_hash_after,
            "snapshots_sha256_before": snapshot_hash_before,
            "snapshots_sha256_after": snapshot_hash_after,
            "archive_unchanged": (
                archive_hash_before == archive_hash_after
            ),
            "snapshots_unchanged": (
                snapshot_hash_before == snapshot_hash_after
            ),
            "integrity_check_passed": source_integrity,
        },
        "counts": {
            "forecast_files_discovered": len(forecast_paths),
            "forecast_files_read": len(forecasts),
            "forecast_file_read_errors": len(forecast_errors),
            "snapshot_records_read": len(snapshot_records),
            "invalid_snapshot_json_lines": (
                invalid_snapshot_lines
            ),
            "evaluation_reports_discovered": len(
                evaluation_reports
            ),
            "evaluation_read_errors": len(
                evaluation_read_errors
            ),
            "forecasts_audited": len(audit_items),
            "audits_passed": passed,
            "audits_requiring_review": review_required,
            "issue_types_found": len(issue_counts),
            "total_issue_occurrences": sum(
                issue_counts.values()
            ),
        },
        "issue_summary": dict(sorted(issue_counts.items())),
        "forecast_audits": audit_items,
        "forecast_file_errors": forecast_errors,
        "evaluation_read_errors": evaluation_read_errors,
        "limitations": [
            "This module audits traceability and reproducibility references.",
            "A matching archive hash verifies file identity, not the correctness of the original data.",
            "An evaluation report must be located and its archive hash must be verified for a complete audit.",
            "A historical forecast archive hash may differ from the current archive after legitimate archive updates; such a difference requires review, not automatic rewriting.",
            "Snapshot matching is based on forecast_file or forecast_run_id.",
            "This module does not regenerate forecasts or rerun model training.",
            "This module does not change forecasts, snapshots, evaluations, archives, databases, APIs or collectors.",
            "Audit success does not mean a forecast is accurate or production-approved.",
            "No automatic model promotion or farmer-facing release is authorized.",
        ],
        "report_id": (
            "module-12-" + generated.strftime("%Y%m%dT%H%M%SZ")
        ),
    }


def save_reports(report: dict) -> tuple[Path, Path]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    stamp = datetime.fromisoformat(
        report["generated_at_utc"]
    ).strftime("%Y%m%dT%H%M%SZ")

    json_path = OUTPUT_DIR / f"forecast_audit_{stamp}.json"
    markdown_path = OUTPUT_DIR / f"forecast_audit_{stamp}.md"

    saved = dict(report)
    saved["mode"] = "write"

    json_path.write_text(
        json.dumps(
            saved,
            indent=2,
            ensure_ascii=False,
            allow_nan=False,
        ) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# KRUSHIK AI — Module 12",
        "",
        "## Forecast Audit Trail & Reproducibility Monitor",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Audit status: {report['status']}",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        "- Production approved: NO",
        "- Automatic model promotion: NO",
        "- Farmer-facing release: NO",
        "",
        "## Audit Summary",
        "",
    ]

    for key, value in report["counts"].items():
        lines.append(f"- {key}: {value}")

    lines.extend([
        "",
        "## Forecast File Audits",
        "",
        "| Forecast file | Run ID | Snapshots | Evaluation found | Audit status |",
        "|---|---|---:|---|---|",
    ])

    for item in report["forecast_audits"]:
        lines.append(
            f"| {item['forecast_file']} | "
            f"{item['forecast_run_id'] or 'MISSING'} | "
            f"{item['matching_snapshot_count']} | "
            f"{'YES' if item['evaluation_report_found'] else 'NO'} | "
            f"{item['audit_status']} |"
        )

    lines.extend([
        "",
        "## Issues",
        "",
    ])

    if report["issue_summary"]:
        for key, value in report["issue_summary"].items():
            lines.append(f"- {key}: {value}")
    else:
        lines.append("- No audit issues detected.")

    lines.extend([
        "",
        "## Source Integrity",
        "",
        f"- Archive unchanged: {report['source_integrity']['archive_unchanged']}",
        f"- Snapshots unchanged: {report['source_integrity']['snapshots_unchanged']}",
        "",
        "## Safety",
        "",
        "- Production approval: NO",
        "- Automatic model promotion: NO",
        "- Farmer-facing release: NO",
        "",
        "## Limitations",
        "",
    ])

    for item in report["limitations"]:
        lines.append(f"- {item}")

    markdown_path.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    return json_path, markdown_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "KRUSHIK AI Module 12: "
            "Forecast Audit Trail & Reproducibility Monitor"
        )
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save timestamped JSON and Markdown reports.",
    )

    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — MODULE 12")
    print("FORECAST AUDIT TRAIL & REPRODUCIBILITY MONITOR")
    print("=" * 72)

    print("MODE:", "WRITE" if args.write else "DRY RUN")

    try:
        report = main_audit()

        print("\nAUDIT SUMMARY")
        print("-" * 72)

        for key, value in report["counts"].items():
            print(f"{key}: {value}")

        print("\nFORECAST AUDITS")
        print("-" * 72)

        for item in report["forecast_audits"]:
            print(
                f"{item['forecast_file']}: "
                f"{item['audit_status']} | "
                f"snapshots={item['matching_snapshot_count']} | "
                f"evaluation_found="
                f"{item['evaluation_report_found']} | "
                f"issues={len(item['audit_issues'])}"
            )

        print("\nISSUE SUMMARY")
        print("-" * 72)

        if report["issue_summary"]:
            for key, value in report["issue_summary"].items():
                print(f"{key}: {value}")
        else:
            print("No issues detected.")

        print("\nSAFETY")
        print("-" * 72)
        print("PRODUCTION APPROVED: NO")
        print("AUTOMATIC MODEL PROMOTION: NO")
        print("FARMER-FACING RELEASE: NO")

        print("\nSOURCE INTEGRITY")
        print("-" * 72)
        print(
            "ARCHIVE UNCHANGED:",
            report["source_integrity"]["archive_unchanged"],
        )
        print(
            "SNAPSHOTS UNCHANGED:",
            report["source_integrity"]["snapshots_unchanged"],
        )

        if args.write:
            json_path, markdown_path = save_reports(report)

            print("\nREPORTS SAVED")
            print("JSON:", json_path.relative_to(ROOT))
            print("Markdown:", markdown_path.relative_to(ROOT))
        else:
            print("\nDRY RUN: No files were modified.")
            print("Use --write to save Module 12 reports.")

        print("\nAUDIT STATUS:", report["status"])
        print("MODULE STATUS: SUCCESS")
        print("EXIT CODE: 0")
        return 0

    except Exception as exc:
        print("\nMODULE STATUS: FAILED")
        print("FAIL-CLOSED: No release authorized")
        print("ERROR:", str(exc))
        print("EXIT CODE: 1")
        return 1


if __name__ == "__main__":
    sys.exit(main())
