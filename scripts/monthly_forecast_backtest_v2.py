#!/usr/bin/env python3
"""KRUSHIK AI V2: chronological validation and untouched holdout evaluation."""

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
OUTPUT = ROOT / "data/market-intelligence/evaluations/v2"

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
    if year < 1900 or not 1 <= month <= 12:
        raise ValueError(f"Invalid month: {period}")
    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def validate_period(value):
    month_index(value)
    if len(value) != 7 or value[4] != "-":
        raise ValueError(f"Expected YYYY-MM period, got {value}")
    return value


def load_archive():
    if not ARCHIVE.is_file():
        raise ValueError(f"Monthly archive not found: {ARCHIVE}")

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

            validate_period(period)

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

    if not series:
        raise ValueError("No eligible complete monthly price series found.")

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
        (x - xbar) * (y - ybar)
        for x, y in zip(xs, ys)
    ) / denominator

    return max(0.01, ybar + slope * (month_index(target) - xbar))


def predictions_for_target(values, target, min_history):
    target_index = month_index(target)
    prior = period_from_index(target_index - 1)
    seasonal = period_from_index(target_index - 12)
    trailing = [
        period_from_index(target_index - offset)
        for offset in (3, 2, 1)
    ]

    history = [
        (period, values[period])
        for period in sorted(values)
        if period < target
    ]

    # All methods use identical eligible forecast origins.
    if len(history) < min_history:
        return None
    if target not in values or prior not in values:
        return None
    if seasonal not in values:
        return None
    if not all(period in values for period in trailing):
        return None

    forecasts = {
        "last_month": values[prior],
        "expanding_mean": mean(value for _, value in history),
        "trailing_3_month_mean": mean(values[p] for p in trailing),
        "seasonal_naive_12": values[seasonal],
        "linear_trend": linear_forecast(history, target),
    }

    return {
        "target_period": target,
        "actual_price": values[target],
        "previous_month_price": values[prior],
        "training_observation_count": len(history),
        "predictions": forecasts,
    }


def calculate_metrics(rows, method):
    errors = []
    direction_hits = []

    for row in rows:
        actual = row["actual_price"]
        predicted = row["predictions"][method]
        previous = row["previous_month_price"]
        error = predicted - actual
        errors.append(error)

        actual_direction = (actual > previous) - (actual < previous)
        predicted_direction = (predicted > previous) - (predicted < previous)
        direction_hits.append(actual_direction == predicted_direction)

    return {
        "mae": mean(abs(e) for e in errors),
        "rmse": math.sqrt(mean(e * e for e in errors)),
        "mape_percent": mean(
            abs(row["predictions"][method] - row["actual_price"])
            / row["actual_price"] * 100
            for row in rows
        ),
        "bias": mean(errors),
        "direction_accuracy_percent": mean(direction_hits) * 100,
        "forecast_count": len(rows),
    }


def evaluate_series(name, values, validation_periods, holdout_periods, min_history):
    validation_rows = []
    holdout_rows = []

    for target in validation_periods:
        row = predictions_for_target(values, target, min_history)
        if row:
            validation_rows.append(row)

    for target in holdout_periods:
        row = predictions_for_target(values, target, min_history)
        if row:
            holdout_rows.append(row)

    result = {
        "series": name,
        "historical_observations": len(values),
        "validation_periods": [r["target_period"] for r in validation_rows],
        "holdout_periods": [r["target_period"] for r in holdout_rows],
        "validation_forecast_count": len(validation_rows),
        "holdout_forecast_count": len(holdout_rows),
    }

    if len(validation_rows) < 3:
        result.update({
            "status": "insufficient_validation_origins",
            "reason": "Fewer than three eligible validation forecasts.",
        })
        return result

    if len(holdout_rows) < 3:
        result.update({
            "status": "insufficient_holdout_origins",
            "reason": "Fewer than three eligible holdout forecasts.",
        })
        return result

    validation_metrics = {
        method: calculate_metrics(validation_rows, method)
        for method in METHODS
    }

    # Model selection uses validation data ONLY.
    selected_method = min(
        METHODS,
        key=lambda method: validation_metrics[method]["mae"]
    )

    # Holdout is not used for model selection.
    holdout_metrics = {
        method: calculate_metrics(holdout_rows, method)
        for method in METHODS
    }

    result.update({
        "status": "evaluated",
        "selection_method": "lowest validation MAE",
        "selected_method": selected_method,
        "selected_method_label": LABELS[selected_method],
        "validation_metrics": validation_metrics,
        "holdout_selected_model_metrics": holdout_metrics[selected_method],
        "holdout_all_methods_diagnostic_only": holdout_metrics,
        "validation_forecasts": validation_rows,
        "holdout_forecasts": holdout_rows,
        "holdout_used_for_model_selection": False,
    })

    return result


def main():
    parser = argparse.ArgumentParser(
        description="Chronological V2 monthly baseline evaluation."
    )
    parser.add_argument("--validation-start", default="2026-01")
    parser.add_argument("--validation-end", default="2026-06")
    parser.add_argument("--holdout-start", default="2026-07")
    parser.add_argument("--holdout-end", default="2026-11")
    parser.add_argument("--min-history", type=int, default=12)
    args = parser.parse_args()

    validation_start = validate_period(args.validation_start)
    validation_end = validate_period(args.validation_end)
    holdout_start = validate_period(args.holdout_start)
    holdout_end = validate_period(args.holdout_end)

    if month_index(validation_start) > month_index(validation_end):
        raise ValueError("Validation start must not be after validation end.")
    if month_index(holdout_start) > month_index(holdout_end):
        raise ValueError("Holdout start must not be after holdout end.")
    if month_index(validation_end) >= month_index(holdout_start):
        raise ValueError("Validation and holdout periods must not overlap.")
    if args.min_history < 3:
        raise ValueError("Minimum history must be at least 3.")

    series, archive_records, archive_hash = load_archive()

    validation_periods = [
        period_from_index(i)
        for i in range(month_index(validation_start),
                       month_index(validation_end) + 1)
    ]
    holdout_periods = [
        period_from_index(i)
        for i in range(month_index(holdout_start),
                       month_index(holdout_end) + 1)
    ]

    results = [
        evaluate_series(
            name, values, validation_periods, holdout_periods,
            args.min_history
        )
        for name, values in sorted(series.items())
    ]

    evaluated = [r for r in results if r["status"] == "evaluated"]
    skipped = [r for r in results if r["status"] != "evaluated"]

    timestamp = datetime.now(timezone.utc)
    stamp = timestamp.strftime("%Y%m%dT%H%M%SZ")

    report = {
        "schema_version": 2,
        "evaluation_id": f"monthly-chronological-v2-{stamp}",
        "created_at_utc": timestamp.isoformat(),
        "project": "KRUSHIK AI",
        "evaluation_type": "chronological_validation_holdout",
        "source": "AGMARKNET 2.0",
        "market": "APMC THIRTHAHALLI",
        "commodity": "Arecanut",
        "unit": "Rs./Quintal",
        "archive_path": str(ARCHIVE.relative_to(ROOT)),
        "archive_sha256": archive_hash,
        "archive_record_count": archive_records,
        "validation_periods_requested": validation_periods,
        "holdout_periods_requested": holdout_periods,
        "minimum_training_observations": args.min_history,
        "forecast_horizon_months": 1,
        "methods": METHODS,
        "selection_rule": "Lowest MAE on validation period only.",
        "holdout_policy": (
            "Holdout metrics are reported after model selection. "
            "Holdout results do not influence selected_method."
        ),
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
        "series_skipped": len(skipped),
        "results": results,
        "limitations": [
            "Experimental evaluation, not production forecast approval.",
            "Five holdout months provide limited statistical evidence.",
            "Monthly observations cannot support daily price predictions.",
            "Baseline model selection does not establish a trained ML model.",
            "Direction accuracy is not a guarantee of profitable market decisions.",
            "Holdout diagnostic scores for unselected models are not used for selection.",
        ],
    }

    OUTPUT.mkdir(parents=True, exist_ok=True)
    json_path = OUTPUT / f"monthly_backtest_v2_{stamp}.json"
    md_path = OUTPUT / f"monthly_backtest_v2_{stamp}.md"

    markdown = [
        "# KRUSHIK AI — Chronological Monthly Backtest V2",
        "",
        f"- Evaluation: `{report['evaluation_id']}`",
        f"- Created UTC: {timestamp.isoformat()}",
        "- Market: APMC THIRTHAHALLI",
        "- Commodity: Arecanut",
        "- Unit: Rs./Quintal",
        f"- Validation: {validation_start} to {validation_end}",
        f"- Holdout: {holdout_start} to {holdout_end}",
        f"- Minimum training observations: {args.min_history}",
        f"- Archive SHA256: `{archive_hash}`",
        "",
        "## Results",
        "",
    ]

    for result in results:
        markdown.extend([
            f"### {result['series']}",
            "",
            f"- Status: **{result['status']}**",
            f"- Validation forecasts: {result['validation_forecast_count']}",
            f"- Holdout forecasts: {result['holdout_forecast_count']}",
        ])

        if result["status"] != "evaluated":
            markdown.extend([f"- Reason: {result['reason']}", ""])
            continue

        selected = result["selected_method"]
        metrics = result["holdout_selected_model_metrics"]

        markdown.extend([
            f"- Selected using validation only: **{LABELS[selected]}**",
            f"- Holdout MAE: ₹{metrics['mae']:.2f}/quintal",
            f"- Holdout RMSE: ₹{metrics['rmse']:.2f}/quintal",
            f"- Holdout MAPE: {metrics['mape_percent']:.2f}%",
            f"- Holdout bias: ₹{metrics['bias']:.2f}/quintal",
            f"- Holdout direction accuracy: {metrics['direction_accuracy_percent']:.1f}%",
            "",
            "| Method | Validation MAE | Holdout diagnostic MAE |",
            "|---|---:|---:|",
        ])

        for method in METHODS:
            vm = result["validation_metrics"][method]
            hm = result["holdout_all_methods_diagnostic_only"][method]
            markdown.append(
                f"| {LABELS[method]} | {vm['mae']:.2f} | {hm['mae']:.2f} |"
            )

        markdown.append("")

    markdown.extend([
        "## Important limitations",
        "",
        *[f"- {item}" for item in report["limitations"]],
        "",
        "Holdout results were not used to select the model.",
        "",
    ])

    json_temp = json_path.with_suffix(".json.tmp")
    md_temp = md_path.with_suffix(".md.tmp")

    json_temp.write_text(
        json.dumps(report, indent=2) + "\n",
        encoding="utf-8"
    )
    md_temp.write_text("\n".join(markdown), encoding="utf-8")

    json_temp.replace(json_path)
    md_temp.replace(md_path)

    print("=" * 72)
    print("KRUSHIK AI — CHRONOLOGICAL BACKTEST V2")
    print("=" * 72)
    print("Validation:", validation_start, "to", validation_end)
    print("Holdout:", holdout_start, "to", holdout_end)
    print("Series evaluated:", len(evaluated))
    print("Series skipped:", len(skipped))

    for result in results:
        print("\nSERIES:", result["series"])
        print("Status:", result["status"])
        print("Validation forecasts:", result["validation_forecast_count"])
        print("Holdout forecasts:", result["holdout_forecast_count"])

        if result["status"] == "evaluated":
            metric = result["holdout_selected_model_metrics"]
            print("Selected model:", result["selected_method"])
            print(f"Holdout MAE: {metric['mae']:.2f}")
            print(f"Holdout RMSE: {metric['rmse']:.2f}")
            print(f"Holdout MAPE: {metric['mape_percent']:.2f}%")
            print(f"Holdout bias: {metric['bias']:.2f}")
            print(
                "Holdout direction accuracy:",
                f"{metric['direction_accuracy_percent']:.1f}%"
            )
        else:
            print("Reason:", result.get("reason"))

    print("\nJSON report:", json_path.relative_to(ROOT))
    print("Markdown report:", md_path.relative_to(ROOT))
    print("\nV2 evaluation complete — experimental, not production approved.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"V2 BACKTEST FAILED: {exc}")
