#!/usr/bin/env python3
"""Separate, source-faithful AGMARKNET 2.0 daily price archive."""

import argparse
import hashlib
import json
import math
import os
import re
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DAILY_DIR = ROOT / "data/market-intelligence/daily"
ARCHIVE = DAILY_DIR / "agmarknet_daily_prices.jsonl"
RAW_DIR = DAILY_DIR / "raw"

API_URL = (
    "https://api.agmarknet.gov.in/v1/"
    "prices-and-arrivals/market-price/lastweek"
    "?marketId=3274&stateId=16&commodityId=118&includeExcel=false"
)

MARKET = "APMC THIRTHAHALLI"
COMMODITY = "Arecanut(Betelnut/Supari)"
SOURCE = "AGMARKNET 2.0"
EXPECTED_UNIT = "Rs./Quintal"

HEADERS = {
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://agmarknet.gov.in",
    "Referer": "https://agmarknet.gov.in/",
    "User-Agent": "Mozilla/5.0 KRUSHIK-AI-Daily-Archive/1.0",
}

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MISSING_VALUES = {"NR", "NA", "N/A", "-"}


def log(message):
    print(
        f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] "
        f"{message}"
    )


def fetch_response():
    last_error = None

    for attempt in range(1, 6):
        try:
            log(f"Fetching AGMARKNET daily prices ({attempt}/5)")
            request = Request(API_URL, headers=HEADERS)

            with urlopen(request, timeout=90) as response:
                if response.status != 200:
                    raise RuntimeError(f"Unexpected HTTP status: {response.status}")
                raw = response.read()

            payload = json.loads(raw.decode("utf-8"))

            if not isinstance(payload, dict):
                raise ValueError("API response is not a JSON object")

            return raw, payload

        except (HTTPError, URLError, TimeoutError, OSError,
                ValueError, json.JSONDecodeError) as exc:
            last_error = exc
            log(f"Request failed: {type(exc).__name__}: {exc}")

            if attempt < 5:
                delay = attempt * 5
                log(f"Retrying in {delay} seconds")
                time.sleep(delay)

    raise RuntimeError(f"API request failed after five attempts: {last_error}")


def normalize(raw, payload):
    if payload.get("success") is not True:
        raise ValueError(f"API did not confirm success: {payload.get('message')}")

    columns = payload.get("columns")
    rows = payload.get("data")

    if not isinstance(columns, list) or not isinstance(rows, list):
        raise ValueError("API columns/data structure is missing or invalid")

    date_columns = [
        item.get("key")
        for item in columns
        if isinstance(item, dict)
        and isinstance(item.get("key"), str)
        and DATE_PATTERN.fullmatch(item["key"])
    ]

    if not date_columns:
        raise ValueError("No explicit YYYY-MM-DD date columns found")

    if len(date_columns) != len(set(date_columns)):
        raise ValueError("Duplicate date columns returned by API")

    if not rows:
        raise ValueError("API returned no variety rows; archive unchanged")

    fetched_at = datetime.now(timezone.utc).isoformat()
    raw_hash = hashlib.sha256(raw).hexdigest()
    normalized = []
    seen_keys = set()

    for row_index, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError(f"Malformed variety row at index {row_index}")

        label = row.get("variety")
        unit = row.get("unitOfPrice")

        if not isinstance(label, str) or " - " not in label:
            raise ValueError(f"Invalid market/variety label at row {row_index}")

        row_market, variety = label.split(" - ", 1)
        if row_market.strip().upper() != MARKET.upper():
            raise ValueError(f"Unexpected market in row: {label}")

        variety = variety.strip()
        if not variety:
            raise ValueError(f"Empty variety label at row {row_index}")

        if unit != EXPECTED_UNIT:
            raise ValueError(
                f"Unexpected or missing price unit for {label}: {unit!r}"
            )

        for date in date_columns:
            if date not in row:
                raise ValueError(f"Missing date field {date} for {label}")

            value = row[date]

            if isinstance(value, str) and value.strip().upper() in MISSING_VALUES:
                status = "not_reported"
                price = None
                raw_value = value
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                price = float(value)

                if not math.isfinite(price) or price <= 0:
                    raise ValueError(
                        f"Invalid/non-positive price for {label} on {date}: {value!r}"
                    )

                status = "reported"
                price = round(price, 4)
                raw_value = value
            else:
                raise ValueError(
                    f"Unrecognized price value for {label} on {date}: {value!r}"
                )

            key = (MARKET, COMMODITY, variety, date)
            if key in seen_keys:
                raise ValueError(f"Duplicate observation in API response: {key}")
            seen_keys.add(key)

            normalized.append({
                "schema_version": 1,
                "observation_type": "market_daily_variety_price",
                "observation_date": date,
                "period_status": "daily_source_report",
                "market": MARKET,
                "commodity": COMMODITY,
                "variety": variety,
                "price": price,
                "raw_value": raw_value,
                "price_status": status,
                "currency": "INR",
                "unit": unit,
                "source": SOURCE,
                "source_url": API_URL,
                "fetched_at": fetched_at,
                "raw_response_sha256": raw_hash,
            })

    return normalized, date_columns, raw_hash


def observation_key(record):
    return (
        record["market"],
        record["commodity"],
        record["variety"],
        record["observation_date"],
    )


def load_existing():
    existing = {}

    if not ARCHIVE.exists():
        return existing

    with ARCHIVE.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue

            try:
                record = json.loads(line)
                key = observation_key(record)
            except Exception as exc:
                raise ValueError(
                    f"Existing archive invalid at line {line_number}: {exc}"
                ) from exc

            if key in existing:
                raise ValueError(
                    f"Existing archive contains duplicate key at line {line_number}: {key}"
                )

            existing[key] = record

    return existing


def atomic_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)

    fd, temp_name = tempfile.mkstemp(
        prefix=f".{path.name}.",
        suffix=".tmp",
        dir=str(path.parent),
    )

    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())

        os.replace(temp_name, path)

    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def save_apply(raw, records, raw_hash):
    existing = load_existing()
    new_records = [
        record for record in records
        if observation_key(record) not in existing
    ]

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    raw_path = RAW_DIR / f"agmarknet_daily_{timestamp}_{raw_hash[:12]}.json"

    # Preserve the complete original API response.
    raw_content = json.dumps(
        json.loads(raw.decode("utf-8")),
        ensure_ascii=False,
        indent=2,
    ) + "\n"

    # Preserve an existing archive before appending to it.
    if new_records and ARCHIVE.exists():
        backup = ARCHIVE.with_name(
            ARCHIVE.name + f".backup_{timestamp}"
        )
        backup.write_bytes(ARCHIVE.read_bytes())
        log(f"Archive backup created: {backup.relative_to(ROOT)}")

    atomic_write(raw_path, raw_content)

    if new_records:
        old_content = ARCHIVE.read_text(encoding="utf-8") if ARCHIVE.exists() else ""
        if old_content and not old_content.endswith("\n"):
            old_content += "\n"

        appended = "".join(
            json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n"
            for record in new_records
        )
        atomic_write(ARCHIVE, old_content + appended)

    return len(existing), len(new_records), raw_path


def main():
    parser = argparse.ArgumentParser(
        description="Archive AGMARKNET Thirthahalli Arecanut daily prices."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Save raw response and append new observations to the daily archive.",
    )
    args = parser.parse_args()

    log("KRUSHIK AI daily AGMARKNET archive started")
    log(f"Mode: {'APPLY' if args.apply else 'DRY RUN'}")

    raw, payload = fetch_response()
    records, dates, raw_hash = normalize(raw, payload)

    reported = sum(r["price_status"] == "reported" for r in records)
    not_reported = sum(r["price_status"] == "not_reported" for r in records)
    varieties = sorted({r["variety"] for r in records})

    print("\n" + "=" * 68)
    print("DAILY ARCHIVE VALIDATION")
    print("=" * 68)
    print("API title:", payload.get("title"))
    print("Market:", MARKET)
    print("Commodity:", COMMODITY)
    print("Dates:", ", ".join(dates))
    print("Variety rows:", len(varieties))
    print("Normalized observations:", len(records))
    print("Numeric reported prices:", reported)
    print("NR / not reported:", not_reported)
    print("Price unit:", EXPECTED_UNIT)
    print("Raw response SHA-256:", raw_hash)
    print("Varieties:", ", ".join(varieties))

    if reported + not_reported != len(records):
        raise RuntimeError("Observation count validation failed")

    if not args.apply:
        print("\nDRY RUN COMPLETE.")
        print("No files or database records were created or changed.")
        print("Run with --apply only when you approve archive creation.")
        return

    existing_count, added_count, raw_path = save_apply(raw, records, raw_hash)

    print("\nAPPLY COMPLETE.")
    print("Existing archive observations:", existing_count)
    print("New observations appended:", added_count)
    print("Duplicate observations skipped:", len(records) - added_count)
    print("Raw response saved:", raw_path.relative_to(ROOT))
    print("Normalized archive:", ARCHIVE.relative_to(ROOT))
    print("No database records or existing collectors were changed.")


if __name__ == "__main__":
    main()
