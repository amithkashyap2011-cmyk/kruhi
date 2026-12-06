#!/usr/bin/env python3
"""
KRUSHIK AI — MODULE 9
Forecast Evidence Lifecycle & Prospective Validation

Read-only analysis by default.

Reads:
- Monthly AGMARKNET archive
- Existing forecast snapshots

Writes only its own JSON and Markdown reports when --write is supplied.

Never modifies:
- Monthly source archive
- Forecast JSON files
- Forecast snapshots
- Actual outcome records
- Database
- API
- Collectors
- Existing evaluation reports

No automatic model promotion or production approval.
"""

import argparse
import hashlib
import json
import math
import sys

from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

ARCHIVE = (
    ROOT
    / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
)

SNAPSHOTS = (
    ROOT
    / "data/market-intelligence/forecast-performance/forecast_snapshots.jsonl"
)

OUTPUT_DIR = (
    ROOT
    / "data/market-intelligence/forecast-evidence"
)

MIN_PROSPECTIVE_OBSERVATIONS = 12

EXPECTED_MARKET = "APMC THIRTHAHALLI"
EXPECTED_COMMODITY = "ARECANUT"

REPORT_TYPE = "forecast_evidence_lifecycle"

PRODUCTION_APPROVAL = False
AUTOMATIC_MODEL_PROMOTION = False


def utc_now():
    return datetime.now(timezone.utc)


def timestamp():
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def iso_now():
    return utc_now().isoformat()


def sha256(path):
    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def normalize(value):
    return " ".join(
        str(value or "").strip().upper().split()
    )


def normalize_commodity(value):
    value = normalize(value)

    if "(" in value:
        value = value.split("(", 1)[0].strip()

    return value


def number(value):
    try:
        result = float(value)

        if math.isfinite(result):
            return result

    except (TypeError, ValueError):
        pass

    return None


def read_jsonl(path):
    records = []
    invalid_lines = []

    if not path.exists():
        return records, invalid_lines

    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            try:
                record = json.loads(line)

                if not isinstance(record, dict):
                    invalid_lines.append(line_number)
                    continue

                records.append(record)

            except json.JSONDecodeError:
                invalid_lines.append(line_number)

    return records, invalid_lines


def validate_period(value):
    if not isinstance(value, str):
        return False

    try:
        parts = value.split("-")

        if len(parts) != 2:
            return False

        year = int(parts[0])
        month = int(parts[1])

        return (
            2000 <= year <= 2100
            and 1 <= month <= 12
            and value == f"{year:04d}-{month:02d}"
        )

    except (ValueError, TypeError):
        return False


def normalize_series(value):
    return normalize(value)


def load_snapshots():
    records, invalid_lines = read_jsonl(SNAPSHOTS)

    valid = []
    rejected = []

    for position, record in enumerate(records, 1):
        forecast_price = number(record.get("forecast_price"))
        baseline = number(record.get("latest_completed_price"))

        run_id = record.get("forecast_run_id")
        period = record.get("target_period")
        series = normalize_series(record.get("series"))

        market = normalize(record.get("market"))
        commodity = normalize_commodity(record.get("commodity"))

        if not run_id:
            rejected.append({
                "record": position,
                "reason": "missing_forecast_run_id",
            })
            continue

        if not validate_period(period):
            rejected.append({
                "record": position,
                "reason": "invalid_target_period",
            })
            continue

        if not series:
            rejected.append({
                "record": position,
                "reason": "missing_series",
            })
            continue

        if forecast_price is None or forecast_price <= 0:
            rejected.append({
                "record": position,
                "reason": "invalid_forecast_price",
            })
            continue

        if market != EXPECTED_MARKET:
            rejected.append({
                "record": position,
                "reason": "unexpected_market",
            })
            continue

        if commodity != EXPECTED_COMMODITY:
            rejected.append({
                "record": position,
                "reason": "unexpected_commodity",
            })
            continue

        if baseline is not None and baseline <= 0:
            baseline = None

        valid.append({
            "forecast_run_id": str(run_id),
            "forecast_file": record.get("forecast_file"),
            "market": market,
            "commodity": commodity,
            "target_period": period,
            "series": series,
            "forecast_price": forecast_price,
            "latest_completed_price": baseline,
            "unit": record.get("unit"),
            "selected_model": record.get("selected_model"),
            "forecast_status": record.get("forecast_status"),
            "evaluation_id": record.get("evaluation_id"),
            "captured_at": record.get("captured_at"),
        })

    return valid, rejected, invalid_lines


def load_actuals():
    records, invalid_lines = read_jsonl(ARCHIVE)

    actuals = []
    rejected = []

    for position, record in enumerate(records, 1):
        if normalize(record.get("period_status")) != "COMPLETE":
            continue

        market = normalize(record.get("market"))
        commodity = normalize_commodity(record.get("commodity"))

        if market != EXPECTED_MARKET:
            continue

        if commodity != EXPECTED_COMMODITY:
            continue

        period = record.get("period")

        if not validate_period(period):
            rejected.append({
                "record": position,
                "reason": "invalid_period",
            })
            continue

        price = number(record.get("price"))

        if price is None or price <= 0:
            continue

        observation_type = normalize(
            record.get("observation_type")
        )

        if observation_type == "MARKET_MONTHLY_AVERAGE":
            series = "MARKET AVERAGE"

        elif observation_type == "VARIETY_MONTHLY_AVERAGE":
            series = normalize_series(record.get("variety"))

            if not series:
                continue

        else:
            continue

        actuals.append({
            "market": market,
            "commodity": commodity,
            "period": period,
            "series": series,
            "actual_price": price,
            "source": record.get("source"),
            "source_hash": record.get("source_hash"),
        })

    return actuals, rejected, invalid_lines


def actual_key(record):
    return (
        record["market"],
        record["commodity"],
        record["period"],
        record["series"],
    )


def forecast_key(record):
    return (
        record["forecast_run_id"],
        record["market"],
        record["commodity"],
        record["target_period"],
        record["series"],
    )


def build_actual_index(actuals):
    grouped = defaultdict(list)

    for actual in actuals:
        grouped[actual_key(actual)].append(actual)

    index = {}
    conflicts = []

    for key, records in grouped.items():
        prices = {
            round(record["actual_price"], 8)
            for record in records
        }

        if len(prices) != 1:
            conflicts.append({
                "market": key[0],
                "commodity": key[1],
                "period": key[2],
                "series": key[3],
                "conflicting_prices": sorted(prices),
                "record_count": len(records),
            })
            continue

        index[key] = records[0]

    return index, conflicts


def calculate_metrics(records):
    if not records:
        return None

    errors = []
    absolute_errors = []
    squared_errors = []
    percentage_errors = []

    direction_matches = 0
    direction_observations = 0

    for record in records:
        actual = record["actual_price"]
        forecast = record["forecast_price"]

        error = actual - forecast

        errors.append(error)
        absolute_errors.append(abs(error))
        squared_errors.append(error ** 2)

        if actual > 0:
            percentage_errors.append(
                abs(error) / actual * 100
            )

        baseline = record.get("latest_completed_price")

        if baseline is not None:
            actual_change = actual - baseline
            forecast_change = forecast - baseline

            if actual_change != 0:
                actual_direction = actual_change > 0
                forecast_direction = forecast_change > 0

                if actual_direction == forecast_direction:
                    direction_matches += 1

                direction_observations += 1

    count = len(records)

    return {
        "prospective_observation_count": count,
        "mae": round(sum(absolute_errors) / count, 2),
        "rmse": round(
            math.sqrt(sum(squared_errors) / count),
            2,
        ),
        "mape_percent": (
            round(
                sum(percentage_errors) / len(percentage_errors),
                2,
            )
            if percentage_errors else None
        ),
        "bias_actual_minus_forecast": round(
            sum(errors) / count,
            2,
        ),
        "direction_accuracy_percent": (
            round(
                direction_matches / direction_observations * 100,
                2,
            )
            if direction_observations else None
        ),
        "direction_observation_count": direction_observations,
    }


def evidence_classification(count):
    if count == 0:
        return "awaiting_prospective_actuals"

    if count < MIN_PROSPECTIVE_OBSERVATIONS:
        return "insufficient_evidence"

    return "preliminary_prospective_evidence"


def make_evidence_record(forecast, actual):
    return {
        "forecast_run_id": forecast["forecast_run_id"],
        "forecast_file": forecast["forecast_file"],
        "evaluation_id": forecast["evaluation_id"],
        "market": forecast["market"],
        "commodity": forecast["commodity"],
        "series": forecast["series"],
        "target_period": forecast["target_period"],
        "selected_model": forecast["selected_model"],
        "forecast_price": forecast["forecast_price"],
        "actual_price": actual["actual_price"],
        "latest_completed_price": forecast[
            "latest_completed_price"
        ],
        "absolute_error": round(
            abs(actual["actual_price"] - forecast["forecast_price"]),
            2,
        ),
        "error_actual_minus_forecast": round(
            actual["actual_price"] - forecast["forecast_price"],
            2,
        ),
        "unit": forecast["unit"],
        "source": actual["source"],
        "source_hash": actual["source_hash"],
    }


def build_report():
    if not ARCHIVE.exists():
        raise FileNotFoundError(
            f"Monthly archive not found: {ARCHIVE}"
        )

    if not SNAPSHOTS.exists():
        raise FileNotFoundError(
            f"Forecast snapshots not found: {SNAPSHOTS}"
        )

    archive_hash_before = sha256(ARCHIVE)
    snapshot_hash_before = sha256(SNAPSHOTS)

    forecasts, rejected_forecasts, invalid_snapshot_lines = (
        load_snapshots()
    )

    actuals, rejected_actuals, invalid_archive_lines = (
        load_actuals()
    )

    actual_index, conflicting_actuals = build_actual_index(
        actuals
    )

    matched = []
    pending = []
    duplicate_forecasts = []

    seen_forecast_keys = set()

    for forecast in forecasts:
        key = forecast_key(forecast)

        if key in seen_forecast_keys:
            duplicate_forecasts.append({
                "forecast_run_id": forecast["forecast_run_id"],
                "series": forecast["series"],
                "target_period": forecast["target_period"],
            })
            continue

        seen_forecast_keys.add(key)

        key_actual = (
            forecast["market"],
            forecast["commodity"],
            forecast["target_period"],
            forecast["series"],
        )

        actual = actual_index.get(key_actual)

        if actual is None:
            pending.append({
                "forecast_run_id": forecast["forecast_run_id"],
                "series": forecast["series"],
                "target_period": forecast["target_period"],
                "forecast_price": forecast["forecast_price"],
                "selected_model": forecast["selected_model"],
                "reason": (
                    "conflicting_actual_records"
                    if any(
                        item["market"] == key_actual[0]
                        and item["commodity"] == key_actual[1]
                        and item["period"] == key_actual[2]
                        and item["series"] == key_actual[3]
                        for item in conflicting_actuals
                    )
                    else "awaiting_matching_complete_actual"
                ),
            })
            continue

        matched.append(
            make_evidence_record(forecast, actual)
        )

    # Keep all original forecast issuances.
    # Count each series/target month only once for series metrics.
    # Count each model/series/target month only once for model metrics.

    def latest_issuance(records):
        return max(
            records,
            key=lambda item: (
                str(item.get("captured_at") or ""),
                str(item.get("forecast_run_id") or ""),
            ),
        )

    series_groups = defaultdict(list)
    model_groups = defaultdict(list)

    for record in matched:
        series_groups[
            (record["series"], record["target_period"])
        ].append(record)

        model = record.get("selected_model") or "UNKNOWN"
        model_groups[
            (model, record["series"], record["target_period"])
        ].append(record)

    canonical_series_records = [
        latest_issuance(records)
        for records in series_groups.values()
    ]

    canonical_model_records = [
        latest_issuance(records)
        for records in model_groups.values()
    ]

    by_series = defaultdict(list)
    for record in canonical_series_records:
        by_series[record["series"]].append(record)

    series_metrics = {}
    all_series = sorted({
        forecast["series"] for forecast in forecasts
    })

    for series in all_series:
        records = by_series.get(series, [])
        count = len(records)
        series_metrics[series] = {
            "prospective_observation_count": count,
            "evidence_status": evidence_classification(count),
            "metrics": calculate_metrics(records),
        }

    by_model = defaultdict(list)
    for record in canonical_model_records:
        model = record.get("selected_model") or "UNKNOWN"
        by_model[model].append(record)

    model_metrics = {}
    for model in sorted(by_model):
        records = by_model[model]
        count = len(records)
        model_metrics[model] = {
            "prospective_observation_count": count,
            "metrics": calculate_metrics(records),
            "evidence_status": evidence_classification(count),
        }

    unique_forecast_keys = len(seen_forecast_keys)

    archive_hash_after = sha256(ARCHIVE)
    snapshot_hash_after = sha256(SNAPSHOTS)

    archive_unchanged = (
        archive_hash_before == archive_hash_after
    )

    snapshots_unchanged = (
        snapshot_hash_before == snapshot_hash_after
    )

    report = {
        "generated_at": iso_now(),
        "module": "Module 9",
        "report_type": REPORT_TYPE,
        "status": "experimental_research_only",
        "production_approved": PRODUCTION_APPROVAL,
        "automatic_model_promotion": AUTOMATIC_MODEL_PROMOTION,
        "market": EXPECTED_MARKET,
        "commodity": "Arecanut",
        "unit": "Rs./Quintal",
        "evidence_thresholds": {
            "minimum_observations_for_preliminary_evidence": (
                MIN_PROSPECTIVE_OBSERVATIONS
            ),
            "note": (
                "Meeting this threshold does not constitute "
                "production approval."
            ),
        },
        "source_integrity": {
            "archive_sha256_before": archive_hash_before,
            "archive_sha256_after": archive_hash_after,
            "archive_unchanged": archive_unchanged,
            "snapshots_sha256_before": snapshot_hash_before,
            "snapshots_sha256_after": snapshot_hash_after,
            "snapshots_unchanged": snapshots_unchanged,
        },
        "counts": {
            "forecast_snapshots_read": len(forecasts),
            "unique_forecast_keys": unique_forecast_keys,
            "matched_prospective_outcomes": len(matched),
            "pending_forecasts": len(pending),
            "eligible_complete_actual_records": len(actuals),
            "unique_actual_keys": len(actual_index),
            "conflicting_actual_groups": len(
                conflicting_actuals
            ),
            "duplicate_forecast_records": len(
                duplicate_forecasts
            ),
            "rejected_forecasts": len(rejected_forecasts),
            "rejected_actual_records": len(rejected_actuals),
            "invalid_snapshot_json_lines": len(
                invalid_snapshot_lines
            ),
            "invalid_archive_json_lines": len(
                invalid_archive_lines
            ),
        },
        "series_metrics": series_metrics,
        "model_metrics": model_metrics,
        "matched_evidence": matched,
        "pending_forecasts": pending,
        "conflicting_actuals": conflicting_actuals,
        "duplicate_forecasts": duplicate_forecasts,
        "rejected_forecasts": rejected_forecasts,
        "rejected_actual_records": rejected_actuals,
        "limitations": [
            "Only persisted forecast snapshots are evaluated.",
            "Only complete positive-price monthly observations are eligible.",
            "Partial monthly observations are excluded.",
            "Conflicting actual prices are not selected arbitrarily.",
            "Forecasts are matched by market, commodity, series and target month.",
            "Prospective evidence is separate from historical backtest evidence.",
            "Direction accuracy excludes observations with zero actual price movement.",
            "A minimum evidence threshold does not guarantee forecast reliability.",
            "This module does not approve forecasts for production.",
            "This module does not promote or replace forecasting models.",
            "This module does not modify existing performance records.",
        ],
    }

    return report


def render_markdown(report):
    counts = report["counts"]

    lines = [
        "# KRUSHIK AI — Module 9",
        "",
        "## Forecast Evidence Lifecycle & Prospective Validation",
        "",
        f"Generated: {report['generated_at']}",
        "",
        "**Status:** EXPERIMENTAL — RESEARCH ONLY",
        "",
        "**Production approval:** NO",
        "",
        "**Automatic model promotion:** NO",
        "",
        "## Evidence summary",
        "",
        "| Measure | Count |",
        "|---|---:|",
        f"| Forecast snapshots read | {counts['forecast_snapshots_read']} |",
        f"| Unique forecast keys | {counts['unique_forecast_keys']} |",
        f"| Matched prospective outcomes | {counts['matched_prospective_outcomes']} |",
        f"| Pending forecasts | {counts['pending_forecasts']} |",
        f"| Eligible complete actual records | {counts['eligible_complete_actual_records']} |",
        f"| Conflicting actual groups | {counts['conflicting_actual_groups']} |",
        f"| Duplicate forecast records | {counts['duplicate_forecast_records']} |",
        f"| Rejected forecasts | {counts['rejected_forecasts']} |",
        "",
        "## Series-wise prospective evidence",
        "",
        "| Series | Prospective n | Status | MAE | RMSE | MAPE % | Bias | Direction accuracy % |",
        "|---|---:|---|---:|---:|---:|---:|---:|",
    ]

    for series, item in report["series_metrics"].items():
        metrics = item["metrics"] or {}

        lines.append(
            f"| {series} "
            f"| {item['prospective_observation_count']} "
            f"| {item['evidence_status']} "
            f"| {metrics.get('mae', 'N/A')} "
            f"| {metrics.get('rmse', 'N/A')} "
            f"| {metrics.get('mape_percent', 'N/A')} "
            f"| {metrics.get('bias_actual_minus_forecast', 'N/A')} "
            f"| {metrics.get('direction_accuracy_percent', 'N/A')} |"
        )

    lines.extend([
        "",
        "## Model-wise prospective evidence",
        "",
        "| Model | Prospective n | Status | MAE | RMSE | MAPE % |",
        "|---|---:|---|---:|---:|---:|",
    ])

    for model, item in report["model_metrics"].items():
        metrics = item["metrics"] or {}

        lines.append(
            f"| {model} "
            f"| {item['prospective_observation_count']} "
            f"| {item['evidence_status']} "
            f"| {metrics.get('mae', 'N/A')} "
            f"| {metrics.get('rmse', 'N/A')} "
            f"| {metrics.get('mape_percent', 'N/A')} |"
        )

    lines.extend([
        "",
        "## Pending forecasts",
        "",
    ])

    if report["pending_forecasts"]:
        lines.extend([
            "| Series | Target month | Forecast price | Model | Reason |",
            "|---|---|---:|---|---|",
        ])

        for item in report["pending_forecasts"]:
            lines.append(
                f"| {item['series']} "
                f"| {item['target_period']} "
                f"| {item['forecast_price']:.2f} "
                f"| {item.get('selected_model') or 'UNKNOWN'} "
                f"| {item['reason']} |"
            )
    else:
        lines.append("No pending forecasts.")

    lines.extend([
        "",
        "## Source integrity",
        "",
        f"- Monthly archive unchanged: {report['source_integrity']['archive_unchanged']}",
        f"- Forecast snapshots unchanged: {report['source_integrity']['snapshots_unchanged']}",
        f"- Archive SHA256: `{report['source_integrity']['archive_sha256_after']}`",
        "",
        "## Limitations and governance",
        "",
    ])

    for limitation in report["limitations"]:
        lines.append(f"- {limitation}")

    lines.extend([
        "",
        "## Final assessment",
        "",
        "This report measures prospective evidence only. Historical backtest "
        "results must not be presented as prospective accuracy. Model "
        "promotion and production approval remain disabled.",
        "",
    ])

    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(
        description=(
            "KRUSHIK AI Module 9 — Forecast Evidence Lifecycle"
        )
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save Module 9 JSON and Markdown reports.",
    )

    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — MODULE 9")
    print("FORECAST EVIDENCE LIFECYCLE & PROSPECTIVE VALIDATION")
    print("=" * 72)

    print("PROJECT:", ROOT)
    print("MODE:", "WRITE" if args.write else "DRY RUN")
    print()

    try:
        report = build_report()

    except Exception as exc:
        print("MODULE ERROR:", str(exc))
        return 1

    counts = report["counts"]

    print("EVIDENCE SUMMARY")
    print("-" * 72)

    for key, value in counts.items():
        print(f"{key}: {value}")

    print()
    print("SERIES-WISE PROSPECTIVE EVIDENCE")
    print("-" * 72)

    for series, item in report["series_metrics"].items():
        metrics = item["metrics"]

        if metrics:
            print(
                f"{series}: "
                f"status={item['evidence_status']} | "
                f"n={item['prospective_observation_count']} | "
                f"MAE={metrics['mae']} | "
                f"RMSE={metrics['rmse']} | "
                f"MAPE={metrics['mape_percent']}"
            )
        else:
            print(
                f"{series}: "
                f"status={item['evidence_status']} | "
                f"n=0 | no prospective actuals"
            )

    print()
    print("SOURCE INTEGRITY")
    print("-" * 72)

    print(
        "Monthly archive unchanged:",
        report["source_integrity"]["archive_unchanged"],
    )

    print(
        "Forecast snapshots unchanged:",
        report["source_integrity"]["snapshots_unchanged"],
    )

    print()
    print("PRODUCTION APPROVAL:", "NO")
    print("AUTOMATIC MODEL PROMOTION:", "NO")

    if not args.write:
        print()
        print("DRY RUN: No files were modified.")
        print("Use --write to save Module 9 reports.")
        print()
        print("MODULE STATUS: SUCCESS")
        print("EXIT CODE: 0")
        return 0

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    run_timestamp = timestamp()

    json_path = (
        OUTPUT_DIR
        / f"forecast_evidence_{run_timestamp}.json"
    )

    markdown_path = (
        OUTPUT_DIR
        / f"forecast_evidence_{run_timestamp}.md"
    )

    json_content = (
        json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    )

    markdown_content = render_markdown(report)

    json_temp = json_path.with_suffix(".json.tmp")
    markdown_temp = markdown_path.with_suffix(".md.tmp")

    try:
        json_temp.write_text(
            json_content,
            encoding="utf-8",
        )

        markdown_temp.write_text(
            markdown_content,
            encoding="utf-8",
        )

        json_temp.replace(json_path)
        markdown_temp.replace(markdown_path)

    except Exception:
        json_temp.unlink(missing_ok=True)
        markdown_temp.unlink(missing_ok=True)
        raise

    print()
    print("REPORTS SAVED")
    print("JSON:", json_path.relative_to(ROOT))
    print("Markdown:", markdown_path.relative_to(ROOT))
    print()
    print("MODULE STATUS: SUCCESS")
    print("EXIT CODE: 0")

    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())

    except KeyboardInterrupt:
        print("\nInterrupted.")
        sys.exit(130)

    except Exception as exc:
        print("\nMODULE ERROR:", str(exc))
        sys.exit(1)
