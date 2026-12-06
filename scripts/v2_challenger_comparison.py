import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

FORECAST_DIR = ROOT / "data/market-intelligence/forecasts"
CHALLENGER_DIR = ROOT / "data/market-intelligence/challenger-backtests"
OUTPUT_DIR = ROOT / "data/market-intelligence/model-comparisons"


def latest_file(directory, pattern):
    files = sorted(directory.glob(pattern))
    if not files:
        raise FileNotFoundError(
            f"No files matching {pattern} in {directory}"
        )
    return files[-1]


def read_json(path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def metric_value(metrics, key):
    value = metrics.get(key)
    return round(float(value), 2) if isinstance(value, (int, float)) else None


def markdown_report(report):
    lines = [
        "# KRUSHIK AI — V2 vs Challenger Comparison",
        "",
        "**RESEARCH ONLY — NO PRODUCTION MODEL PROMOTION**",
        "",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        f"- V2 forecast: `{report['v2_forecast_file']}`",
        f"- Challenger report: `{report['challenger_report_file']}`",
        f"- Archive SHA-256: `{report['archive_sha256']}`",
        "",
        "## Comparison policy",
        "",
        "- V2 method comes from the current saved V2 forecast.",
        "- Challenger method was selected using validation MAE only.",
        "- Both methods are compared using the same challenger holdout evaluation.",
        "- Holdout results are diagnostic only and are not used for model selection.",
        "",
        "## Series results",
        "",
        "| Series | V2 method | Challenger method | V2 holdout MAE | Challenger holdout MAE | Result |",
        "|---|---|---|---:|---:|---|",
    ]

    for item in report["series"]:
        lines.append(
            f"| {item['series']} "
            f"| {item['v2_method'] or 'Unavailable'} "
            f"| {item['challenger_method'] or 'Unavailable'} "
            f"| {item['v2_holdout_mae']} "
            f"| {item['challenger_holdout_mae']} "
            f"| {item['comparison_result']} |"
        )

    lines += [
        "",
        "## Summary",
        "",
        f"- Comparable series: {report['summary']['comparable_series']}",
        f"- Challenger lower holdout MAE: {report['summary']['challenger_better']}",
        f"- V2 lower holdout MAE: {report['summary']['v2_better']}",
        f"- Equal holdout MAE: {report['summary']['equal']}",
        f"- Not comparable: {report['summary']['not_comparable']}",
        "",
        "## Limitations",
        "",
    ]

    lines.extend(f"- {item}" for item in report["limitations"])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--write",
        action="store_true",
        help="Save comparison JSON and Markdown reports",
    )
    args = parser.parse_args()

    forecast_path = latest_file(
        FORECAST_DIR, "monthly_forecast_*.json"
    )
    challenger_path = latest_file(
        CHALLENGER_DIR, "challenger_backtest_*.json"
    )

    forecast = read_json(forecast_path)
    challenger = read_json(challenger_path)

    forecast_hash = forecast.get("archive_sha256")
    challenger_hash = challenger.get("archive_sha256")

    if not forecast_hash or not challenger_hash:
        raise SystemExit("ERROR: Archive SHA-256 missing from an input report.")

    if forecast_hash != challenger_hash:
        raise SystemExit(
            "ERROR: Archive SHA-256 mismatch. "
            "Regenerate reports against the same archive before comparing."
        )

    if forecast.get("market") != challenger.get("market"):
        raise SystemExit("ERROR: Market mismatch between input reports.")

    if forecast.get("commodity") != challenger.get("commodity"):
        raise SystemExit("ERROR: Commodity mismatch between input reports.")

    if challenger.get("report_type") != "independent_monthly_challenger_backtest":
        raise SystemExit("ERROR: Unexpected challenger report type.")

    if challenger.get("evaluation_policy", {}).get(
        "holdout_used_for_model_selection"
    ) is not False:
        raise SystemExit("ERROR: Challenger holdout policy is not safe.")

    v2_forecasts = forecast.get("forecasts", [])
    challenger_series = challenger.get("series", [])

    v2_by_series = {
        item.get("series"): item
        for item in v2_forecasts
        if item.get("series")
    }

    challenger_by_series = {
        item.get("series"): item
        for item in challenger_series
        if item.get("series")
    }

    results = []

    for name in sorted(set(v2_by_series) | set(challenger_by_series)):
        v2_item = v2_by_series.get(name)
        challenger_item = challenger_by_series.get(name)

        v2_method = (
            v2_item.get("selected_model") if v2_item else None
        )
        challenger_method = (
            challenger_item.get("selected_method_validation_only")
            if challenger_item else None
        )

        method_results = {
            item.get("method"): item
            for item in (challenger_item or {}).get("all_methods", [])
        }

        v2_method_result = method_results.get(v2_method)
        challenger_method_result = method_results.get(challenger_method)

        v2_holdout = (
            v2_method_result.get("holdout_diagnostic", {})
            if v2_method_result else {}
        )
        challenger_holdout = (
            challenger_method_result.get("holdout_diagnostic", {})
            if challenger_method_result else {}
        )

        v2_mae = metric_value(v2_holdout, "mae")
        challenger_mae = metric_value(challenger_holdout, "mae")

        if v2_method is None or challenger_method is None:
            comparison = "not_comparable_missing_method"
        elif v2_mae is None or challenger_mae is None:
            comparison = "not_comparable_missing_holdout_metrics"
        elif challenger_mae < v2_mae:
            comparison = "challenger_better_on_holdout"
        elif challenger_mae > v2_mae:
            comparison = "v2_better_on_holdout"
        else:
            comparison = "equal_holdout_mae"

        improvement = None
        if v2_mae is not None and challenger_mae is not None and v2_mae > 0:
            improvement = round(
                (v2_mae - challenger_mae) / v2_mae * 100, 2
            )

        results.append({
            "series": name,
            "v2_method": v2_method,
            "challenger_method": challenger_method,
            "v2_holdout_mae": v2_mae,
            "challenger_holdout_mae": challenger_mae,
            "challenger_mae_improvement_percent": improvement,
            "v2_holdout_metrics": v2_holdout or None,
            "challenger_holdout_metrics": challenger_holdout or None,
            "comparison_result": comparison,
        })

    comparable = [
        item for item in results
        if item["v2_holdout_mae"] is not None
        and item["challenger_holdout_mae"] is not None
    ]

    report = {
        "schema_version": "1.0",
        "report_type": "v2_vs_challenger_comparison",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "research_only_not_production_approved",
        "market": forecast.get("market"),
        "commodity": forecast.get("commodity"),
        "target_month": forecast.get("target_month"),
        "v2_forecast_file": str(forecast_path.relative_to(ROOT)),
        "challenger_report_file": str(challenger_path.relative_to(ROOT)),
        "archive_sha256": forecast_hash,
        "holdout_periods": challenger.get(
            "evaluation_policy", {}
        ).get("holdout_periods", []),
        "summary": {
            "series_assessed": len(results),
            "comparable_series": len(comparable),
            "challenger_better": sum(
                x["comparison_result"] == "challenger_better_on_holdout"
                for x in comparable
            ),
            "v2_better": sum(
                x["comparison_result"] == "v2_better_on_holdout"
                for x in comparable
            ),
            "equal": sum(
                x["comparison_result"] == "equal_holdout_mae"
                for x in comparable
            ),
            "not_comparable": len(results) - len(comparable),
        },
        "series": results,
        "limitations": [
            "Research comparison only; no production model promotion.",
            "Both methods are scored using the same challenger holdout evaluation.",
            "The challenger method was selected using validation MAE only.",
            "Holdout results are diagnostic and must not be used to select a model.",
            "The holdout contains only five monthly periods.",
            "The V2 forecast and challenger report must use the same archive hash.",
            "Historical performance does not guarantee future accuracy.",
            "This script does not modify forecasts, model selections, or source data.",
        ],
    }

    print("=" * 76)
    print("KRUSHIK AI — V2 VS CHALLENGER COMPARISON")
    print("=" * 76)
    print("MARKET:", report["market"])
    print("COMMODITY:", report["commodity"])
    print("V2 FORECAST:", forecast_path.name)
    print("CHALLENGER:", challenger_path.name)
    print("ARCHIVE HASH MATCH: YES")
    print("HOLDOUT:", ", ".join(report["holdout_periods"]))
    print("-" * 76)

    for item in results:
        print(
            f"{item['series']}: "
            f"V2={item['v2_method']} "
            f"(MAE={item['v2_holdout_mae']}) | "
            f"Challenger={item['challenger_method']} "
            f"(MAE={item['challenger_holdout_mae']}) | "
            f"{item['comparison_result']}"
        )

    print("-" * 76)
    print("SUMMARY:", json.dumps(report["summary"]))
    print("RESEARCH ONLY — NO PRODUCTION MODEL PROMOTION")

    if args.write:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        json_path = OUTPUT_DIR / f"v2_challenger_comparison_{stamp}.json"
        md_path = OUTPUT_DIR / f"v2_challenger_comparison_{stamp}.md"

        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        md_path.write_text(markdown_report(report) + "\n", encoding="utf-8")

        print("REPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", md_path.relative_to(ROOT))
    else:
        print("DRY RUN: no reports written.")
        print("Review the results before running with --write.")


if __name__ == "__main__":
    main()
