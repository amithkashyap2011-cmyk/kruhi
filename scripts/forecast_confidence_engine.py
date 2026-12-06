#!/usr/bin/env python3
"""KRUSHIK AI — Forecast Confidence & Reliability Engine.

Research-only, non-destructive module.
Dry-run by default. Use --write to save reports.
"""

import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "data/market-intelligence"
ARCHIVE = DATA / "monthly/agmarknet_monthly_prices.jsonl"
SNAPSHOT_FILE = DATA / "forecast-performance/forecast_snapshots.jsonl"
OUTCOME_FILE = DATA / "forecast-performance/actual_outcomes.jsonl"
FORECAST_DIR = DATA / "forecasts"
MODEL_DIR = DATA / "model-intelligence"
OUTPUT_DIR = DATA / "forecast-confidence"

MARKET_FILTER = "APMC THIRTHAHALLI"
COMMODITY_FILTER = "Arecanut"

SCHEMA_VERSION = "1.0"


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_json(path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def read_jsonl(path):
    records = []
    rejected = 0

    if not path.exists():
        return records, rejected

    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                value = json.loads(line)
                if isinstance(value, dict):
                    records.append(value)
                else:
                    rejected += 1
            except json.JSONDecodeError:
                rejected += 1

    return records, rejected


def first_value(record, *keys):
    for key in keys:
        value = record.get(key)
        if value is not None and value != "":
            return value
    return None


def number(value):
    try:
        result = float(value)
        if math.isfinite(result):
            return result
    except (TypeError, ValueError):
        pass
    return None


def normalized(value):
    return " ".join(str(value or "").strip().lower().split())


def normalize_commodity(value):
    value = str(value or "").strip()
    if "(" in value:
        value = value.split("(", 1)[0].strip()
    return normalized(value)


def period_index(period):
    try:
        year, month = map(int, str(period)[:7].split("-"))
        if not 1 <= month <= 12:
            return None
        return year * 12 + month - 1
    except (ValueError, TypeError):
        return None


def matches_scope(record):
    market = normalized(first_value(record, "market", "market_name"))
    commodity = normalize_commodity(
        first_value(record, "commodity", "commodity_name")
    )

    return (
        market == normalized(MARKET_FILTER)
        and commodity == normalize_commodity(COMMODITY_FILTER)
    )


def latest_file(directory, pattern, timestamp_key):
    candidates = []

    if not directory.exists():
        return None

    for path in directory.glob(pattern):
        try:
            data = read_json(path)
            timestamp = str(data.get(timestamp_key) or "")
            candidates.append((timestamp, path))
        except (OSError, json.JSONDecodeError):
            continue

    if not candidates:
        return None

    candidates.sort(key=lambda item: item[0])
    return candidates[-1][1]


def load_archive():
    records, rejected = read_jsonl(ARCHIVE)
    grouped = {}
    conflicts = 0

    for record in records:
        if not matches_scope(record):
            continue

        if record.get("period_status") != "complete":
            continue

        if record.get("observation_type") not in (
            "variety_monthly_average",
            "market_monthly_average",
        ):
            continue

        period = str(record.get("period") or "")[:7]
        price = number(record.get("price"))

        if period_index(period) is None or price is None or price <= 0:
            continue

        if record.get("observation_type") == "market_monthly_average":
            series = "MARKET AVERAGE"
        else:
            series = str(record.get("variety") or "").strip()

        if not series:
            continue

        key = normalized(series)
        grouped.setdefault(key, {"series": series, "values": {}})

        existing = grouped[key]["values"].get(period)

        if existing is not None and not math.isclose(
            existing, price, rel_tol=1e-9, abs_tol=0.01
        ):
            grouped[key]["values"].pop(period, None)
            grouped[key].setdefault("conflicts", set()).add(period)
            conflicts += 1
            continue

        if period not in grouped[key].get("conflicts", set()):
            grouped[key]["values"][period] = price

    result = {}

    for key, item in grouped.items():
        ordered = sorted(
            item["values"].items(),
            key=lambda pair: period_index(pair[0]),
        )
        result[key] = {
            "series": item["series"],
            "observations": ordered,
            "conflicting_periods": sorted(item.get("conflicts", set())),
        }

    return result, {
        "records_read": len(records),
        "rejected_records": rejected,
        "conflicts_excluded": conflicts,
    }


def calculate_volatility(observations):
    prices = [price for _, price in observations]
    changes = []

    for previous, current in zip(prices, prices[1:]):
        if previous > 0:
            changes.append(abs((current - previous) / previous) * 100)

    recent = changes[-6:]

    if not recent:
        return {
            "recent_monthly_change_count": len(recent),
            "mean_absolute_monthly_change_percent": None,
            "volatility_status": "insufficient_history",
        }

    average = sum(recent) / len(recent)

    if average >= 15:
        status = "high"
    elif average >= 8:
        status = "moderate"
    else:
        status = "lower"

    return {
        "recent_monthly_change_count": len(recent),
        "mean_absolute_monthly_change_percent": round(average, 2),
        "volatility_status": status,
    }


def load_snapshots():
    records, rejected = read_jsonl(SNAPSHOT_FILE)
    selected = []

    for record in records:
        if not matches_scope(record):
            continue

        price = number(first_value(record, "forecast_price"))
        if price is None or price <= 0:
            continue

        selected.append(record)

    return selected, rejected


def load_outcomes():
    records, rejected = read_jsonl(OUTCOME_FILE)
    selected = []

    for record in records:
        if not matches_scope(record):
            continue

        selected.append(record)

    return selected, rejected


def outcome_actual(record):
    return number(first_value(
        record,
        "actual_price",
        "actual",
        "actual_modal_price",
        "observed_price",
        "outcome_price",
    ))


def outcome_forecast(record):
    return number(first_value(
        record,
        "forecast_price",
        "predicted_price",
        "forecast",
    ))


def outcome_period(record):
    return str(first_value(
        record,
        "target_period",
        "forecast_period",
        "period",
    ) or "")[:7]


def outcome_series(record):
    return str(first_value(record, "series", "variety") or "").strip()


def match_prospective_outcomes(snapshots, outcomes):
    snapshot_lookup = {}

    for snapshot in snapshots:
        key = (
            str(snapshot.get("forecast_run_id") or ""),
            normalized(snapshot.get("series")),
            str(snapshot.get("target_period") or "")[:7],
        )
        snapshot_lookup[key] = snapshot

    matched = []
    unmatched = 0
    seen = set()

    for outcome in outcomes:
        series = outcome_series(outcome)
        period = outcome_period(outcome)
        run_id = str(outcome.get("forecast_run_id") or "")

        snapshot = snapshot_lookup.get(
            (run_id, normalized(series), period)
        )

        if snapshot is None:
            candidates = [
                item for item in snapshots
                if normalized(item.get("series")) == normalized(series)
                and str(item.get("target_period") or "")[:7] == period
            ]
            if len(candidates) == 1:
                snapshot = candidates[0]

        actual = outcome_actual(outcome)
        forecast = outcome_forecast(outcome)

        if forecast is None and snapshot is not None:
            forecast = number(snapshot.get("forecast_price"))

        if actual is None or actual <= 0 or forecast is None or forecast <= 0:
            unmatched += 1
            continue

        if snapshot is None and not run_id:
            unmatched += 1
            continue

        identity = (
            run_id,
            normalized(series),
            period,
        )

        if identity in seen:
            continue

        seen.add(identity)

        matched.append({
            "forecast_run_id": run_id or (
                snapshot.get("forecast_run_id") if snapshot else None
            ),
            "series": series,
            "target_period": period,
            "forecast_price": forecast,
            "actual_price": actual,
            "absolute_error": abs(actual - forecast),
            "percentage_error": abs(actual - forecast) / actual * 100,
            "bias_actual_minus_forecast": actual - forecast,
            "unit": first_value(
                outcome,
                "unit",
            ) or (
                snapshot.get("unit") if snapshot else None
            ),
        })

    return matched, unmatched


def prospective_metrics(rows):
    if not rows:
        return {
            "forecast_count": 0,
            "mae": None,
            "rmse": None,
            "mape_percent": None,
            "bias_actual_minus_forecast": None,
        }

    errors = [
        row["actual_price"] - row["forecast_price"]
        for row in rows
    ]

    absolute = [abs(value) for value in errors]
    squared = [value * value for value in errors]
    percentages = [
        abs(row["actual_price"] - row["forecast_price"])
        / row["actual_price"] * 100
        for row in rows
        if row["actual_price"] > 0
    ]

    return {
        "forecast_count": len(rows),
        "mae": round(sum(absolute) / len(absolute), 2),
        "rmse": round(math.sqrt(sum(squared) / len(squared)), 2),
        "mape_percent": (
            round(sum(percentages) / len(percentages), 2)
            if percentages else None
        ),
        "bias_actual_minus_forecast": round(
            sum(errors) / len(errors), 2
        ),
    }


def classify_confidence(prospective_count, mape, volatility, observations):
    reasons = []

    if observations < 12:
        reasons.append("Fewer than 12 completed monthly observations.")

    if volatility == "high":
        reasons.append("Recent price movements show high volatility.")
    elif volatility == "moderate":
        reasons.append("Recent price movements show moderate volatility.")

    if prospective_count < 3:
        reasons.append(
            "Fewer than 3 matched prospective forecast outcomes; "
            "reliability cannot yet be established."
        )
        return "insufficient_evidence", reasons

    if prospective_count < 6:
        reasons.append(
            "Prospective outcome sample is still too small for a stable assessment."
        )
        return "low", reasons

    if prospective_count < 12:
        reasons.append(
            "Prospective evidence is limited to fewer than 12 outcomes."
        )

    if mape is None:
        reasons.append("Prospective MAPE is unavailable.")
        return "low", reasons

    if mape > 15 or volatility == "high" or observations < 12:
        reasons.append("Observed error or data conditions reduce reliability.")
        return "low", reasons

    if prospective_count >= 12 and mape <= 5 and volatility == "lower":
        return "high", reasons

    if prospective_count >= 6 and mape <= 10:
        reasons.append(
            "Evidence supports a provisional assessment, not a guarantee."
        )
        return "moderate", reasons

    reasons.append(
        "Forecast error remains material relative to the available evidence."
    )
    return "low", reasons


def load_model_intelligence():
    path = latest_file(
        MODEL_DIR,
        "model_intelligence_*.json",
        "generated_at_utc",
    )

    if path is None:
        return None, None

    return read_json(path), path


def load_latest_forecast():
    path = latest_file(
        FORECAST_DIR,
        "monthly_forecast_*.json",
        "generated_at_utc",
    )

    if path is None:
        return None, None

    return read_json(path), path


def build_model_lookup(report):
    result = {}

    if not report:
        return result

    for item in report.get("series", []):
        result[normalized(item.get("series"))] = item

    return result


def build_series_report(
    archive_item,
    forecast,
    model_item,
    prospective_rows,
):
    series = archive_item["series"]
    observations = archive_item["observations"]
    prices = [price for _, price in observations]
    volatility = calculate_volatility(observations)

    matched = prospective_metrics(prospective_rows)

    model_rows = (model_item or {}).get("models", [])
    ranked_models = sorted(
        [
            item for item in model_rows
            if isinstance(item.get("metrics"), dict)
            and number(item["metrics"].get("mae")) is not None
        ],
        key=lambda item: item["metrics"]["mae"],
    )

    historical_best = ranked_models[0] if ranked_models else None

    forecast_model = (
        forecast.get("selected_model") if forecast else None
    )

    historical_best_model = (
        historical_best.get("method") if historical_best else None
    )

    method_disagreement = bool(
        forecast_model
        and historical_best_model
        and forecast_model != historical_best_model
    )

    confidence, reasons = classify_confidence(
        prospective_count=matched["forecast_count"],
        mape=matched["mape_percent"],
        volatility=volatility["volatility_status"],
        observations=len(observations),
    )

    warnings = list(reasons)

    if method_disagreement:
        warnings.append(
            "The V2 selected model differs from the best method in the "
            "separate research comparison. These evaluations use different "
            "selection policies and are not directly interchangeable."
        )

    if historical_best:
        backtest_count = historical_best["metrics"].get("forecast_count", 0)
        warnings.append(
            f"Separate research comparison contains {backtest_count} "
            "historical evaluation forecasts; this is not prospective evidence."
        )

    if forecast and forecast.get("forecast_status") != (
        "experimental_not_production_approved"
    ):
        warnings.append(
            "Forecast status requires review; it is not confirmed as the "
            "expected experimental status."
        )

    if forecast and forecast.get("historical_mae_reference_band"):
        warnings.append(
            "Historical MAE reference band is not a statistical prediction interval."
        )

    if not forecast:
        warnings.append("No current forecast was available for this series.")

    latest_period = observations[-1][0] if observations else None
    latest_price = observations[-1][1] if observations else None

    return {
        "series": series,
        "market": MARKET_FILTER,
        "commodity": COMMODITY_FILTER,
        "unit": (
            forecast.get("unit") if forecast
            else "Rs./Quintal"
        ),
        "completed_observation_count": len(observations),
        "first_completed_period": observations[0][0] if observations else None,
        "latest_completed_period": latest_period,
        "latest_completed_price": latest_price,
        "volatility": volatility,
        "current_forecast": {
            "target_period": forecast.get("target_period"),
            "forecast_price": forecast.get("forecast_price"),
            "selected_model": forecast_model,
            "forecast_status": forecast.get("forecast_status"),
            "historical_validation_metrics": forecast.get("backtest_metrics"),
            "historical_mae_reference_band": forecast.get(
                "historical_mae_reference_band"
            ),
        } if forecast else None,
        "prospective_reliability": matched,
        "confidence_classification": confidence,
        "confidence_reasons": reasons,
        "historical_research_comparison": {
            "best_method_by_mae": historical_best_model,
            "best_method_metrics": (
                historical_best.get("metrics") if historical_best else None
            ),
            "research_evaluation_method_count": len(model_rows),
            "selected_model_differs_from_research_best": method_disagreement,
            "is_prospective_evidence": False,
        },
        "model_agreement": {
            "status": (
                "method_selection_disagreement"
                if method_disagreement
                else "no_disagreement_detected"
                if forecast_model and historical_best_model
                else "insufficient_comparison_data"
            ),
            "note": (
                "This compares selected method names only. The source report "
                "does not contain candidate forecast prices, so numerical "
                "forecast-price agreement cannot be calculated."
            ),
        },
        "warnings": warnings,
        "production_approved": False,
    }


def build_report():
    if not ARCHIVE.exists():
        raise FileNotFoundError(f"Monthly archive not found: {ARCHIVE}")

    archive, archive_stats = load_archive()
    snapshots, snapshot_rejected = load_snapshots()
    outcomes, outcome_rejected = load_outcomes()
    matched, unmatched = match_prospective_outcomes(snapshots, outcomes)

    forecast_data, forecast_path = load_latest_forecast()
    model_data, model_path = load_model_intelligence()

    forecasts = {}
    if forecast_data:
        for item in forecast_data.get("forecasts", []):
            forecasts[normalized(item.get("series"))] = item

    models = build_model_lookup(model_data)

    outcomes_by_series = {}
    for row in matched:
        outcomes_by_series.setdefault(
            normalized(row["series"]), []
        ).append(row)

    series_reports = []

    all_series = set(archive)
    all_series.update(forecasts)
    all_series.update(models)

    for key in sorted(all_series):
        archive_item = archive.get(key, {
            "series": (
                forecasts.get(key, {}).get("series")
                or models.get(key, {}).get("series")
                or key
            ),
            "observations": [],
        })

        series_reports.append(
            build_series_report(
                archive_item,
                forecasts.get(key),
                models.get(key),
                outcomes_by_series.get(key, []),
            )
        )

    status_counts = {}
    for item in series_reports:
        status = item["confidence_classification"]
        status_counts[status] = status_counts.get(status, 0) + 1

    return {
        "schema_version": SCHEMA_VERSION,
        "report_type": "forecast_confidence_and_reliability",
        "generated_at_utc": utc_now(),
        "status": "research_only_not_production_approved",
        "market": MARKET_FILTER,
        "commodity": COMMODITY_FILTER,
        "source_files": {
            "monthly_archive": str(ARCHIVE.relative_to(ROOT)),
            "monthly_archive_sha256": sha256(ARCHIVE),
            "forecast_snapshots": str(SNAPSHOT_FILE.relative_to(ROOT)),
            "actual_outcomes": str(OUTCOME_FILE.relative_to(ROOT)),
            "latest_forecast_file": (
                str(forecast_path.relative_to(ROOT))
                if forecast_path else None
            ),
            "model_intelligence_report": (
                str(model_path.relative_to(ROOT))
                if model_path else None
            ),
        },
        "data_quality": {
            **archive_stats,
            "forecast_snapshots_read": len(snapshots),
            "forecast_snapshot_rejected": snapshot_rejected,
            "actual_outcomes_read": len(outcomes),
            "actual_outcomes_rejected": outcome_rejected,
            "matched_prospective_outcomes": len(matched),
            "unmatched_or_invalid_outcomes": unmatched,
        },
        "confidence_policy": {
            "high": (
                "At least 12 prospective outcomes, MAPE <= 5%, and "
                "lower recent volatility."
            ),
            "moderate": (
                "At least 6 prospective outcomes and MAPE <= 10%, "
                "subject to data and volatility limitations."
            ),
            "low": (
                "Limited prospective evidence or material error/data concerns."
            ),
            "insufficient_evidence": (
                "Fewer than 3 matched prospective outcomes."
            ),
            "important_note": (
                "These are internal research classifications, not calibrated "
                "probabilities, statistical prediction intervals, guarantees, "
                "or production approvals."
            ),
        },
        "summary": {
            "series_count": len(series_reports),
            "confidence_classification_counts": status_counts,
            "prospective_outcome_count": len(matched),
            "production_approved_series_count": 0,
        },
        "series": series_reports,
        "limitations": [
            "Prospective reliability requires matched completed actual outcomes.",
            "Historical backtest metrics are not prospective forecast accuracy.",
            "A small number of evaluation periods cannot establish stable reliability.",
            "Volatility is a descriptive indicator based on recent absolute monthly price changes.",
            "The available model comparison contains model metrics, not candidate forecast prices.",
            "Model-selection disagreement is not the same as forecast-price disagreement.",
            "Historical MAE reference bands are not statistical prediction intervals.",
            "No forecast is guaranteed to match an actual mandi transaction price.",
            "This report must not be used as personalised trading or investment advice.",
            "All forecasts remain experimental and not production approved.",
        ],
    }


def markdown_report(report):
    lines = [
        "# KRUSHIK AI — Forecast Confidence & Reliability",
        "",
        f"Generated: {report['generated_at_utc']}",
        "",
        "**Status: RESEARCH ONLY — NOT PRODUCTION APPROVED**",
        "",
        "## Summary",
        "",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        f"- Series assessed: {report['summary']['series_count']}",
        f"- Matched prospective outcomes: {report['summary']['prospective_outcome_count']}",
        f"- Production-approved series: 0",
        "",
        "## Confidence classifications",
        "",
    ]

    for name, count in sorted(
        report["summary"]["confidence_classification_counts"].items()
    ):
        lines.append(f"- {name.replace('_', ' ').title()}: {count}")

    lines.extend([
        "",
        "## Series assessment",
        "",
        "| Series | Completed months | Prospective outcomes | MAPE | Volatility | Confidence |",
        "|---|---:|---:|---:|---|---|",
    ])

    for item in report["series"]:
        prospective = item["prospective_reliability"]
        volatility = item["volatility"]

        mape = prospective["mape_percent"]
        mape_text = f"{mape:.2f}%" if mape is not None else "Not available"

        change = volatility["mean_absolute_monthly_change_percent"]
        change_text = f"{change:.2f}%" if change is not None else "Not available"

        lines.append(
            f"| {item['series']} "
            f"| {item['completed_observation_count']} "
            f"| {prospective['forecast_count']} "
            f"| {mape_text} "
            f"| {volatility['volatility_status']} ({change_text}) "
            f"| {item['confidence_classification']} |"
        )

    for item in report["series"]:
        lines.extend([
            "",
            f"### {item['series']}",
            "",
            f"- Latest completed period: {item['latest_completed_period']}",
            f"- Latest completed price: {item['latest_completed_price']}",
            f"- Confidence: {item['confidence_classification']}",
            f"- Prospective outcomes: {item['prospective_reliability']['forecast_count']}",
            f"- Prospective MAE: {item['prospective_reliability']['mae']}",
            f"- Prospective RMSE: {item['prospective_reliability']['rmse']}",
            f"- Prospective MAPE: {item['prospective_reliability']['mape_percent']}",
            f"- Current selected model: "
            f"{(item['current_forecast'] or {}).get('selected_model')}",
            f"- Research comparison best method: "
            f"{item['historical_research_comparison']['best_method_by_mae']}",
            "",
            "**Warnings and explanations:**",
            "",
        ])

        for warning in item["warnings"]:
            lines.append(f"- {warning}")

        if not item["warnings"]:
            lines.append("- No additional warnings.")

    lines.extend([
        "",
        "## Important limitations",
        "",
    ])

    for limitation in report["limitations"]:
        lines.append(f"- {limitation}")

    lines.extend([
        "",
        "This report is an internal research assessment. It does not provide "
        "calibrated confidence probabilities or production approval.",
        "",
    ])

    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI forecast confidence and reliability engine"
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Save timestamped JSON and Markdown reports.",
    )
    args = parser.parse_args()

    print("=" * 76)
    print("KRUSHIK AI — FORECAST CONFIDENCE & RELIABILITY ENGINE")
    print("=" * 76)
    print("Reading verified project data...")

    report = build_report()

    print("\nMARKET:", report["market"])
    print("COMMODITY:", report["commodity"])
    print("SERIES ASSESSED:", report["summary"]["series_count"])
    print(
        "PROSPECTIVE OUTCOMES:",
        report["summary"]["prospective_outcome_count"],
    )

    print("\nCONFIDENCE CLASSIFICATIONS")
    print("-" * 76)

    for item in report["series"]:
        prospective = item["prospective_reliability"]
        print(
            f"{item['series']}: "
            f"{item['confidence_classification']} | "
            f"prospective n={prospective['forecast_count']} | "
            f"MAPE={prospective['mape_percent']}"
        )

    print("\n" + "-" * 76)
    print("RESEARCH ONLY — NO PRODUCTION CONFIDENCE PROMOTION")
    print("-" * 76)

    if args.write:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        json_path = OUTPUT_DIR / f"forecast_confidence_{timestamp}.json"
        md_path = OUTPUT_DIR / f"forecast_confidence_{timestamp}.md"

        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        md_path.write_text(
            markdown_report(report) + "\n",
            encoding="utf-8",
        )

        print("\nREPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", md_path.relative_to(ROOT))
    else:
        print("\nDRY RUN: no files were written.")
        print("To save reports, run this script again with --write.")


if __name__ == "__main__":
    main()
