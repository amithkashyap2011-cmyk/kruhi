#!/usr/bin/env python3
import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import quote
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/market-intelligence/krama"
LOG = DATA / "collector.log"
TZ = ZoneInfo("Asia/Kolkata")

SOURCE = "KRAMA Karnataka"
MARKET = "Thirthahalli APMC"
COMMODITY = "Arecanut"
MARKET_CODE = "TIRTHAHALLI"

REPORT_DATE = datetime.now(TZ).date()
REPORT_URL = (
    "https://krama.karnataka.gov.in/MainPage/"
    "DailyMrktPriceRep2?CommCode=140&CommName=Arecanut"
    "&Date=" + quote(REPORT_DATE.strftime("%d/%m/%Y"), safe="")
    + "&Rep=Com&VarCode=1&VarName=Red"
)
class ReportParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = []
        self.cell = ""
        self.in_row = False
        self.in_cell = False

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.in_row = True
            self.row = []
        elif tag in ("td", "th") and self.in_row:
            self.in_cell = True
            self.cell = ""

    def handle_data(self, data):
        if self.in_cell:
            self.cell += data

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.in_cell:
            self.row.append(" ".join(self.cell.split()))
            self.in_cell = False
        elif tag == "tr" and self.in_row:
            if self.row:
                self.rows.append(self.row)
            self.in_row = False

def log(message):
    DATA.mkdir(parents=True, exist_ok=True)
    line = f"[{datetime.now(TZ).isoformat(timespec='seconds')}] {message}"
    print(line, flush=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(line + "\n")

def number(value):
    result = float(str(value).replace(",", "").strip())
    if result < 0:
        raise ValueError("Negative numeric value")
    return result

def fetch_records():
    request = urllib.request.Request(
        REPORT_URL,
        headers={"User-Agent": "Mozilla/5.0 KRUSHIK-AI market collector"}
    )

    html = None
    retryable_http = {429, 500, 502, 503, 504}

    for attempt in range(1, 4):
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                if response.status != 200:
                    raise RuntimeError(
                        f"KRAMA HTTP status {response.status}"
                    )
                html = response.read().decode("utf-8", errors="replace")
            break

        except urllib.error.HTTPError as exc:
            if exc.code not in retryable_http or attempt == 3:
                raise RuntimeError(
                    f"KRAMA HTTP request failed: {exc.code}"
                ) from exc
            error = exc

        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            if attempt == 3:
                raise RuntimeError(
                    f"KRAMA request failed after 3 attempts: {exc}"
                ) from exc
            error = exc

        delay = 2 ** attempt
        log(
            f"Temporary KRAMA fetch failure "
            f"(attempt {attempt}/3): {error}. "
            f"Retrying in {delay}s."
        )
        time.sleep(delay)

    if html is None:
        raise RuntimeError("KRAMA fetch failed; no report content received.")

    parser = ReportParser()
    parser.feed(html)
    records = []
    invalid = 0

    for row in parser.rows:
        if len(row) < 7:
            continue
        market, raw_date, variety, arrivals, minimum, maximum, modal = row[:7]
        if re.sub(r"[^A-Z]", "", market.upper()) != MARKET_CODE:
            continue
        try:
            price_date = datetime.strptime(raw_date, "%d/%m/%Y").date()
            arrivals_value = number(arrivals)
            min_price = number(minimum)
            max_price = number(maximum)
            modal_price = number(modal)
            if not variety:
                raise ValueError("Missing variety")
            if not (0 < min_price <= modal_price <= max_price):
                raise ValueError("Invalid price range")
            source_key = "|".join([
                SOURCE, MARKET_CODE, COMMODITY,
                price_date.isoformat(), variety.strip().lower()
            ])
            source_id = "KRAMA-" + hashlib.sha256(
                source_key.encode("utf-8")
            ).hexdigest()[:40]
            records.append({
                "market": MARKET,
                "commodity": COMMODITY,
                "date": price_date.isoformat(),
                "variety": variety.strip(),
                "arrivals": arrivals_value,
                "min": min_price,
                "max": max_price,
                "modal": modal_price,
                "source": SOURCE,
                "source_id": source_id,
                "source_url": REPORT_URL,
                "observed_at": datetime.now(TZ).isoformat()
            })
        except Exception as exc:
            invalid += 1
            log(f"Rejected row {row}: {exc}")

    return records, invalid

def sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"



def archive_records(records):
    """Append missing KRAMA snapshots without rewriting historical evidence."""
    import os
    from urllib.parse import urlparse

    archive = DATA / "source_snapshots.jsonl"
    DATA.mkdir(parents=True, exist_ok=True)

    identity_fields = (
        "source_id", "source", "market", "commodity",
        "date", "variety", "min", "max", "modal", "arrivals",
    )

    def identity(record):
        return {key: record.get(key) for key in identity_fields}

    def official_url(value):
        if not isinstance(value, str):
            return False

        try:
            raw = value.strip()

            # Accept the original Markdown-wrapped historical URL.
            if raw.startswith("["):
                match = re.fullmatch(
                    r"\\[(https://[^\\]]+)\\]\\((https://[^)]+)\\)",
                    raw,
                )
                if not match:
                    return False

                visible = urlparse(match.group(1))
                raw = match.group(2).replace(r"\\&", "&")
                parsed = urlparse(raw)

                if (
                    visible.hostname != "krama.karnataka.gov.in"
                    or visible.path != parsed.path
                ):
                    return False
            else:
                parsed = urlparse(raw)

            return (
                parsed.scheme == "https"
                and parsed.hostname == "krama.karnataka.gov.in"
                and parsed.port is None
                and parsed.username is None
                and parsed.password is None
                and parsed.path == "/MainPage/DailyMrktPriceRep2"
            )
        except Exception:
            return False

    existing = {}

    if archive.exists():
        raw = archive.read_bytes()

        if raw and not raw.endswith(b"\n"):
            raise RuntimeError(
                "Archive does not end with a newline; refusing to append."
            )

        with archive.open("r", encoding="utf-8") as stream:
            for line_number, line in enumerate(stream, 1):
                if not line.strip():
                    continue

                try:
                    item = json.loads(line)
                except Exception as exc:
                    raise RuntimeError(
                        f"Corrupt archive at line {line_number}: {exc}"
                    )

                source_id = item.get("source_id")
                if not source_id:
                    raise RuntimeError(
                        f"Missing source ID at archive line {line_number}"
                    )

                if source_id in existing:
                    if identity(existing[source_id]) != identity(item):
                        raise RuntimeError(
                            f"Conflicting historical evidence: {source_id}"
                        )
                else:
                    existing[source_id] = item

    missing = []
    incoming = {}

    for record in records:
        source_id = record.get("source_id")

        if not source_id:
            raise RuntimeError("Imported KRAMA record has no source_id.")

        if record.get("source") != "KRAMA Karnataka":
            raise RuntimeError(
                f"Unexpected source for KRAMA record: {source_id}"
            )

        if not official_url(record.get("source_url")):
            raise RuntimeError(
                f"Invalid official KRAMA URL: {source_id}"
            )

        if source_id in incoming:
            if identity(incoming[source_id]) != identity(record):
                raise RuntimeError(
                    f"Conflicting incoming records: {source_id}"
                )
            continue

        incoming[source_id] = record

        if source_id in existing:
            if identity(existing[source_id]) != identity(record):
                raise RuntimeError(
                    "Source ID exists with conflicting market evidence: "
                    + source_id
                )
        else:
            missing.append(record)

    if missing:
        with archive.open("a", encoding="utf-8") as stream:
            for record in missing:
                stream.write(
                    json.dumps(
                        record,
                        ensure_ascii=False,
                        sort_keys=True,
                    ) + "\n"
                )

            stream.flush()
            os.fsync(stream.fileno())

    # Read back and independently reconcile the complete archive.
    verified_archive = {}

    with archive.open("r", encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, 1):
            if not line.strip():
                continue

            try:
                item = json.loads(line)
            except Exception as exc:
                raise RuntimeError(
                    f"Archive read-back failed at line {line_number}: {exc}"
                )

            source_id = item.get("source_id")
            if not source_id:
                raise RuntimeError(
                    f"Missing source ID at line {line_number}"
                )

            if source_id in verified_archive:
                if identity(verified_archive[source_id]) != identity(item):
                    raise RuntimeError(
                        f"Conflicting archived evidence: {source_id}"
                    )
            else:
                verified_archive[source_id] = item

    for source_id, record in incoming.items():
        archived = verified_archive.get(source_id)
        if archived is None or identity(archived) != identity(record):
            raise RuntimeError(
                f"Archive reconciliation failed: {source_id}"
            )

    log(
        "KRAMA archive reconciliation PASS: "
        f"imported={len(incoming)}, "
        f"newly_archived={len(missing)}, "
        f"total_unique_snapshots={len(verified_archive)}"
    )

    return True


def run_auto_verification():
    """Run AUTO-V1; on failure, database records remain pending."""
    verifier = ROOT / "scripts/market_data_auto_verifier.py"
    try:
        result = subprocess.run(
            [sys.executable, str(verifier), "--apply"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=240,
        )
        for line in (result.stdout or "").splitlines():
            log("AUTO-V1: " + line)

        if result.returncode != 0:
            log(
                "AUTO-V1 HELD: records remain pending. "
                + (result.stderr or "")[-1200:]
            )
            return False

        log("AUTO-V1 completed successfully.")
        return True
    except Exception as exc:
        log("AUTO-V1 unavailable; eligible records remain pending: " + str(exc))
        return False


def database_import(records):
    stamp = datetime.now(TZ).strftime("%Y%m%d_%H%M%S")
    backup = ROOT / "backups" / f"before_krama_import_{stamp}.sql"
    backup.parent.mkdir(parents=True, exist_ok=True)

    dump = subprocess.run(
        ["pg_dump", "-h", "127.0.0.1", "-p", "5432",
         "-U", "amithks", "-d", "krushik_ai"],
        capture_output=True
    )
    if dump.returncode or not dump.stdout:
        raise RuntimeError(
            "Database backup failed. Import cancelled. " +
            dump.stderr.decode(errors="replace")[-1200:]
        )
    backup.write_bytes(dump.stdout)
    log(f"Database backup created: {backup.name}")

    values = []
    for r in records:
        values.append("(" + ",".join([
            sql_literal(r["source_id"]),
            sql_literal(r["market"]),
            sql_literal(r["commodity"]),
            sql_literal(r["date"]),
            sql_literal(r["min"]),
            sql_literal(r["max"]),
            sql_literal(r["modal"]),
            sql_literal(r["variety"]),
            sql_literal(r["arrivals"]),
            sql_literal(r["source"]),
            sql_literal(r["source_url"]),
            sql_literal(r["observed_at"])
        ]) + ")")

    sql = """
BEGIN;
CREATE TEMP TABLE krama_stage (
 source_record_id varchar(255),
 market_name varchar(255),
 commodity_name varchar(255),
 price_date date,
 min_price numeric,
 max_price numeric,
 modal_price numeric,
 variety varchar(150),
 arrivals_quantity numeric,
 source_name varchar(255),
 source_url text,
 observed_at timestamptz
) ON COMMIT DROP;

INSERT INTO krama_stage VALUES
""" + ",\n".join(values) + """;

DO $$
DECLARE unmatched integer;
BEGIN
 SELECT count(*) INTO unmatched
 FROM krama_stage s
 LEFT JOIN mandis m
   ON lower(m.name)=lower(s.market_name) AND m.is_active=true
 LEFT JOIN commodities c
   ON lower(c.name)=lower(s.commodity_name)
 WHERE m.id IS NULL OR c.id IS NULL;

 IF unmatched > 0 THEN
   RAISE EXCEPTION 'Unmatched mandi or commodity: % rows', unmatched;
 END IF;
END $$;

INSERT INTO market_prices (
 mandi_id, commodity_id, price_date,
 min_price, max_price, modal_price,
 price_unit, variety, grade,
 arrivals_quantity, arrivals_unit,
 source_name, source_record_id, source_url,
 verification_status, observed_at
)
SELECT
 m.id, c.id, s.price_date,
 s.min_price, s.max_price, s.modal_price,
 NULL, s.variety, NULL,
 s.arrivals_quantity, NULL,
 s.source_name, s.source_record_id, s.source_url,
 'pending', s.observed_at
FROM krama_stage s
JOIN mandis m
 ON lower(m.name)=lower(s.market_name) AND m.is_active=true
JOIN commodities c
 ON lower(c.name)=lower(s.commodity_name)
ON CONFLICT (source_record_id)
 WHERE source_record_id IS NOT NULL DO NOTHING;

COMMIT;
"""
    result = subprocess.run(
        ["psql", "-X", "-w", "-h", "127.0.0.1", "-p", "5432",
         "-U", "amithks", "-d", "krushik_ai",
         "-v", "ON_ERROR_STOP=1", "-q"],
        input=sql, text=True, capture_output=True
    )
    if result.returncode:
        raise RuntimeError(
            "KRAMA database import failed: " + result.stderr[-2000:]
        )

    log("KRAMA import transaction completed.")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--import", dest="do_import", action="store_true",
        help="Back up database and import pending observations"
    )
    args = parser.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    log("KRAMA Thirthahalli Arecanut collection started.")

    records, invalid = fetch_records()
    records.sort(key=lambda x: (x["date"], x["variety"]))

    log(f"Local records found: {len(records)} | Invalid: {invalid}")

    for r in records:
        print(
            f'{r["date"]} | {r["variety"]} | '
            f'Min {r["min"]:,.0f} | Max {r["max"]:,.0f} | '
            f'Modal {r["modal"]:,.0f} | Arrivals {r["arrivals"]:g}'
        )

    if not records:
        raise RuntimeError("No valid Thirthahalli records; no import performed.")

    output = DATA / "latest_records.json"
    output.write_text(json.dumps(records, indent=2), encoding="utf-8")
    log(f"Validated report saved: {output}")

    if args.do_import:
        archive_records(records)
        log("KRAMA source archive reconciled.")
        database_import(records)
        log("KRAMA import committed; starting AUTO-V1.")
        run_auto_verification()
    else:
        log("DRY RUN ONLY. Database was not changed.")
        log("To import after reviewing: python3 scripts/krama_arecanut_collector.py --import")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log(f"COLLECTION ERROR: {exc}")
        sys.exit(1)
