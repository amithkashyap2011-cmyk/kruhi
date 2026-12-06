#!/usr/bin/env python3
"""Experimental monthly forecast generator. No database/API writes."""

import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
EVALUATIONS = ROOT / "data/market-intelligence/evaluations"
OUTPUT = ROOT / "data/market-intelligence/forecasts"

METHOD_LABELS = {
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


def load_series():
    if not ARCHIVE.is_file():
        raise ValueError("Monthly archive not found.")

    raw = ARCHIVE.read_bytes()
    archive_hash = hashlib.sha256(raw).hexdigest()
    series = {}
    partial_periods = set()

    with ARCHIVE.open(encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, 1):
            if not line.strip():
                continue
            record = json.loads(line)
            if not isinstance(record, dict):
                raise ValueError(f"Invalid record at line {line_no}")

            period = record.get("period")
            kind = record.get("observation_type")

            if record.get("period_status") == "partial":
                if period:
                    partial_periods.add(period)
                continue

            if record.get("period_status") != "complete":
                continue
            if record.get("unit") != "Rs./Quintal":
                raise ValueError(f"Unexpected unit at line {line_no}")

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
                raise ValueError(f"Invalid positive price at line {line_no}")

            series.setdefault(name, {})
            if period in series[name]:
                raise ValueError(f"Duplicate observation: {name} {period}")
            series[name][period] = float(value)

    return series, archive_hash, partial_periods


def linear_forecast(history, target):
    xs = [month_index(period) for period, _ in history]
    ys = [value for _, value in history]
    xbar, ybar = mean(xs), mean(ys)
    denominator = sum((x - xbar) ** 2 for x in xs)
    if denominator == 0:
        return ys[-1]
    slope = sum(
        (x - xbar) * (y - ybar) for x, y in zip(xs, ys)
    ) / denominator
    return max(0.01, ybar + slope * (month_index(target) - xbar))


def forecast_value(method, values, target):
    target_index = month_index(target)
    latest_period = max(values, key=month_index)
    latest_index = month_index(latest_period)
    history = sorted(values.items(), key=lambda item: month_index(item[0]))

    if target_index != latest_index + 1:
        raise ValueError("Forecast target is not the next month after completed data.")

    if method == "last_month":
        return values[latest_period]

    if method == "expanding_mean":
        return mean(value for _, value in history)

    if method == "trailing_3_month_mean":
        periods = [period_from_index(target_index - n) for n in (3, 2, 1)]
        if not all(period in values for period in periods):
            raise ValueError("Missing one of the previous three consecutive months.")
        return mean(values[period] for period in periods)

    if method == "seasonal_naive_12":
        prior_year = period_from_index(target_index - 12)
        if prior_year not in values:
            raise ValueError("Previous-year matching month is unavailable.")
        return values[prior_year]

    if method == "linear_trend":
        return linear_forecast(history, target)

    raise ValueError(f"Unsupported model: {method}")


def main():
    reports = sorted(EVALUATIONS.glob("monthly_backtest_*.json"))
    if not reports:
        raise ValueError("No validated monthly backtest report found.")

    evaluation_path = reports[-1]
    evaluation = json.loads(evaluation_path.read_text(encoding="utf-8"))

    if evaluation.get("market") != "APMC THIRTHAHALLI":
        raise ValueError("Evaluation market does not match expected market.")
    if evaluation.get("commodity") != "Arecanut":
        raise ValueError("Evaluation commodity does not match expected commodity.")
    if evaluation.get("unit") != "Rs./Quintal":
        raise ValueError("Evaluation unit is missing or unexpected.")
    if evaluation.get("forecast_horizon_months") != 1:
        raise ValueError("Evaluation horizon is not one month.")

    series, archive_hash, partial_periods = load_series()
    if archive_hash != evaluation.get("archive_sha256"):
        raise ValueError("Archive changed since evaluation. Re-run backtesting first.")

    latest_completed = max(
        (period for values in series.values() for period in values),
        key=month_index,
    )
    target = period_from_index(month_index(latest_completed) + 1)

    # The target may already have partial observations. They are deliberately
    # excluded from the model, and the report explicitly discloses this.
    target_has_partial_data = target in partial_periods

    forecast_records = []
    skipped = []

    for evaluated in evaluation.get("results", []):
        name = evaluated.get("series")
        if evaluated.get("status") != "evaluated":
            skipped.append({
                "series": name,
                "reason": "Insufficient historical backtest evidence.",
            })
            continue

        if name not in series:
            skipped.append({
                "series": name,
                "reason": "No completed observations in the current archive.",
            })
            continue

        method = evaluated.get("lowest_mae_method")
        if method not in METHOD_LABELS:
            skipped.append({
                "series": name,
                "reason": "No valid selected baseline in evaluation report.",
            })
            continue

        metrics = evaluated.get("metrics", {}).get(method)
        if not isinstance(metrics, dict) or metrics.get("forecast_count", 0) < 3:
            skipped.append({
                "series": name,
                "reason": "Selected model has fewer than three backtest forecasts.",
            })
            continue

        try:
            estimate = forecast_value(method, series[name], target)
        except ValueError as exc:
            skipped.append({"series": name, "reason": str(exc)})
            continue

        mae = float(metrics["mae"])
        forecast_records.append({
            "series": name,
            "target_period": target,
            "latest_completed_observation": latest_completed,
            "latest_completed_price": series[name][latest_completed],
            "forecast_price": round(estimate, 2),
            "unit": "Rs./Quintal",
            "selected_model": method,
            "selected_model_label": METHOD_LABELS[method],
            "backtest_metrics": metrics,
            "historical_mae_reference_band": {
                "lower": round(max(0.01, estimate - mae), 2),
                "upper": round(estimate + mae, 2),
                "width_basis": "Historical backtest MAE",
                "is_statistical_prediction_interval": False,
            },
            "training_observations": len(series[name]),
            "evaluation_id": evaluation.get("evaluation_id"),
            "forecast_status": "experimental_not_production_approved",
        })

    if not forecast_records:
        raise ValueError("No eligible forecasts could be generated.")

    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    OUTPUT.mkdir(parents=True, exist_ok=True)

    result = {
        "schema_version": 1,
        "forecast_run_id": f"monthly-experimental-{stamp}",
        "generated_at_utc": now.isoformat(),
        "forecast_type": "experimental_monthly_baseline",
        "market": evaluation["market"],
        "commodity": evaluation["commodity"],
        "source": evaluation.get("source"),
        "unit": "Rs./Quintal",
        "forecast_horizon_months": 1,
        "latest_completed_month": latest_completed,
        "target_month": target,
        "target_month_has_partial_source_observations": target_has_partial_data,
        "partial_target_data_policy": (
            "Partial target-month values were excluded from the forecast."
        ),
        "archive_sha256": archive_hash,
        "evaluation_id": evaluation.get("evaluation_id"),
        "forecast_count": len(forecast_records),
        "skipped_count": len(skipped),
        "forecasts": forecast_records,
        "skipped_series": skipped,
        "limitations": [
            "Experimental monthly estimates for APMC THIRTHAHALLI Arecanut only.",
            "Selected models were chosen using a small historical backtest.",
            "Historical MAE reference bands are not calibrated prediction intervals.",
            "Partial target-month observations are excluded.",
            "These estimates are not live mandi prices or guaranteed transaction prices.",
            "Not approved for farmer-facing production use.",
        ],
    }

    json_path = OUTPUT / f"monthly_forecast_{stamp}.json"
    md_path = OUTPUT / f"monthly_forecast_{stamp}.md"

    markdown = [
        "# KRUSHIK AI — Experimental Monthly Forecast",
        "",
        f"- Run ID: `{result['forecast_run_id']}`",
        f"- Generated: {result['generated_at_utc']}",
        f"- Market: {result['market']}",
        f"- Commodity: {result['commodity']}",
        f"- Latest completed month: {latest_completed}",
        f"- Forecast target month: {target}",
        f"- Unit: Rs./Quintal",
        f"- Backtest evaluation: `{result['evaluation_id']}`",
        f"- Partial target-month data present: {target_has_partial_data}",
        "",
        "> Experimental estimates only. These are not live prices or guaranteed market prices.",
        "",
        "| Series | Forecast | Model | Historical MAE | Reference range* |",
        "|---|---:|---|---:|---:|",
    ]

    for item in forecast_records:
        band = item["historical_mae_reference_band"]
        markdown.append(
            f"| {item['series']} | {item['forecast_price']:.2f} | "
            f"{item['selected_model_label']} | "
            f"{item['backtest_metrics']['mae']:.2f} | "
            f"{band['lower']:.2f}–{band['upper']:.2f} |"
        )

    markdown.extend([
        "",
        "*Reference range is forecast ± historical MAE. It is not a statistical prediction interval.",
        "",
        "## Skipped series",
        "",
    ])
    if skipped:
        for item in skipped:
            markdown.append(f"- **{item['series']}**: {item['reason']}")
    else:
        markdown.append("- None")

    markdown.extend(["", "## Limitations", ""])
    markdown.extend(f"- {item}" for item in result["limitations"])
    markdown.append("")

    json_temp = json_path.with_suffix(".json.tmp")
    md_temp = md_path.with_suffix(".md.tmp")
    json_temp.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    md_temp.write_text("\n".join(markdown), encoding="utf-8")
    json_temp.replace(json_path)
    md_temp.replace(md_path)

    print("=" * 76)
    print("KRUSHIK AI — EXPERIMENTAL MONTHLY FORECAST")
    print("=" * 76)
    print("Latest completed month:", latest_completed)
    print("Target month:", target)
    print("Partial target data excluded:", target_has_partial_data)
    print("Forecasts generated:", len(forecast_records))
    print("Series skipped:", len(skipped))
    print("\nFORECASTS — Rs./Quintal")
    for item in forecast_records:
        print(
            f"{item['series']}: {item['forecast_price']:.2f}"
            f" | {item['selected_model_label']}"
            f" | historical MAE {item['backtest_metrics']['mae']:.2f}"
        )
    for item in skipped:
        print(f"SKIPPED {item['series']}: {item['reason']}")

    print("\nJSON:", json_path.relative_to(ROOT))
    print("Markdown:", md_path.relative_to(ROOT))
    print("\nDRY-RUN FORECAST COMPLETE.")
    print("No database, API, source archive, collector or app changes.")
    print("Forecasts are experimental and not production approved.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"FORECAST GENERATION FAILED: {exc}")
