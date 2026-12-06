import argparse
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

BASE = ROOT / "data/market-intelligence"
FORECAST_DIR = BASE / "forecasts"
GOVERNANCE_DIR = BASE / "governance"
CONFIDENCE_DIR = BASE / "forecast-confidence"
QUALITY_DIR = BASE / "data-quality"
EVIDENCE_DIR = BASE / "forecast-evidence"
OUTPUT_DIR = BASE / "release-readiness"

MAX_REPORT_AGE_HOURS = 24
MAX_SOURCE_AGE_HOURS = 24
MIN_PROSPECTIVE_OBSERVATIONS = 12
MAX_PROSPECTIVE_MAPE = 5.0

MARKET = "APMC THIRTHAHALLI"
COMMODITY = "Arecanut"


def now_utc():
    return datetime.now(timezone.utc)


def timestamp():
    return now_utc().strftime("%Y%m%dT%H%M%SZ")


def parse_time(value):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except (ValueError, TypeError):
        return None


def latest_json(folder, pattern="*.json"):
    files = list(folder.glob(pattern))
    if not files:
        raise FileNotFoundError(
            f"No JSON report found in {folder}"
        )
    return max(files, key=lambda p: p.stat().st_mtime)


def load_json(path):
    with path.open(encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError(f"Expected JSON object: {path}")
    return data


def report_age_hours(path, data, time_fields):
    generated = None

    for field in time_fields:
        generated = parse_time(data.get(field))
        if generated:
            break

    if generated is None:
        generated = datetime.fromtimestamp(
            path.stat().st_mtime,
            tz=timezone.utc,
        )

    age = (now_utc() - generated).total_seconds() / 3600

    return round(age, 2)


def add_check(checks, name, passed, detail, severity="blocker"):
    checks.append({
        "check": name,
        "passed": bool(passed),
        "detail": str(detail),
        "severity": severity,
    })


def safe_number(value):
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
        if math.isfinite(number):
            return number
    except (TypeError, ValueError):
        pass
    return None


def read_inputs():
    paths = {
        "governance": latest_json(GOVERNANCE_DIR),
        "confidence": latest_json(CONFIDENCE_DIR),
        "quality": latest_json(QUALITY_DIR),
        "evidence": latest_json(EVIDENCE_DIR),
        "forecast": latest_json(
            FORECAST_DIR, "monthly_forecast_*.json"
        ),
    }

    reports = {
        name: load_json(path)
        for name, path in paths.items()
    }

    return paths, reports


def build_release_report():
    paths, reports = read_inputs()

    governance = reports["governance"]
    confidence = reports["confidence"]
    quality = reports["quality"]
    evidence = reports["evidence"]
    forecast = reports["forecast"]

    checks = []
    blockers = []
    warnings = []

    report_time_fields = {
        "governance": ["generated_at_utc"],
        "confidence": ["generated_at_utc"],
        "quality": ["generatedAtUtc"],
        "evidence": ["generated_at"],
        "forecast": ["generatedAtUtc", "generated_at_utc"],
    }

    report_ages = {}

    for name, path in paths.items():
        age = report_age_hours(
            path,
            reports[name],
            report_time_fields[name],
        )
        report_ages[name] = age

        add_check(
            checks,
            f"{name}_report_freshness",
            0 <= age <= MAX_REPORT_AGE_HOURS,
            f"Report age: {age} hours; maximum: "
            f"{MAX_REPORT_AGE_HOURS} hours",
        )

    # Confirm that all reports refer to the expected commodity.
    for name in ("governance", "confidence", "quality", "evidence"):
        data = reports[name]
        market = data.get("market")
        commodity = data.get("commodity")

        if name == "governance":
            market = data.get("market")
            commodity = data.get("commodity")

        if name == "quality":
            market = data.get("market")
            commodity = data.get("commodity")

        if name == "evidence":
            market = data.get("market")
            commodity = data.get("commodity")

        add_check(
            checks,
            f"{name}_market_match",
            market == MARKET,
            f"Expected {MARKET}; found {market}",
        )
        add_check(
            checks,
            f"{name}_commodity_match",
            str(commodity).strip().lower() == COMMODITY.lower(),
            f"Expected {COMMODITY}; found {commodity}",
        )

    # Governance must explicitly approve production.
    governance_approved = (
        governance.get("production_approved") is True
    )

    add_check(
        checks,
        "governance_production_approval",
        governance_approved,
        f"Gate status: {governance.get('gate_status')}; "
        f"production_approved={governance_approved}",
    )

    add_check(
        checks,
        "automatic_model_promotion_disabled",
        governance.get("automatic_model_promotion") is False,
        "Automatic model promotion must remain disabled",
    )

    # Confidence report.
    confidence_status = confidence.get("status")
    confidence_summary = confidence.get("summary") or {}

    confidence_approved_count = confidence_summary.get(
        "production_approved_series_count", 0
    )

    add_check(
        checks,
        "confidence_report_approval",
        confidence_status == "production_approved",
        f"Confidence status: {confidence_status}",
    )

    add_check(
        checks,
        "confidence_series_approval",
        confidence_approved_count > 0,
        f"Approved series count: {confidence_approved_count}",
    )

    # Data quality.
    quality_summary = quality.get("summary") or {}
    quality_issues = quality.get("issues") or []
    source_freshness = quality.get("sourceFreshness") or {}

    issue_count = quality_summary.get(
        "issueCount", len(quality_issues)
    )
    source_age = safe_number(source_freshness.get("ageHours"))

    archive_unchanged = (
        quality.get("archiveUnchangedDuringAudit") is True
    )

    add_check(
        checks,
        "data_quality_issues",
        issue_count == 0 and len(quality_issues) == 0,
        f"Issue count: {issue_count}",
    )

    add_check(
        checks,
        "source_freshness",
        source_age is not None
        and 0 <= source_age <= MAX_SOURCE_AGE_HOURS,
        f"Source age: {source_age} hours; "
        f"maximum: {MAX_SOURCE_AGE_HOURS} hours",
    )

    add_check(
        checks,
        "archive_integrity",
        archive_unchanged,
        f"Archive unchanged during audit: {archive_unchanged}",
    )

    for warning in quality.get("warnings", []):
        warnings.append({
            "source": "data_quality",
            "detail": warning,
        })

    # Prospective evidence.
    evidence_counts = evidence.get("counts") or {}
    evidence_integrity = evidence.get("source_integrity") or {}

    evidence_archive_ok = (
        evidence_integrity.get("archive_unchanged") is True
    )
    evidence_snapshots_ok = (
        evidence_integrity.get("snapshots_unchanged") is True
    )

    matched_outcomes = evidence_counts.get(
        "matched_prospective_outcomes", 0
    )

    add_check(
        checks,
        "prospective_outcomes_available",
        isinstance(matched_outcomes, int)
        and matched_outcomes >= MIN_PROSPECTIVE_OBSERVATIONS,
        f"Matched prospective outcomes: {matched_outcomes}; "
        f"minimum: {MIN_PROSPECTIVE_OBSERVATIONS}",
    )

    add_check(
        checks,
        "evidence_archive_integrity",
        evidence_archive_ok,
        f"Archive unchanged: {evidence_archive_ok}",
    )

    add_check(
        checks,
        "evidence_snapshot_integrity",
        evidence_snapshots_ok,
        f"Snapshots unchanged: {evidence_snapshots_ok}",
    )

    # Forecast status: this generator stores status inside forecasts[].
    forecast_records = forecast.get("forecasts", [])
    forecast_statuses = sorted({
        str(item.get("forecast_status", "")).strip()
        for item in forecast_records
        if isinstance(item, dict)
    })

    forecast_status_approved = (
        bool(forecast_records)
        and len(forecast_statuses) == 1
        and forecast_statuses[0] == "production_approved"
    )

    add_check(
        checks,
        "forecast_status_approved",
        forecast_status_approved,
        (
            f"Forecast record count: {len(forecast_records)}; "
            f"statuses: {forecast_statuses}"
        ),
    )

    add_check(
        checks,
        "forecast_market_match",
        forecast.get("market") == MARKET,
        f"Forecast market: {forecast.get('market')}",
    )

    forecast_commodity = forecast.get("commodity")
    add_check(
        checks,
        "forecast_commodity_match",
        str(forecast_commodity).strip().lower()
        == COMMODITY.lower(),
        f"Forecast commodity: {forecast_commodity}",
    )

    # Build individual series decisions.
    confidence_series = confidence.get("series") or []
    evidence_series = evidence.get("series_metrics") or {}

    governance_series = governance.get(
        "series_assessments"
    ) or []

    governance_by_series = {
        str(item.get("series", "")).upper(): item
        for item in governance_series
    }

    forecast_series = forecast.get("forecasts") or []

    forecast_by_series = {
        str(item.get("series", "")).upper(): item
        for item in forecast_series
        if isinstance(item, dict)
    }

    decisions = []

    for item in confidence_series:
        series = str(item.get("series", "")).upper()

        if not series:
            continue

        reasons = []

        evidence_item = evidence_series.get(series) or {}
        governance_item = governance_by_series.get(series) or {}
        forecast_item = forecast_by_series.get(series) or {}

        prospective_count = evidence_item.get(
            "prospective_observation_count", 0
        )

        metrics = evidence_item.get("metrics") or {}
        prospective_mape = safe_number(
            metrics.get("mape_percent")
        )

        confidence_class = item.get(
            "confidence_classification"
        )

        series_forecast_status = (
            forecast_item.get("forecast_status")
        )

        series_approved = (
            item.get("production_approved") is True
            and governance_item.get(
                "source_report_production_approved"
            ) is True
        )

        if not forecast_item:
            reasons.append("No current forecast for this series")

        if series_forecast_status != "production_approved":
            reasons.append(
                f"Forecast is not production approved: "
                f"{series_forecast_status}"
            )

        if not isinstance(prospective_count, int):
            prospective_count = 0

        if prospective_count < MIN_PROSPECTIVE_OBSERVATIONS:
            reasons.append(
                f"Insufficient prospective observations: "
                f"{prospective_count}/{MIN_PROSPECTIVE_OBSERVATIONS}"
            )

        if prospective_mape is None:
            reasons.append("Prospective MAPE is unavailable")
        elif prospective_mape > MAX_PROSPECTIVE_MAPE:
            reasons.append(
                f"Prospective MAPE exceeds "
                f"{MAX_PROSPECTIVE_MAPE}%"
            )

        if confidence_class != "high":
            reasons.append(
                f"Confidence classification is {confidence_class}"
            )

        if not series_approved:
            reasons.append(
                "Independent governance and confidence approval "
                "is missing"
            )

        release_allowed = (
            len(reasons) == 0
            and governance_approved
            and confidence_status == "production_approved"
            and report_ages.get("governance", 999)
                <= MAX_REPORT_AGE_HOURS
            and report_ages.get("confidence", 999)
                <= MAX_REPORT_AGE_HOURS
            and report_ages.get("quality", 999)
                <= MAX_REPORT_AGE_HOURS
            and report_ages.get("evidence", 999)
                <= MAX_REPORT_AGE_HOURS
            and source_age is not None
            and 0 <= source_age <= MAX_SOURCE_AGE_HOURS
            and issue_count == 0
            and archive_unchanged
            and evidence_archive_ok
            and evidence_snapshots_ok
        )

        decisions.append({
            "series": series,
            "release_allowed": release_allowed,
            "release_status": (
                "APPROVED_FOR_REVIEW"
                if release_allowed
                else "BLOCKED"
            ),
            "prospective_observation_count": prospective_count,
            "prospective_mape_percent": prospective_mape,
            "confidence_classification": confidence_class,
            "forecast_status": series_forecast_status,
            "reasons": reasons,
        })

    # No individual series may bypass global controls.
    global_blockers = [
        check["check"]
        for check in checks
        if not check["passed"]
        and check["severity"] == "blocker"
    ]

    for decision in decisions:
        if global_blockers:
            decision["release_allowed"] = False
            decision["release_status"] = "BLOCKED"
            decision["reasons"].extend([
                f"Global release control failed: {name}"
                for name in global_blockers
            ])

    approved_count = sum(
        1 for item in decisions if item["release_allowed"]
    )

    overall_approved = (
        bool(decisions)
        and approved_count == len(decisions)
        and not global_blockers
    )

    for check in checks:
        if not check["passed"]:
            blockers.append({
                "check": check["check"],
                "detail": check["detail"],
            })

    report = {
        "schema_version": 1,
        "module": "Module 10",
        "report_type": "forecast_release_readiness",
        "generated_at_utc": now_utc().isoformat(),
        "status": (
            "APPROVED_FOR_REVIEW"
            if overall_approved
            else "BLOCKED_RESEARCH_ONLY"
        ),
        "production_approved": False,
        "automatic_model_promotion": False,
        "farmer_facing_release_authorized": False,
        "market": MARKET,
        "commodity": COMMODITY,
        "policy": {
            "maximum_report_age_hours": MAX_REPORT_AGE_HOURS,
            "maximum_source_age_hours": MAX_SOURCE_AGE_HOURS,
            "minimum_prospective_observations":
                MIN_PROSPECTIVE_OBSERVATIONS,
            "maximum_prospective_mape_percent":
                MAX_PROSPECTIVE_MAPE,
            "fail_closed": True,
        },
        "source_reports": {
            name: str(path.relative_to(ROOT))
            for name, path in paths.items()
        },
        "source_report_ages_hours": report_ages,
        "summary": {
            "checks_total": len(checks),
            "checks_passed": sum(
                1 for item in checks if item["passed"]
            ),
            "checks_failed": sum(
                1 for item in checks if not item["passed"]
            ),
            "blocker_count": len(blockers),
            "series_assessed": len(decisions),
            "series_approved_for_review": approved_count,
            "series_blocked": len(decisions) - approved_count,
            "prospective_outcomes": matched_outcomes,
            "source_age_hours": source_age,
        },
        "checks": checks,
        "blockers": blockers,
        "warnings": warnings,
        "series_decisions": decisions,
        "limitations": [
            "This is an internal release-readiness audit, not regulatory certification.",
            "APPROVED_FOR_REVIEW is not production approval.",
            "Farmer-facing release remains disabled by this module.",
            "Human review and separate production authorization are required.",
            "Historical backtest performance is not prospective evidence.",
            "Historical MAE reference bands are not prediction intervals.",
            "This module does not modify forecasts, models, archives, APIs or databases.",
            "This module does not execute trades or provide personalized trading advice.",
        ],
    }

    return report


def write_reports(report):
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    run_id = timestamp()

    json_path = OUTPUT_DIR / (
        f"forecast_release_readiness_{run_id}.json"
    )
    md_path = OUTPUT_DIR / (
        f"forecast_release_readiness_{run_id}.md"
    )

    json_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# KRUSHIK AI — Module 10",
        "",
        "## Forecast Release Readiness",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Status: **{report['status']}**",
        "- Production approved: NO",
        "- Farmer-facing release authorized: NO",
        "- Automatic model promotion: NO",
        "",
        "## Summary",
        "",
        "| Measure | Result |",
        "|---|---:|",
    ]

    for key, value in report["summary"].items():
        lines.append(f"| {key} | {value} |")

    lines.extend([
        "",
        "## Release checks",
        "",
        "| Check | Passed | Detail |",
        "|---|---|---|",
    ])

    for item in report["checks"]:
        detail = item["detail"].replace("|", "/")
        lines.append(
            f"| {item['check']} | {item['passed']} | {detail} |"
        )

    lines.extend([
        "",
        "## Series decisions",
        "",
        "| Series | Status | Prospective n | MAPE % |",
        "|---|---|---:|---:|",
    ])

    for item in report["series_decisions"]:
        mape = item["prospective_mape_percent"]
        lines.append(
            f"| {item['series']} | {item['release_status']} | "
            f"{item['prospective_observation_count']} | "
            f"{mape if mape is not None else 'N/A'} |"
        )

        for reason in item["reasons"]:
            lines.append(f"  - {reason}")

    lines.extend([
        "",
        "## Blockers",
        "",
    ])

    if report["blockers"]:
        for item in report["blockers"]:
            lines.append(
                f"- **{item['check']}**: {item['detail']}"
            )
    else:
        lines.append("- None")

    lines.extend([
        "",
        "## Safety limitations",
        "",
    ])

    for item in report["limitations"]:
        lines.append(f"- {item}")

    md_path.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    return json_path, md_path


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI Module 10 release readiness gate"
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Save Module 10 JSON and Markdown reports",
    )
    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — MODULE 10")
    print("FORECAST RELEASE READINESS & FARMER-SAFETY GATE")
    print("=" * 72)

    try:
        report = build_release_report()
    except Exception as exc:
        print("MODULE STATUS: FAILED")
        print("FAIL-CLOSED: NO RELEASE AUTHORIZED")
        print("ERROR:", str(exc))
        sys.exit(1)

    print("\nMODE:", "WRITE" if args.write else "DRY RUN")
    print("\nRELEASE DECISION")
    print("-" * 72)
    print("STATUS:", report["status"])
    print("PRODUCTION APPROVED: NO")
    print("FARMER-FACING RELEASE: NO")
    print("AUTOMATIC MODEL PROMOTION: NO")

    print("\nCHECK SUMMARY")
    print("-" * 72)

    for key, value in report["summary"].items():
        print(f"{key}: {value}")

    print("\nSERIES DECISIONS")
    print("-" * 72)

    for item in report["series_decisions"]:
        print(
            f"{item['series']}: "
            f"{item['release_status']} | "
            f"prospective_n="
            f"{item['prospective_observation_count']} | "
            f"confidence={item['confidence_classification']}"
        )

    print("\nFAILED CHECKS")
    print("-" * 72)

    failed = [
        item for item in report["checks"]
        if not item["passed"]
    ]

    if not failed:
        print("None")
    else:
        for item in failed:
            print(f"- {item['check']}: {item['detail']}")

    if args.write:
        json_path, md_path = write_reports(report)
        print("\nREPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", md_path.relative_to(ROOT))
    else:
        print("\nDRY RUN: No files were modified.")
        print("Use --write to save Module 10 reports.")

    print("\nMODULE STATUS: SUCCESS")
    print("EXIT CODE: 0")


if __name__ == "__main__":
    main()
