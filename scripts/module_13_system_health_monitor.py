from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/market-intelligence"

OUTPUT_DIR = DATA / "system-health"

ARCHIVE = DATA / "monthly/agmarknet_monthly_prices.jsonl"
SNAPSHOTS = DATA / "forecast-performance/forecast_snapshots.jsonl"
FORECAST_DIR = DATA / "forecasts"

REPORT_SOURCES = {
    "module_7_orchestration": DATA / "orchestration",
    "module_8_data_quality": DATA / "data-quality",
    "module_9_evidence_lifecycle": DATA / "forecast-evidence",
    "module_10_release_readiness": DATA / "release-readiness",
    "module_11_prospective_monitor": DATA / "forecast-monitoring",
    "module_12_forecast_audit": DATA / "forecast-audit",
}

MODULE = "module_13_system_health_monitor"


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()

    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def read_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as file:
        value = json.load(file)

    if not isinstance(value, dict):
        raise ValueError("Expected a JSON object")

    return value


def safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        return default


def first_value(data: dict, *keys: str) -> Any:
    for key in keys:
        value = data.get(key)
        if value is not None and value != "":
            return value
    return None


def normalize_status(value: Any) -> str:
    return str(value or "UNKNOWN").strip().upper()


def latest_report(folder: Path) -> tuple[Path | None, dict | None, str | None]:
    if not folder.exists():
        return None, None, "Report directory missing"

    files = sorted(
        folder.glob("*.json"),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )

    if not files:
        return None, None, "No JSON reports found"

    errors = []

    for path in files:
        try:
            return path, read_json(path), None
        except Exception as exc:
            errors.append(f"{path.name}: {exc}")

    return None, None, "; ".join(errors)


def parse_datetime(value: Any) -> datetime | None:
    if not value:
        return None

    try:
        parsed = datetime.fromisoformat(
            str(value).replace("Z", "+00:00")
        )

        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)

        return parsed.astimezone(timezone.utc)

    except (TypeError, ValueError):
        return None


def report_time(data: dict, path: Path) -> datetime | None:
    value = first_value(
        data,
        "generated_at_utc",
        "generated_at",
        "generatedAtUtc",
        "generatedAt",
        "created_at",
    )

    return parse_datetime(value) or datetime.fromtimestamp(
        path.stat().st_mtime,
        timezone.utc,
    )


def add_check(checks: list, name: str, status: str, detail: str) -> None:
    checks.append({
        "check": name,
        "status": status,
        "detail": detail,
    })


def inspect_sources() -> dict:
    checks = []
    results = {}

    for name, path in (
        ("monthly_archive", ARCHIVE),
        ("forecast_snapshots", SNAPSHOTS),
    ):
        if not path.exists():
            results[name] = {
                "exists": False,
                "sha256": None,
            }

            add_check(
                checks,
                name,
                "BLOCKED",
                f"Required source missing: {path.relative_to(ROOT)}",
            )
            continue

        results[name] = {
            "exists": True,
            "sha256": sha256(path),
            "size_bytes": path.stat().st_size,
        }

        add_check(
            checks,
            name,
            "PASS",
            f"Available; {path.stat().st_size} bytes",
        )

    return {
        "sources": results,
        "checks": checks,
    }


def inspect_reports() -> tuple[dict, list]:
    reports = {}
    checks = []

    for module_name, folder in REPORT_SOURCES.items():
        path, data, error = latest_report(folder)

        if path is None or data is None:
            reports[module_name] = {
                "found": False,
                "status": "MISSING_OR_UNREADABLE",
                "error": error,
            }

            add_check(
                checks,
                module_name,
                "BLOCKED",
                error or "No readable report",
            )
            continue

        generated = report_time(data, path)
        age_hours = None

        if generated:
            age_hours = round(
                max(
                    0.0,
                    (now_utc() - generated).total_seconds() / 3600,
                ),
                2,
            )

        status = normalize_status(
            first_value(
                data,
                "status",
                "gate_status",
                "audit_status",
                "overall_status",
            )
        )

        counts = data.get("counts", {})
        if not isinstance(counts, dict):
            counts = {}

        reports[module_name] = {
            "found": True,
            "file": str(path.relative_to(ROOT)),
            "status": status,
            "generated_at": (
                generated.isoformat() if generated else None
            ),
            "age_hours": age_hours,
            "counts": counts,
            "production_approved": data.get(
                "production_approved",
                data.get("productionApproved"),
            ),
            "automatic_model_promotion": data.get(
                "automatic_model_promotion",
                data.get("automaticModelPromotion"),
            ),
            "farmer_facing_release_authorized": data.get(
                "farmer_facing_release_authorized"
            ),
        }

        add_check(
            checks,
            module_name,
            "PASS",
            f"Readable report: {path.name}; status={status}",
        )

    return reports, checks


def build_health_report() -> dict:
    generated = now_utc()

    source_before = inspect_sources()
    reports, report_checks = inspect_reports()

    checks = source_before["checks"] + report_checks
    issues = []

    forecast_files = sorted(
        FORECAST_DIR.glob("monthly_forecast_*.json")
    ) if FORECAST_DIR.exists() else []

    if forecast_files:
        add_check(
            checks,
            "forecast_artifacts",
            "PASS",
            f"{len(forecast_files)} monthly forecast JSON files found",
        )
    else:
        add_check(
            checks,
            "forecast_artifacts",
            "BLOCKED",
            "No monthly forecast JSON files found",
        )
        issues.append("No forecast artifacts found")

    # Module 8: data quality
    data_quality = reports.get("module_8_data_quality", {})
    dq_status = normalize_status(data_quality.get("status"))

    if data_quality.get("found"):
        if dq_status in ("PASSED", "PASS"):
            add_check(
                checks,
                "data_quality_status",
                "PASS",
                f"Data quality status: {dq_status}",
            )
        elif "PASSED" in dq_status:
            add_check(
                checks,
                "data_quality_status",
                "WARNING",
                f"Data quality report has warnings: {dq_status}",
            )
            issues.append("Data quality warnings require review")
        else:
            add_check(
                checks,
                "data_quality_status",
                "WARNING",
                f"Data quality status requires review: {dq_status}",
            )
            issues.append("Data quality status is not fully clear")

    # Module 9: prospective evidence
    evidence = reports.get("module_9_evidence_lifecycle", {})
    evidence_counts = evidence.get("counts", {})

    matched_outcomes = safe_int(
        first_value(
            evidence_counts,
            "matched_prospective_outcomes",
            "matched_outcomes",
            "prospective_outcomes",
        )
    )

    if evidence.get("found"):
        add_check(
            checks,
            "prospective_evidence",
            "WARNING" if matched_outcomes == 0 else "PASS",
            f"Matched prospective outcomes: {matched_outcomes}",
        )

        if matched_outcomes == 0:
            issues.append("No matched prospective outcomes yet")

    # Module 10: release readiness
    release = reports.get("module_10_release_readiness", {})
    release_status = normalize_status(release.get("status"))

    if release.get("found"):
        add_check(
            checks,
            "farmer_release_readiness",
            "WARNING",
            f"Release gate status: {release_status}; "
            "this monitor does not override the release gate",
        )

        if release.get("production_approved") is not True:
            issues.append("Production approval has not been granted")

    # Module 11: prospective validation
    prospective = reports.get("module_11_prospective_monitor", {})
    prospective_counts = prospective.get("counts", {})

    prospective_matches = safe_int(
        first_value(
            prospective_counts,
            "matched_prospective_outcomes",
            "matched_outcomes",
        )
    )

    prospective_pending = safe_int(
        first_value(
            prospective_counts,
            "pending_forecasts",
        )
    )

    if prospective.get("found"):
        add_check(
            checks,
            "prospective_validation_progress",
            "WARNING" if prospective_matches == 0 else "PASS",
            f"Matched outcomes={prospective_matches}; "
            f"pending forecasts={prospective_pending}",
        )

        if prospective_matches == 0:
            issues.append("Prospective validation is awaiting actual prices")

    # Module 12: audit
    audit = reports.get("module_12_forecast_audit", {})
    audit_status = normalize_status(audit.get("status"))

    if audit.get("found"):
        audit_level = (
            "PASS"
            if audit_status == "AUDIT_PASSED"
            else "WARNING"
        )

        add_check(
            checks,
            "forecast_audit",
            audit_level,
            f"Forecast audit status: {audit_status}",
        )

        if audit_level != "PASS":
            issues.append("Forecast audit has items requiring review")

    # Explicitly prohibit accidental release.
    add_check(
        checks,
        "production_safety",
        "PASS",
        "This monitor cannot approve production, promote models, "
        "or authorize farmer-facing forecasts",
    )

    # Verify that source files were not modified during inspection.
    source_after = inspect_sources()

    integrity_ok = True

    for name, before in source_before["sources"].items():
        after = source_after["sources"].get(name, {})

        if (
            before.get("exists") != after.get("exists")
            or before.get("sha256") != after.get("sha256")
        ):
            integrity_ok = False

    add_check(
        checks,
        "source_integrity",
        "PASS" if integrity_ok else "BLOCKED",
        "Source hashes unchanged during monitoring"
        if integrity_ok
        else "A source file changed during monitoring",
    )

    if not integrity_ok:
        issues.append("Source integrity changed during monitoring")

    counts = Counter(
        item["status"] for item in checks
    )

    all_reports_present = all(
        item.get("found")
        for item in reports.values()
    )

    operational = (
        all_reports_present
        and bool(forecast_files)
        and integrity_ok
        and counts["BLOCKED"] == 0
    )

    overall_status = (
        "RESEARCH_ONLY_OPERATIONAL"
        if operational
        else "OPERATIONAL_REVIEW_REQUIRED"
    )

    return {
        "schema_version": 1,
        "module": MODULE,
        "report_type": "forecast_system_health_and_operational_readiness",
        "generated_at_utc": generated.isoformat(),
        "status": overall_status,
        "market": "APMC THIRTHAHALLI",
        "commodity": "ARECANUT",
        "production_approved": False,
        "automatic_model_promotion": False,
        "farmer_facing_release_authorized": False,
        "overall_assessment": (
            "Monitoring components are readable. "
            "The forecasting system remains research-only until "
            "independent release requirements are satisfied."
            if operational
            else "One or more operational components require attention."
        ),
        "summary": {
            "modules_expected": len(REPORT_SOURCES),
            "modules_found": sum(
                1 for item in reports.values()
                if item.get("found")
            ),
            "forecast_files_found": len(forecast_files),
            "checks_total": len(checks),
            "checks_passed": counts["PASS"],
            "checks_warning": counts["WARNING"],
            "checks_blocked": counts["BLOCKED"],
            "issues_identified": len(issues),
            "source_integrity_passed": integrity_ok,
        },
        "source_integrity": source_after["sources"],
        "module_reports": reports,
        "checks": checks,
        "issues": issues,
        "limitations": [
            "This is a read-only operational summary.",
            "It does not rerun Modules 7 to 12.",
            "It does not recalculate forecasting accuracy.",
            "It does not independently approve data or models.",
            "Report availability does not establish forecast accuracy.",
            "Prospective evidence must come from actual completed market observations.",
            "Historical archive hash differences require audit review, not rewriting.",
            "Production approval and farmer-facing release remain disabled.",
        ],
    }


def save_reports(report: dict) -> tuple[Path, Path]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    stamp = datetime.fromisoformat(
        report["generated_at_utc"]
    ).strftime("%Y%m%dT%H%M%SZ")

    json_path = OUTPUT_DIR / f"system_health_{stamp}.json"
    md_path = OUTPUT_DIR / f"system_health_{stamp}.md"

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
        "# KRUSHIK AI — Module 13",
        "",
        "## Forecast System Health & Operational Readiness",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Overall status: {report['status']}",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        "- Production approved: NO",
        "- Automatic model promotion: NO",
        "- Farmer-facing release: NO",
        "",
        "## Summary",
        "",
    ]

    for key, value in report["summary"].items():
        lines.append(f"- {key}: {value}")

    lines.extend([
        "",
        "## Module Reports",
        "",
        "| Module | Found | Status | Report |",
        "|---|---|---|---|",
    ])

    for name, item in report["module_reports"].items():
        lines.append(
            f"| {name} | "
            f"{'YES' if item.get('found') else 'NO'} | "
            f"{item.get('status', 'MISSING')} | "
            f"{item.get('file', 'N/A')} |"
        )

    lines.extend([
        "",
        "## Checks",
        "",
        "| Check | Status | Detail |",
        "|---|---|---|",
    ])

    for item in report["checks"]:
        detail = item["detail"].replace("|", "/")
        lines.append(
            f"| {item['check']} | {item['status']} | {detail} |"
        )

    lines.extend([
        "",
        "## Issues",
        "",
    ])

    if report["issues"]:
        for issue in report["issues"]:
            lines.append(f"- {issue}")
    else:
        lines.append("- No issues identified.")

    lines.extend([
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

    for limitation in report["limitations"]:
        lines.append(f"- {limitation}")

    md_path.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    return json_path, md_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "KRUSHIK AI Module 13: "
            "Forecast System Health Monitor"
        )
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save JSON and Markdown reports",
    )

    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — MODULE 13")
    print("FORECAST SYSTEM HEALTH & OPERATIONAL READINESS")
    print("=" * 72)

    print("MODE:", "WRITE" if args.write else "DRY RUN")

    try:
        report = build_health_report()

        print("\nSYSTEM SUMMARY")
        print("-" * 72)

        for key, value in report["summary"].items():
            print(f"{key}: {value}")

        print("\nMODULE STATUS")
        print("-" * 72)

        for name, item in report["module_reports"].items():
            print(
                f"{name}: "
                f"{item.get('status', 'MISSING')} | "
                f"found={item.get('found')}"
            )

        print("\nCHECK RESULTS")
        print("-" * 72)

        for item in report["checks"]:
            print(
                f"{item['check']}: "
                f"{item['status']} | {item['detail']}"
            )

        print("\nISSUES")
        print("-" * 72)

        if report["issues"]:
            for issue in report["issues"]:
                print("-", issue)
        else:
            print("No issues identified.")

        print("\nSAFETY")
        print("-" * 72)
        print("PRODUCTION APPROVED: NO")
        print("AUTOMATIC MODEL PROMOTION: NO")
        print("FARMER-FACING RELEASE: NO")

        if args.write:
            json_path, md_path = save_reports(report)

            print("\nREPORTS SAVED")
            print("JSON:", json_path.relative_to(ROOT))
            print("Markdown:", md_path.relative_to(ROOT))
        else:
            print("\nDRY RUN: No files were modified.")
            print("Use --write to save Module 13 reports.")

        print("\nOVERALL STATUS:", report["status"])
        print("MODULE STATUS: SUCCESS")
        print("EXIT CODE: 0")
        return 0

    except Exception as exc:
        print("\nMODULE STATUS: FAILED")
        print("ERROR:", str(exc))
        print("EXIT CODE: 1")
        return 1


if __name__ == "__main__":
    sys.exit(main())
