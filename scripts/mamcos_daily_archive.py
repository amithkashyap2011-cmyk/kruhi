#!/usr/bin/env python3

import argparse
import hashlib
import html
import json
import os
import re
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from json import JSONDecoder

URL = "https://mamcos.info/public/areca-market-rates"
ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "data/market-intelligence/mamcos"
ARCHIVE = BASE / "mamcos_areca_rates.jsonl"
RAW_DIR = BASE / "raw"

def log(message):
    print(f"[{datetime.now().astimezone().isoformat()}] {message}")

def fetch_page():
    headers = {
        "User-Agent": "Mozilla/5.0 KRUSHIK-AI-MAMCOS-Collector",
        "Accept": "text/html,application/xhtml+xml",
    }

    for attempt in range(1, 6):
        try:
            request = urllib.request.Request(URL, headers=headers)
            with urllib.request.urlopen(request, timeout=45) as response:
                if response.status != 200:
                    raise RuntimeError(f"HTTP {response.status}")
                raw = response.read()
                if not raw:
                    raise RuntimeError("Empty response")
                return raw
        except Exception:
            if attempt == 5:
                raise
            delay = attempt * 3
            log(f"Fetch attempt {attempt} failed; retrying in {delay}s")
            time.sleep(delay)

def extract_records(raw):
    page = html.unescape(raw.decode("utf-8", errors="replace"))
    decoder = JSONDecoder()
    payload = None

    for match in re.finditer(r'\{\s*"data"\s*:', page):
        try:
            candidate, _ = decoder.raw_decode(page[match.start():])
            if isinstance(candidate, dict) and "data" in candidate:
                payload = candidate
                break
        except json.JSONDecodeError:
            continue

    if payload is None:
        raise RuntimeError("MAMCOS embedded JSON not found; refusing to archive")

    records = []

    def walk(value):
        if isinstance(value, dict):
            if all(k in value for k in ("itemname", "branch", "Date")):
                records.append(value)
            else:
                for child in value.values():
                    walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(payload["data"])

    if not records:
        raise RuntimeError("No price records extracted; refusing to archive")

    return records

def number(value):
    if value is None or str(value).strip() == "":
        return None
    try:
        result = float(str(value).replace(",", "").strip())
        if not (result >= 0 and result < float("inf")):
            return None
        return result
    except (ValueError, TypeError):
        return None

def normalize(record, fetched_at, response_hash):
    branch_raw = str(record.get("branch") or "").strip()
    variety_raw = str(record.get("itemname") or "").strip()
    date_raw = str(record.get("Date") or "").strip()

    issues = []
    try:
        date_iso = datetime.strptime(date_raw, "%d-%B-%Y").date().isoformat()
    except ValueError:
        date_iso = None
        issues.append("invalid_observation_date")

    if not branch_raw:
        issues.append("missing_branch")
    if not variety_raw:
        issues.append("missing_variety")

    minimum = number(record.get("minprice"))
    maximum = number(record.get("maxprice"))
    average = number(record.get("avgprice"))

    if minimum is None or minimum <= 0:
        issues.append("invalid_minimum_price")
    if maximum is None or maximum <= 0:
        issues.append("invalid_maximum_price")
    if minimum is not None and maximum is not None and minimum > maximum:
        issues.append("minimum_exceeds_maximum")

    average_raw = record.get("avgprice")
    if average is None:
        issues.append("average_price_missing_or_invalid")
    elif average == 0 and minimum and maximum:
        issues.append("zero_average_inconsistent_with_positive_range")
    elif minimum is not None and maximum is not None and average > 0:
        if not minimum <= average <= maximum:
            issues.append("average_outside_minimum_maximum")

    blocking = any(x in issues for x in (
        "invalid_observation_date",
        "missing_branch",
        "missing_variety",
        "invalid_minimum_price",
        "invalid_maximum_price",
        "minimum_exceeds_maximum",
    ))

    raw_record_hash = hashlib.sha256(
        json.dumps(record, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    return {
        "schema_version": 1,
        "observation_type": "cooperative_areca_rate",
        "source": "MAMCOS",
        "source_url": URL,
        "branch": branch_raw.upper() if branch_raw else None,
        "branch_source": branch_raw or None,
        "commodity": "Arecanut",
        "variety": variety_raw.upper() if variety_raw else None,
        "variety_source": variety_raw or None,
        "observation_date": date_iso,
        "source_date": date_raw,
        "currency": "INR",
        "unit": "Rs./Quintal",
        "minimum_price": minimum,
        "maximum_price": maximum,
        "average_price": average,
        "average_price_raw": average_raw,
        "validation_status": "flagged" if blocking or issues else "valid",
        "validation_issues": issues,
        "raw_record": record,
        "raw_record_sha256": raw_record_hash,
        "raw_response_sha256": response_hash,
        "fetched_at": fetched_at,
    }

def observation_key(record):
    if record["branch"] and record["observation_date"] and record["variety"]:
        return (
            record["branch"],
            record["observation_date"],
            record["variety"],
        )
    return ("invalid", record["raw_record_sha256"])

def load_existing():
    if not ARCHIVE.exists():
        return set(), 0

    keys = set()
    count = 0

    with ARCHIVE.open("r", encoding="utf-8") as file:
        for line_number, line in enumerate(file, 1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError as exc:
                raise RuntimeError(
                    f"Existing archive JSON error at line {line_number}: {exc}"
                )
            keys.add(observation_key(record))
            count += 1

    return keys, count

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Save raw snapshot and append normalized archive",
    )
    args = parser.parse_args()

    log("MAMCOS daily archive collector")
    log("Mode: " + ("APPLY" if args.apply else "DRY-RUN"))

    raw = fetch_page()
    response_hash = hashlib.sha256(raw).hexdigest()
    fetched_at = datetime.now(timezone.utc).isoformat()

    source_records = extract_records(raw)
    observations = [
        normalize(r, fetched_at, response_hash) for r in source_records
    ]

    valid = sum(r["validation_status"] == "valid" for r in observations)
    flagged = len(observations) - valid
    missing_average = sum(r["average_price"] is None for r in observations)

    log(f"Extracted source records: {len(observations)}")
    log(f"Valid records: {valid}")
    log(f"Flagged records: {flagged}")
    log(f"Missing/invalid average prices: {missing_average}")
    log(f"Source SHA-256: {response_hash}")

    print("\n--- BRANCH COVERAGE ---")
    for branch in sorted(set(r["branch"] for r in observations if r["branch"])):
        count = sum(r["branch"] == branch for r in observations)
        print(f"{branch}: {count}")

    print("\n--- OBSERVATION DATE COVERAGE ---")
    for date in sorted(set(
        r["observation_date"] for r in observations if r["observation_date"]
    )):
        print(date)

    print("\n--- VALIDATION FLAGS ---")
    for record in observations:
        if record["validation_issues"]:
            print(
                record["branch"],
                record["observation_date"],
                record["variety"],
                record["validation_issues"],
            )

    existing_keys, existing_count = load_existing()
    new_records = []
    seen = set(existing_keys)

    for record in observations:
        key = observation_key(record)
        if key not in seen:
            new_records.append(record)
            seen.add(key)

    duplicates = len(observations) - len(new_records)

    print("\n--- ARCHIVE PREVIEW ---")
    print("Existing archive observations:", existing_count)
    print("New observations:", len(new_records))
    print("Duplicate observations skipped:", duplicates)
    print("Flagged new records retained for audit:", sum(
        r["validation_status"] == "flagged" for r in new_records
    ))

    if not args.apply:
        log("DRY-RUN COMPLETE — no files changed")
        return

    BASE.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    raw_path = RAW_DIR / f"mamcos_rates_{timestamp}_{response_hash[:12]}.html"

    temp_raw = raw_path.with_suffix(".html.tmp")
    temp_raw.write_bytes(raw)
    os.replace(temp_raw, raw_path)

    if new_records:
        if ARCHIVE.exists():
            backup = ARCHIVE.with_name(
                ARCHIVE.name + ".backup_" + timestamp
            )
            with ARCHIVE.open("rb") as source, backup.open("wb") as target:
                target.write(source.read())
            log(f"Archive backup: {backup}")

        temp_archive = ARCHIVE.with_suffix(".jsonl.tmp")
        with temp_archive.open("w", encoding="utf-8") as output:
            if ARCHIVE.exists():
                with ARCHIVE.open("r", encoding="utf-8") as existing:
                    for line in existing:
                        output.write(line)
            for record in new_records:
                output.write(
                    json.dumps(record, ensure_ascii=False, separators=(",", ":"))
                    + "\n"
                )
        os.replace(temp_archive, ARCHIVE)

    log("APPLY COMPLETE")
    log(f"Raw HTML snapshot: {raw_path}")
    log(f"Archive: {ARCHIVE}")
    log(f"New observations appended: {len(new_records)}")
    log("No database records or existing collectors were changed.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log(f"COLLECTOR FAILED: {type(exc).__name__}: {exc}")
        raise
