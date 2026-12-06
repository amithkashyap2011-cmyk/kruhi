from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent

ARCHIVE = (
    ROOT / "data/market-intelligence/monthly/"
    "agmarknet_monthly_prices.jsonl"
)

SNAPSHOTS = (
    ROOT / "data/market-intelligence/forecast-performance/"
    "forecast_snapshots.jsonl"
)

OUTPUT_DIR = (
    ROOT / "data/market-intelligence/forecast-monitoring"
)

EXPECTED_MARKET = "APMC THIRTHAHALLI"
EXPECTED_COMMODITY = "ARECANUT"
MINIMUM_PROSPECTIVE_OBSERVATIONS = 12

MODULE_NAME = "module_11_prospective_validation_monitor"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return utc_now().isoformat()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()

    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def normalize_text(value: Any) -> str:
    return " ".join(str(value or "").strip().upper().split())


def normalize_market(value: Any) -> str:
    return normalize_text(value)


def normalize_commodity(value: Any) -> str:
    value = normalize_text(value)

    if "ARECANUT" in value or "BETELNUT" in value:
        return "ARECANUT"

    return value


def normalize_series(value: Any) -> str:
    value = normalize_text(value)

    aliases = {
        "MARKET AVERAGE": "MARKET AVERAGE",
        "MARKET_AVERAGE": "MARKET AVERAGE",
        "AVERAGE": "MARKET AVERAGE",
        "BETTE": "BETTE",
        "EDI": "EDI",
        "GORABALU": "GORABALU",
        "OTHER": "OTHER",
        "RASHI": "RASHI",
        "SARAKU": "SARAKU",
        "SIPPEGOTU": "SIPPEGOTU",
        "CHURU": "CHURU",
    }

    return aliases.get(value, value)


def safe_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(number) or number <= 0:
        return None

    return number


def parse_timestamp(value: Any) -> str:
    if not value:
        return ""

    try:
        parsed = datetime.fromisoformat(
            str(value).replace("Z", "+00:00")
        )

        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)

        return parsed.astimezone(timezone.utc).isoformat()

    except (TypeError, ValueError):
        return ""


def read_jsonl(path: Path) -> tuple[list[dict], int]:
    records = []
    invalid = 0

    if not path.exists():
        raise FileNotFoundError(f"Required file missing: {path}")

    with path.open("r", encoding="utf-8") as file:
        for line_number, line in enumerate(file, 1):
            if not line.strip():
                continue

            try:
                item = json.loads(line)

                if isinstance(item, dict):
                    records.append(item)
                else:
                    invalid += 1

            except json.JSONDecodeError:
                invalid += 1

    return records, invalid


def eligible_actual(record: dict) -> dict | None:
    market = normalize_market(record.get("market"))
    commodity = normalize_commodity(record.get("commodity"))

    if market != EXPECTED_MARKET:
        return None

    if commodity != EXPECTED_COMMODITY:
        return None

    if record.get("period_status") != "complete":
        return None

    if record.get("price_status") != "reported":
        return None

    period = str(record.get("period", "")).strip()

    try:
        datetime.strptime(period, "%Y-%m")
    except ValueError:
        return None

    price = safe_number(record.get("price"))

    if price is None:
        return None

    # A null variety represents the market-wide average.
    raw_series = record.get("variety")

    if raw_series is None or not str(raw_series).strip():
        series = "MARKET AVERAGE"
    else:
        series = normalize_series(raw_series)

    if not series:
        return None

    return {
        "market": market,
        "commodity": commodity,
        "period": period,
        "series": series,
        "actual_price": price,
        "source": record.get("source"),
        "fetched_at": record.get("fetched_at"),
    }


def eligible_forecast(record: dict) -> dict | None:
    market = normalize_market(record.get("market"))
    commodity = normalize_commodity(record.get("commodity"))

    if market != EXPECTED_MARKET:
        return None

    if commodity != EXPECTED_COMMODITY:
        return None

    period = str(record.get("target_period", "")).strip()

    try:
        datetime.strptime(period, "%Y-%m")
    except ValueError:
        return None

    series = normalize_series(record.get("series"))
    price = safe_number(record.get("forecast_price"))

    if not series or price is None:
        return None

    latest_price = safe_number(
        record.get("latest_completed_price")
    )

    captured_at = parse_timestamp(record.get("captured_at"))

    return {
        "market": market,
        "commodity": commodity,
        "period": period,
        "series": series,
        "forecast_price": price,
        "latest_completed_price": latest_price,
        "forecast_run_id": str(
            record.get("forecast_run_id", "")
        ),
        "selected_model": str(
            record.get("selected_model", "unknown")
        ),
        "forecast_status": str(
            record.get("forecast_status", "unknown")
        ),
        "captured_at": captured_at,
    }


def latest_issuance(records: list[dict]) -> dict:
    return max(
        records,
        key=lambda item: (
            item.get("captured_at", ""),
            item.get("forecast_run_id", ""),
        ),
    )


def calculate_metrics(records: list[dict]) -> dict:
    if not records:
        return {
            "prospective_observation_count": 0,
            "mae": None,
            "rmse": None,
            "mape_percent": None,
            "bias": None,
            "direction_accuracy_percent": None,
        }

    errors = []
    absolute_percentage_errors = []
    direction_matches = []

    for item in records:
        actual = item["actual_price"]
        forecast = item["forecast_price"]

        error = forecast - actual
        errors.append(error)

        absolute_percentage_errors.append(
            abs(error) / actual * 100
        )

        baseline = item.get("latest_completed_price")

        if baseline is not None:
            actual_direction = actual - baseline
            forecast_direction = forecast - baseline

            if actual_direction == 0 and forecast_direction == 0:
                direction_matches.append(True)
            elif actual_direction * forecast_direction > 0:
                direction_matches.append(True)
            else:
                direction_matches.append(False)

    mae = statistics.mean(abs(error) for error in errors)

    rmse = math.sqrt(
        statistics.mean(error * error for error in errors)
    )

    bias = statistics.mean(errors)

    mape = statistics.mean(
        absolute_percentage_errors
    )

    direction_accuracy = None

    if direction_matches:
        direction_accuracy = (
            sum(direction_matches)
            / len(direction_matches)
            * 100
        )

    return {
        "prospective_observation_count": len(records),
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "mape_percent": round(mape, 4),
        "bias": round(bias, 4),
        "direction_accuracy_percent": (
            round(direction_accuracy, 2)
            if direction_accuracy is not None
            else None
        ),
    }


def build_report() -> dict:
    archive_before = sha256_file(ARCHIVE)
    snapshots_before = sha256_file(SNAPSHOTS)

    actual_raw, invalid_actual = read_jsonl(ARCHIVE)
    forecast_raw, invalid_forecasts = read_jsonl(SNAPSHOTS)

    actual_groups = defaultdict(list)

    for record in actual_raw:
        item = eligible_actual(record)

        if item:
            key = (
                item["market"],
                item["commodity"],
                item["period"],
                item["series"],
            )
            actual_groups[key].append(item)

    actual_index = {}
    conflicting_actuals = []

    for key, items in actual_groups.items():
        unique_prices = {
            round(item["actual_price"], 8)
            for item in items
        }

        if len(unique_prices) > 1:
            conflicting_actuals.append({
                "market": key[0],
                "commodity": key[1],
                "period": key[2],
                "series": key[3],
                "conflicting_prices": sorted(unique_prices),
                "record_count": len(items),
            })
            continue

        actual_index[key] = items[0]

    forecast_groups = defaultdict(list)
    rejected_forecasts = 0

    for record in forecast_raw:
        item = eligible_forecast(record)

        if item is None:
            rejected_forecasts += 1
            continue

        key = (
            item["market"],
            item["commodity"],
            item["period"],
            item["series"],
        )

        forecast_groups[key].append(item)

    canonical_forecasts = []

    for key, items in forecast_groups.items():
        canonical_forecasts.append(latest_issuance(items))

    canonical_forecasts.sort(
        key=lambda item: (
            item["series"],
            item["period"],
        )
    )

    matched = []
    pending = []

    for forecast in canonical_forecasts:
        key = (
            forecast["market"],
            forecast["commodity"],
            forecast["period"],
            forecast["series"],
        )

        actual = actual_index.get(key)

        if actual is None:
            pending.append({
                "series": forecast["series"],
                "target_period": forecast["period"],
                "forecast_price": forecast["forecast_price"],
                "forecast_run_id": forecast["forecast_run_id"],
                "selected_model": forecast["selected_model"],
                "reason": (
                    "conflicting_actual_prices"
                    if any(
                        item["period"] == forecast["period"]
                        and item["series"] == forecast["series"]
                        for item in conflicting_actuals
                    )
                    else "awaiting_matching_complete_actual"
                ),
            })
            continue

        matched.append({
            "series": forecast["series"],
            "target_period": forecast["period"],
            "forecast_price": forecast["forecast_price"],
            "actual_price": actual["actual_price"],
            "latest_completed_price": (
                forecast["latest_completed_price"]
            ),
            "forecast_run_id": forecast["forecast_run_id"],
            "selected_model": forecast["selected_model"],
            "forecast_status": forecast["forecast_status"],
            "actual_source": actual.get("source"),
            "actual_fetched_at": actual.get("fetched_at"),
        })

    by_series = defaultdict(list)
    by_model = defaultdict(list)

    for item in matched:
        by_series[item["series"]].append(item)

        model_key = (
            item["series"],
            item["selected_model"],
        )
        by_model[model_key].append(item)

    all_series = sorted(
        set(by_series)
        | {item["series"] for item in canonical_forecasts}
    )

    series_metrics = {}

    for series in all_series:
        observations = by_series.get(series, [])
        metrics = calculate_metrics(observations)
        count = metrics["prospective_observation_count"]

        if count >= MINIMUM_PROSPECTIVE_OBSERVATIONS:
            status = "preliminary_prospective_evidence"
        elif count > 0:
            status = "insufficient_evidence"
        else:
            status = "awaiting_prospective_actuals"

        series_metrics[series] = {
            "evidence_status": status,
            **metrics,
            "minimum_required_observations": (
                MINIMUM_PROSPECTIVE_OBSERVATIONS
            ),
            "observations_remaining": max(
                0,
                MINIMUM_PROSPECTIVE_OBSERVATIONS - count,
            ),
            "production_approved": False,
        }

    model_metrics = {}

    for (series, model), observations in sorted(by_model.items()):
        key = f"{series}::{model}"

        model_metrics[key] = {
            "series": series,
            "model": model,
            **calculate_metrics(observations),
            "production_approved": False,
        }

    archive_after = sha256_file(ARCHIVE)
    snapshots_after = sha256_file(SNAPSHOTS)

    integrity_ok = (
        archive_before == archive_after
        and snapshots_before == snapshots_after
    )

    generated = utc_now()
    timestamp = generated.strftime("%Y%m%dT%H%M%SZ")

    return {
        "schema_version": 1,
        "module": MODULE_NAME,
        "report_type": "automated_prospective_validation_monitor",
        "generated_at_utc": generated.isoformat(),
        "status": (
            "completed"
            if integrity_ok
            else "integrity_check_failed"
        ),
        "mode": "dry_run",
        "market": EXPECTED_MARKET,
        "commodity": EXPECTED_COMMODITY,
        "unit": "Rs./Quintal",
        "minimum_prospective_observations": (
            MINIMUM_PROSPECTIVE_OBSERVATIONS
        ),
        "production_approved": False,
        "automatic_model_promotion": False,
        "farmer_facing_release_authorized": False,
        "source_integrity": {
            "archive_path": str(ARCHIVE.relative_to(ROOT)),
            "snapshots_path": str(SNAPSHOTS.relative_to(ROOT)),
            "archive_sha256_before": archive_before,
            "archive_sha256_after": archive_after,
            "snapshots_sha256_before": snapshots_before,
            "snapshots_sha256_after": snapshots_after,
            "archive_unchanged": archive_before == archive_after,
            "snapshots_unchanged": (
                snapshots_before == snapshots_after
            ),
            "integrity_check_passed": integrity_ok,
        },
        "counts": {
            "archive_records_read": len(actual_raw),
            "eligible_actual_records": sum(
                len(items) for items in actual_groups.values()
            ),
            "unique_actual_keys": len(actual_index),
            "conflicting_actual_groups": len(conflicting_actuals),
            "invalid_archive_json_lines": invalid_actual,
            "forecast_snapshot_records_read": len(forecast_raw),
            "canonical_forecasts": len(canonical_forecasts),
            "duplicate_issuances_not_double_counted": (
                sum(len(items) - 1 for items in forecast_groups.values())
            ),
            "rejected_forecasts": rejected_forecasts,
            "invalid_snapshot_json_lines": invalid_forecasts,
            "matched_prospective_outcomes": len(matched),
            "pending_forecasts": len(pending),
            "series_assessed": len(series_metrics),
            "series_reaching_preliminary_threshold": sum(
                1 for item in series_metrics.values()
                if item["evidence_status"]
                == "preliminary_prospective_evidence"
            ),
        },
        "series_metrics": series_metrics,
        "model_metrics": model_metrics,
        "matched_evidence": matched,
        "pending_forecasts": pending,
        "conflicting_actuals": conflicting_actuals,
        "limitations": [
            "This module monitors prospective evidence only.",
            "Historical backtests are not prospective outcomes.",
            "Only complete, reported, positive actual prices are eligible.",
            "Partial periods and invalid records are excluded.",
            "Conflicting actual prices are not matched.",
            "Duplicate forecast issuances for the same series and target period are not counted twice; the latest issuance is used.",
            "Direction accuracy compares forecast and actual movement against the forecast's latest completed price.",
            "Twelve observations indicate preliminary evidence only, not production approval.",
            "No automatic model promotion or production approval is permitted.",
            "No farmer-facing release is authorized by this module.",
        ],
        "report_id": f"module-11-{timestamp}",
    }


def write_reports(report: dict) -> tuple[Path, Path]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.fromisoformat(
        report["generated_at_utc"]
    ).strftime("%Y%m%dT%H%M%SZ")

    json_path = OUTPUT_DIR / (
        f"prospective_validation_{timestamp}.json"
    )
    markdown_path = OUTPUT_DIR / (
        f"prospective_validation_{timestamp}.md"
    )

    saved_report = dict(report)
    saved_report["mode"] = "write"

    json_path.write_text(
        json.dumps(
            saved_report,
            indent=2,
            ensure_ascii=False,
            allow_nan=False,
        ) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# KRUSHIK AI — Module 11",
        "",
        "## Automated Prospective Validation Monitor",
        "",
        f"- Generated: {report['generated_at_utc']}",
        f"- Market: {report['market']}",
        f"- Commodity: {report['commodity']}",
        f"- Status: {report['status']}",
        "- Production approved: NO",
        "- Automatic model promotion: NO",
        "- Farmer-facing release: NO",
        "",
        "## Monitoring Summary",
        "",
    ]

    for key, value in report["counts"].items():
        lines.append(f"- {key}: {value}")

    lines.extend([
        "",
        "## Series Evidence",
        "",
        "| Series | Prospective observations | MAE | MAPE % | Evidence status |",
        "|---|---:|---:|---:|---|",
    ])

    for series, item in report["series_metrics"].items():
        mae = item["mae"]
        mape = item["mape_percent"]

        lines.append(
            f"| {series} | "
            f"{item['prospective_observation_count']} | "
            f"{mae if mae is not None else 'N/A'} | "
            f"{mape if mape is not None else 'N/A'} | "
            f"{item['evidence_status']} |"
        )

    lines.extend([
        "",
        "## Safety Decision",
        "",
        "**Production approval: NO**",
        "",
        "**Automatic model promotion: NO**",
        "",
        "**Farmer-facing release: NO**",
        "",
        "## Limitations",
        "",
    ])

    for limitation in report["limitations"]:
        lines.append(f"- {limitation}")

    markdown_path.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    return json_path, markdown_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "KRUSHIK AI Module 11: "
            "Automated Prospective Validation Monitor"
        )
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save timestamped JSON and Markdown reports.",
    )

    args = parser.parse_args()

    print("=" * 72)
    print("KRUSHIK AI — MODULE 11")
    print("AUTOMATED PROSPECTIVE VALIDATION MONITOR")
    print("=" * 72)

    print("MODE:", "WRITE" if args.write else "DRY RUN")

    try:
        report = build_report()

        print("\nMONITORING SUMMARY")
        print("-" * 72)

        for key, value in report["counts"].items():
            print(f"{key}: {value}")

        print("\nSERIES EVIDENCE")
        print("-" * 72)

        for series, item in report["series_metrics"].items():
            print(
                f"{series}: "
                f"{item['evidence_status']} | "
                f"prospective_n="
                f"{item['prospective_observation_count']} | "
                f"remaining="
                f"{item['observations_remaining']}"
            )

        print("\nSAFETY")
        print("-" * 72)
        print("PRODUCTION APPROVED: NO")
        print("AUTOMATIC MODEL PROMOTION: NO")
        print("FARMER-FACING RELEASE: NO")

        if report["status"] != "completed":
            raise RuntimeError(
                "Source integrity check failed. "
                "Reports will not be saved."
            )

        if args.write:
            json_path, markdown_path = write_reports(report)

            print("\nREPORTS SAVED")
            print("JSON:", json_path.relative_to(ROOT))
            print("Markdown:", markdown_path.relative_to(ROOT))
        else:
            print("\nDRY RUN: No files were modified.")
            print("Use --write to save Module 11 reports.")

        print("\nMODULE STATUS: SUCCESS")
        print("EXIT CODE: 0")
        return 0

    except Exception as exc:
        print("\nMODULE STATUS: FAILED")
        print("FAIL-CLOSED: No release authorized")
        print("ERROR:", str(exc))
        print("EXIT CODE: 1")
        return 1


if __name__ == "__main__":
    sys.exit(main())
