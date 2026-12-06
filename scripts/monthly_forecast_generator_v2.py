#!/usr/bin/env python3
"""KRUSHIK AI V2 experimental monthly forecast generator.

Uses chronological V2 validation for model selection.
Holdout results are never used for model selection.
Dry-run by default. Use --write to save an API-compatible report.
"""

import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]

ARCHIVE = (
    ROOT
    / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
)

EVALUATIONS = ROOT / "data/market-intelligence/evaluations/v2"

OUTPUT = ROOT / "data/market-intelligence/forecasts"

METHOD_LABELS = {
    "last_month": "Last month",
    "expanding_mean": "Expanding mean",
    "trailing_3_month_mean": "Trailing 3-month mean",
    "seasonal_naive_12": "Seasonal naive (12 months)",
    "linear_trend": "Linear trend",
}


def month_index(period):
    if not isinstance(period, str) or len(period) != 7:
        raise ValueError(f"Invalid month: {period}")

    if period[4] != "-":
        raise ValueError(f"Invalid month: {period}")

    year, month = map(int, period.split("-"))

    if year < 1900 or not 1 <= month <= 12:
        raise ValueError(f"Invalid month: {period}")

    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def load_archive():
    if not ARCHIVE.is_file():
        raise ValueError("Monthly source archive not found.")

    raw = ARCHIVE.read_bytes()
    archive_hash = hashlib.sha256(raw).hexdigest()

    series = {}
    partial_periods = set()
    record_count = 0

    with ARCHIVE.open(encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, 1):
            if not line.strip():
                continue

            try:
                record = json.loads(line)
            except Exception as exc:
                raise ValueError(
                    f"Invalid JSON at archive line {line_no}: {exc}"
                )

            if not isinstance(record, dict):
                raise ValueError(
                    f"Invalid record at archive line {line_no}"
                )

            record_count += 1

            period = record.get("period")
            status = record.get("period_status")

            if status == "partial":
                if isinstance(period, str):
                    month_index(period)
                    partial_periods.add(period)
                continue

            if status != "complete":
                continue

            if not isinstance(period, str):
                raise ValueError(
                    f"Missing period at archive line {line_no}"
                )

            month_index(period)

            if record.get("unit") != "Rs./Quintal":
                raise ValueError(
                    f"Unexpected unit at archive line {line_no}"
                )

            kind = record.get("observation_type")

            if kind == "market_monthly_average":
                name = "MARKET AVERAGE"

            elif kind == "variety_monthly_average":
                name = str(record.get("variety") or "").strip()

                if not name:
                    raise ValueError(
                        f"Missing variety at archive line {line_no}"
                    )
            else:
                continue

            value = record.get("price")

            if value is None:
                continue

            if isinstance(value, bool) or not isinstance(
                value, (int, float)
            ):
                raise ValueError(
                    f"Invalid price at archive line {line_no}"
                )

            if not math.isfinite(value) or value <= 0:
                raise ValueError(
                    f"Invalid positive price at archive line {line_no}"
                )

            series.setdefault(name, {})

            if period in series[name]:
                raise ValueError(
                    f"Duplicate observation: {name} {period}"
                )

            series[name][period] = float(value)

    if not series:
        raise ValueError("No eligible completed observations found.")

    return series, archive_hash, partial_periods, record_count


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

    return max(
        0.01,
        ybar + slope * (month_index(target) - xbar),
    )


def forecast_value(method, values, target):
    target_index = month_index(target)

    latest_period = max(values, key=month_index)
    latest_index = month_index(latest_period)

    if target_index != latest_index + 1:
        raise ValueError(
            "Target is not the next month after this series' latest observation."
        )

    history = sorted(
        values.items(),
        key=lambda item: month_index(item[0]),
    )

    if method == "last_month":
        return values[latest_period]

    if method == "expanding_mean":
        return mean(value for _, value in history)

    if method == "trailing_3_month_mean":
        periods = [
            period_from_index(target_index - offset)
            for offset in (3, 2, 1)
        ]

        if not all(period in values for period in periods):
            raise ValueError(
                "Three consecutive completed months are unavailable."
            )

        return mean(values[period] for period in periods)

    if method == "seasonal_naive_12":
        prior_year = period_from_index(target_index - 12)

        if prior_year not in values:
            raise ValueError(
                "Previous-year matching month is unavailable."
            )

        return values[prior_year]

    if method == "linear_trend":
        return linear_forecast(history, target)

    raise ValueError(f"Unsupported model: {method}")


def load_latest_v2_evaluation():
    reports = sorted(
        EVALUATIONS.glob("monthly_backtest_v2_*.json")
    )

    if not reports:
        raise ValueError("No V2 chronological evaluation report found.")

    valid_reports = []

    for path in reports:
        try:
            report = json.loads(path.read_text(encoding="utf-8"))

            if (
                report.get("schema_version") == 2
                and report.get("evaluation_type")
                == "chronological_validation_holdout"
                and report.get("market") == "APMC THIRTHAHALLI"
                and report.get("commodity") == "Arecanut"
                and report.get("unit") == "Rs./Quintal"
                and report.get("forecast_horizon_months") == 1
                and isinstance(report.get("results"), list)
            ):
                valid_reports.append((path, report))

        except Exception:
            continue

    if not valid_reports:
        raise ValueError(
            "No valid V2 chronological evaluation report found."
        )

    valid_reports.sort(
        key=lambda item: item[1].get("created_at_utc", "")
    )

    return valid_reports[-1]


def validate_metrics(metrics, series_name, method):
    if not isinstance(metrics, dict):
        raise ValueError(
            f"Missing validation metrics for {series_name} / {method}"
        )

    forecast_count = metrics.get("forecast_count")
    mae = metrics.get("mae")

    if (
        isinstance(forecast_count, bool)
        or not isinstance(forecast_count, int)
        or forecast_count < 3
    ):
        raise ValueError(
            f"Insufficient validation forecasts for {series_name}"
        )

    if (
        isinstance(mae, bool)
        or not isinstance(mae, (int, float))
        or not math.isfinite(mae)
        or mae < 0
    ):
        raise ValueError(
            f"Invalid validation MAE for {series_name}"
        )

    return metrics


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI V2 experimental forecast generator."
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save forecast JSON and Markdown reports.",
    )

    args = parser.parse_args()

    evaluation_path, evaluation = load_latest_v2_evaluation()

    series, archive_hash, partial_periods, record_count = load_archive()

    if archive_hash != evaluation.get("archive_sha256"):
        raise ValueError(
            "Source archive changed after V2 evaluation. "
            "Run the chronological backtest again before forecasting."
        )

    if record_count != evaluation.get("archive_record_count"):
        raise ValueError(
            "Archive record count differs from the V2 evaluation."
        )

    methods = evaluation.get("methods", [])

    for method in methods:
        if method not in METHOD_LABELS:
            raise ValueError(
                f"Unsupported method in V2 report: {method}"
            )

    latest_completed = max(
        (
            period
            for values in series.values()
            for period in values
        ),
        key=month_index,
    )

    target = period_from_index(
        month_index(latest_completed) + 1
    )

    target_has_partial_data = target in partial_periods

    forecast_records = []
    skipped = []

    for evaluated in evaluation["results"]:
        name = evaluated.get("series", "Unknown")

        if evaluated.get("status") != "evaluated":
            skipped.append({
                "series": name,
                "reason": evaluated.get(
                    "reason",
                    "Insufficient chronological evaluation evidence.",
                ),
            })
            continue

        if evaluated.get("holdout_used_for_model_selection") is not False:
            skipped.append({
                "series": name,
                "reason": "Holdout selection policy could not be verified.",
            })
            continue

        if name not in series:
            skipped.append({
                "series": name,
                "reason": "No completed observations in the current archive.",
            })
            continue

        values = series[name]

        series_latest = max(values, key=month_index)

        if series_latest != latest_completed:
            skipped.append({
                "series": name,
                "reason": (
                    "Latest completed observation does not match "
                    "the common forecast origin."
                ),
            })
            continue

        method = evaluated.get("selected_method")

        if method not in methods or method not in METHOD_LABELS:
            skipped.append({
                "series": name,
                "reason": "No valid validation-selected model.",
            })
            continue

        try:
            metrics = validate_metrics(
                evaluated.get("validation_metrics", {}).get(method),
                name,
                method,
            )

            estimate = forecast_value(
                method,
                values,
                target,
            )

            if not math.isfinite(estimate) or estimate <= 0:
                raise ValueError("Forecast is not a positive finite value.")

            mae = float(metrics["mae"])

            forecast_records.append({
                "series": name,
                "target_period": target,
                "latest_completed_observation": series_latest,
                "latest_completed_price": values[series_latest],
                "forecast_price": round(estimate, 2),
                "unit": "Rs./Quintal",
                "selected_model": method,
                "selected_model_label": METHOD_LABELS[method],
                "backtest_metrics": metrics,
                "backtest_metric_scope": (
                    "Chronological validation only; "
                    "holdout was not used for model selection."
                ),
                "historical_mae_reference_band": {
                    "lower": round(max(0.01, estimate - mae), 2),
                    "upper": round(estimate + mae, 2),
                    "width_basis": "Chronological validation MAE",
                    "is_statistical_prediction_interval": False,
                },
                "training_observations": len(values),
                "evaluation_id": evaluation["evaluation_id"],
                "forecast_status": (
                    "experimental_not_production_approved"
                ),
            })

        except (ValueError, TypeError, KeyError) as exc:
            skipped.append({
                "series": name,
                "reason": str(exc),
            })

    if not forecast_records:
        raise ValueError(
            "No eligible forecasts generated. Existing forecasts remain untouched."
        )

    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")

    result = {
        "schema_version": 2,
        "forecast_run_id": f"monthly-experimental-v2-{stamp}",
        "generated_at_utc": now.isoformat(),
        "forecast_type": "experimental_monthly_baseline",
        "forecast_engine_version": "V2",
        "evaluation_type": evaluation["evaluation_type"],
        "selection_rule": evaluation["selection_rule"],
        "market": evaluation["market"],
        "commodity": evaluation["commodity"],
        "source": evaluation.get("source"),
        "unit": "Rs./Quintal",
        "forecast_horizon_months": 1,
        "latest_completed_month": latest_completed,
        "target_month": target,
        "target_month_has_partial_source_observations": (
            target_has_partial_data
        ),
        "partial_target_data_policy": (
            "Partial target-month observations were excluded."
        ),
        "archive_sha256": archive_hash,
        "evaluation_id": evaluation["evaluation_id"],
        "evaluation_report": str(evaluation_path.relative_to(ROOT)),
        "validation_periods": evaluation.get(
            "validation_periods_requested", []
        ),
        "holdout_periods": evaluation.get(
            "holdout_periods_requested", []
        ),
        "holdout_used_for_model_selection": False,
        "forecast_count": len(forecast_records),
        "skipped_count": len(skipped),
        "forecasts": forecast_records,
        "skipped_series": skipped,
        "limitations": [
            "Experimental monthly estimates for APMC THIRTHAHALLI Arecanut only.",
            "Model selection uses chronological validation MAE only.",
            "Holdout results are not used for model selection.",
            "Five holdout months provide limited statistical evidence.",
            "The selected model is refitted using completed observations available at generation time.",
            "Monthly observations cannot support daily price predictions.",
            "Validation MAE reference bands are not calibrated prediction intervals.",
            "Partial target-month observations are excluded.",
            "These estimates are not live mandi prices or guaranteed transaction prices.",
            "Not approved for farmer-facing production use.",
        ],
    }

    markdown = [
        "# KRUSHIK AI — Experimental Monthly Forecast V2",
        "",
        f"- Run ID: `{result['forecast_run_id']}`",
        f"- Evaluation: `{result['evaluation_id']}`",
        f"- Market: {result['market']}",
        f"- Commodity: {result['commodity']}",
        f"- Latest completed month: {latest_completed}",
        f"- Target month: {target}",
        "- Model selection: chronological validation only",
        "- Holdout used for selection: No",
        "- Unit: Rs./Quintal",
        "",
        "> Experimental estimates only. Not live prices or production-approved predictions.",
        "",
        "| Series | Forecast | Selected model | Validation MAE |",
        "|---|---:|---|---:|",
    ]

    for item in forecast_records:
        markdown.append(
            f"| {item['series']} | "
            f"{item['forecast_price']:.2f} | "
            f"{item['selected_model_label']} | "
            f"{item['backtest_metrics']['mae']:.2f} |"
        )

    markdown.extend(["", "## Skipped series", ""])

    if skipped:
        for item in skipped:
            markdown.append(
                f"- **{item['series']}**: {item['reason']}"
            )
    else:
        markdown.append("- None")

    markdown.extend(["", "## Limitations", ""])
    markdown.extend(
        f"- {item}" for item in result["limitations"]
    )

    if args.write:
        OUTPUT.mkdir(parents=True, exist_ok=True)

        json_path = OUTPUT / f"monthly_forecast_{stamp}.json"
        md_path = OUTPUT / f"monthly_forecast_{stamp}.md"

        if json_path.exists() or md_path.exists():
            raise ValueError(
                "Output filename already exists. Retry in a later second."
            )

        json_temp = json_path.with_suffix(".json.tmp")
        md_temp = md_path.with_suffix(".md.tmp")

        try:
            json_temp.write_text(
                json.dumps(result, indent=2) + "\n",
                encoding="utf-8",
            )

            md_temp.write_text(
                "\n".join(markdown) + "\n",
                encoding="utf-8",
            )

            json_temp.replace(json_path)
            md_temp.replace(md_path)

        finally:
            if json_temp.exists():
                json_temp.unlink()

            if md_temp.exists():
                md_temp.unlink()

    print("=" * 72)
    print("KRUSHIK AI — EXPERIMENTAL MONTHLY FORECAST V2")
    print("=" * 72)
    print("Evaluation:", evaluation["evaluation_id"])
    print("Latest completed month:", latest_completed)
    print("Target month:", target)
    print("Model selection: validation MAE only")
    print("Holdout used for selection: No")
    print("Partial target data excluded:", target_has_partial_data)
    print("Forecasts generated:", len(forecast_records))
    print("Series skipped:", len(skipped))

    print("\nFORECASTS — Rs./Quintal")

    for item in forecast_records:
        print(
            f"{item['series']}: {item['forecast_price']:.2f}"
            f" | {item['selected_model_label']}"
            f" | validation MAE "
            f"{item['backtest_metrics']['mae']:.2f}"
        )

    for item in skipped:
        print(
            f"SKIPPED {item['series']}: {item['reason']}"
        )

    if args.write:
        print("\nJSON:", json_path.relative_to(ROOT))
        print("Markdown:", md_path.relative_to(ROOT))
        print("\nV2 forecast reports saved.")
    else:
        print("\nDRY RUN ONLY — no files were written.")
        print("To save after reviewing the results, use --write.")

    print("\nNo database, API, archive, collector or app changes.")
    print("Forecasts remain experimental and not production approved.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"V2 FORECAST GENERATION FAILED: {exc}")
