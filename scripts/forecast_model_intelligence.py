#!/usr/bin/env python3
"""KRUSHIK AI — Forecast Model Intelligence & Comparison.

Standalone research module.
- Reads the existing completed monthly AGMARKNET archive.
- Compares nine statistical forecasting methods.
- Uses chronological rolling-origin evaluation.
- Ranks methods separately for each series.
- Reports data sufficiency and forecast diagnostics.
- Dry-run by default; --write saves separate JSON and Markdown reports.

Does not modify forecasts, evaluations, archives, databases, APIs or collectors.
"""

import argparse
import hashlib
import json
import math
import statistics
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

DEFAULT_ARCHIVE = (
    ROOT
    / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
)

REPORT_DIR = ROOT / "data/market-intelligence/model-intelligence"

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

METHOD_DESCRIPTIONS = {
    "last_month": "Uses the most recent completed monthly price.",
    "trailing_3_month_mean": "Mean of the latest three completed monthly prices.",
    "expanding_mean": "Mean of all available training observations.",
    "seasonal_naive_12": "Uses the price from twelve months earlier.",
    "linear_trend": "Fits a linear trend to the available training observations.",
    "weighted_recent_mean": "Weighted mean of up to six recent prices; newer values receive higher weights.",
    "exponential_smoothing": "Simple exponential smoothing with alpha 0.30.",
    "momentum_adjusted": "Last price plus half of the latest monthly price change.",
    "volatility_damped_momentum": (
        "Momentum-adjusted forecast with the recent price-change signal "
        "damped according to observed volatility."
    ),
}

MIN_POSITIVE_PRICE = 0.0


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_period(value):
    if not isinstance(value, str):
        return None

    value = value.strip()

    try:
        parsed = datetime.strptime(value[:7], "%Y-%m")
        return parsed.strftime("%Y-%m")
    except ValueError:
        return None


def normalized_commodity(value):
    if not isinstance(value, str):
        return ""
    return value.split("(")[0].strip().lower()


def get_price(record):
    value = record.get("price")

    if value is None:
        return None

    try:
        price = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(price) or price <= MIN_POSITIVE_PRICE:
        return None

    return price


def get_series_name(record):
    observation_type = record.get("observation_type")

    if observation_type == "market_monthly_average":
        return "MARKET AVERAGE"

    if observation_type == "variety_monthly_average":
        variety = record.get("variety")
        return str(variety).strip() if variety else None

    return None


def load_archive(path, market_filter, commodity_filter):
    if not path.exists():
        raise FileNotFoundError(f"Archive not found: {path}")

    grouped = defaultdict(lambda: defaultdict(list))
    complete_records = 0
    rejected_records = 0

    with path.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                rejected_records += 1
                continue

            if record.get("period_status") != "complete":
                continue

            if record.get("price_status") == "missing":
                continue

            price = get_price(record)
            period = parse_period(record.get("period"))
            series_name = get_series_name(record)

            if price is None or period is None or not series_name:
                rejected_records += 1
                continue

            market = str(record.get("market") or "").strip()
            commodity = str(record.get("commodity") or "").strip()

            if market_filter and market.lower() != market_filter.lower():
                continue

            if (
                commodity_filter
                and normalized_commodity(commodity)
                != normalized_commodity(commodity_filter)
            ):
                continue

            key = (market, commodity, series_name)
            grouped[key][period].append(price)
            complete_records += 1

    series_data = []
    conflicting_periods = 0

    for (market, commodity, series_name), periods in sorted(grouped.items()):
        observations = []

        for period, prices in sorted(periods.items()):
            unique_prices = {round(price, 8) for price in prices}

            if len(unique_prices) > 1:
                conflicting_periods += 1
                continue

            observations.append(
                {
                    "period": period,
                    "price": float(prices[0]),
                }
            )

        if observations:
            series_data.append(
                {
                    "market": market,
                    "commodity": commodity,
                    "series": series_name,
                    "observations": observations,
                }
            )

    return {
        "series": series_data,
        "complete_records_read": complete_records,
        "rejected_records": rejected_records,
        "conflicting_periods_excluded": conflicting_periods,
    }


def mean(values):
    values = list(values)
    return sum(values) / len(values) if values else None


def forecast_method(method, history, target_period=None, history_periods=None):
    """Return a one-month-ahead forecast using training history only."""

    if not history:
        return None

    last = history[-1]

    if method == "last_month":
        prediction = last

    elif method == "trailing_3_month_mean":
        prediction = mean(history[-3:])

    elif method == "expanding_mean":
        prediction = mean(history)

    elif method == "seasonal_naive_12":
        if not target_period or not history_periods:
            return None

        target_year, target_month = map(int, target_period.split("-"))
        target_month_index = target_year * 12 + target_month - 1
        previous_year_month_index = target_month_index - 12

        prediction = None

        for period, value in zip(history_periods, history):
            year, month = map(int, period.split("-"))
            month_index = year * 12 + month - 1

            if month_index == previous_year_month_index:
                prediction = value
                break

        if prediction is None:
            return None

    elif method == "linear_trend":
        if len(history) < 2 or not history_periods or not target_period:
            return None

        def calendar_index(period):
            year, month = map(int, period.split("-"))
            return year * 12 + month - 1

        x_values = [calendar_index(period) for period in history_periods]
        target_x = calendar_index(target_period)

        x_mean = mean(x_values)
        y_mean = mean(history)

        numerator = sum(
            (x - x_mean) * (value - y_mean)
            for x, value in zip(x_values, history)
        )
        denominator = sum(
            (x - x_mean) ** 2 for x in x_values
        )

        if denominator == 0:
            prediction = last
        else:
            slope = numerator / denominator
            prediction = y_mean + slope * (target_x - x_mean)

    elif method == "weighted_recent_mean":
        recent = history[-6:]
        weights = list(range(1, len(recent) + 1))
        prediction = sum(
            value * weight
            for value, weight in zip(recent, weights)
        ) / sum(weights)

    elif method == "exponential_smoothing":
        alpha = 0.30
        level = history[0]

        for actual in history[1:]:
            level = alpha * actual + (1 - alpha) * level

        prediction = level

    elif method == "momentum_adjusted":
        if len(history) < 2:
            return None

        momentum = history[-1] - history[-2]
        prediction = last + (0.5 * momentum)

    elif method == "volatility_damped_momentum":
        if len(history) < 3:
            return None

        changes = [
            history[index] - history[index - 1]
            for index in range(1, len(history))
        ]
        recent_changes = changes[-6:]
        momentum = changes[-1]

        volatility = (
            statistics.pstdev(recent_changes)
            if len(recent_changes) > 1
            else 0.0
        )

        damping = 1.0 / (
            1.0 + volatility / max(abs(mean(recent_changes)), 1.0)
        )

        prediction = last + (0.5 * momentum * damping)

    else:
        return None

    if prediction is None or not math.isfinite(prediction):
        return None

    return max(0.0, float(prediction))


def calculate_metrics(rows):
    if not rows:
        return None

    errors = [row["forecast"] - row["actual"] for row in rows]
    absolute_errors = [abs(error) for error in errors]

    mae = mean(absolute_errors)
    rmse = math.sqrt(mean(error ** 2 for error in errors))

    percentage_errors = [
        abs(row["forecast"] - row["actual"]) / row["actual"] * 100
        for row in rows
        if row["actual"] > 0
    ]

    direction_results = []

    for row in rows:
        previous = row["previous_actual"]

        if previous is None:
            continue

        actual_direction = row["actual"] - previous
        forecast_direction = row["forecast"] - previous

        actual_sign = (
            1 if actual_direction > 0
            else -1 if actual_direction < 0
            else 0
        )
        forecast_sign = (
            1 if forecast_direction > 0
            else -1 if forecast_direction < 0
            else 0
        )

        direction_results.append(actual_sign == forecast_sign)

    return {
        "forecast_count": len(rows),
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "mape_percent": (
            round(mean(percentage_errors), 2)
            if percentage_errors
            else None
        ),
        "bias": round(mean(errors), 2),
        "direction_accuracy_percent": (
            round(
                sum(direction_results) / len(direction_results) * 100,
                2,
            )
            if direction_results
            else None
        ),
    }


def evaluate_series(item, origins, minimum_training):
    observations = item["observations"]
    total = len(observations)

    result = {
        "market": item["market"],
        "commodity": item["commodity"],
        "series": item["series"],
        "complete_observations": total,
        "eligible": False,
        "reason": None,
        "evaluation_origins": [],
        "models": [],
        "ranked_by_mae": [],
    }

    if total < minimum_training + 1:
        result["reason"] = (
            f"Requires at least {minimum_training} training observations "
            "plus one evaluation observation."
        )
        return result

    first_origin = max(minimum_training, total - origins)
    origin_indices = list(range(first_origin, total))

    if not origin_indices:
        result["reason"] = "No eligible chronological evaluation origins."
        return result

    result["eligible"] = True

    model_rows = {method: [] for method in METHODS}
    origin_details = []

    for target_index in origin_indices:
        training = [
            observation["price"]
            for observation in observations[:target_index]
        ]

        target = observations[target_index]
        previous_actual = observations[target_index - 1]["price"]

        origin_details.append(
            {
                "target_period": target["period"],
                "training_observations": len(training),
            }
        )

        for method in METHODS:
            training_periods = [
                observation["period"]
                for observation in observations[:target_index]
            ]
            prediction = forecast_method(
                method,
                training,
                target["period"],
                training_periods,
            )

            if prediction is None:
                continue

            model_rows[method].append(
                {
                    "period": target["period"],
                    "forecast": prediction,
                    "actual": target["price"],
                    "previous_actual": previous_actual,
                }
            )

    models = []

    for method in METHODS:
        metrics = calculate_metrics(model_rows[method])

        if metrics is None:
            continue

        models.append(
            {
                "method": method,
                "description": METHOD_DESCRIPTIONS[method],
                "metrics": metrics,
            }
        )

    ranked = sorted(
        models,
        key=lambda model: (
            model["metrics"]["mae"],
            model["metrics"]["rmse"],
        ),
    )

    result["evaluation_origins"] = origin_details
    result["models"] = models
    result["ranked_by_mae"] = ranked

    if ranked:
        result["best_method_by_mae"] = ranked[0]["method"]
        result["best_method_metrics"] = ranked[0]["metrics"]

    return result


def build_report(args, archive_info, archive_hash, evaluations):
    eligible = [item for item in evaluations if item["eligible"]]
    insufficient = [item for item in evaluations if not item["eligible"]]

    return {
        "schema_version": "1.0",
        "report_type": "forecast_model_intelligence",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "research_only_not_production_approved",
        "archive_path": str(args.archive.relative_to(ROOT))
        if args.archive.is_relative_to(ROOT)
        else str(args.archive),
        "archive_sha256": archive_hash,
        "market_filter": args.market or "all",
        "commodity_filter": args.commodity or "all",
        "method_count": len(METHODS),
        "methods": [
            {
                "name": method,
                "description": METHOD_DESCRIPTIONS[method],
            }
            for method in METHODS
        ],
        "evaluation_policy": {
            "type": "chronological_rolling_origin",
            "requested_origins": args.origins,
            "minimum_training_observations": args.min_training,
            "actuals_used_for_training": "Only observations before each target month",
            "model_selection": "MAE ranking within each series",
            "holdout_policy": (
                "This report is a separate research evaluation. "
                "It does not change the V2 validation or holdout policy."
            ),
        },
        "archive_summary": {
            "complete_records_read": archive_info["complete_records_read"],
            "rejected_records": archive_info["rejected_records"],
            "conflicting_periods_excluded": (
                archive_info["conflicting_periods_excluded"]
            ),
            "series_count": len(evaluations),
            "eligible_series_count": len(eligible),
            "insufficient_series_count": len(insufficient),
        },
        "series": evaluations,
        "limitations": [
            "Historical evaluation does not guarantee future accuracy.",
            "Small monthly histories can produce unstable rankings.",
            "Direction accuracy is based on a small number of evaluation origins.",
            "Seasonal naive requires at least twelve training observations.",
            "This module does not approve or promote a production forecasting model.",
            "This module does not modify the existing V2 forecast generator.",
            "The nine methods are evaluated using the definitions in this script; "
            "they are not assumed to be identical to every historical V4/V5 implementation.",
        ],
    }


def markdown_report(report):
    lines = [
        "# KRUSHIK AI — Forecast Model Intelligence",
        "",
        f"- Generated UTC: {report['generated_at_utc']}",
        f"- Status: **{report['status']}**",
        f"- Methods compared: {report['method_count']}",
        f"- Eligible series: {report['archive_summary']['eligible_series_count']}",
        f"- Insufficient series: {report['archive_summary']['insufficient_series_count']}",
        f"- Archive SHA-256: `{report['archive_sha256']}`",
        "",
        "## Evaluation policy",
        "",
        f"- Evaluation: {report['evaluation_policy']['type']}",
        f"- Requested origins: {report['evaluation_policy']['requested_origins']}",
        f"- Minimum training observations: {report['evaluation_policy']['minimum_training_observations']}",
        "- Each forecast uses only observations available before its target month.",
        "- Ranking is based on MAE, with RMSE as the tie-breaker.",
        "",
        "## Series results",
        "",
        "| Series | Observations | Status | Best method | MAE | RMSE | MAPE % | Direction % |",
        "|---|---:|---|---|---:|---:|---:|---:|",
    ]

    for item in report["series"]:
        if not item["eligible"]:
            lines.append(
                f"| {item['series']} | {item['complete_observations']} "
                f"| Insufficient | — | — | — | — | — |"
            )
            continue

        metrics = item.get("best_method_metrics") or {}

        lines.append(
            f"| {item['series']} "
            f"| {item['complete_observations']} "
            f"| Eligible "
            f"| {item.get('best_method_by_mae', '—')} "
            f"| {metrics.get('mae', '—')} "
            f"| {metrics.get('rmse', '—')} "
            f"| {metrics.get('mape_percent', '—')} "
            f"| {metrics.get('direction_accuracy_percent', '—')} |"
        )

    for item in report["series"]:
        if not item["eligible"]:
            continue

        lines.extend(
            [
                "",
                f"### {item['series']}",
                "",
                "| Rank | Method | Forecasts | MAE | RMSE | MAPE % | Bias | Direction % |",
                "|---:|---|---:|---:|---:|---:|---:|---:|",
            ]
        )

        for rank, model in enumerate(item["ranked_by_mae"], 1):
            metrics = model["metrics"]
            lines.append(
                f"| {rank} | {model['method']} "
                f"| {metrics['forecast_count']} "
                f"| {metrics['mae']} "
                f"| {metrics['rmse']} "
                f"| {metrics['mape_percent']} "
                f"| {metrics['bias']} "
                f"| {metrics['direction_accuracy_percent']} |"
            )

    lines.extend(["", "## Limitations", ""])

    for limitation in report["limitations"]:
        lines.append(f"- {limitation}")

    lines.append("")
    return "\n".join(lines)


def print_summary(report):
    summary = report["archive_summary"]

    print("\n" + "=" * 76)
    print("KRUSHIK AI — FORECAST MODEL INTELLIGENCE")
    print("=" * 76)
    print(f"Methods compared: {report['method_count']}")
    print(f"Series discovered: {summary['series_count']}")
    print(f"Eligible series: {summary['eligible_series_count']}")
    print(f"Insufficient series: {summary['insufficient_series_count']}")
    print(
        "Evaluation: chronological rolling-origin "
        f"({report['evaluation_policy']['requested_origins']} requested origins)"
    )
    print(
        "Minimum training observations:",
        report["evaluation_policy"]["minimum_training_observations"],
    )

    print("\n" + "-" * 76)
    print("BEST METHOD PER SERIES — RANKED BY MAE")
    print("-" * 76)

    for item in report["series"]:
        if not item["eligible"]:
            print(
                f"{item['series']}: INSUFFICIENT "
                f"({item['complete_observations']} observations)"
            )
            continue

        metrics = item.get("best_method_metrics", {})
        print(
            f"{item['series']}: {item.get('best_method_by_mae')} | "
            f"MAE {metrics.get('mae')} | "
            f"RMSE {metrics.get('rmse')} | "
            f"MAPE {metrics.get('mape_percent')}% | "
            f"Direction {metrics.get('direction_accuracy_percent')}%"
        )

    print("\n" + "-" * 76)
    print("MODEL RANKINGS")
    print("-" * 76)

    for item in report["series"]:
        if not item["eligible"]:
            continue

        print(f"\n{item['series']}:")
        for rank, model in enumerate(item["ranked_by_mae"], 1):
            metrics = model["metrics"]
            print(
                f"  {rank}. {model['method']:<30} "
                f"MAE={metrics['mae']:>10.2f} "
                f"RMSE={metrics['rmse']:>10.2f} "
                f"MAPE={metrics['mape_percent']:>7.2f}% "
                f"n={metrics['forecast_count']}"
            )

    print("\n" + "-" * 76)
    print("RESEARCH ONLY — NO PRODUCTION MODEL PROMOTION")
    print("-" * 76)


def parse_args():
    parser = argparse.ArgumentParser(
        description="Compare statistical monthly forecasting methods."
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save timestamped JSON and Markdown reports.",
    )
    parser.add_argument(
        "--origins",
        type=int,
        default=6,
        help="Number of most recent chronological forecast origins (default: 6).",
    )
    parser.add_argument(
        "--min-training",
        type=int,
        default=12,
        help="Minimum training observations per origin (default: 12).",
    )
    parser.add_argument(
        "--market",
        default="APMC THIRTHAHALLI",
        help="Market filter (default: APMC THIRTHAHALLI).",
    )
    parser.add_argument(
        "--commodity",
        default="Arecanut",
        help="Commodity filter (default: Arecanut).",
    )
    parser.add_argument(
        "--archive",
        type=Path,
        default=DEFAULT_ARCHIVE,
        help="Monthly JSONL archive path.",
    )

    args = parser.parse_args()

    if args.origins < 1:
        parser.error("--origins must be at least 1.")

    if args.min_training < 2:
        parser.error("--min-training must be at least 2.")

    args.archive = args.archive.expanduser().resolve()
    return args


def main():
    args = parse_args()

    print("Reading monthly archive...")
    archive_info = load_archive(
        args.archive,
        args.market,
        args.commodity,
    )

    archive_hash = sha256_file(args.archive)

    evaluations = [
        evaluate_series(item, args.origins, args.min_training)
        for item in archive_info["series"]
    ]

    report = build_report(
        args,
        archive_info,
        archive_hash,
        evaluations,
    )

    print_summary(report)

    if not args.write:
        print("\nDRY RUN: no files were written.")
        print("To save the reports, run this script again with --write.")
        return

    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    json_path = REPORT_DIR / f"model_intelligence_{timestamp}.json"
    md_path = REPORT_DIR / f"model_intelligence_{timestamp}.md"

    json_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    md_path.write_text(
        markdown_report(report),
        encoding="utf-8",
    )

    print("\nREPORTS SAVED")
    print(f"JSON: {json_path.relative_to(ROOT)}")
    print(f"Markdown: {md_path.relative_to(ROOT)}")
    print("Existing project data and forecasting files were not modified.")


if __name__ == "__main__":
    main()
