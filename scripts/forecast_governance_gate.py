#!/usr/bin/env python3
"""KRUSHIK AI — Forecast Governance & Production Readiness Gate.

Read-only audit of forecast evidence, evaluation reports, archive integrity,
prospective monitoring and production approval status.

Dry-run is the default. Use --write to save JSON and Markdown reports.
This script never promotes models or modifies source evidence.
"""

import argparse
import hashlib
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/market-intelligence"

PATHS = {
    "forecasts": DATA / "forecasts",
    "model_intelligence": DATA / "model-intelligence",
    "confidence": DATA / "forecast-confidence",
    "challenger": DATA / "challenger-backtests",
    "comparisons": DATA / "model-comparisons",
    "performance": DATA / "forecast-performance",
    "monthly_archive": DATA / "monthly/agmarknet_monthly_prices.jsonl",
}

PATTERNS = {
    "forecast": "monthly_forecast_*.json",
    "model_intelligence": "model_intelligence_*.json",
    "confidence": "forecast_confidence_*.json",
    "challenger": "challenger_backtest_*.json",
    "comparison": "v2_challenger_comparison_*.json",
}

EXPECTED_REPORT_TYPES = {
    "model_intelligence": "forecast_model_intelligence",
    "challenger": "independent_monthly_challenger_backtest",
    "comparison": "v2_vs_challenger_comparison",
}


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def latest_json(folder, pattern):
    if not folder.exists():
        return None
    files = [
        path for path in folder.glob(pattern)
        if path.is_file() and path.suffix == ".json"
    ]
    return max(files, key=lambda path: path.stat().st_mtime) if files else None


def read_json(path):
    if path is None:
        return None
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def read_jsonl(path):
    records = []
    rejected = 0

    if not path.exists():
        return records, rejected

    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                item = json.loads(line)
                if isinstance(item, dict):
                    records.append(item)
                else:
                    rejected += 1
            except (json.JSONDecodeError, UnicodeDecodeError):
                rejected += 1

    return records, rejected


def number_or_none(value):
    if isinstance(value, bool):
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def relative(path):
    if path is None:
        return None
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def filter_matches(actual, expected):
    if actual == expected:
        return True
    if isinstance(actual, dict):
        return any(filter_matches(value, expected) for value in actual.values())
    if isinstance(actual, list):
        return any(filter_matches(value, expected) for value in actual)
    return False


def report_identity(report, expected_market=None, expected_commodity=None):
    if not isinstance(report, dict):
        return False

    actual_market = report.get("market", report.get("market_filter"))
    actual_commodity = report.get("commodity", report.get("commodity_filter"))

    market_ok = (
        not expected_market or filter_matches(actual_market, expected_market)
    )
    commodity_ok = (
        not expected_commodity or filter_matches(actual_commodity, expected_commodity)
    )
    return market_ok and commodity_ok


def load_inputs():
    files = {
        "forecast": latest_json(PATHS["forecasts"], PATTERNS["forecast"]),
        "model_intelligence": latest_json(
            PATHS["model_intelligence"], PATTERNS["model_intelligence"]
        ),
        "confidence": latest_json(PATHS["confidence"], PATTERNS["confidence"]),
        "challenger": latest_json(PATHS["challenger"], PATTERNS["challenger"]),
        "comparison": latest_json(PATHS["comparisons"], PATTERNS["comparison"]),
    }

    reports = {}
    errors = {}

    for name, path in files.items():
        if path is None:
            reports[name] = None
            errors[name] = "No matching report file found"
            continue
        try:
            reports[name] = read_json(path)
        except Exception as exc:
            reports[name] = None
            errors[name] = f"Could not read report: {exc}"

    return files, reports, errors


def build_governance():
    generated_at = utc_now()
    files, reports, read_errors = load_inputs()

    forecast = reports.get("forecast")
    intelligence = reports.get("model_intelligence")
    confidence = reports.get("confidence")
    challenger = reports.get("challenger")
    comparison = reports.get("comparison")

    checks = []
    blockers = []
    warnings = []

    def check(name, passed, detail, severity="blocker"):
        item = {
            "check": name,
            "passed": bool(passed),
            "detail": detail,
            "severity": severity,
        }
        checks.append(item)
        if not passed:
            if severity == "blocker":
                blockers.append(name)
            else:
                warnings.append(name)

    for name, error in read_errors.items():
        check(f"{name}_report_available", False, error)

    required = {
        "forecast": forecast,
        "model_intelligence": intelligence,
        "confidence": confidence,
        "challenger": challenger,
        "comparison": comparison,
    }

    for name, report in required.items():
        if report is not None:
            check(
                f"{name}_report_available",
                True,
                relative(files[name]),
            )

    if not all(required.values()):
        missing = [name for name, value in required.items() if value is None]
        for name in missing:
            if not any(c["check"] == f"{name}_report_available" for c in checks):
                check(f"{name}_report_available", False, "Report unavailable")

    market = forecast.get("market") if forecast else None
    commodity = forecast.get("commodity") if forecast else None
    target_month = forecast.get("target_month") if forecast else None

    for name, report in required.items():
        if report is None:
            continue
        check(
            f"{name}_market_commodity_match",
            report_identity(report, market, commodity),
            f"Expected market={market}; commodity={commodity}",
        )

    # Verify report types and evaluation policies.
    for name, expected in EXPECTED_REPORT_TYPES.items():
        report = reports.get(name)
        if report is None:
            continue
        actual = report.get("report_type")
        check(
            f"{name}_report_type",
            actual == expected,
            f"Expected {expected}; found {actual}",
        )

    if forecast:
        check(
            "forecast_is_experimental",
            forecast.get("forecast_type") is not None
            and "experimental" in str(forecast.get("forecast_type")).lower(),
            f"Forecast type: {forecast.get('forecast_type')}",
        )
        check(
            "forecast_not_production_approved",
            all(
                item.get("forecast_status") != "production_approved"
                for item in forecast.get("forecasts", [])
                if isinstance(item, dict)
            ),
            "Forecasts must remain explicitly experimental",
            severity="warning",
        )
        check(
            "partial_target_month_excluded_from_training",
            forecast.get("target_month_has_partial_source_observations") is True,
            "Target month has partial source observations; completed history must be used",
            severity="warning",
        )

    # Archive integrity.
    archive = PATHS["monthly_archive"]
    archive_hash = sha256_file(archive) if archive.exists() else None

    hash_sources = {
        "monthly_archive": archive_hash,
        "forecast": forecast.get("archive_sha256") if forecast else None,
        "model_intelligence": intelligence.get("archive_sha256") if intelligence else None,
        "challenger": challenger.get("archive_sha256") if challenger else None,
        "comparison": comparison.get("archive_sha256") if comparison else None,
        "confidence": (
            confidence.get("source_files", {}).get("monthly_archive_sha256")
            if confidence else None
        ),
    }

    present_hashes = {
        name: value for name, value in hash_sources.items()
        if value is not None
    }
    all_hashes_present = len(present_hashes) == len(hash_sources)
    hashes_match = (
        all_hashes_present
        and len(set(present_hashes.values())) == 1
    )

    check(
        "archive_hash_consistency",
        hashes_match,
        "All six archive hash references match"
        if hashes_match else
        f"Archive hash references missing or inconsistent: {hash_sources}",
    )

    # Ensure the V2 forecast and challenger comparison refer to the
    # currently selected challenger report.
    if comparison:
        expected_challenger_file = comparison.get("challenger_report_file")
        actual_challenger_file = (
            files["challenger"].name if files["challenger"] else None
        )
        check(
            "comparison_challenger_reference",
            bool(expected_challenger_file and actual_challenger_file)
            and Path(str(expected_challenger_file)).name == Path(str(actual_challenger_file)).name,
            f"Comparison references {expected_challenger_file}; latest challenger is {actual_challenger_file}",
        )

        expected_forecast_file = comparison.get("v2_forecast_file")
        actual_forecast_file = files["forecast"].name if files["forecast"] else None
        check(
            "comparison_forecast_reference",
            bool(expected_forecast_file and actual_forecast_file)
            and Path(str(expected_forecast_file)).name == Path(str(actual_forecast_file)).name,
            f"Comparison references {expected_forecast_file}; latest forecast is {actual_forecast_file}",
        )

    if challenger:
        policy = challenger.get("evaluation_policy", {})
        check(
            "challenger_holdout_not_used_for_selection",
            policy.get("holdout_used_for_model_selection") is False,
            f"Holdout selection policy: {policy.get('holdout_used_for_model_selection')}",
        )

    if forecast:
        check(
            "v2_holdout_not_used_for_selection",
            forecast.get("holdout_used_for_model_selection") is False,
            f"V2 holdout selection policy: {forecast.get('holdout_used_for_model_selection')}",
        )

    # Read prospective monitoring records without changing them.
    snapshots_path = PATHS["performance"] / "forecast_snapshots.jsonl"
    outcomes_path = PATHS["performance"] / "actual_outcomes.jsonl"

    snapshots, rejected_snapshots = read_jsonl(snapshots_path)
    outcomes, rejected_outcomes = read_jsonl(outcomes_path)

    snapshot_keys = set()
    duplicate_snapshot_records = 0

    for item in snapshots:
        key = (
            item.get("forecast_run_id"),
            item.get("series"),
            item.get("target_period"),
        )
        if key in snapshot_keys:
            duplicate_snapshot_records += 1
        snapshot_keys.add(key)

    outcome_keys = set()
    duplicate_outcome_records = 0

    for item in outcomes:
        key = (
            item.get("forecast_run_id"),
            item.get("series"),
            item.get("target_period"),
        )
        if key in outcome_keys:
            duplicate_outcome_records += 1
        outcome_keys.add(key)

    check(
        "forecast_snapshots_readable",
        rejected_snapshots == 0,
        f"{len(snapshots)} readable; {rejected_snapshots} rejected",
    )
    check(
        "actual_outcomes_readable",
        rejected_outcomes == 0,
        f"{len(outcomes)} readable; {rejected_outcomes} rejected",
    )
    check(
        "snapshot_duplicate_integrity",
        duplicate_snapshot_records == 0,
        f"Duplicate run/series/period keys: {duplicate_snapshot_records}",
    )
    check(
        "outcome_duplicate_integrity",
        duplicate_outcome_records == 0,
        f"Duplicate run/series/period keys: {duplicate_outcome_records}",
    )

    snapshot_runs = Counter(item.get("forecast_run_id") for item in snapshots)
    snapshot_series = sorted({
        item.get("series") for item in snapshots if item.get("series")
    })

    # Confidence report is the authoritative existing prospective metric
    # summary. Do not recalculate or infer metrics from backtest values.
    confidence_summary = confidence.get("summary", {}) if confidence else {}
    prospective_count = confidence_summary.get("prospective_outcome_count", 0)
    if not isinstance(prospective_count, int) or prospective_count < 0:
        prospective_count = 0

    approved_count = confidence_summary.get("production_approved_series_count", 0)
    if not isinstance(approved_count, int) or approved_count < 0:
        approved_count = 0

    check(
        "prospective_outcomes_available",
        prospective_count > 0,
        f"Confidence report matched prospective outcomes: {prospective_count}",
        severity="warning",
    )

    confidence_series = confidence.get("series", []) if confidence else []
    confidence_by_name = {
        item.get("series"): item
        for item in confidence_series
        if isinstance(item, dict) and item.get("series")
    }

    forecast_series = forecast.get("forecasts", []) if forecast else []
    forecast_names = {
        item.get("series")
        for item in forecast_series
        if isinstance(item, dict) and item.get("series")
    }

    series_names = sorted(forecast_names | set(confidence_by_name))
    per_series = []

    for name in series_names:
        item = confidence_by_name.get(name, {})
        reliability = item.get("prospective_reliability", {})
        confidence_class = item.get("confidence_classification", "missing")
        n = reliability.get("forecast_count", 0)
        mape = number_or_none(reliability.get("mape_percent"))

        approved = item.get("production_approved") is True
        enough_outcomes = isinstance(n, int) and n >= 12
        low_error = mape is not None and mape <= 5.0

        # This is a readiness diagnostic only. It cannot approve a model.
        if approved:
            state = "marked_approved_in_source_report"
        elif n == 0:
            state = "awaiting_prospective_actuals"
        elif n < 3:
            state = "insufficient_prospective_evidence"
        elif not enough_outcomes:
            state = "prospective_evidence_below_12_outcomes"
        elif not low_error:
            state = "prospective_error_threshold_not_met"
        else:
            state = "requires_independent_human_review"

        per_series.append({
            "series": name,
            "confidence_classification": confidence_class,
            "prospective_outcome_count": n,
            "prospective_mae": number_or_none(reliability.get("mae")),
            "prospective_rmse": number_or_none(reliability.get("rmse")),
            "prospective_mape_percent": mape,
            "prospective_bias_actual_minus_forecast": number_or_none(
                reliability.get("bias_actual_minus_forecast")
            ),
            "at_least_12_prospective_outcomes": enough_outcomes,
            "mape_at_or_below_5_percent": low_error,
            "source_report_production_approved": approved,
            "governance_state": state,
            "confidence_reasons": item.get("confidence_reasons", []),
            "warnings": item.get("warnings", []),
        })

    check(
        "confidence_report_has_no_production_approvals",
        approved_count == 0,
        f"Source confidence report approved series: {approved_count}",
        severity="warning",
    )

    insufficient = sum(
        item["confidence_classification"] == "insufficient_evidence"
        for item in per_series
    )

    check(
        "all_series_have_sufficient_confidence",
        bool(per_series) and insufficient == 0,
        f"{insufficient} of {len(per_series)} series are classified insufficient_evidence",
        severity="warning",
    )

    # Historical holdout comparison is diagnostic, never prospective proof.
    comparison_summary = comparison.get("summary", {}) if comparison else {}

    check(
        "challenger_not_promoted_from_holdout",
        True,
        "Holdout comparison is diagnostic only; no automatic model promotion is permitted",
        severity="warning",
    )

    # Production gate is deliberately manual and conservative.
    production_ready = (
        bool(checks)
        and not blockers
        and prospective_count >= 12
        and approved_count > 0
        and all(
            item["confidence_classification"] == "high"
            and item["prospective_outcome_count"] >= 12
            and item["prospective_mape_percent"] is not None
            and item["prospective_mape_percent"] <= 5.0
            for item in per_series
        )
    )

    # Even if the evidence meets numerical criteria, the script never
    # issues production approval. It only reports whether human review
    # could be considered.
    if production_ready:
        gate_status = "ELIGIBLE_FOR_INDEPENDENT_HUMAN_REVIEW"
        blockers.append("manual_approval_required")
    elif blockers:
        gate_status = "BLOCKED_DATA_OR_REPORT_INTEGRITY"
    else:
        gate_status = "RESEARCH_ONLY_INSUFFICIENT_PROSPECTIVE_EVIDENCE"

    result = {
        "schema_version": "1.0",
        "report_type": "forecast_governance_gate",
        "generated_at_utc": generated_at,
        "project": "KRUSHIK AI",
        "market": market,
        "commodity": commodity,
        "target_month": target_month,
        "gate_status": gate_status,
        "production_approved": False,
        "automatic_model_promotion": False,
        "decision": (
            "Do not promote any model. Continue prospective monitoring. "
            "Historical validation and holdout results are not substitutes "
            "for completed real-world forecast outcomes."
        ),
        "source_reports": {
            name: {
                "file": relative(path),
                "loaded": reports.get(name) is not None,
            }
            for name, path in files.items()
        },
        "archive_integrity": {
            "archive_file": relative(archive),
            "archive_exists": archive.exists(),
            "current_archive_sha256": archive_hash,
            "source_hashes": hash_sources,
            "all_hashes_match": hashes_match,
        },
        "forecast_context": {
            "forecast_run_id": forecast.get("forecast_run_id") if forecast else None,
            "evaluation_id": forecast.get("evaluation_id") if forecast else None,
            "latest_completed_month": forecast.get("latest_completed_month") if forecast else None,
            "target_month_has_partial_source_observations": (
                forecast.get("target_month_has_partial_source_observations")
                if forecast else None
            ),
            "forecast_count": forecast.get("forecast_count") if forecast else None,
            "skipped_series": forecast.get("skipped_series", []) if forecast else [],
        },
        "comparison_context": {
            "summary": comparison_summary,
            "holdout_periods": comparison.get("holdout_periods", []) if comparison else [],
            "interpretation": "Historical holdout diagnostic only; not prospective reliability evidence.",
        },
        "prospective_monitoring": {
            "snapshot_file": relative(snapshots_path),
            "actual_outcomes_file": relative(outcomes_path),
            "snapshot_count": len(snapshots),
            "actual_outcome_record_count": len(outcomes),
            "snapshot_runs": dict(snapshot_runs),
            "snapshot_series_count": len(snapshot_series),
            "snapshot_series": snapshot_series,
            "rejected_snapshot_records": rejected_snapshots,
            "rejected_actual_outcome_records": rejected_outcomes,
            "duplicate_snapshot_keys": duplicate_snapshot_records,
            "duplicate_actual_outcome_keys": duplicate_outcome_records,
            "confidence_report_prospective_outcome_count": prospective_count,
            "confidence_report_production_approved_series_count": approved_count,
        },
        "series_assessments": per_series,
        "summary": {
            "checks_passed": sum(item["passed"] for item in checks),
            "checks_failed": sum(not item["passed"] for item in checks),
            "blocker_count": len(blockers),
            "warning_count": len(warnings),
            "series_assessed": len(per_series),
            "insufficient_evidence_series": insufficient,
            "prospective_outcomes": prospective_count,
            "production_approved_series": approved_count,
            "challenger_better_on_holdout": comparison_summary.get("challenger_better"),
            "v2_better_on_holdout": comparison_summary.get("v2_better"),
            "equal_on_holdout": comparison_summary.get("equal"),
        },
        "checks": checks,
        "blockers": sorted(set(blockers)),
        "warnings": sorted(set(warnings)),
        "limitations": [
            "This governance report is an internal research control, not regulatory certification.",
            "Historical validation and holdout metrics are not prospective performance.",
            "Confidence classifications are internal evidence labels, not calibrated probabilities.",
            "Historical MAE reference bands are not statistical prediction intervals.",
            "A numerical threshold cannot replace independent human review.",
            "This script does not modify forecasts, archives, databases, APIs or model selections.",
            "No model is automatically approved or promoted.",
        ],
    }

    return result


def markdown_report(report):
    summary = report["summary"]
    lines = [
        "# KRUSHIK AI — Forecast Governance Gate",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Market: {report.get('market')}",
        f"- Commodity: {report.get('commodity')}",
        f"- Target month: {report.get('target_month')}",
        f"- Gate status: **{report['gate_status']}**",
        "- Production approved: **NO**",
        "- Automatic model promotion: **NO**",
        "",
        "## Governance summary",
        "",
        f"- Checks passed: {summary['checks_passed']}",
        f"- Checks failed: {summary['checks_failed']}",
        f"- Blockers: {summary['blocker_count']}",
        f"- Warnings: {summary['warning_count']}",
        f"- Series assessed: {summary['series_assessed']}",
        f"- Insufficient-evidence series: {summary['insufficient_evidence_series']}",
        f"- Prospective outcomes: {summary['prospective_outcomes']}",
        f"- Production-approved series in source report: {summary['production_approved_series']}",
        "",
        "## Prospective monitoring",
        "",
        f"- Forecast snapshots: {report['prospective_monitoring']['snapshot_count']}",
        f"- Actual outcome records: {report['prospective_monitoring']['actual_outcome_record_count']}",
        f"- Forecast runs: {report['prospective_monitoring']['snapshot_runs']}",
        "",
        "## Series assessments",
        "",
        "| Series | Confidence | Prospective n | MAPE | Governance state |",
        "|---|---|---:|---:|---|",
    ]

    for item in report["series_assessments"]:
        mape = item["prospective_mape_percent"]
        mape_text = f"{mape:.2f}%" if mape is not None else "Not available"
        lines.append(
            f"| {item['series']} | {item['confidence_classification']} "
            f"| {item['prospective_outcome_count']} | {mape_text} "
            f"| {item['governance_state']} |"
        )

    lines.extend(["", "## Integrity checks", ""])
    for item in report["checks"]:
        status = "PASS" if item["passed"] else "FAIL"
        lines.append(f"- **{status} — {item['check']}**: {item['detail']}")

    lines.extend(["", "## Blockers", ""])
    if report["blockers"]:
        lines.extend(f"- {item}" for item in report["blockers"])
    else:
        lines.append("- None")

    lines.extend(["", "## Warnings", ""])
    if report["warnings"]:
        lines.extend(f"- {item}" for item in report["warnings"])
    else:
        lines.append("- None")

    lines.extend([
        "",
        "## Decision",
        "",
        report["decision"],
        "",
        "## Limitations",
        "",
    ])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.append("")

    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(
        description="Read-only KRUSHIK AI forecast governance gate"
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Save JSON and Markdown governance reports",
    )
    args = parser.parse_args()

    report = build_governance()

    print("=" * 76)
    print("KRUSHIK AI — FORECAST GOVERNANCE GATE")
    print("=" * 76)
    print("MARKET:", report.get("market"))
    print("COMMODITY:", report.get("commodity"))
    print("TARGET MONTH:", report.get("target_month"))
    print("GATE STATUS:", report["gate_status"])
    print("PRODUCTION APPROVED: NO")
    print("AUTOMATIC MODEL PROMOTION: NO")
    print("-" * 76)

    summary = report["summary"]
    print("CHECKS PASSED:", summary["checks_passed"])
    print("CHECKS FAILED:", summary["checks_failed"])
    print("BLOCKERS:", summary["blocker_count"])
    print("WARNINGS:", summary["warning_count"])
    print("FORECAST SNAPSHOTS:", report["prospective_monitoring"]["snapshot_count"])
    print("ACTUAL OUTCOME RECORDS:", report["prospective_monitoring"]["actual_outcome_record_count"])
    print("PROSPECTIVE OUTCOMES:", summary["prospective_outcomes"])
    print("SERIES ASSESSED:", summary["series_assessed"])
    print("INSUFFICIENT EVIDENCE:", summary["insufficient_evidence_series"])
    print("-" * 76)

    for item in report["series_assessments"]:
        print(
            f"{item['series']}: {item['governance_state']} | "
            f"confidence={item['confidence_classification']} | "
            f"prospective_n={item['prospective_outcome_count']} | "
            f"MAPE={item['prospective_mape_percent']}"
        )

    print("-" * 76)
    print("DECISION:", report["decision"])

    if args.write:
        output_dir = DATA / "governance"
        output_dir.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

        json_path = output_dir / f"forecast_governance_{timestamp}.json"
        md_path = output_dir / f"forecast_governance_{timestamp}.md"

        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        md_path.write_text(markdown_report(report), encoding="utf-8")

        print("\nREPORTS SAVED")
        print("JSON:", relative(json_path))
        print("Markdown:", relative(md_path))
    else:
        print("\nDRY RUN: no reports written.")
        print("Review the results before running with --write.")


if __name__ == "__main__":
    main()
