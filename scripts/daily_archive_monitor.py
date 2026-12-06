#!/usr/bin/env python3
"""Read-only quality monitor for the KRUSHIK AI AGMARKNET daily archive."""

import json
import re
import subprocess
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DAILY = ROOT / "data/market-intelligence/daily"
ARCHIVE = DAILY / "agmarknet_daily_prices.jsonl"
RAW_DIR = DAILY / "raw"
LABEL = "com.krushikai.agmarknet-daily-archive"

EXPECTED_VARIETIES = {
    "Bette", "Churu", "EDI", "Gorabalu",
    "Other", "Rashi", "Saraku", "Sippegotu",
}
EXPECTED_UNIT = "Rs./Quintal"

checks = []
warnings = []

def check(name, passed, detail=""):
    checks.append((name, bool(passed), detail))
    print(f"{'PASS' if passed else 'FAIL'}: {name}" +
          (f" — {detail}" if detail else ""))

def warn(message):
    warnings.append(message)
    print("WARNING:", message)

def load_jsonl(path):
    records = []
    errors = []
    with path.open(encoding="utf-8") as handle:
        for number, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                records.append(json.loads(line))
            except Exception as exc:
                errors.append(f"line {number}: {exc}")
    return records, errors

def launchctl_status():
    try:
        result = subprocess.run(
            ["launchctl", "print", f"gui/{__import__('os').getuid()}/{LABEL}"],
            capture_output=True, text=True, timeout=10
        )
        output = result.stdout + result.stderr
        if result.returncode != 0:
            return False, output
        return True, output
    except Exception as exc:
        return False, str(exc)

print("=" * 72)
print("KRUSHIK AI — DAILY AGMARKNET ARCHIVE MONITOR")
print("=" * 72)
print("Checked at:", datetime.now().astimezone().isoformat(timespec="seconds"))
print("Mode: READ-ONLY")
print()

if not ARCHIVE.exists():
    check("Daily archive exists", False, str(ARCHIVE))
    print("\nOVERALL: FAIL — archive not found")
    raise SystemExit(1)

check("Daily archive exists", True, str(ARCHIVE))

records, parse_errors = load_jsonl(ARCHIVE)
check("Archive JSONL parses", not parse_errors,
      f"{len(parse_errors)} parsing errors")

if parse_errors:
    for error in parse_errors[:5]:
        print("  Parse error:", error)

print("\nARCHIVE SUMMARY")
print("-" * 72)

keys = []
variety_dates = defaultdict(set)
varieties = set()
dates = set()
statuses = Counter()
units = Counter()
sources = Counter()
hashes = set()
invalid_prices = []
missing_provenance = []

for index, record in enumerate(records, 1):
    try:
        key = (
            record["market"], record["commodity"],
            record["variety"], record["observation_date"]
        )
        keys.append(key)
        variety = record["variety"]
        date = record["observation_date"]
        varieties.add(variety)
        dates.add(date)
        variety_dates[variety].add(date)

        status = record.get("price_status")
        statuses[status] += 1
        units[record.get("unit")] += 1
        sources[record.get("source")] += 1

        if record.get("raw_response_sha256"):
            hashes.add(record["raw_response_sha256"])

        if not all(record.get(field) for field in (
            "source", "source_url", "fetched_at",
            "raw_response_sha256", "market", "commodity"
        )):
            missing_provenance.append(index)

        price = record.get("price")
        if status == "reported":
            if (not isinstance(price, (int, float))
                    or isinstance(price, bool)
                    or price <= 0):
                invalid_prices.append(index)
        elif status == "not_reported":
            if price is not None:
                invalid_prices.append(index)
        else:
            invalid_prices.append(index)

    except Exception as exc:
        invalid_prices.append(index)
        print(f"  Invalid record structure at record {index}: {exc}")

duplicate_count = len(keys) - len(set(keys))
print("Total observations:", len(records))
print("Reported prices:", statuses["reported"])
print("Not reported (NR):", statuses["not_reported"])
print("Varieties:", ", ".join(sorted(varieties)))
print("Observation dates:", ", ".join(sorted(dates)))
print("Units:", dict(units))
print("Sources:", dict(sources))
print("Distinct source response hashes:", len(hashes))
print("Duplicate observation keys:", duplicate_count)

check("Archive contains observations", len(records) > 0)
check("No duplicate observation keys", duplicate_count == 0)
check("All records have valid price/NR status", not invalid_prices,
      f"{len(invalid_prices)} invalid records")
check("All records have source provenance", not missing_provenance,
      f"{len(missing_provenance)} incomplete records")
check("All records use expected unit",
      bool(records) and set(units) == {EXPECTED_UNIT},
      str(dict(units)))
check("Reported + NR equals total",
      statuses["reported"] + statuses["not_reported"] == len(records))

missing_varieties = EXPECTED_VARIETIES - varieties
unexpected_varieties = varieties - EXPECTED_VARIETIES
check("Expected varieties present", not missing_varieties,
      "missing: " + (", ".join(sorted(missing_varieties)) or "none"))
if unexpected_varieties:
    warn("Additional variety labels found: " +
         ", ".join(sorted(unexpected_varieties)))

print("\nVARIETY DATE COVERAGE")
print("-" * 72)
for variety in sorted(varieties):
    print(f"{variety:15} {len(variety_dates[variety]):4} dates"
          f" | latest: {max(variety_dates[variety])}")

print("\nRAW SNAPSHOT AUDIT")
print("-" * 72)

raw_files = sorted(RAW_DIR.glob("agmarknet_daily_*.json")) if RAW_DIR.exists() else []
raw_hash_prefixes = set()
raw_valid = 0

for path in raw_files:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        if (payload.get("success") is True
                and isinstance(payload.get("data"), list)
                and payload["data"]):
            raw_valid += 1
            match = re.search(r"_([0-9a-f]{12})\.json$", path.name)
            if match:
                raw_hash_prefixes.add(match.group(1))
    except Exception:
        pass

check("Raw snapshot directory contains valid snapshots",
      raw_valid > 0, f"{raw_valid} valid of {len(raw_files)} files")

unmatched_hashes = {
    value[:12] for value in hashes
    if value[:12] not in raw_hash_prefixes
}
check("Archive source hashes have raw snapshots",
      not unmatched_hashes,
      f"{len(unmatched_hashes)} unmatched hash prefixes")

print("\nLATEST COLLECTION")
print("-" * 72)

timestamps = []
for record in records:
    try:
        value = record.get("fetched_at")
        if value:
            timestamps.append(datetime.fromisoformat(value.replace("Z", "+00:00")))
    except Exception:
        pass

if timestamps:
    latest = max(timestamps)
    age_hours = (datetime.now(timezone.utc) - latest.astimezone(timezone.utc)).total_seconds() / 3600
    print("Latest fetched_at:", latest.isoformat())
    print(f"Age: {age_hours:.2f} hours")
    if age_hours > 26:
        warn("Latest archive collection is older than 26 hours.")
    else:
        print("Freshness: within 26-hour monitoring threshold")
else:
    age_hours = None
    warn("No valid fetched_at timestamps found.")

print("\nSCHEDULER STATUS")
print("-" * 72)

loaded, output = launchctl_status()
check("08:00 LaunchAgent registered", loaded)

if loaded:
    for line in output.splitlines():
        if any(term in line for term in (
            "state =", "runs =", "last exit code",
            '"Minute"', '"Hour"', "program ="
        )):
            print(line.strip())

    run_match = re.search(r"runs = (\d+)", output)
    exit_match = re.search(r"last exit code = ([^\n]+)", output)

    runs = int(run_match.group(1)) if run_match else None
    last_exit = exit_match.group(1).strip() if exit_match else "unknown"

    if runs == 0:
        warn("The new scheduler has not executed yet; this is expected before its first 08:00 run.")
    elif last_exit != "0":
        warn("The latest scheduler exit status is not zero: " + last_exit)

print("\nRECENT COLLECTOR LOGS")
print("-" * 72)

for filename in (
    "daily_agmarknet_archive.out.log",
    "daily_agmarknet_archive.err.log",
):
    path = DAILY.parent / filename
    print(filename + ":")
    if not path.exists():
        print("  Not created yet; expected before first scheduled run.")
        continue
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    print("  Size:", path.stat().st_size, "bytes")
    for line in lines[-5:]:
        print(" ", line)

print("\nFINAL RESULT")
print("-" * 72)

failed = [name for name, passed, _ in checks if not passed]
print(f"Checks passed: {len(checks) - len(failed)}/{len(checks)}")
print("Warnings:", len(warnings))

if failed:
    print("OVERALL: FAIL")
    for name in failed:
        print("  -", name)
else:
    print("OVERALL: PASS")

print("\nREAD-ONLY: no archive, database, scheduler or collector files changed.")
