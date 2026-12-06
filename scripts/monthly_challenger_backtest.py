import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean, stdev

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
OUTPUT = ROOT / "data/market-intelligence/challenger-backtests"

MARKET = "APMC THIRTHAHALLI"
COMMODITY = "Arecanut"
VALIDATION = [f"2026-{m:02d}" for m in range(1, 7)]
HOLDOUT = [f"2026-{m:02d}" for m in range(7, 12)]
MIN_TRAINING = 12

METHODS = [
    "last_month", "trailing_3_month_mean", "expanding_mean",
    "seasonal_naive_12", "linear_trend", "weighted_recent_mean",
    "exponential_smoothing", "momentum_adjusted",
    "volatility_damped_momentum",
]


def period_index(period):
    year, month = map(int, period.split("-"))
    if not 1 <= month <= 12:
        raise ValueError("Invalid month")
    return year * 12 + month - 1


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def normalize_commodity(value):
    return str(value or "").split("(")[0].strip().lower()


def load_archive():
    digest = hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()
    series = {}
    rejected = 0

    with ARCHIVE.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                if row.get("period_status") != "complete":
                    continue
                if row.get("market") != MARKET:
                    continue
                if normalize_commodity(row.get("commodity")) != normalize_commodity(COMMODITY):
                    continue

                kind = row.get("observation_type")
                if kind == "market_monthly_average":
                    name = "MARKET AVERAGE"
                elif kind == "variety_monthly_average":
                    name = str(row.get("variety") or "").strip()
                    if not name:
                        rejected += 1
                        continue
                else:
                    continue

                period = str(row.get("period") or "")
                period_index(period)
                price = number(row.get("price"))
                if price is None or price <= 0:
                    rejected += 1
                    continue

                series.setdefault(name, {}).setdefault(period, []).append(price)
            except (ValueError, TypeError, json.JSONDecodeError):
                rejected += 1

    clean = {}
    conflicts = 0
    for name, months in series.items():
        clean[name] = {}
        for period, values in months.items():
            if max(values) - min(values) > 0.01:
                conflicts += 1
                continue
            clean[name][period] = mean(values)

    return clean, digest, rejected, conflicts


def forecast(method, history, target):
    periods = sorted(history, key=period_index)
    values = [history[p] for p in periods]
    if not values:
        return None

    last = values[-1]
    recent = values[-6:]
    changes = [
        (values[i] - values[i - 1]) / values[i - 1]
        for i in range(1, len(values))
        if values[i - 1] > 0
    ]
    recent_changes = changes[-5:]
    volatility = stdev(recent_changes) if len(recent_changes) >= 2 else 0.0

    if method == "last_month":
        result = last
    elif method == "trailing_3_month_mean":
        result = mean(values[-3:])
    elif method == "expanding_mean":
        result = mean(values)
    elif method == "seasonal_naive_12":
        previous = period_index(target) - 12
        match = next((p for p in periods if period_index(p) == previous), None)
        result = history.get(match) if match else None
    elif method == "linear_trend":
        xs = [period_index(p) for p in periods]
        x_mean = mean(xs)
        y_mean = mean(values)
        denominator = sum((x - x_mean) ** 2 for x in xs)
        slope = (
            sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, values))
            / denominator if denominator else 0
        )
        result = y_mean + slope * (period_index(target) - x_mean)
    elif method == "weighted_recent_mean":
        recent = values[-6:]
        weights = list(range(1, len(recent) + 1))
        result = sum(v * w for v, w in zip(recent, weights)) / sum(weights)
    elif method == "exponential_smoothing":
        result = values[0]
        for value in values[1:]:
            result = 0.30 * value + 0.70 * result
    elif method == "momentum_adjusted":
        change = values[-1] - values[-2] if len(values) >= 2 else 0
        result = last + 0.5 * change
    elif method == "volatility_damped_momentum":
        change = values[-1] - values[-2] if len(values) >= 2 else 0
        damping = 1 / (1 + 5 * volatility)
        result = last + 0.5 * change * damping
    else:
        return None

    return result if result is not None and math.isfinite(result) and result > 0 else None


def score(predictions):
    if not predictions:
        return {"forecast_count": 0, "mae": None, "rmse": None,
                "mape_percent": None, "bias": None,
                "direction_accuracy_percent": None}

    errors = [p["forecast"] - p["actual"] for p in predictions]
    absolute = [abs(e) for e in errors]
    percentages = [
        abs(e) / p["actual"] * 100
        for e, p in zip(errors, predictions) if p["actual"] > 0
    ]
    directions = [
        (p["forecast"] - p["previous"]) *
        (p["actual"] - p["previous"]) > 0
        for p in predictions if p["previous"] is not None
    ]

    return {
        "forecast_count": len(predictions),
        "mae": round(mean(absolute), 2),
        "rmse": round(math.sqrt(mean([e * e for e in errors])), 2),
        "mape_percent": round(mean(percentages), 2) if percentages else None,
        "bias": round(mean(errors), 2),
        "direction_accuracy_percent": round(
            sum(directions) / len(directions) * 100, 2
        ) if directions else None,
    }


def evaluate(history, targets, method):
    predictions = []
    for target in targets:
        actual = history.get(target)
        if actual is None:
            continue

        training = {
            p: value for p, value in history.items()
            if period_index(p) < period_index(target)
        }
        if len(training) < MIN_TRAINING:
            continue

        prediction = forecast(method, training, target)
        if prediction is None:
            continue

        previous_period = period_index(target) - 1
        previous = next(
            (v for p, v in training.items()
             if period_index(p) == previous_period), None
        )
        predictions.append({
            "target_period": target,
            "forecast": prediction,
            "actual": actual,
            "previous": previous,
        })
    return predictions


def build_report(series_data, digest, rejected, conflicts):
    results = []
    for name, history in sorted(series_data.items()):
        method_results = []
        for method in METHODS:
            validation = evaluate(history, VALIDATION, method)
            holdout = evaluate(history, HOLDOUT, method)
            method_results.append({
                "method": method,
                "validation": score(validation),
                "holdout_diagnostic": score(holdout),
            })

        eligible = [
            item for item in method_results
            if item["validation"]["mae"] is not None
        ]
        eligible.sort(key=lambda x: x["validation"]["mae"])
        selected = eligible[0]["method"] if eligible else None
        selected_result = next(
            (x for x in method_results if x["method"] == selected), None
        )

        results.append({
            "series": name,
            "complete_observations": len(history),
            "first_period": min(history) if history else None,
            "latest_period": max(history) if history else None,
            "eligible": selected is not None,
            "selected_method_validation_only": selected,
            "selected_method_validation_metrics":
                selected_result["validation"] if selected_result else None,
            "selected_method_holdout_diagnostic":
                selected_result["holdout_diagnostic"] if selected_result else None,
            "all_methods": method_results,
        })

    return {
        "schema_version": "1.0",
        "report_type": "independent_monthly_challenger_backtest",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "research_only_not_production_approved",
        "market": MARKET,
        "commodity": COMMODITY,
        "archive_path": str(ARCHIVE.relative_to(ROOT)),
        "archive_sha256": digest,
        "rejected_records": rejected,
        "conflicting_periods_excluded": conflicts,
        "methods": METHODS,
        "evaluation_policy": {
            "validation_periods": VALIDATION,
            "holdout_periods": HOLDOUT,
            "minimum_training_observations": MIN_TRAINING,
            "selection_rule": "Lowest validation MAE only",
            "holdout_used_for_model_selection": False,
            "actuals_used_for_training": "Only months before each target period",
        },
        "series_count": len(results),
        "eligible_series_count": sum(r["eligible"] for r in results),
        "series": results,
        "limitations": [
            "Research comparison only; no production model promotion.",
            "Holdout results are diagnostic and must not be used to select a model.",
            "Short evaluation windows may produce unstable rankings.",
            "A method with no eligible validation forecasts cannot be selected.",
            "Historical performance does not guarantee future price accuracy.",
            "This script does not modify existing forecasts or model selections.",
        ],
    }


def markdown(report):
    lines = [
        "# KRUSHIK AI — Independent Monthly Challenger Backtest",
        "",
        "**RESEARCH ONLY — NO PRODUCTION MODEL PROMOTION**",
        "",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        f"- Series: {report['series_count']}",
        f"- Eligible series: {report['eligible_series_count']}",
        f"- Archive SHA-256: `{report['archive_sha256']}`",
        "",
        "## Evaluation policy",
        "",
        "- Validation: January–June 2026",
        "- Holdout: July–November 2026",
        "- Selection: validation MAE only",
        "- Holdout is diagnostic only",
        "",
        "## Results",
        "",
    ]
    for item in report["series"]:
        lines += [
            f"### {item['series']}",
            "",
            f"- Complete observations: {item['complete_observations']}",
            f"- Selected method: {item['selected_method_validation_only'] or 'Not eligible'}",
            f"- Validation: {item['selected_method_validation_metrics']}",
            f"- Holdout diagnostic: {item['selected_method_holdout_diagnostic']}",
            "",
            "| Method | Validation MAE | Holdout MAE | Holdout MAPE |",
            "|---|---:|---:|---:|",
        ]
        for method in item["all_methods"]:
            v = method["validation"]
            h = method["holdout_diagnostic"]
            lines.append(
                f"| {method['method']} | {v['mae']} | {h['mae']} | {h['mape_percent']}% |"
            )
        lines.append("")
    lines += ["## Limitations", ""] + [
        f"- {x}" for x in report["limitations"]
    ]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true",
                        help="Save timestamped JSON and Markdown reports")
    args = parser.parse_args()

    if not ARCHIVE.exists():
        raise SystemExit(f"Archive not found: {ARCHIVE}")

    data, digest, rejected, conflicts = load_archive()
    report = build_report(data, digest, rejected, conflicts)

    print("=" * 76)
    print("KRUSHIK AI — INDEPENDENT MONTHLY CHALLENGER BACKTEST")
    print("=" * 76)
    print("MARKET:", MARKET)
    print("COMMODITY:", COMMODITY)
    print("SERIES:", report["series_count"])
    print("ELIGIBLE:", report["eligible_series_count"])
    print("VALIDATION:", VALIDATION[0], "to", VALIDATION[-1])
    print("HOLDOUT:", HOLDOUT[0], "to", HOLDOUT[-1])
    print("ARCHIVE SHA-256:", digest)
    print("-" * 76)

    for item in report["series"]:
        print(
            f"{item['series']}: selected={item['selected_method_validation_only']} "
            f"| validation MAE={item['selected_method_validation_metrics']['mae'] if item['selected_method_validation_metrics'] else None} "
            f"| holdout MAE={item['selected_method_holdout_diagnostic']['mae'] if item['selected_method_holdout_diagnostic'] else None}"
        )

    print("-" * 76)
    print("RESEARCH ONLY — NO PRODUCTION MODEL PROMOTION")

    if args.write:
        OUTPUT.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        json_path = OUTPUT / f"challenger_backtest_{stamp}.json"
        md_path = OUTPUT / f"challenger_backtest_{stamp}.md"
        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        md_path.write_text(markdown(report) + "\n", encoding="utf-8")
        print("REPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", md_path.relative_to(ROOT))
    else:
        print("DRY RUN: no reports written.")
        print("After reviewing, use --write to save reports.")


if __name__ == "__main__":
    main()
