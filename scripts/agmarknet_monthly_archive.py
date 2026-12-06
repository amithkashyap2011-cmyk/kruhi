#!/usr/bin/env python3
"""Separate, idempotent AGMARKNET 2.0 monthly historical archive."""

import argparse
import json
import math
import re
import shutil
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/market-intelligence/monthly/agmarknet_monthly_prices.jsonl"

API_URL = (
    "https://api.agmarknet.gov.in/v1/"
    "price-trend/varietywise-prices-monthly"
)

MARKET = "APMC THIRTHAHALLI"
COMMODITY = "Arecanut(Betelnut/Supari)"
COMMODITY_ID = "118"
STATE_ID = "16"
DISTRICT_ID = "266"

HEADERS = {
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://agmarknet.gov.in",
    "Referer": "https://agmarknet.gov.in/",
    "User-Agent": "Mozilla/5.0 KRUSHIK-AI-Monthly-Archive/1.0",
}

MONTHS = [
    "january", "february", "march", "april",
    "may", "june", "july", "august",
    "september", "october", "november", "december",
]


def log(message):
    print(f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] {message}")


def price_value(value):
    """Keep missing values as None; reject malformed or invalid prices."""
    if value is None or value == "" or (
        isinstance(value, str) and value.strip().upper() in ("NR", "NA", "N/A", "-")
    ):
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"Unexpected price value: {value!r}")

    if not math.isfinite(number) or number <= 0:
        raise ValueError(f"Invalid/non-positive price: {value!r}")

    return round(number, 4)


def optional_change(value):
    if value is None or value == "":
        return None
    try:
        number = float(value)
        return round(number, 4) if math.isfinite(number) else None
    except (TypeError, ValueError):
        return str(value)


def find_unit(value):
    """Extract unit from the API's data -> prices -> columns -> title."""
    found = set()

    if not isinstance(value, list):
        raise ValueError("API data metadata is missing")

    for group in value:
        if not isinstance(group, dict) or group.get("key") != "prices":
            continue

        columns = group.get("columns")
        if not isinstance(columns, list):
            raise ValueError("API prices columns are missing")

        for column in columns:
            if not isinstance(column, dict):
                continue

            title = column.get("title")
            if not isinstance(title, str):
                continue

            match = re.search(r"\(([^()]*)\)", title)
            if match:
                found.add(match.group(1).strip())

    if len(found) != 1:
        raise ValueError(
            f"Expected one explicit API price unit; found: {sorted(found)}"
        )

    return next(iter(found))

def fetch_month(year, month):
    params = {
        "report_mode": "Marketwise",
        "commodity": COMMODITY_ID,
        "year": str(year),
        "month": f"{month:02d}",
        "state": STATE_ID,
        "district": DISTRICT_ID,
        "export": "false",
    }

    url = API_URL + "?" + urlencode(params)
    request = Request(url, headers=HEADERS)

    with urlopen(request, timeout=45) as response:
        payload = json.loads(response.read().decode("utf-8"))

    if not isinstance(payload, dict) or payload.get("success") is not True:
        raise ValueError("API response did not confirm success")

    rows = payload.get("rows")
    average = payload.get("average")

    if not isinstance(rows, list):
        raise ValueError("API rows field is missing or is not a list")
    if not isinstance(average, dict):
        raise ValueError("API market-average metadata is missing")

    unit = find_unit(payload.get("data"))
    if not unit:
        raise ValueError("API did not explicitly provide the price unit")

    return payload, rows, average, unit, url


def make_records(year, month, rows, average, unit, source_url, fetched_at):
    month_name = MONTHS[month - 1]
    current_field = f"prices_{month_name}_{year}"

    previous_month = month - 1 if month > 1 else 12
    previous_year = year if month > 1 else year - 1
    previous_month_field = (
        f"prices_{MONTHS[previous_month - 1]}_{previous_year}"
    )
    previous_year_field = f"prices_{month_name}_{year - 1}"

    now = datetime.now().astimezone()
    is_partial = (year, month) == (now.year, now.month)
    month_status = "partial" if is_partial else "complete"

    records = []

    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("API contains a non-object variety row")

        row_market = str(row.get("market") or "").strip().lower()
        if row_market not in ("apmc thirthahalli", "thirthahalli apmc"):
            continue

        variety = str(row.get("variety") or "").strip()
        if not variety:
            continue

        records.append({
            "schema_version": 1,
            "observation_type": "variety_monthly_average",
            "year": year,
            "month": month,
            "period": f"{year}-{month:02d}",
            "period_status": month_status,
            "market": MARKET,
            "commodity": COMMODITY,
            "variety": variety,
            "price": price_value(row.get(current_field)),
            "previous_month_price": price_value(
                row.get(previous_month_field)
            ),
            "previous_year_price": price_value(
                row.get(previous_year_field)
            ),
            "change_over_previous_month": optional_change(
                row.get("change_over_previous_month",
                        row.get("change_previous_month"))
            ),
            "change_over_previous_year": optional_change(
                row.get("change_over_previous_year",
                        row.get("change_previous_year"))
            ),
            "currency": "INR",
            "unit": unit,
            "source": "AGMARKNET 2.0",
            "source_url": source_url,
            "fetched_at": fetched_at,
            "price_status": (
                "reported" if price_value(row.get(current_field)) is not None
                else "missing"
            ),
        })

    # The API's market-wide Average is a separate observation.
    average_record = {
        "schema_version": 1,
        "observation_type": "market_monthly_average",
        "year": year,
        "month": month,
        "period": f"{year}-{month:02d}",
        "period_status": month_status,
        "market": MARKET,
        "commodity": COMMODITY,
        "variety": None,
        "price": price_value(average.get(current_field)),
        "currency": "INR",
        "unit": unit,
        "source": "AGMARKNET 2.0",
        "source_url": source_url,
        "fetched_at": fetched_at,
        "price_status": "reported",
    }

    return records, average_record


def record_key(record):
    return (
        record["observation_type"],
        record["year"],
        record["month"],
        record["market"],
        record.get("variety"),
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
                key = record_key(record)
            except Exception as exc:
                raise RuntimeError(
                    f"Existing archive line {line_number} is invalid: {exc}"
                )
            existing[key] = record

    return existing


def write_archive(records):
    ARCHIVE.parent.mkdir(parents=True, exist_ok=True)

    if ARCHIVE.exists():
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup = ARCHIVE.with_name(
            f"{ARCHIVE.stem}_backup_{stamp}{ARCHIVE.suffix}"
        )
        shutil.copy2(ARCHIVE, backup)
        log(f"Existing archive backed up: {backup}")

    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=ARCHIVE.parent,
            prefix=".monthly_archive_",
            suffix=".tmp",
            delete=False,
        ) as handle:
            temp_path = Path(handle.name)
            for record in sorted(
                records,
                key=lambda r: (
                    r["year"], r["month"],
                    r["observation_type"],
                    r.get("variety") or "",
                ),
            ):
                handle.write(
                    json.dumps(record, ensure_ascii=False) + "\n"
                )
            handle.flush()

        temp_path.replace(ARCHIVE)
    except Exception:
        if temp_path and temp_path.exists():
            temp_path.unlink()
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start-year", type=int, default=2025)
    parser.add_argument("--end-year", type=int, default=datetime.now().year)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write the archive after all API responses validate",
    )
    args = parser.parse_args()

    now = datetime.now().astimezone()
    if args.start_year < 2000 or args.end_year < args.start_year:
        raise SystemExit("Invalid year range")
    if args.end_year > now.year:
        raise SystemExit("Future end-year is not allowed")

    log("AGMARKNET 2.0 monthly historical archive")
    log(f"Market: {MARKET} | Commodity: {COMMODITY}")
    log(f"Period: {args.start_year}-01 through {args.end_year}-{now.month:02d}")
    log("Mode: APPLY" if args.apply else "Mode: DRY RUN")
    log("Daily collector and PostgreSQL are not used.")

    fetched = {}
    failed = []
    period_count = 0

    for year in range(args.start_year, args.end_year + 1):
        final_month = now.month if year == now.year else 12

        for month in range(1, final_month + 1):
            period = f"{year}-{month:02d}"
            log(f"Fetching {period}")

            try:
                payload, rows, average, unit, source_url = fetch_month(
                    year, month
                )

                fetched_at = datetime.now(timezone.utc).isoformat()
                variety_records, average_record = make_records(
                    year, month, rows, average, unit,
                    source_url, fetched_at
                )

                if not variety_records:
                    log(f"WARNING: no Thirthahalli varieties for {period}")

                if average_record["price"] is None:
                    raise ValueError(
                        f"Market average missing for {period}"
                    )

                for record in variety_records + [average_record]:
                    key = record_key(record)
                    if key in fetched:
                        raise ValueError(f"Duplicate fetched key: {key}")
                    fetched[key] = record

                period_count += 1
                log(
                    f"{period}: {len(variety_records)} varieties; "
                    f"market average={average_record['price']} {unit}"
                )

            except (HTTPError, URLError, TimeoutError, ValueError,
                    json.JSONDecodeError, OSError) as exc:
                failed.append((period, f"{type(exc).__name__}: {exc}"))
                log(f"ERROR {period}: {type(exc).__name__}: {exc}")

            time.sleep(1.5)

    log("=" * 65)
    log(f"Successful periods: {period_count}")
    log(f"Failed periods: {len(failed)}")
    log(f"Fetched records: {len(fetched)}")

    if failed:
        for period, error in failed:
            log(f"FAILED: {period}: {error}")
        raise SystemExit(
            "Incomplete fetch. Archive was not written."
        )

    if not fetched:
        raise SystemExit("No records fetched. Archive was not written.")

    existing = load_existing()
    merged = dict(existing)
    new_count = 0
    update_count = 0

    for key, record in fetched.items():
        if key in existing:
            update_count += 1
        else:
            new_count += 1
        merged[key] = record

    varieties = sum(
        r["observation_type"] == "variety_monthly_average"
        for r in fetched.values()
    )
    averages = sum(
        r["observation_type"] == "market_monthly_average"
        for r in fetched.values()
    )
    missing = sum(r["price"] is None for r in fetched.values())
    partial = sum(
        r["period_status"] == "partial" for r in fetched.values()
    )

    log(f"Variety records: {varieties}")
    log(f"Market-average records: {averages}")
    log(f"Missing prices: {missing}")
    log(f"Partial-month records: {partial}")
    log(f"New archive keys: {new_count}")
    log(f"Existing keys refreshed: {update_count}")
    log(f"Total after merge: {len(merged)}")

    if not args.apply:
        log("DRY RUN COMPLETE — no archive file was written.")
        log("To write after reviewing: python3 scripts/agmarknet_monthly_archive.py --apply")
        return

    write_archive(list(merged.values()))
    log(f"ARCHIVE WRITTEN: {ARCHIVE}")
    log("Monthly archive update complete.")
    log("No database writes; no daily collector changes.")


if __name__ == "__main__":
    main()
