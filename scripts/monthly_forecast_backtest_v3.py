#!/usr/bin/env python3
"""KRUSHIK AI — Adaptive prequential monthly forecast backtest V3."""

import hashlib
import json
import math
import statistics
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
OUTPUT = ROOT / "data/market-intelligence/evaluations/v3"

METHODS = (
    "last_month",
    "expanding_mean",
    "trailing_3_month_mean",
    "seasonal_naive_12",
    "linear_trend",
)

VALIDATION_WINDOW = 6
MIN_VALIDATION_FORECASTS = 3
MIN_HISTORY = 12


def month_index(period):
    year, month = map(int, period.split("-"))
    if not 1 <= month <= 12:
        raise ValueError(f"Invalid month: {period}")
    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def archive_hash():
    return hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()


def load_series():
    grouped = {}
    skipped = {
        "partial_period": 0,
        "wrong_unit": 0,
        "unsupported_observation": 0,
        "invalid_price": 0,
    }

    with ARCHIVE.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            record = json.loads(line)
            if record.get("period_status") != "complete":
                skipped["partial_period"] += 1
                continue

            if record.get("unit") != "Rs./Quintal":
                skipped["wrong_unit"] += 1
                continue

            kind = record.get("observation_type")
            if kind == "market_monthly_average":
                label = "MARKET AVERAGE"
            elif kind == "variety_monthly_average":
                label = str(record.get("variety") or "").strip()
                if not label:
                    skipped["unsupported_observation"] += 1
                    continue
            else:
                skipped["unsupported_observation"] += 1
                continue

            try:
                period = record["period"]
                month_index(period)
                price = float(record["price"])
                if not math.isfinite(price) or price <= 0:
                    raise ValueError("Invalid price")
            except (KeyError, TypeError, ValueError):
                skipped["invalid_price"] += 1
                continue

            key = (
                record.get("market", ""),
                record.get("commodity", ""),
                label,
            )
            series = grouped.setdefault(key, {})
            if period in series:
                raise ValueError(
                    f"Duplicate monthly observation: {key} {period} "
                    f"(line {line_number})"
                )
            series[period] = price

    return grouped, skipped


def predictions_for_target(observations, target):
    target_i = month_index(target)
    history = {
        period: price
        for period, price in observations.items()
        if month_index(period) < target_i
    }

    if len(history) < MIN_HISTORY:
        return None

    previous = period_from_index(target_i - 1)
    seasonal = period_from_index(target_i - 12)
    trailing_periods = [
        period_from_index(target_i - offset)
        for offset in (3, 2, 1)
    ]

    required = [previous, seasonal, *trailing_periods]
    if any(period not in history for period in required):
        return None

    values = [history[p] for p in sorted(history)]
    x_values = list(range(len(values)))
    x_mean = statistics.mean(x_values)
    y_mean = statistics.mean(values)
    denominator = sum((x - x_mean) ** 2 for x in x_values)

    slope = (
        sum((x - x_mean) * (y - y_mean)
            for x, y in zip(x_values, values)) / denominator
        if denominator else 0.0
    )
    intercept = y_mean - slope * x_mean

    return {
        "last_month": history[previous],
        "expanding_mean": statistics.mean(values),
        "trailing_3_month_mean": statistics.mean(
            history[p] for p in trailing_periods
        ),
        "seasonal_naive_12": history[seasonal],
        "linear_trend": intercept + slope * len(values),
    }


def metrics(rows):
    if not rows:
        return None

    errors = [r["predicted"] - r["actual"] for r in rows]
    absolute = [abs(error) for error in errors]
    squared = [error ** 2 for error in errors]
    percentage = [
        abs(r["predicted"] - r["actual"]) / r["actual"] * 100
        for r in rows
    ]

    direction_matches = []
    for row in rows:
        previous = row["previous_actual"]
        actual_direction = (
            "UP" if row["actual"] > previous
            else "DOWN" if row["actual"] < previous
            else "FLAT"
        )
        predicted_direction = (
            "UP" if row["predicted"] > previous
            else "DOWN" if row["predicted"] < previous
            else "FLAT"
        )
        direction_matches.append(actual_direction == predicted_direction)

    return {
        "forecast_count": len(rows),
        "mae": round(statistics.mean(absolute), 2),
        "rmse": round(math.sqrt(statistics.mean(squared)), 2),
        "mape_percent": round(statistics.mean(percentage), 2),
        "bias": round(statistics.mean(errors), 2),
        "direction_accuracy_percent": round(
            statistics.mean(direction_matches) * 100, 1
        ),
    }


def evaluate_series(label, observations):
    ordered_periods = sorted(observations, key=month_index)
    historical_origins = []
    adaptive_rows = []
    fixed_rows = {method: [] for method in METHODS}

    for target in ordered_periods:
        candidates = predictions_for_target(observations, target)
        if candidates is None:
            continue

        target_i = month_index(target)
        previous_period = period_from_index(target_i - 1)
        actual = observations[target]
        previous_actual = observations[previous_period]

        # Only forecasts from earlier months can select this month's model.
        prior_origins = historical_origins[-VALIDATION_WINDOW:]

        if len(prior_origins) >= MIN_VALIDATION_FORECASTS:
            selection_scores = {}
            for method in METHODS:
                errors = [
                    abs(origin["predictions"][method] - origin["actual"])
                    for origin in prior_origins
                ]
                selection_scores[method] = statistics.mean(errors)

            selected_method = min(
                METHODS, key=lambda method: selection_scores[method]
            )

            adaptive_rows.append({
                "target_period": target,
                "selected_model": selected_method,
                "validation_forecast_count": len(prior_origins),
                "validation_mae": round(selection_scores[selected_method], 2),
                "predicted": candidates[selected_method],
                "actual": actual,
                "previous_actual": previous_actual,
            })

            for method in METHODS:
                fixed_rows[method].append({
                    "target_period": target,
                    "predicted": candidates[method],
                    "actual": actual,
                    "previous_actual": previous_actual,
                })

        # This actual becomes known only after the current forecast is made.
        historical_origins.append({
            "target_period": target,
            "predictions": candidates,
            "actual": actual,
        })

    if not adaptive_rows:
        return {
            "status": "insufficient_walk_forward_history",
            "adaptive_forecasts": 0,
            "reason": "Fewer than three eligible prior forecast origins.",
        }

    model_counts = {}
    for row in adaptive_rows:
        model_counts[row["selected_model"]] = (
            model_counts.get(row["selected_model"], 0) + 1
        )

    return {
        "status": "evaluated",
        "adaptive_forecasts": len(adaptive_rows),
        "adaptive_metrics": metrics(adaptive_rows),
        "fixed_baseline_metrics": {
            method: metrics(rows) for method, rows in fixed_rows.items()
        },
        "model_selection_counts": model_counts,
        "monthly_forecasts": [
            {
                "target_period": row["target_period"],
                "selected_model": row["selected_model"],
                "prior_validation_forecasts": row["validation_forecast_count"],
                "prior_validation_mae": row["validation_mae"],
                "predicted": round(row["predicted"], 2),
                "actual": round(row["actual"], 2),
                "absolute_error": round(
                    abs(row["predicted"] - row["actual"]), 2
                ),
            }
            for row in adaptive_rows
        ],
        "holdout_used_for_selection": False,
    }


def main():
    if not ARCHIVE.is_file():
        raise FileNotFoundError(f"Monthly archive not found: {ARCHIVE}")

    print("=" * 72)
    print("KRUSHIK AI — ADAPTIVE WALK-FORWARD BACKTEST V3")
    print("=" * 72)
    print(f"Validation window: previous {VALIDATION_WINDOW} eligible months")
    print(f"Minimum selection history: {MIN_VALIDATION_FORECASTS} forecasts")
    print(f"Minimum training history: {MIN_HISTORY} months")
    print("Selection: lowest MAE from prior forecasts only")
    print("Forecast target actuals are excluded from model selection.")
    print()

    grouped, skipped = load_series()
    digest = archive_hash()
    results = []
    evaluated = 0
    insufficient = 0

    for key, observations in sorted(grouped.items()):
        label = key[2]
        result = evaluate_series(label, observations)
        result["series"] = label
        result["market"] = key[0]
        result["commodity"] = key[1]
        result["observation_count"] = len(observations)
        result["first_period"] = min(observations, key=month_index)
        result["last_period"] = max(observations, key=month_index)
        results.append(result)

        print(f"SERIES: {label}")
        print(f"Status: {result['status']}")

        if result["status"] == "evaluated":
            evaluated += 1
            print(f"Adaptive forecasts: {result['adaptive_forecasts']}")
            print(f"Adaptive MAE: {result['adaptive_metrics']['mae']:.2f}")
            print(f"Adaptive RMSE: {result['adaptive_metrics']['rmse']:.2f}")
            print(f"Adaptive MAPE: {result['adaptive_metrics']['mape_percent']:.2f}%")
            print(f"Adaptive bias: {result['adaptive_metrics']['bias']:.2f}")
            print("Model selections:", result["model_selection_counts"])
        else:
            insufficient += 1
            print(result["reason"])
        print()

    OUTPUT.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report_id = f"monthly-adaptive-v3-{timestamp}"

    report = {
        "evaluation_id": report_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "methodology": "Prequential adaptive walk-forward model selection",
        "archive": str(ARCHIVE.relative_to(ROOT)),
        "archive_sha256": digest,
        "validation_window": VALIDATION_WINDOW,
        "minimum_validation_forecasts": MIN_VALIDATION_FORECASTS,
        "minimum_training_history": MIN_HISTORY,
        "methods": list(METHODS),
        "series_evaluated": evaluated,
        "series_insufficient": insufficient,
        "skipped_archive_records": skipped,
        "series": results,
        "limitations": [
            "Experimental statistical baselines, not trained production ML models.",
            "Each target model is selected only from earlier forecast errors.",
            "Adaptive and fixed-baseline metrics use the same target months.",
            "The dataset is short and covers one market and commodity.",
            "Historical monthly averages do not establish daily price accuracy.",
            "Results do not establish a statistical prediction interval.",
            "Future unseen months are still needed for prospective validation.",
        ],
    }

    json_path = OUTPUT / f"monthly_backtest_v3_{timestamp}.json"
    md_path = OUTPUT / f"monthly_backtest_v3_{timestamp}.md"

    json_tmp = json_path.with_suffix(".json.tmp")
    json_tmp.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    json_tmp.replace(json_path)

    lines = [
        "# KRUSHIK AI — Adaptive Walk-Forward Backtest V3",
        "",
        f"- Evaluation: `{report_id}`",
        f"- Archive SHA256: `{digest}`",
        f"- Evaluated series: {evaluated}",
        f"- Insufficient series: {insufficient}",
        f"- Prior validation window: {VALIDATION_WINDOW} eligible months",
        f"- Minimum prior forecasts: {MIN_VALIDATION_FORECASTS}",
        "",
        "## Results",
        "",
        "| Series | Forecasts | Adaptive MAE | Adaptive MAPE | Selections |",
        "|---|---:|---:|---:|---|",
    ]

    for result in results:
        if result["status"] == "evaluated":
            m = result["adaptive_metrics"]
            selections = ", ".join(
                f"{name}: {count}"
                for name, count in result["model_selection_counts"].items()
            )
            lines.append(
                f"| {result['series']} | {m['forecast_count']} "
                f"| {m['mae']:.2f} | {m['mape_percent']:.2f}% "
                f"| {selections} |"
            )
        else:
            lines.append(
                f"| {result['series']} | 0 | — | — | Insufficient history |"
            )

    lines.extend(["", "## Fixed baseline comparison", ""])
    for result in results:
        if result["status"] != "evaluated":
            continue
        lines.extend([
            f"### {result['series']}",
            "",
            "| Model | MAE | RMSE | MAPE | Direction accuracy |",
            "|---|---:|---:|---:|---:|",
        ])
        comparison = {
            "adaptive": result["adaptive_metrics"],
            **result["fixed_baseline_metrics"],
        }
        for name, m in comparison.items():
            lines.append(
                f"| {name} | {m['mae']:.2f} | {m['rmse']:.2f} "
                f"| {m['mape_percent']:.2f}% "
                f"| {m['direction_accuracy_percent']:.1f}% |"
            )
        lines.append("")

    lines.extend(["## Limitations", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.extend([
        "",
        "V3 is experimental and is not production approved.",
        "",
    ])

    md_tmp = md_path.with_suffix(".md.tmp")
    md_tmp.write_text("\n".join(lines), encoding="utf-8")
    md_tmp.replace(md_path)

    print("=" * 72)
    print(f"Series evaluated: {evaluated}")
    print(f"Series insufficient: {insufficient}")
    print(f"JSON report: {json_path.relative_to(ROOT)}")
    print(f"Markdown report: {md_path.relative_to(ROOT)}")
    print("V3 complete — experimental, not production approved.")
    print("=" * 72)


if __name__ == "__main__":
    main()
