#!/usr/bin/env python3
"""Separate, source-preserving AGMARKNET monthly Arecanut archive."""

import argparse
import hashlib
import json
import math
import re
import shutil
import tempfile
import time

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]

ARCHIVE = (
    ROOT / "data/market-intelligence/monthly/nationwide"
    / "agmarknet_arecanut_monthly.jsonl"
)
RAW_DIR = (
    ROOT / "data/market-intelligence/monthly/nationwide/raw"
)

API_URL = (
    "https://api.agmarknet.gov.in/v1/"
    "price-trend/varietywise-prices-monthly"
)

COMMODITY_ID = 118
COMMODITY = "Arecanut(Betelnut/Supari)"
SOURCE = "AGMARKNET 2.0"

# Validated pilot districts. Add new districts only after validating
# their catalogue IDs and monthly endpoint coverage.
DISTRICTS = [
    {"state_id": 16, "state": "Karnataka",
     "district_id": 266, "district": "Shivamogga"},
    {"state_id": 16, "state": "Karnataka",
     "district_id": 249, "district": "Chikkamagaluru"},
    {"state_id": 16, "state": "Karnataka",
     "district_id": 262, "district": "Dakshina Kannada"},
    {"state_id": 16, "state": "Karnataka",
     "district_id": 257, "district": "Uttara Kannada"},
    {"state_id": 17, "state": "Keralam",
     "district_id": 276, "district": "Kasargod"},
    {"state_id": 10, "state": "Goa",
     "district_id": 129, "district": "North Goa"},
]

HEADERS = {
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://agmarknet.gov.in",
    "Referer": "https://agmarknet.gov.in/",
    "User-Agent": "Mozilla/5.0 KRUSHIK-AI-Nationwide-Monthly/1.0",
}

MONTHS = [
    "january", "february", "march", "april",
    "may", "june", "july", "august",
    "september", "october", "november", "december",
]


def log(message):
    print(
        f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] "
        f"{message}",
        flush=True,
    )


def parse_price(value):
    if value is None or (
        isinstance(value, str)
        and value.strip().upper() in ("", "NR", "NA", "N/A", "-")
    ):
        return None, "missing"

    try:
        number = float(str(value).replace(",", "").strip())
    except (TypeError, ValueError):
        return None, "invalid"

    if not math.isfinite(number) or number <= 0:
        return None, "invalid"

    return round(number, 4), "reported"


def optional_change(value):
    if value is None or value == "":
        return None
    try:
        number = float(str(value).replace(",", "").strip())
        return round(number, 4) if math.isfinite(number) else None
    except (TypeError, ValueError):
        return str(value)


def find_unit(metadata):
    if not isinstance(metadata, list):
        raise ValueError("API data metadata is missing")

    units = set()

    for group in metadata:
        if not isinstance(group, dict) or group.get("key") != "prices":
            continue

        columns = group.get("columns")
        if not isinstance(columns, list):
            raise ValueError("API prices columns are missing")

        for column in columns:
            if not isinstance(column, dict):
                continue
            title = column.get("title")
            if isinstance(title, str):
                match = re.search(r"\(([^()]+)\)", title)
                if match:
                    units.add(match.group(1).strip())

    if len(units) != 1:
        raise ValueError(f"Expected one explicit unit; found {sorted(units)}")

    return next(iter(units))


def retry_delay(error, attempt):
    retry_after = error.headers.get("Retry-After") if error.headers else None

    if retry_after:
        try:
            return min(300, max(1, int(retry_after)))
        except ValueError:
            try:
                target = parsedate_to_datetime(retry_after)
                seconds = (target - datetime.now(timezone.utc)).total_seconds()
                return min(300, max(1, int(seconds)))
            except Exception:
                pass

    return min(300, 60 * (2 ** (attempt - 1)))


def fetch_month(district, year, month):
    params = {
        "report_mode": "Marketwise",
        "commodity": str(COMMODITY_ID),
        "year": str(year),
        "month": f"{month:02d}",
        "state": str(district["state_id"]),
        "district": str(district["district_id"]),
        "export": "false",
    }

    url = API_URL + "?" + urlencode(params)
    request = Request(url, headers=HEADERS)

    for attempt in range(1, 5):
        try:
            with urlopen(request, timeout=45) as response:
                raw = response.read()

            payload = json.loads(raw.decode("utf-8"))

            if not isinstance(payload, dict) or payload.get("success") is not True:
                raise ValueError("API did not confirm success")

            rows = payload.get("rows")
            if not isinstance(rows, list):
                raise ValueError("API rows field is missing or invalid")

            unit = find_unit(payload.get("data"))

            return payload, raw, rows, unit, url

        except HTTPError as exc:
            if exc.code == 429:
                delay = retry_delay(exc, attempt)
                log(f"HTTP 429; respecting rate limit for {delay}s")
                if attempt < 4:
                    time.sleep(delay)
                    continue
            elif exc.code in (500, 502, 503, 504) and attempt < 4:
                delay = min(60, 10 * attempt)
                log(f"HTTP {exc.code}; retrying in {delay}s")
                time.sleep(delay)
                continue
            raise

        except (URLError, TimeoutError) as exc:
            if attempt >= 4:
                raise
            delay = min(60, 10 * attempt)
            log(f"Network error {exc}; retrying in {delay}s")
            time.sleep(delay)

    raise RuntimeError("Request exhausted retry attempts")


def make_records(district, year, month, rows, unit, source_url,
                 fetched_at, raw_path, raw_hash):
    month_name = MONTHS[month - 1]
    current_field = f"prices_{month_name}_{year}"

    previous_month = month - 1 if month > 1 else 12
    previous_year = year if month > 1 else year - 1
    previous_field = (
        f"prices_{MONTHS[previous_month - 1]}_{previous_year}"
    )
    previous_year_field = f"prices_{month_name}_{year - 1}"

    now = datetime.now().astimezone()
    status = (
        "partial" if (year, month) == (now.year, now.month)
        else "complete"
    )

    records = []
    seen = set()

    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("API contains a non-object row")

        market = str(row.get("market") or "").strip()
        variety = str(row.get("variety") or "").strip()

        if not market or not variety:
            raise ValueError("API row has missing market or variety identity")

        price, price_status = parse_price(row.get(current_field))

        record = {
            "schema_version": 1,
            "observation_type": "variety_monthly_average",
            "year": year,
            "month": month,
            "period": f"{year}-{month:02d}",
            "period_status": status,
            "state": district["state"],
            "state_id": district["state_id"],
            "district": district["district"],
            "district_id": district["district_id"],
            "market": market,
            "commodity": COMMODITY,
            "commodity_id": COMMODITY_ID,
            "variety": variety,
            "price": price,
            "price_status": price_status,
            "price_raw": row.get(current_field),
            "previous_month_price": parse_price(
                row.get(previous_field)
            )[0],
            "previous_year_price": parse_price(
                row.get(previous_year_field)
            )[0],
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
            "source": SOURCE,
            "source_url": source_url,
            "raw_snapshot": raw_path,
            "raw_sha256": raw_hash,
            "fetched_at": fetched_at,
        }

        key = record_key(record)
        if key in seen:
            raise ValueError(f"Duplicate row identity in API response: {key}")
        seen.add(key)
        records.append(record)

    return records


def record_key(record):
    return (
        record["observation_type"],
        record["year"],
        record["month"],
        record["state_id"],
        record["district_id"],
        record["market"],
        record["commodity_id"],
        record["variety"],
    )


def load_existing():
    existing = {}

    if not ARCHIVE.exists():
        return existing

    with ARCHIVE.open("r", encoding="utf-8") as handle:
        for number, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
                key = record_key(record)
            except Exception as exc:
                raise RuntimeError(
                    f"Existing nationwide archive line {number} invalid: {exc}"
                )
            existing[key] = record

    return existing


def atomic_write_jsonl(path, records):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=path.parent,
            prefix=".nationwide_monthly_",
            suffix=".tmp",
            delete=False,
        ) as handle:
            temp_path = Path(handle.name)
            for record in records:
                handle.write(json.dumps(record, ensure_ascii=False) + "\n")
            handle.flush()

        temp_path.replace(path)

    except Exception:
        if temp_path and temp_path.exists():
            temp_path.unlink()
        raise


def write_raw_snapshot(raw, relative_path):
    path = ROOT / relative_path
    path.parent.mkdir(parents=True, exist_ok=True)

    digest = hashlib.sha256(raw).hexdigest()
    temp = path.with_suffix(".tmp")
    temp.write_bytes(raw)
    temp.replace(path)

    return str(path.relative_to(ROOT)), digest


def parse_period(value):
    try:
        year, month = map(int, value.split("-"))
        if year < 2000 or month < 1 or month > 12:
            raise ValueError
        return year, month
    except Exception:
        raise argparse.ArgumentTypeError("Use YYYY-MM")


def periods_between(start, end):
    year, month = start
    end_year, end_month = end

    while (year, month) <= (end_year, end_month):
        yield year, month
        month += 1
        if month == 13:
            year += 1
            month = 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", type=parse_period, default=(2026, 11))
    parser.add_argument("--end", type=parse_period, default=(2026, 11))
    parser.add_argument(
        "--apply", action="store_true",
        help="Write the separate archive and raw response snapshots",
    )
    args = parser.parse_args()

    now = datetime.now().astimezone()
    if args.start > args.end:
        raise SystemExit("Start period must not be after end period")
    if args.end > (now.year, now.month):
        raise SystemExit("Future periods are not allowed")

    log("KRUSHIK AI — AGMARKNET NATIONWIDE ARECANUT MONTHLY PILOT")
    log(f"Period: {args.start[0]}-{args.start[1]:02d} to "
        f"{args.end[0]}-{args.end[1]:02d}")
    log(f"Configured districts: {len(DISTRICTS)}")
    log("Mode: APPLY" if args.apply else "Mode: DRY RUN")
    log("Existing Thirthahalli archive and database are untouched.")

    fetched = {}
    snapshots = []
    failures = []
    successful_requests = 0
    total_rows = reported = missing = invalid = 0

    work = [
        (district, year, month)
        for year, month in periods_between(args.start, args.end)
        for district in DISTRICTS
    ]

    for index, (district, year, month) in enumerate(work):
        label = f"{district['district']} {year}-{month:02d}"
        log(f"Fetching {label}")

        try:
            payload, raw, rows, unit, url = fetch_month(
                district, year, month
            )
            fetched_at = datetime.now(timezone.utc).isoformat()
            raw_hash = hashlib.sha256(raw).hexdigest()

            # During dry-run the intended snapshot path is displayed,
            # but no snapshot is written.
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            raw_name = (
                f"agmarknet_{year}_{month:02d}_"
                f"{district['state_id']}_{district['district_id']}_"
                f"{stamp}_{raw_hash[:12]}.json"
            )
            intended_raw_path = str((RAW_DIR / raw_name).relative_to(ROOT))

            records = make_records(
                district, year, month, rows, unit, url,
                fetched_at, intended_raw_path, raw_hash,
            )

            for record in records:
                key = record_key(record)
                if key in fetched:
                    raise ValueError(f"Duplicate across responses: {key}")
                fetched[key] = record

            counts = {
                "reported": sum(r["price_status"] == "reported" for r in records),
                "missing": sum(r["price_status"] == "missing" for r in records),
                "invalid": sum(r["price_status"] == "invalid" for r in records),
            }

            total_rows += len(records)
            reported += counts["reported"]
            missing += counts["missing"]
            invalid += counts["invalid"]
            successful_requests += 1
            snapshots.append((
                raw, intended_raw_path, year, month, district, fetched_at
            ))

            log(
                f"HTTP 200 | rows={len(records)} | "
                f"reported={counts['reported']} | "
                f"missing={counts['missing']} | "
                f"invalid={counts['invalid']}"
            )

        except Exception as exc:
            failures.append((label, f"{type(exc).__name__}: {exc}"))
            log(f"ERROR {label}: {type(exc).__name__}: {exc}")

        if index < len(work) - 1:
            time.sleep(5)

    log("=" * 65)
    log(f"Successful requests: {successful_requests}/{len(work)}")
    log(f"Failed requests: {len(failures)}")
    log(f"Rows: {total_rows}")
    log(f"Reported: {reported}")
    log(f"Missing: {missing}")
    log(f"Invalid: {invalid}")

    if failures:
        for label, error in failures:
            log(f"FAILED: {label}: {error}")
        raise SystemExit("Incomplete collection. No archive write performed.")

    if not fetched:
        raise SystemExit("No observations returned. Nothing to write.")

    existing = load_existing()
    merged = dict(existing)
    new_count = 0
    refreshed_count = 0

    for key, record in fetched.items():
        if key in existing:
            refreshed_count += 1
        else:
            new_count += 1
        merged[key] = record

    log(f"Existing archive records: {len(existing)}")
    log(f"New record identities: {new_count}")
    log(f"Refreshed record identities: {refreshed_count}")
    log(f"Archive total after merge: {len(merged)}")

    if not args.apply:
        log("DRY RUN COMPLETE — no archive or raw files written.")
        log("Review results before using --apply.")
        return

    # Write raw evidence first. The archive is updated only after all
    # requests have succeeded and all raw snapshots have been saved.
    for raw, relative_path, year, month, district, fetched_at in snapshots:
        saved_path, digest = write_raw_snapshot(raw, relative_path)
        if saved_path != relative_path:
            raise RuntimeError("Raw snapshot path mismatch")
        log(f"Raw snapshot saved: {saved_path} | SHA256={digest}")

    if ARCHIVE.exists():
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup = ARCHIVE.with_name(
            f"{ARCHIVE.stem}_backup_{stamp}{ARCHIVE.suffix}"
        )
        shutil.copy2(ARCHIVE, backup)
        log(f"Archive backup: {backup}")

    ordered = sorted(
        merged.values(),
        key=lambda r: (
            r["year"], r["month"], r["state_id"],
            r["district_id"], r["market"], r["variety"],
        ),
    )
    atomic_write_jsonl(ARCHIVE, ordered)

    log(f"ARCHIVE WRITTEN: {ARCHIVE}")
    log("No PostgreSQL or existing collector changes.")


if __name__ == "__main__":
    main()
