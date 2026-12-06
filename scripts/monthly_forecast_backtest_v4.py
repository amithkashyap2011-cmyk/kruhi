#!/usr/bin/env python3
"""KRUSHIK AI — V4 feature-enhanced monthly baseline comparison."""

import hashlib
import json
import math
import statistics
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
V3_REPORT = ROOT / "data/market-intelligence/evaluations/v3/monthly_backtest_v3_20261202T182341Z.json"
OUTPUT = ROOT / "data/market-intelligence/evaluations/v4"

METHODS = (
    "last_month",
    "trailing_3_month_mean",
    "expanding_mean",
    "seasonal_naive_12",
    "linear_trend",
    "weighted_recent_mean",
    "exponential_smoothing",
    "momentum_adjusted",
    "volatility_damped_momentum",
)


def month_index(period):
    year, month = map(int, period.split("-"))
    if not 1 <= month <= 12:
        raise ValueError(f"Invalid month: {period}")
    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_archive():
    grouped = {}

    with ARCHIVE.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            record = json.loads(line)

            if record.get("period_status") != "complete":
                continue
            if record.get("unit") != "Rs./Quintal":
                continue

            kind = record.get("observation_type")
            if kind == "market_monthly_average":
                label = "MARKET AVERAGE"
            elif kind == "variety_monthly_average":
                label = str(record.get("variety") or "").strip()
                if not label:
                    continue
            else:
                continue

            period = record["period"]
            month_index(period)
            try:
                price = float(record["price"])
            except (TypeError, ValueError):
                continue

            if not math.isfinite(price) or price <= 0:
                continue

            key = (
                record.get("market", ""),
                record.get("commodity", ""),
                label,
            )
            series = grouped.setdefault(key, {})

            if period in series:
                raise ValueError(
                    f"Duplicate observation: {key} {period}, line {line_number}"
                )
            series[period] = price

    return grouped


def contiguous_recent_history(history, target_index, count=6):
    """Return consecutive monthly observations immediately before target."""
    result = []
    for offset in range(1, count + 1):
        period = period_from_index(target_index - offset)
        if period not in history:
            break
        result.append(history[period])
    return result


def predictions_for_target(observations, target):
    target_i = month_index(target)
    history = {
        p: value for p, value in observations.items()
        if month_index(p) < target_i
    }

    if len(history) < 12:
        return None

    previous_period = period_from_index(target_i - 1)
    seasonal_period = period_from_index(target_i - 12)
    trailing_periods = [
        period_from_index(target_i - offset)
        for offset in (3, 2, 1)
    ]

    if previous_period not in history or seasonal_period not in history:
        return None
    if any(p not in history for p in trailing_periods):
        return None

    ordered = sorted(history, key=month_index)
    values = [history[p] for p in ordered]
    latest = history[previous_period]
    prior = history[period_from_index(target_i - 2)]
    trailing = [history[p] for p in trailing_periods]

    # Existing expanding linear trend baseline.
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

    # Exponential smoothing with fixed alpha = 0.5.
    smoothed = values[0]
    for value in values[1:]:
        smoothed = 0.5 * value + 0.5 * smoothed

    # Recent absolute percentage changes, using consecutive months only.
    recent_values = contiguous_recent_history(history, target_i, 7)
    returns = [
        abs(recent_values[i] - recent_values[i + 1]) / recent_values[i + 1]
        for i in range(len(recent_values) - 1)
        if recent_values[i + 1] > 0
    ]

    if len(returns) >= 3 and statistics.mean(returns) > 0:
        volatility_cv = (
            statistics.pstdev(returns) / statistics.mean(returns)
        )
        damping = 1.0 / (1.0 + volatility_cv)
    else:
        damping = 0.0

    momentum = latest - prior

    return {
        "last_month": latest,
        "trailing_3_month_mean": statistics.mean(trailing),
        "expanding_mean": statistics.mean(values),
        "seasonal_naive_12": history[seasonal_period],
        "linear_trend": intercept + slope * len(values),
        "weighted_recent_mean": (
            0.5 * latest
            + 0.3 * history[trailing_periods[1]]
            + 0.2 * history[trailing_periods[2]]
        ),
        "exponential_smoothing": smoothed,
        "momentum_adjusted": latest + 0.5 * momentum,
        "volatility_damped_momentum": latest + damping * momentum,
    }


def calculate_metrics(rows):
    if not rows:
        return None

    errors = [r["predicted"] - r["actual"] for r in rows]
    absolute = [abs(x) for x in errors]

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
        "rmse": round(math.sqrt(statistics.mean(x * x for x in errors)), 2),
        "mape_percent": round(
            statistics.mean(
                abs(r["predicted"] - r["actual"]) / r["actual"] * 100
                for r in rows
            ), 2
        ),
        "bias": round(statistics.mean(errors), 2),
        "direction_accuracy_percent": round(
            statistics.mean(direction_matches) * 100, 1
        ),
    }


def main():
    for path in (ARCHIVE, V3_REPORT):
        if not path.is_file():
            raise FileNotFoundError(f"Required input not found: {path}")

    current_hash = sha256(ARCHIVE)
    v3 = json.loads(V3_REPORT.read_text(encoding="utf-8"))

    if v3.get("archive_sha256") != current_hash:
        raise RuntimeError(
            "Monthly archive SHA256 differs from V3. "
            "Do not compare different archive versions; review and rerun V3 first."
        )

    grouped = load_archive()
    results = []

    print("=" * 76)
    print("KRUSHIK AI — FEATURE-ENHANCED BACKTEST V4")
    print("=" * 76)
    print("Forecast months: exactly the V3 adaptive evaluation months")
    print("Selection: no model selection; compare fixed candidate methods")
    print("Momentum coefficient: 0.5")
    print("Exponential smoothing alpha: 0.5")
    print("Volatility damping: 1 / (1 + CV of recent absolute monthly returns)")
    print()

    for old in v3["series"]:
        label = old["series"]
        if old["status"] != "evaluated":
            results.append({
                "series": label,
                "status": "not_evaluated_in_v3",
                "reason": "No eligible V3 forecast months.",
            })
            print(f"{label}: skipped — no eligible V3 forecast months.")
            continue

        key = (old["market"], old["commodity"], label)
        observations = grouped.get(key)
        if not observations:
            raise RuntimeError(f"V3 series not found in archive: {key}")

        targets = [row["target_period"] for row in old["monthly_forecasts"]]
        rows_by_method = {method: [] for method in METHODS}
        monthly = []

        for target in targets:
            candidates = predictions_for_target(observations, target)
            if candidates is None:
                raise RuntimeError(
                    f"V4 could not reproduce V3 target eligibility: {label} {target}"
                )

            previous_period = period_from_index(month_index(target) - 1)
            actual = observations.get(target)
            previous_actual = observations.get(previous_period)

            if actual is None or previous_actual is None:
                raise RuntimeError(
                    f"Missing target or previous actual: {label} {target}"
                )

            for method in METHODS:
                rows_by_method[method].append({
                    "target_period": target,
                    "predicted": candidates[method],
                    "actual": actual,
                    "previous_actual": previous_actual,
                })

            monthly.append({
                "target_period": target,
                "actual": actual,
                "predictions": {
                    method: round(candidates[method], 2)
                    for method in METHODS
                },
            })

        comparisons = {
            method: calculate_metrics(rows)
            for method, rows in rows_by_method.items()
        }
        ranked = sorted(
            comparisons.items(),
            key=lambda item: item[1]["mae"]
        )

        result = {
            "series": label,
            "market": key[0],
            "commodity": key[1],
            "status": "evaluated",
            "forecast_months": targets,
            "forecast_count": len(targets),
            "matches_v3_forecast_months": True,
            "metrics": comparisons,
            "ranked_by_mae": [
                {"model": name, **metric}
                for name, metric in ranked
            ],
            "monthly_predictions": monthly,
        }
        results.append(result)

        print(f"SERIES: {label} — {len(targets)} common forecast months")
        for name, metric in ranked:
            print(
                f"  {name:29} MAE {metric['mae']:10.2f}  "
                f"MAPE {metric['mape_percent']:6.2f}%  "
                f"Bias {metric['bias']:10.2f}"
            )
        print(f"Best V4 candidate: {ranked[0][0]}")
        print()

    OUTPUT.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report = {
        "evaluation_id": f"monthly-feature-v4-{timestamp}",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "archive_sha256": current_hash,
        "v3_report": str(V3_REPORT.relative_to(ROOT)),
        "v3_evaluation_id": v3.get("evaluation_id"),
        "methodology": "Fixed-method comparison on identical V3 forecast months",
        "methods": list(METHODS),
        "series": results,
        "limitations": [
            "Experimental statistical baselines, not production ML models.",
            "All comparisons use the same forecast months as V3.",
            "Momentum coefficients and smoothing alpha are fixed experimental choices.",
            "Volatility damping is a heuristic, not a calibrated risk model.",
            "Small historical sample and one market/commodity limit generalization.",
            "Monthly averages do not establish daily forecast accuracy.",
            "No prediction intervals or production approval are provided.",
            "Prospective validation on newly collected observations remains necessary.",
        ],
    }

    json_path = OUTPUT / f"monthly_backtest_v4_{timestamp}.json"
    md_path = OUTPUT / f"monthly_backtest_v4_{timestamp}.md"

    tmp = json_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    tmp.replace(json_path)

    lines = [
        "# KRUSHIK AI — Feature-Enhanced Backtest V4",
        "",
        f"- Evaluation: `{report['evaluation_id']}`",
        f"- Archive SHA256: `{current_hash}`",
        f"- V3 reference: `{V3_REPORT.name}`",
        "- All methods evaluated on identical V3 forecast months.",
        "",
    ]

    for result in results:
        if result["status"] != "evaluated":
            lines.extend([f"## {result['series']}", "", "Insufficient V3 forecast history.", ""])
            continue

        lines.extend([
            f"## {result['series']}",
            "",
            "| Model | MAE | RMSE | MAPE | Bias | Direction accuracy |",
            "|---|---:|---:|---:|---:|---:|",
        ])
        for item in result["ranked_by_mae"]:
            lines.append(
                f"| {item['model']} | {item['mae']:.2f} "
                f"| {item['rmse']:.2f} | {item['mape_percent']:.2f}% "
                f"| {item['bias']:.2f} "
                f"| {item['direction_accuracy_percent']:.1f}% |"
            )
        lines.append("")

    lines.extend(["## Limitations", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.append("")
    md_tmp = md_path.with_suffix(".md.tmp")
    md_tmp.write_text("\n".join(lines), encoding="utf-8")
    md_tmp.replace(md_path)

    print("=" * 76)
    print(f"JSON report: {json_path.relative_to(ROOT)}")
    print(f"Markdown report: {md_path.relative_to(ROOT)}")
    print("V4 completed — experimental, not production approved.")
    print("=" * 76)


if __name__ == "__main__":
    main()
