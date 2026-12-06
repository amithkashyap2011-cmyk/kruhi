#!/usr/bin/env python3
"""Reproducible, read-only monthly forecasting baseline evaluation."""

import argparse
import hashlib
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
OUTPUT = ROOT / "data/market-intelligence/evaluations"

METHODS = [
    "last_month",
    "expanding_mean",
    "trailing_3_month_mean",
    "seasonal_naive_12",
    "linear_trend",
]

LABELS = {
    "last_month": "Last month",
    "expanding_mean": "Expanding mean",
    "trailing_3_month_mean": "Trailing 3-month mean",
    "seasonal_naive_12": "Seasonal naive (12 months)",
    "linear_trend": "Linear trend",
}


def month_index(period):
    year, month = map(int, period.split("-"))
    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def load_archive():
    if not ARCHIVE.is_file():
        raise ValueError(f"Archive not found: {ARCHIVE}")

    raw = ARCHIVE.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    series = defaultdict(dict)
    record_count = 0

    with ARCHIVE.open(encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except Exception as exc:
                raise ValueError(f"Invalid JSON at line {line_no}: {exc}")

            if not isinstance(record, dict):
                raise ValueError(f"Non-object record at line {line_no}")

            record_count += 1
            if record.get("period_status") != "complete":
                continue

            if record.get("unit") != "Rs./Quintal":
                raise ValueError(
                    f"Unexpected or missing unit at archive line {line_no}"
                )

            period = record.get("period")
            if not isinstance(period, str):
                raise ValueError(f"Missing period at line {line_no}")

            try:
                year, month = map(int, period.split("-"))
                if not 1 <= month <= 12 or year < 1900:
                    raise ValueError()
            except Exception:
                raise ValueError(f"Invalid period at line {line_no}: {period}")

            kind = record.get("observation_type")
            if kind == "market_monthly_average":
                name = "MARKET AVERAGE"
            elif kind == "variety_monthly_average":
                name = str(record.get("variety") or "").strip()
                if not name:
                    raise ValueError(f"Missing variety at line {line_no}")
            else:
                continue

            value = record.get("price")
            if value is None:
                continue
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise ValueError(f"Invalid price at line {line_no}")
            if not math.isfinite(value) or value <= 0:
                raise ValueError(f"Non-positive price at line {line_no}")

            if period in series[name]:
                raise ValueError(f"Duplicate observation: {name} {period}")

            series[name][period] = float(value)

    return series, record_count, digest


def linear_forecast(history, target):
    xs = [month_index(period) for period, _ in history]
    ys = [value for _, value in history]
    xbar = mean(xs)
    ybar = mean(ys)
    denominator = sum((x - xbar) ** 2 for x in xs)

    if denominator == 0:
        return ys[-1]

    slope = sum(
        (x - xbar) * (y - ybar) for x, y in zip(xs, ys)
    ) / denominator

    return max(0.01, ybar + slope * (month_index(target) - xbar))


def calculate_metrics(actual, predicted, previous):
    errors = [prediction - observed for prediction, observed
              in zip(predicted, actual)]

    direction_hits = []
    for observed, prediction, prior in zip(actual, predicted, previous):
        actual_direction = (observed > prior) - (observed < prior)
        predicted_direction = (prediction > prior) - (prediction < prior)
        direction_hits.append(actual_direction == predicted_direction)

    return {
        "mae": mean(abs(error) for error in errors),
        "rmse": math.sqrt(mean(error * error for error in errors)),
        "mape_percent": mean(
            abs(error / observed) * 100
            for error, observed in zip(errors, actual)
        ),
        "bias": mean(errors),
        "direction_accuracy_percent": mean(direction_hits) * 100,
        "forecast_count": len(actual),
    }


def evaluate_series(name, values, test_periods, min_history):
    actuals = []
    previous_values = []
    predictions = {method: [] for method in METHODS}
    forecast_rows = []
    used_periods = []

    all_periods = sorted(values)

    for target in test_periods:
        target_index = month_index(target)
        prior_period = period_from_index(target_index - 1)
        seasonal_period = period_from_index(target_index - 12)
        trailing_periods = [
            period_from_index(target_index - offset)
            for offset in (3, 2, 1)
        ]

        history = [
            (period, values[period])
            for period in all_periods if period < target
        ]

        if len(history) < min_history:
            continue
        if target not in values or prior_period not in values:
            continue
        if seasonal_period not in values:
            continue
        if not all(period in values for period in trailing_periods):
            continue

        actual = values[target]
        previous = values[prior_period]

        forecasts = {
            "last_month": values[prior_period],
            "expanding_mean": mean(value for _, value in history),
            "trailing_3_month_mean": mean(
                values[period] for period in trailing_periods
            ),
            "seasonal_naive_12": values[seasonal_period],
            "linear_trend": linear_forecast(history, target),
        }

        actuals.append(actual)
        previous_values.append(previous)
        used_periods.append(target)

        row = {
            "target_period": target,
            "actual_price": actual,
            "previous_month_price": previous,
            "training_observation_count": len(history),
            "predictions": forecasts,
        }
        forecast_rows.append(row)

        for method in METHODS:
            predictions[method].append(forecasts[method])

    if len(actuals) < 3:
        return {
            "series": name,
            "status": "insufficient_common_test_origins",
            "historical_observations": len(values),
            "test_periods": used_periods,
            "metrics": {},
            "forecast_records": forecast_rows,
        }

    metrics = {
        method: calculate_metrics(
            actuals, predictions[method], previous_values
        )
        for method in METHODS
    }

    winner = min(METHODS, key=lambda method: metrics[method]["mae"])

    return {
        "series": name,
        "status": "evaluated",
        "historical_observations": len(values),
        "test_periods": used_periods,
        "metrics": metrics,
        "lowest_mae_method": winner,
        "forecast_records": forecast_rows,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start-year", type=int, default=2026)
    parser.add_argument("--end-month", type=int, default=11)
    parser.add_argument("--min-history", type=int, default=12)
    args = parser.parse_args()

    if not 1 <= args.end_month <= 12:
        raise ValueError("end-month must be between 1 and 12")
    if args.start_year < 1900 or args.min_history < 3:
        raise ValueError("Invalid year or minimum training history")

    series, archive_records, archive_hash = load_archive()

    start = month_index(f"{args.start_year:04d}-01")
    end = month_index(f"{args.start_year:04d}-{args.end_month:02d}")
    test_periods = [
        period_from_index(index) for index in range(start, end + 1)
    ]

    results = []
    for name in sorted(series):
        results.append(
            evaluate_series(
                name, series[name], test_periods, args.min_history
            )
        )

    evaluated = [r for r in results if r["status"] == "evaluated"]
    wins = {method: 0 for method in METHODS}

    for result in evaluated:
        wins[result["lowest_mae_method"]] += 1

    timestamp = datetime.now(timezone.utc)
    stamp = timestamp.strftime("%Y%m%dT%H%M%SZ")

    report = {
        "schema_version": 1,
        "evaluation_id": f"monthly-baseline-{stamp}",
        "created_at_utc": timestamp.isoformat(),
        "project": "KRUSHIK AI",
        "evaluation_type": "monthly_rolling_origin_backtest",
        "source": "AGMARKNET 2.0",
        "market": "APMC THIRTHAHALLI",
        "commodity": "Arecanut",
        "unit": "Rs./Quintal",
        "archive_path": str(ARCHIVE.relative_to(ROOT)),
        "archive_sha256": archive_hash,
        "archive_record_count": archive_records,
        "test_periods_requested": test_periods,
        "minimum_training_observations": args.min_history,
        "forecast_horizon_months": 1,
        "methods": METHODS,
        "metric_definitions": {
            "mae": "Mean absolute error in Rs./Quintal",
            "rmse": "Root mean squared error in Rs./Quintal",
            "mape_percent": "Mean absolute percentage error",
            "bias": "Mean(prediction - actual); positive means overprediction",
            "direction_accuracy_percent": (
                "Correct predicted direction relative to previous month's actual"
            ),
        },
        "series_evaluated": len(evaluated),
        "series_skipped": len(results) - len(evaluated),
        "lowest_mae_win_counts": wins,
        "results": results,
        "limitations": [
            "Exploratory baseline evaluation, not production forecast approval.",
            "Monthly observations do not support daily price predictions.",
            "Forecast origins require common eligible history across all methods.",
            "Seasonal naive is limited by the available historical years.",
            "Direction accuracy is relative to the previous month's actual price.",
            "No missing months are interpolated.",
        ],
    }

    OUTPUT.mkdir(parents=True, exist_ok=True)
    json_path = OUTPUT / f"monthly_backtest_{stamp}.json"
    md_path = OUTPUT / f"monthly_backtest_{stamp}.md"

    lines = [
        "# KRUSHIK AI — Monthly Forecast Baseline Evaluation",
        "",
        f"- Evaluation ID: `{report['evaluation_id']}`",
        f"- Created: {report['created_at_utc']}",
        f"- Source: {report['source']}",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        f"- Unit: {report['unit']}",
        f"- Forecast horizon: one month",
        f"- Minimum training observations: {args.min_history}",
        f"- Archive SHA-256: `{archive_hash}`",
        "",
        "## Summary",
        "",
        f"- Series evaluated: {len(evaluated)}",
        f"- Series skipped: {len(results) - len(evaluated)}",
        "",
        "| Method | Lowest-MAE wins |",
        "|---|---:|",
    ]

    for method in METHODS:
        lines.append(f"| {LABELS[method]} | {wins[method]} |")

    for result in results:
        lines.extend(["", f"## {result['series']}", ""])
        lines.append(
            f"Status: **{result['status']}**; "
            f"historical observations: {result['historical_observations']}"
        )
        if result["status"] != "evaluated":
            continue

        lines.append(
            f"Test periods: {', '.join(result['test_periods'])}"
        )
        lines.extend([
            "",
            "| Method | MAE | RMSE | MAPE | Bias | Direction accuracy |",
            "|---|---:|---:|---:|---:|---:|",
        ])

        for method in METHODS:
            m = result["metrics"][method]
            lines.append(
                f"| {LABELS[method]} | {m['mae']:.2f} | "
                f"{m['rmse']:.2f} | {m['mape_percent']:.2f}% | "
                f"{m['bias']:.2f} | "
                f"{m['direction_accuracy_percent']:.1f}% |"
            )

        lines.append(
            f"\nLowest MAE: **{LABELS[result['lowest_mae_method']]}**"
        )

        lines.extend(["", "### Individual forecasts", ""])
        lines.append(
            "| Target | Actual | Last month | Expanding mean | "
            "3-month mean | Seasonal | Linear trend |"
        )
        lines.append("|---|---:|---:|---:|---:|---:|---:|")

        for row in result["forecast_records"]:
            p = row["predictions"]
            lines.append(
                f"| {row['target_period']} | {row['actual_price']:.2f} | "
                f"{p['last_month']:.2f} | {p['expanding_mean']:.2f} | "
                f"{p['trailing_3_month_mean']:.2f} | "
                f"{p['seasonal_naive_12']:.2f} | "
                f"{p['linear_trend']:.2f} |"
            )

    lines.extend(["", "## Limitations", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.extend([
        "",
        "This report is for research and model evaluation only. "
        "It does not represent guaranteed future prices.",
        "",
    ])

    json_temp = json_path.with_suffix(".json.tmp")
    md_temp = md_path.with_suffix(".md.tmp")

    json_temp.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    md_temp.write_text("\n".join(lines), encoding="utf-8")

    json_temp.replace(json_path)
    md_temp.replace(md_path)

    print("=" * 76)
    print("KRUSHIK AI — PERMANENT BACKTEST ENGINE")
    print("=" * 76)
    print("Archive records:", archive_records)
    print("Archive SHA-256:", archive_hash)
    print("Series evaluated:", len(evaluated))
    print("Series skipped:", len(results) - len(evaluated))
    print("\nLowest-MAE wins:")
    for method in METHODS:
        print(f"  {LABELS[method]}: {wins[method]}")

    print("\nEvaluation results:")
    for result in results:
        if result["status"] == "evaluated":
            print(
                f"  {result['series']}: "
                f"{LABELS[result['lowest_mae_method']]}"
            )
        else:
            print(f"  {result['series']}: SKIPPED")

    print("\nJSON report:", json_path.relative_to(ROOT))
    print("Markdown report:", md_path.relative_to(ROOT))
    print("\nBACKTEST COMPLETE.")
    print("The source archive and database were not modified.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"BACKTEST FAILED: {exc}")
