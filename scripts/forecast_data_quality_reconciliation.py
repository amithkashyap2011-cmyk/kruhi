#!/usr/bin/env python3

"""
KRUSHIK AI — MODULE 8
Forecast Data Quality & Actual Price Reconciliation

Read-only by default.
Use --write to save JSON and Markdown reports.

Does not modify:
- Monthly source archive
- Forecast files
- Forecast snapshots
- Actual outcome records
- Database
- API
- Collectors
"""

import argparse
import hashlib
import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

ARCHIVE = (
    ROOT
    / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"
)

FORECAST_DIR = ROOT / "data/market-intelligence/forecasts"

SNAPSHOT_FILE = (
    ROOT
    / "data/market-intelligence/forecast-performance/forecast_snapshots.jsonl"
)

OUTCOME_FILE = (
    ROOT
    / "data/market-intelligence/forecast-performance/actual_outcomes.jsonl"
)

OUTPUT_DIR = (
    ROOT
    / "data/market-intelligence/data-quality"
)

EXPECTED_MARKET = "APMC THIRTHAHALLI"
EXPECTED_COMMODITY = "ARECANUT"

EXPECTED_SERIES = {
    "BETTE",
    "CHURU",
    "EDI",
    "GORABALU",
    "MARKET AVERAGE",
    "OTHER",
    "RASHI",
    "SARAKU",
    "SIPPEGOTU",
}


def utc_now():
    return datetime.now(timezone.utc)


def timestamp():
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def sha256(path):
    digest = hashlib.sha256()

    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def normalize(value):
    return " ".join(str(value or "").strip().upper().split())


def normalize_commodity(value):
    value = normalize(value)

    if "(" in value:
        value = value.split("(", 1)[0].strip()

    return value


def normalize_series(record):
    observation_type = normalize(record.get("observation_type"))

    if observation_type == "MARKET_MONTHLY_AVERAGE":
        return "MARKET AVERAGE"

    return normalize(record.get("variety"))


def parse_period(record):
    period = record.get("period")

    if isinstance(period, str):
        try:
            year, month = period.split("-")
            year = int(year)
            month = int(month)

            if 1 <= month <= 12:
                return year, month

        except (ValueError, TypeError):
            pass

    try:
        year = int(record.get("year"))
        month = int(record.get("month"))

        if 1 <= month <= 12:
            return year, month

    except (ValueError, TypeError):
        pass

    return None


def period_index(year, month):
    return year * 12 + month - 1


def period_from_index(index):
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def read_jsonl(path):
    records = []
    errors = []

    if not path.exists():
        return records, errors

    with path.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            try:
                item = json.loads(line)

                if not isinstance(item, dict):
                    raise ValueError("Record is not a JSON object")

                records.append(item)

            except Exception as exc:
                errors.append({
                    "line": line_number,
                    "error": str(exc),
                })

    return records, errors


def valid_price(value):
    if isinstance(value, bool):
        return False

    try:
        number = float(value)
    except (TypeError, ValueError):
        return False

    return math.isfinite(number) and number > 0


def load_forecasts():
    forecasts = []
    errors = []

    if not FORECAST_DIR.exists():
        return forecasts, errors

    for path in sorted(FORECAST_DIR.glob("monthly_forecast_*.json")):
        try:
            with path.open("r", encoding="utf-8") as handle:
                data = json.load(handle)

            market = normalize(data.get("market"))
            commodity = normalize_commodity(data.get("commodity"))

            entries = data.get("series")

            if not isinstance(entries, list):
                entries = data.get("forecasts")

            if not isinstance(entries, list):
                errors.append({
                    "file": path.name,
                    "error": "No supported forecast list",
                })
                continue

            for entry in entries:
                if not isinstance(entry, dict):
                    continue

                series = normalize(
                    entry.get("variety")
                    or entry.get("series")
                    or entry.get("name")
                )

                target = (
                    entry.get("targetPeriod")
                    or entry.get("target_period")
                    or entry.get("targetMonth")
                    or entry.get("target_month")
                )

                forecast_price = (
                    entry.get("forecastPrice")
                    if "forecastPrice" in entry
                    else entry.get("forecast_price")
                )

                if target is None:
                    continue

                forecasts.append({
                    "file": path.name,
                    "market": market,
                    "commodity": commodity,
                    "series": series,
                    "target_period": str(target),
                    "forecast_price": forecast_price,
                    "forecast_run_id": (
                        data.get("forecastRunId")
                        or data.get("forecast_run_id")
                        or path.stem
                    ),
                })

        except Exception as exc:
            errors.append({
                "file": path.name,
                "error": str(exc),
            })

    return forecasts, errors


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI Module 8 data quality and reconciliation"
    )

    parser.add_argument(
        "--write",
        action="store_true",
        help="Save JSON and Markdown reports",
    )

    args = parser.parse_args()

    print("=" * 76)
    print("KRUSHIK AI — MODULE 8")
    print("FORECAST DATA QUALITY & ACTUAL PRICE RECONCILIATION")
    print("=" * 76)

    print("PROJECT:", ROOT)
    print("MODE:", "WRITE" if args.write else "DRY RUN")
    print("ARCHIVE:", ARCHIVE)

    if not ARCHIVE.exists():
        print("\nERROR: Monthly archive does not exist.")
        return 1

    archive_hash_before = sha256(ARCHIVE)

    records, archive_errors = read_jsonl(ARCHIVE)

    print("\nARCHIVE RECORDS:", len(records))
    print("INVALID JSON LINES:", len(archive_errors))
    print("ARCHIVE SHA256:", archive_hash_before)

    if not records:
        print("ERROR: No usable archive records.")
        return 1

    issues = []
    warnings = []

    def add_issue(category, detail, severity="warning"):
        item = {
            "category": category,
            "detail": detail,
            "severity": severity,
        }

        if severity == "error":
            issues.append(item)
        else:
            warnings.append(item)

    for error in archive_errors:
        add_issue(
            "invalid_json",
            f"Archive line {error['line']}: {error['error']}",
            "error",
        )

    valid_records = []
    duplicate_groups = defaultdict(list)
    series_periods = defaultdict(dict)
    series_indices = defaultdict(list)

    price_missing = 0
    price_invalid = 0
    partial_records = 0
    complete_records = 0
    unknown_status_records = 0
    unknown_series_records = 0
    invalid_period_records = 0
    unsupported_type_records = 0

    fetched_dates = []

    for position, record in enumerate(records, 1):

        observation_type = normalize(record.get("observation_type"))

        if observation_type not in {
            "MARKET_MONTHLY_AVERAGE",
            "VARIETY_MONTHLY_AVERAGE",
        }:
            unsupported_type_records += 1
            add_issue(
                "unsupported_observation_type",
                f"Record {position}: {observation_type or 'missing'}",
            )
            continue

        market = normalize(record.get("market"))
        commodity = normalize_commodity(record.get("commodity"))
        series = normalize_series(record)

        if market != EXPECTED_MARKET:
            add_issue(
                "unexpected_market",
                f"Record {position}: {market}",
            )

        if commodity != EXPECTED_COMMODITY:
            add_issue(
                "unexpected_commodity",
                f"Record {position}: {commodity}",
            )

        if not series:
            unknown_series_records += 1
            add_issue(
                "missing_series",
                f"Record {position}: series name missing",
                "error",
            )
            continue

        if series not in EXPECTED_SERIES:
            unknown_series_records += 1
            add_issue(
                "unexpected_series",
                f"Record {position}: {series}",
            )

        period_parts = parse_period(record)

        if period_parts is None:
            invalid_period_records += 1
            add_issue(
                "invalid_period",
                f"Record {position}: invalid year/month/period",
                "error",
            )
            continue

        year, month = period_parts
        period = f"{year:04d}-{month:02d}"

        if record.get("period") and record["period"] != period:
            add_issue(
                "period_field_mismatch",
                f"Record {position}: period={record['period']}, calculated={period}",
            )

        period_status = normalize(record.get("period_status"))
        price_status = normalize(record.get("price_status"))

        if period_status == "COMPLETE":
            complete_records += 1
        elif period_status == "PARTIAL":
            partial_records += 1
        else:
            unknown_status_records += 1
            add_issue(
                "unknown_period_status",
                f"Record {position} ({series}, {period}): {period_status or 'missing'}",
            )

        price = record.get("price")

        if price_status in {"MISSING", "NOT_REPORTED", "NR"}:
            price_missing += 1
        elif not valid_price(price):
            price_invalid += 1
            add_issue(
                "invalid_price",
                f"Record {position} ({series}, {period}): price={price!r}",
                "error",
            )

        if price_status == "REPORTED" and not valid_price(price):
            add_issue(
                "reported_price_invalid",
                f"Record {position} ({series}, {period}): reported but unusable",
                "error",
            )

        fetched_at = record.get("fetched_at")

        if fetched_at:
            try:
                parsed = datetime.fromisoformat(
                    str(fetched_at).replace("Z", "+00:00")
                )

                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)

                fetched_dates.append(parsed.astimezone(timezone.utc))

            except ValueError:
                add_issue(
                    "invalid_fetch_timestamp",
                    f"Record {position}: {fetched_at}",
                )

        key = (
            market,
            commodity,
            series,
            period,
        )

        duplicate_groups[key].append(record)

        valid_records.append({
            "market": market,
            "commodity": commodity,
            "series": series,
            "period": period,
            "period_status": period_status,
            "price_status": price_status,
            "price": price,
            "source": record.get("source"),
        })

    # Detect duplicate and conflicting observations.

    duplicate_count = 0
    conflicting_count = 0

    for key, group in duplicate_groups.items():
        if len(group) <= 1:
            continue

        duplicate_count += len(group) - 1

        usable_prices = {
            round(float(item["price"]), 8)
            for item in group
            if valid_price(item.get("price"))
        }

        if len(usable_prices) > 1:
            conflicting_count += 1

            add_issue(
                "conflicting_duplicate",
                f"{key}: prices={sorted(usable_prices)}",
                "error",
            )
        else:
            add_issue(
                "duplicate_observation",
                f"{key}: {len(group)} records",
            )

    # Build complete, reported monthly series.

    for record in valid_records:

        if (
            record["period_status"] != "COMPLETE"
            or record["price_status"] != "REPORTED"
            or not valid_price(record["price"])
        ):
            continue

        year, month = map(int, record["period"].split("-"))
        index = period_index(year, month)

        series = record["series"]

        series_periods[series][record["period"]] = float(record["price"])
        series_indices[series].append(index)

    gaps_by_series = {}

    for series in sorted(EXPECTED_SERIES):

        indices = sorted(set(series_indices.get(series, [])))

        if len(indices) < 2:
            gaps_by_series[series] = {
                "observations": len(indices),
                "missing_months": [],
            }
            continue

        missing = []

        for index in range(indices[0], indices[-1] + 1):
            if index not in indices:
                missing.append(period_from_index(index))

        gaps_by_series[series] = {
            "observations": len(indices),
            "first_period": period_from_index(indices[0]),
            "last_period": period_from_index(indices[-1]),
            "missing_months": missing,
        }

        if missing:
            add_issue(
                "historical_month_gap",
                f"{series}: {', '.join(missing)}",
            )

    # Forecast and actual outcome reconciliation.

    forecasts, forecast_errors = load_forecasts()

    for error in forecast_errors:
        add_issue(
            "forecast_file_error",
            f"{error['file']}: {error['error']}",
        )

    forecast_keys = set()
    forecast_invalid_prices = 0

    for forecast in forecasts:

        key = (
            forecast["market"],
            forecast["commodity"],
            forecast["series"],
            forecast["target_period"],
        )

        forecast_keys.add(key)

        if not valid_price(forecast["forecast_price"]):
            forecast_invalid_prices += 1

            add_issue(
                "invalid_forecast_price",
                f"{forecast['file']} / {forecast['series']} / "
                f"{forecast['target_period']}",
                "error",
            )

    actual_records, outcome_errors = read_jsonl(OUTCOME_FILE)

    for error in outcome_errors:
        add_issue(
            "actual_outcome_json_error",
            f"Line {error['line']}: {error['error']}",
            "error",
        )

    snapshot_records, snapshot_errors = read_jsonl(SNAPSHOT_FILE)

    for error in snapshot_errors:
        add_issue(
            "snapshot_json_error",
            f"Line {error['line']}: {error['error']}",
            "error",
        )

    actual_keys = set()
    actual_conflicts = 0
    actual_partial_exclusions = 0

    # Build authoritative actuals from complete, reported archive records.

    archive_actuals = defaultdict(set)

    for record in valid_records:

        if (
            record["period_status"] != "COMPLETE"
            or record["price_status"] != "REPORTED"
            or not valid_price(record["price"])
        ):
            if record["period_status"] == "PARTIAL":
                actual_partial_exclusions += 1

            continue

        key = (
            record["market"],
            record["commodity"],
            record["series"],
            record["period"],
        )

        archive_actuals[key].add(round(float(record["price"]), 8))

    for key, prices in archive_actuals.items():

        if len(prices) > 1:
            actual_conflicts += 1
            continue

        actual_keys.add(key)

    matched = forecast_keys & actual_keys
    unmatched_forecasts = forecast_keys - actual_keys

    # Only matching completed archive actuals count as prospective availability.
    # Historical forecasts that target an already completed period are not
    # automatically scored here; scoring remains the tracker’s responsibility.

    pending_targets = sorted({
        key[3]
        for key in unmatched_forecasts
    })

    # Data freshness.

    latest_fetch = max(fetched_dates) if fetched_dates else None

    if latest_fetch:
        age_hours = (
            utc_now() - latest_fetch
        ).total_seconds() / 3600

        age_hours = round(age_hours, 2)
    else:
        age_hours = None

    # Archive integrity.

    archive_hash_after = sha256(ARCHIVE)

    archive_unchanged = (
        archive_hash_before == archive_hash_after
    )

    if not archive_unchanged:
        add_issue(
            "archive_changed_during_audit",
            "Monthly archive hash changed during analysis",
            "error",
        )

    # Summary and report.

    total = len(records)

    error_count = sum(
        1 for item in issues
        if item["severity"] == "error"
    )

    warning_count = len(warnings)

    if error_count:
        status = "DATA_QUALITY_ISSUES_FOUND"
    elif warning_count:
        status = "PASSED_WITH_WARNINGS"
    else:
        status = "PASSED"

    report = {
        "reportType": "forecast_data_quality_reconciliation",
        "module": 8,
        "generatedAtUtc": utc_now().isoformat(),
        "status": status,
        "mode": "write" if args.write else "dry_run",
        "market": EXPECTED_MARKET,
        "commodity": "Arecanut",
        "archive": str(ARCHIVE.relative_to(ROOT)),
        "archiveSha256": archive_hash_after,
        "archiveUnchangedDuringAudit": archive_unchanged,
        "summary": {
            "totalArchiveRecords": total,
            "validJsonRecords": len(records) - len(archive_errors),
            "invalidJsonLines": len(archive_errors),
            "completeRecords": complete_records,
            "partialRecords": partial_records,
            "missingPriceRecords": price_missing,
            "invalidPriceRecords": price_invalid,
            "invalidPeriodRecords": invalid_period_records,
            "unknownPeriodStatusRecords": unknown_status_records,
            "unsupportedObservationTypes": unsupported_type_records,
            "unknownSeriesRecords": unknown_series_records,
            "duplicateRecords": duplicate_count,
            "conflictingDuplicateGroups": conflicting_count,
            "historicalSeriesCount": len(series_periods),
            "forecastFilesDiscovered": len({
                item["file"] for item in forecasts
            }),
            "forecastRecordsDiscovered": len(forecasts),
            "invalidForecastPrices": forecast_invalid_prices,
            "forecastSnapshotRecords": len(snapshot_records),
            "actualOutcomeRecords": len(actual_records),
            "uniqueForecastKeys": len(forecast_keys),
            "matchedCompletedActualKeys": len(matched),
            "unmatchedForecastKeys": len(unmatched_forecasts),
            "partialActualRecordsExcluded": actual_partial_exclusions,
            "conflictingActualGroups": actual_conflicts,
            "issueCount": error_count,
            "warningCount": warning_count,
        },
        "sourceFreshness": {
            "latestFetchedAtUtc": (
                latest_fetch.isoformat() if latest_fetch else None
            ),
            "ageHours": age_hours,
        },
        "historicalGapsBySeries": gaps_by_series,
        "unmatchedForecastTargetPeriods": pending_targets,
        "issues": issues,
        "warnings": warnings,
        "limitations": [
            "This module does not approve forecasts or models.",
            "This module does not alter source archives or forecast records.",
            "Only complete, reported, positive finite archive prices are treated as eligible actuals.",
            "Partial periods are excluded from completed actual reconciliation.",
            "Forecast-to-actual key matching is not a substitute for prospective scoring.",
            "The Forecast Performance Tracker remains responsible for immutable outcome scoring.",
            "Source freshness measures the latest fetched_at timestamp in this archive.",
        ],
    }

    print("\n" + "=" * 76)
    print("DATA QUALITY SUMMARY")
    print("=" * 76)

    for key, value in report["summary"].items():
        print(f"{key}: {value}")

    print("\nSOURCE FRESHNESS")
    print("Latest fetch:", report["sourceFreshness"]["latestFetchedAtUtc"])
    print("Age hours:", age_hours)

    print("\nHISTORICAL MONTH GAPS")

    for series, details in gaps_by_series.items():
        print(
            f"{series}: observations={details['observations']} "
            f"missing={details['missing_months']}"
        )

    print("\nDATA QUALITY STATUS:", status)
    print("ARCHIVE UNCHANGED:", archive_unchanged)

    if issues:
        print("\nERRORS")

        for item in issues:
            print("-", item["category"], ":", item["detail"])

    if warnings:
        print("\nWARNINGS")

        for item in warnings:
            print("-", item["category"], ":", item["detail"])

    if args.write:

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

        run_id = timestamp()

        json_path = (
            OUTPUT_DIR
            / f"data_quality_reconciliation_{run_id}.json"
        )

        markdown_path = (
            OUTPUT_DIR
            / f"data_quality_reconciliation_{run_id}.md"
        )

        report["reportId"] = run_id

        with json_path.open("w", encoding="utf-8") as handle:
            json.dump(
                report,
                handle,
                indent=2,
                ensure_ascii=False,
            )
            handle.write("\n")

        lines = [
            "# KRUSHIK AI — Module 8",
            "",
            "## Forecast Data Quality & Actual Price Reconciliation",
            "",
            f"- Generated: {report['generatedAtUtc']}",
            f"- Status: **{status}**",
            f"- Market: {EXPECTED_MARKET}",
            "- Commodity: Arecanut",
            f"- Archive SHA256: `{archive_hash_after}`",
            f"- Archive unchanged: **{archive_unchanged}**",
            "",
            "## Summary",
            "",
            "| Metric | Result |",
            "|---|---:|",
        ]

        for key, value in report["summary"].items():
            lines.append(f"| {key} | {value} |")

        lines.extend([
            "",
            "## Source Freshness",
            "",
            f"- Latest fetch: {report['sourceFreshness']['latestFetchedAtUtc']}",
            f"- Age in hours: {age_hours}",
            "",
            "## Historical Gaps",
            "",
            "| Series | Observations | Missing Months |",
            "|---|---:|---|",
        ])

        for series, details in gaps_by_series.items():
            missing = ", ".join(details["missing_months"]) or "None"

            lines.append(
                f"| {series} | {details['observations']} | {missing} |"
            )

        lines.extend([
            "",
            "## Errors",
            "",
        ])

        if issues:
            for item in issues:
                lines.append(
                    f"- **{item['category']}**: {item['detail']}"
                )
        else:
            lines.append("No errors detected.")

        lines.extend([
            "",
            "## Warnings",
            "",
        ])

        if warnings:
            for item in warnings:
                lines.append(
                    f"- **{item['category']}**: {item['detail']}"
                )
        else:
            lines.append("No warnings.")

        lines.extend([
            "",
            "## Limitations",
            "",
        ])

        for limitation in report["limitations"]:
            lines.append(f"- {limitation}")

        with markdown_path.open("w", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")

        print("\nREPORTS SAVED")
        print("JSON:", json_path.relative_to(ROOT))
        print("Markdown:", markdown_path.relative_to(ROOT))

    else:
        print("\nDRY RUN: No reports or project data were modified.")
        print("Use --write to save the reports.")

    print("\nMODULE STATUS: SUCCESS")
    print("EXIT CODE: 0")

    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrupted.")
        sys.exit(130)
    except Exception as exc:
        print("\nMODULE ERROR:", str(exc))
        sys.exit(1)
