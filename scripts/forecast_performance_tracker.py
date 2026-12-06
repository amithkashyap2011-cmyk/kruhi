#!/usr/bin/env python3
"""KRUSHIK AI — Prospective forecast performance tracker."""

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORECAST_DIR = ROOT / "data/market-intelligence/forecasts"
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
OUTPUT_DIR = ROOT / "data/market-intelligence/forecast-performance"

SNAPSHOTS = OUTPUT_DIR / "forecast_snapshots.jsonl"
OUTCOMES = OUTPUT_DIR / "actual_outcomes.jsonl"


def now():
    return datetime.now(timezone.utc).isoformat()


def read_jsonl(path):
    records = []
    if not path.exists():
        return records
    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                print(f"WARNING: Invalid JSON: {path.name}:{line_number}")
    return records


def append_jsonl(path, records):
    if not records:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        for record in records:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")


def first(record, *keys):
    for key in keys:
        value = record.get(key)
        if value is not None:
            return value
    return None


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def norm(value):
    return " ".join(str(value or "").strip().lower().split())


def norm_commodity(value):
    return norm(str(value or "").split("(")[0])


def load_forecasts():
    results = []

    if not FORECAST_DIR.exists():
        print(f"ERROR: Forecast directory not found: {FORECAST_DIR}")
        return results

    paths = sorted(FORECAST_DIR.glob("monthly_forecast_*.json"))

    for path in paths:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"WARNING: Could not read {path.name}: {exc}")
            continue

        run_id = first(
            document, "forecast_run_id", "forecastRunId", "run_id", "runId"
        ) or path.stem

        market = first(document, "market", "market_name")
        commodity = first(document, "commodity", "commodity_name")
        default_period = first(
            document, "target_month", "targetMonth", "target_period"
        )

        # Current V2 format uses "forecasts"; older formats may use "series".
        items = document.get("forecasts")
        if not isinstance(items, list):
            items = document.get("series", [])

        if not isinstance(items, list):
            print(f"WARNING: No forecast list in {path.name}")
            continue

        file_count = 0

        for item in items:
            if not isinstance(item, dict):
                continue

            series = first(
                item, "series", "variety", "series_name", "variety_name"
            )
            price = number(first(item, "forecast_price", "forecastPrice"))
            period = first(
                item, "target_period", "targetPeriod"
            ) or default_period

            if not series or price is None or not period:
                continue

            results.append({
                "forecast_run_id": str(run_id),
                "forecast_file": path.name,
                "market": market,
                "commodity": commodity,
                "target_period": str(period),
                "series": str(series),
                "forecast_price": price,
                "latest_completed_price": number(first(
                    item,
                    "latest_completed_price",
                    "latestCompletedPrice",
                )),
                "unit": first(item, "unit") or document.get("unit"),
                "selected_model": first(
                    item, "selected_model", "selectedModel"
                ),
                "forecast_status": first(
                    item, "forecast_status", "forecastStatus"
                ) or document.get("forecast_type", "experimental"),
                "evaluation_id": first(
                    item, "evaluation_id", "evaluationId"
                ) or first(document, "evaluation_id", "evaluationId"),
                "captured_at": now(),
            })
            file_count += 1

        print(f"Read {file_count} forecasts from {path.name}")

    return results


def load_actuals():
    actuals = []

    for record in read_jsonl(ARCHIVE):
        if norm(record.get("period_status")) != "complete":
            continue

        price = number(first(record, "price", "modal_price", "modalPrice"))
        if price is None or price <= 0:
            continue

        period = first(record, "period", "target_period", "month")
        market = first(record, "market", "market_name")
        commodity = first(record, "commodity", "commodity_name")
        observation_type = norm(record.get("observation_type"))

        if not period or not market or not commodity:
            continue

        if observation_type == "market_monthly_average":
            series = "MARKET AVERAGE"
        elif observation_type == "variety_monthly_average":
            series = first(record, "variety", "series")
            if not series:
                continue
        else:
            continue

        actuals.append({
            "market": market,
            "commodity": commodity,
            "period": str(period),
            "series": str(series),
            "actual_price": price,
            "source": record.get("source"),
            "source_hash": record.get("source_hash"),
        })

    return actuals


def find_actual(forecast, actuals):
    matches = []

    for actual in actuals:
        if actual["period"] != forecast["target_period"]:
            continue
        if norm(actual["market"]) != norm(forecast["market"]):
            continue
        if norm_commodity(actual["commodity"]) != norm_commodity(
            forecast["commodity"]
        ):
            continue
        if norm(actual["series"]) != norm(forecast["series"]):
            continue
        matches.append(actual)

    # Do not choose arbitrarily if the archive contains conflicting prices.
    prices = {item["actual_price"] for item in matches}
    return matches[0] if len(prices) == 1 and matches else None


def metrics(records):
    if not records:
        return None

    errors = [
        item["actual_price"] - item["forecast_price"]
        for item in records
    ]

    mape = [
        abs(error) / item["actual_price"] * 100
        for error, item in zip(errors, records)
        if item["actual_price"] > 0
    ]

    directions = []
    for item in records:
        baseline = item.get("latest_completed_price")
        if baseline is None:
            continue

        actual_change = item["actual_price"] - baseline
        forecast_change = item["forecast_price"] - baseline

        if actual_change != 0:
            directions.append(
                (actual_change > 0) == (forecast_change > 0)
            )

    return {
        "forecast_count": len(records),
        "mae": round(sum(abs(x) for x in errors) / len(errors), 2),
        "rmse": round(
            math.sqrt(sum(x * x for x in errors) / len(errors)), 2
        ),
        "mape_percent": round(sum(mape) / len(mape), 2) if mape else None,
        "bias_actual_minus_forecast": round(
            sum(errors) / len(errors), 2
        ),
        "direction_accuracy_percent": (
            round(sum(directions) / len(directions) * 100, 2)
            if directions else None
        ),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--write",
        action="store_true",
        help="Save append-only snapshots, outcomes and report.",
    )
    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — FORECAST PERFORMANCE TRACKER")
    print("=" * 72)

    if not ARCHIVE.exists():
        print(f"ERROR: Archive not found: {ARCHIVE}")
        return 1

    forecasts = load_forecasts()
    actuals = load_actuals()

    print()
    print(f"Forecast records discovered: {len(forecasts)}")
    print(f"Eligible complete actual records: {len(actuals)}")

    old_snapshots = read_jsonl(SNAPSHOTS)
    old_outcomes = read_jsonl(OUTCOMES)

    snapshot_keys = {
        (x.get("forecast_run_id"), x.get("series"))
        for x in old_snapshots
    }
    outcome_keys = {
        (x.get("forecast_run_id"), x.get("series"))
        for x in old_outcomes
    }

    new_snapshots = []
    new_outcomes = []

    for forecast in forecasts:
        key = (forecast["forecast_run_id"], forecast["series"])

        if key not in snapshot_keys:
            new_snapshots.append(forecast)
            snapshot_keys.add(key)

        actual = find_actual(forecast, actuals)

        if actual is None or key in outcome_keys:
            continue

        new_outcomes.append({
            "forecast_run_id": forecast["forecast_run_id"],
            "market": forecast["market"],
            "commodity": forecast["commodity"],
            "target_period": forecast["target_period"],
            "series": forecast["series"],
            "forecast_price": forecast["forecast_price"],
            "latest_completed_price": forecast["latest_completed_price"],
            "actual_price": actual["actual_price"],
            "unit": forecast["unit"],
            "source": actual["source"],
            "source_hash": actual["source_hash"],
            "matched_at": now(),
        })
        outcome_keys.add(key)

    all_outcomes = old_outcomes + new_outcomes
    grouped = defaultdict(list)

    for outcome in all_outcomes:
        grouped[outcome["series"]].append(outcome)

    print(f"New forecast snapshots: {len(new_snapshots)}")
    print(f"New actual outcomes matched: {len(new_outcomes)}")

    report = {
        "generated_at": now(),
        "report_type": "prospective_forecast_performance",
        "status": "experimental_not_production_approved",
        "snapshot_count": len(old_snapshots) + len(new_snapshots),
        "outcome_count": len(all_outcomes),
        "series_metrics": {
            series: metrics(records)
            for series, records in sorted(grouped.items())
        },
        "limitations": [
            "Only complete positive-price archive observations are eligible.",
            "Conflicting actual prices are excluded.",
            "Backtest metrics are not prospective performance.",
            "Results do not constitute production approval.",
        ],
    }

    print()
    print("PROSPECTIVE PERFORMANCE")
    print("-" * 72)

    if not all_outcomes:
        print("No completed target-month actual observations are available yet.")
        print("Forecasts remain pending until matching complete observations arrive.")
    else:
        for series, result in sorted(report["series_metrics"].items()):
            print(
                f"{series}: count={result['forecast_count']}, "
                f"MAE={result['mae']}, RMSE={result['rmse']}, "
                f"MAPE={result['mape_percent']}, "
                f"Bias={result['bias_actual_minus_forecast']}"
            )

    if not args.write:
        print()
        print("DRY RUN: No files were modified.")
        print("Review the results before running with --write.")
        return 0

    append_jsonl(SNAPSHOTS, new_snapshots)
    append_jsonl(OUTCOMES, new_outcomes)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report_path = OUTPUT_DIR / f"performance_report_{timestamp}.json"

    report_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print()
    print("SAVED")
    print(f"Snapshots: {SNAPSHOTS}")
    print(f"Outcomes: {OUTCOMES}")
    print(f"Report: {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
