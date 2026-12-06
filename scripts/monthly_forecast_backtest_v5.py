#!/usr/bin/env python3
"""KRUSHIK AI — V5 prequential adaptive monthly forecast evaluation."""

import hashlib
import json
import math
import statistics
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
V3_REPORT = ROOT / "data/market-intelligence/evaluations/v3/monthly_backtest_v3_20261202T182341Z.json"
OUTPUT = ROOT / "data/market-intelligence/evaluations/v5"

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

MIN_SELECTION_HISTORY = 3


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


def contiguous_recent_history(history, target_index, count=7):
    result = []
    for offset in range(1, count + 1):
        period = period_from_index(target_index - offset)
        if period not in history:
            break
        result.append(history[period])
    return result


def predictions_for_target(observations, target):
    """Reconstruct all nine V4 methods using only pre-target observations."""
    target_i = month_index(target)
    history = {
        period: value
        for period, value in observations.items()
        if month_index(period) < target_i
    }

    if len(history) < 12:
        return None

    previous_period = period_from_index(target_i - 1)
    prior_period = period_from_index(target_i - 2)
    seasonal_period = period_from_index(target_i - 12)
    trailing_periods = [
        period_from_index(target_i - offset)
        for offset in (3, 2, 1)
    ]

    if any(
        period not in history
        for period in (previous_period, prior_period, seasonal_period, *trailing_periods)
    ):
        return None

    ordered = sorted(history, key=month_index)
    values = [history[period] for period in ordered]
    latest = history[previous_period]
    prior = history[prior_period]
    trailing = [history[period] for period in trailing_periods]

    x_values = list(range(len(values)))
    x_mean = statistics.mean(x_values)
    y_mean = statistics.mean(values)
    denominator = sum((x - x_mean) ** 2 for x in x_values)
    slope = (
        sum(
            (x - x_mean) * (y - y_mean)
            for x, y in zip(x_values, values)
        ) / denominator
        if denominator else 0.0
    )
    intercept = y_mean - slope * x_mean

    smoothed = values[0]
    for value in values[1:]:
        smoothed = 0.5 * value + 0.5 * smoothed

    recent_values = contiguous_recent_history(history, target_i, 7)
    returns = [
        abs(recent_values[i] - recent_values[i + 1]) / recent_values[i + 1]
        for i in range(len(recent_values) - 1)
        if recent_values[i + 1] > 0
    ]

    if len(returns) >= 3 and statistics.mean(returns) > 0:
        volatility_cv = statistics.pstdev(returns) / statistics.mean(returns)
        damping = 1.0 / (1.0 + volatility_cv)
    else:
        damping = 0.0

    momentum = latest - prior

    predictions = {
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

    return predictions


def calculate_metrics(rows):
    if not rows:
        return None

    errors = [row["predicted"] - row["actual"] for row in rows]
    absolute_errors = [abs(error) for error in errors]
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
        "mae": round(statistics.mean(absolute_errors), 2),
        "rmse": round(
            math.sqrt(statistics.mean(error * error for error in errors)), 2
        ),
        "mape_percent": round(
            statistics.mean(
                abs(row["predicted"] - row["actual"]) / row["actual"] * 100
                for row in rows
            ),
            2,
        ),
        "bias": round(statistics.mean(errors), 2),
        "direction_accuracy_percent": round(
            statistics.mean(direction_matches) * 100, 1
        ),
    }


def select_method(prior_errors):
    """Choose by earlier forecast MAE only; never uses the current target."""
    eligible = [
        method for method in METHODS
        if len(prior_errors[method]) >= MIN_SELECTION_HISTORY
    ]

    if not eligible:
        return None

    return min(
        eligible,
        key=lambda method: (
            statistics.mean(abs(error) for error in prior_errors[method]),
            METHODS.index(method),
        ),
    )


def main():
    for path in (ARCHIVE, V3_REPORT):
        if not path.is_file():
            raise FileNotFoundError(f"Required input not found: {path}")

    archive_hash = sha256(ARCHIVE)
    v3 = json.loads(V3_REPORT.read_text(encoding="utf-8"))

    if v3.get("archive_sha256") != archive_hash:
        raise RuntimeError(
            "Monthly archive SHA256 differs from V3. "
            "No V5 evaluation performed. Review and rerun V3 first."
        )

    grouped = load_archive()
    results = []

    print("=" * 78)
    print("KRUSHIK AI — PREQUENTIAL ADAPTIVE BACKTEST V5")
    print("=" * 78)
    print("Selection: prior forecast errors only")
    print(f"Minimum selection history: {MIN_SELECTION_HISTORY} prior forecasts")
    print("Warm-up forecasts are excluded from adaptive and fixed comparisons.")
    print("Fixed baselines are evaluated on exactly the adaptive forecast months.")
    print("No model is selected using the final evaluation results.")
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
        targets = sorted(targets, key=month_index)

        prior_errors = {method: [] for method in METHODS}
        adaptive_rows = []
        fixed_rows = {method: [] for method in METHODS}
        selection_log = []
        warmup_targets = []

        for target in targets:
            candidates = predictions_for_target(observations, target)
            if candidates is None:
                raise RuntimeError(
                    f"Could not reproduce V3 eligibility: {label} {target}"
                )

            target_i = month_index(target)
            previous_period = period_from_index(target_i - 1)
            actual = observations.get(target)
            previous_actual = observations.get(previous_period)

            if actual is None or previous_actual is None:
                raise RuntimeError(
                    f"Missing target or previous actual: {label} {target}"
                )

            selected = select_method(prior_errors)

            if selected is None:
                warmup_targets.append(target)
            else:
                chosen_prediction = candidates[selected]
                adaptive_rows.append({
                    "target_period": target,
                    "selected_method": selected,
                    "predicted": chosen_prediction,
                    "actual": actual,
                    "previous_actual": previous_actual,
                })

                selection_log.append({
                    "target_period": target,
                    "selected_method": selected,
                    "selection_history_count": len(prior_errors[selected]),
                    "selection_history_mae": round(
                        statistics.mean(abs(error) for error in prior_errors[selected]),
                        2,
                    ),
                    "predicted_price": round(chosen_prediction, 2),
                    "actual_price": actual,
                })

                for method in METHODS:
                    fixed_rows[method].append({
                        "target_period": target,
                        "predicted": candidates[method],
                        "actual": actual,
                        "previous_actual": previous_actual,
                    })

            # Update method histories only after the current forecast is evaluated.
            # The current actual is therefore unavailable to this month's selector.
            for method in METHODS:
                prior_errors[method].append(candidates[method] - actual)

        if not adaptive_rows:
            results.append({
                "series": label,
                "market": key[0],
                "commodity": key[1],
                "status": "insufficient_selection_history",
                "v3_forecast_months": targets,
                "warmup_months": warmup_targets,
                "reason": "Fewer than three earlier eligible forecasts.",
            })
            print(f"{label}: insufficient prior forecasts for adaptive evaluation.")
            continue

        adaptive_metrics = calculate_metrics(adaptive_rows)
        fixed_metrics = {
            method: calculate_metrics(rows)
            for method, rows in fixed_rows.items()
        }

        ranked_fixed = sorted(
            fixed_metrics.items(),
            key=lambda item: item[1]["mae"]
        )
        best_fixed_name, best_fixed_metrics = ranked_fixed[0]

        improvement = round(
            best_fixed_metrics["mae"] - adaptive_metrics["mae"], 2
        )

        selection_counts = {}
        for row in adaptive_rows:
            method = row["selected_method"]
            selection_counts[method] = selection_counts.get(method, 0) + 1

        result = {
            "series": label,
            "market": key[0],
            "commodity": key[1],
            "status": "evaluated",
            "v3_forecast_months": targets,
            "warmup_months": warmup_targets,
            "adaptive_evaluation_months": [
                row["target_period"] for row in adaptive_rows
            ],
            "adaptive_forecast_count": len(adaptive_rows),
            "selection_counts": selection_counts,
            "adaptive_metrics": adaptive_metrics,
            "fixed_baseline_metrics": fixed_metrics,
            "fixed_baselines_ranked": [
                {"model": name, **metric}
                for name, metric in ranked_fixed
            ],
            "best_fixed_baseline": best_fixed_name,
            "best_fixed_baseline_mae": best_fixed_metrics["mae"],
            "adaptive_mae_improvement_vs_best_fixed": improvement,
            "adaptive_beats_best_fixed": improvement > 0,
            "selection_log": selection_log,
        }
        results.append(result)

        print(
            f"SERIES: {label} — "
            f"{len(warmup_targets)} warm-up, "
            f"{len(adaptive_rows)} evaluated forecasts"
        )
        print(
            f"  ADAPTIVE: MAE {adaptive_metrics['mae']:.2f} | "
            f"MAPE {adaptive_metrics['mape_percent']:.2f}% | "
            f"Bias {adaptive_metrics['bias']:.2f} | "
            f"Direction {adaptive_metrics['direction_accuracy_percent']:.1f}%"
        )
        print(
            f"  BEST FIXED: {best_fixed_name} | "
            f"MAE {best_fixed_metrics['mae']:.2f}"
        )
        print(
            f"  Adaptive MAE improvement: {improvement:+.2f} "
            f"({'BEATS' if improvement > 0 else 'DOES NOT BEAT'} best fixed)"
        )
        print(f"  Selection counts: {selection_counts}")
        print()

    evaluated = [r for r in results if r["status"] == "evaluated"]
    adaptive_wins = sum(r["adaptive_beats_best_fixed"] for r in evaluated)

    report = {
        "evaluation_id": "monthly-prequential-v5-" + datetime.now(
            timezone.utc
        ).strftime("%Y%m%dT%H%M%SZ"),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "archive_sha256": archive_hash,
        "v3_reference": str(V3_REPORT.relative_to(ROOT)),
        "v3_evaluation_id": v3.get("evaluation_id"),
        "methodology": (
            "Prequential selection using only prior forecast errors. "
            "Three warm-up origins; current target is evaluated only after "
            "method selection. Fixed baselines use identical adaptive months."
        ),
        "methods": list(METHODS),
        "minimum_selection_history": MIN_SELECTION_HISTORY,
        "summary": {
            "series_evaluated": len(evaluated),
            "series_skipped": len(results) - len(evaluated),
            "adaptive_wins_vs_best_fixed": adaptive_wins,
            "adaptive_does_not_beat_best_fixed": len(evaluated) - adaptive_wins,
        },
        "series": results,
        "limitations": [
            "Small number of historical forecast origins.",
            "Three warm-up months are excluded from adaptive scoring.",
            "Method selection uses cumulative prior errors and may react slowly to regime changes.",
            "Monthly results do not establish daily forecast accuracy.",
            "The nine methods are deterministic statistical baselines, not trained ML models.",
            "The volatility-damped method is a heuristic.",
            "No prediction intervals or production approval are provided.",
            "Future prospective observations are required for stronger validation.",
        ],
    }

    OUTPUT.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    json_path = OUTPUT / f"monthly_backtest_v5_{timestamp}.json"
    md_path = OUTPUT / f"monthly_backtest_v5_{timestamp}.md"

    temp_json = json_path.with_suffix(".json.tmp")
    temp_json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    temp_json.replace(json_path)

    lines = [
        "# KRUSHIK AI — Prequential Adaptive Backtest V5",
        "",
        f"- Evaluation ID: `{report['evaluation_id']}`",
        f"- Archive SHA256: `{archive_hash}`",
        f"- Minimum prior forecasts for selection: {MIN_SELECTION_HISTORY}",
        "- Adaptive and fixed methods use identical evaluation months.",
        "",
        "## Overall summary",
        "",
        f"- Series evaluated: {len(evaluated)}",
        f"- Series skipped: {len(results) - len(evaluated)}",
        f"- Adaptive wins vs best fixed baseline: {adaptive_wins}",
        "",
    ]

    for result in results:
        lines.extend([f"## {result['series']}", ""])
        if result["status"] != "evaluated":
            lines.extend([
                f"Status: {result['status']}",
                "",
                result.get("reason", ""),
                "",
            ])
            continue

        lines.extend([
            f"- Warm-up months: {', '.join(result['warmup_months']) or 'None'}",
            f"- Evaluation months: {', '.join(result['adaptive_evaluation_months'])}",
            f"- Adaptive MAE: {result['adaptive_metrics']['mae']:.2f}",
            f"- Best fixed baseline: {result['best_fixed_baseline']}",
            f"- Best fixed MAE: {result['best_fixed_baseline_mae']:.2f}",
            f"- Adaptive improvement: {result['adaptive_mae_improvement_vs_best_fixed']:+.2f}",
            f"- Selection counts: `{json.dumps(result['selection_counts'], sort_keys=True)}`",
            "",
            "| Fixed baseline | MAE | RMSE | MAPE | Bias | Direction accuracy |",
            "|---|---:|---:|---:|---:|---:|",
        ])

        for item in result["fixed_baselines_ranked"]:
            lines.append(
                f"| {item['model']} | {item['mae']:.2f} "
                f"| {item['rmse']:.2f} | {item['mape_percent']:.2f}% "
                f"| {item['bias']:.2f} "
                f"| {item['direction_accuracy_percent']:.1f}% |"
            )

        adaptive = result["adaptive_metrics"]
        lines.extend([
            "",
            f"**Adaptive:** MAE {adaptive['mae']:.2f}, "
            f"RMSE {adaptive['rmse']:.2f}, "
            f"MAPE {adaptive['mape_percent']:.2f}%, "
            f"bias {adaptive['bias']:.2f}, "
            f"direction accuracy {adaptive['direction_accuracy_percent']:.1f}%.",
            "",
            "### Method selection by forecast month",
            "",
            "| Target month | Selected method | Prior selection MAE | Predicted | Actual |",
            "|---|---|---:|---:|---:|",
        ])

        for row in result["selection_log"]:
            lines.append(
                f"| {row['target_period']} | {row['selected_method']} "
                f"| {row['selection_history_mae']:.2f} "
                f"| {row['predicted_price']:.2f} "
                f"| {row['actual_price']:.2f} |"
            )
        lines.append("")

    lines.extend(["## Limitations", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.append("")

    temp_md = md_path.with_suffix(".md.tmp")
    temp_md.write_text("\n".join(lines), encoding="utf-8")
    temp_md.replace(md_path)

    print("=" * 78)
    print("V5 SUMMARY")
    print("=" * 78)
    print(f"Series evaluated: {len(evaluated)}")
    print(f"Adaptive wins vs best fixed: {adaptive_wins}/{len(evaluated)}")
    print(f"JSON report: {json_path.relative_to(ROOT)}")
    print(f"Markdown report: {md_path.relative_to(ROOT)}")
    print("V5 completed — experimental, not production approved.")
    print("=" * 78)


if __name__ == "__main__":
    main()
