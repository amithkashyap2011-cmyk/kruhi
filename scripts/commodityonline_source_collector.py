import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError


SOURCE_URL = (
    "https://www.commodityonline.com/"
    "mandiprices/arecanut-betelnutsupari"
)

SOURCE_NAME = "COMMODITYONLINE"

ROOT = Path(__file__).resolve().parents[1]

ARCHIVE_DIR = (
    ROOT / "data" / "market-intelligence" / "commodityonline"
)

RAW_DIR = ARCHIVE_DIR / "raw"

ARCHIVE_FILE = (
    ARCHIVE_DIR / "commodityonline_mandi_prices.jsonl"
)


def sha256_bytes(value):
    return hashlib.sha256(value).hexdigest()


def sha256_text(value):
    return sha256_bytes(value.encode("utf-8"))


def canonical_json(value):
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":")
    )


class TableParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.current_table = None
        self.current_row = None
        self.current_cell = None

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()

        if tag == "table":
            self.current_table = []
            self.tables.append(self.current_table)

        elif tag == "tr" and self.current_table is not None:
            self.current_row = []

        elif tag in ("td", "th") and self.current_row is not None:
            self.current_cell = []

    def handle_data(self, data):
        if self.current_cell is not None:
            self.current_cell.append(data)

    def handle_endtag(self, tag):
        tag = tag.lower()

        if tag in ("td", "th") and self.current_cell is not None:
            value = " ".join(
                part.strip()
                for part in self.current_cell
                if part.strip()
            )
            self.current_row.append(value)
            self.current_cell = None

        elif tag == "tr" and self.current_row is not None:
            if self.current_table is not None:
                if self.current_row:
                    self.current_table.append(self.current_row)
            self.current_row = None

        elif tag == "table":
            self.current_table = None
            self.current_row = None
            self.current_cell = None


def parse_price(value):
    if not value:
        return None

    cleaned = value.replace(",", "").strip()

    match = re.search(r"\d+(?:\.\d+)?", cleaned)

    if not match:
        return None

    try:
        number = Decimal(match.group(0))
    except InvalidOperation:
        return None

    if not number.is_finite() or number <= 0:
        return None

    if number == number.to_integral_value():
        return int(number)

    return float(number)


def parse_date(value):
    value = value.strip()

    formats = (
        "%d/%m/%Y",
        "%d-%B-%Y",
        "%d-%b-%Y",
        "%Y-%m-%d",
    )

    for fmt in formats:
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            pass

    return None


def normalize_header(value):
    return re.sub(
        r"[^a-z0-9]+",
        " ",
        value.lower()
    ).strip()


def find_price_table(tables):
    required = {
        "commodity",
        "arrival date",
        "variety",
        "state",
        "district",
        "market",
        "min price",
        "max price",
        "avg price",
    }

    for table in tables:
        if not table:
            continue

        header_index = None
        headers = None

        for index, row in enumerate(table):
            normalized = [
                normalize_header(cell)
                for cell in row
            ]

            if required.issubset(set(normalized)):
                header_index = index
                headers = normalized
                break

        if header_index is not None:
            return headers, table[header_index + 1:]

    return None, []


def get_field(row, headers, field):
    try:
        index = headers.index(field)
        return row[index].strip()
    except (ValueError, IndexError):
        return ""


def make_record(row, headers, fetched_at, response_hash):
    raw = {
        "commodity": get_field(row, headers, "commodity"),
        "arrival_date": get_field(row, headers, "arrival date"),
        "variety": get_field(row, headers, "variety"),
        "state": get_field(row, headers, "state"),
        "district": get_field(row, headers, "district"),
        "market": get_field(row, headers, "market"),
        "min_price": get_field(row, headers, "min price"),
        "max_price": get_field(row, headers, "max price"),
        "avg_price": get_field(row, headers, "avg price"),
    }

    observation_date = parse_date(raw["arrival_date"])

    minimum = parse_price(raw["min_price"])
    maximum = parse_price(raw["max_price"])
    average = parse_price(raw["avg_price"])

    issues = []

    if not observation_date:
        issues.append("invalid_or_missing_observation_date")

    if not raw["commodity"]:
        issues.append("commodity_missing")

    if not raw["market"]:
        issues.append("market_missing")

    if not raw["variety"]:
        issues.append("variety_missing")

    if minimum is None:
        issues.append("minimum_price_missing_or_invalid")

    if maximum is None:
        issues.append("maximum_price_missing_or_invalid")

    if average is None:
        issues.append("average_price_missing_or_invalid")

    if (
        minimum is not None
        and maximum is not None
        and minimum > maximum
    ):
        issues.append("minimum_price_exceeds_maximum")

    if (
        minimum is not None
        and maximum is not None
        and average is not None
        and not minimum <= average <= maximum
    ):
        issues.append("average_price_outside_minimum_maximum")

    normalized = {
        "schema_version": 1,
        "source": SOURCE_NAME,
        "source_type": "aggregator_reported_mandi_price",
        "verification_status": "unverified_aggregator_observation",
        "commodity": raw["commodity"],
        "observation_date": observation_date,
        "variety": raw["variety"],
        "state": raw["state"],
        "district": raw["district"],
        "market": raw["market"],
        "minimum_price": minimum,
        "maximum_price": maximum,
        "average_price": average,
        "currency": "INR",
        "unit": "Rs./Quintal",
        "validation_status": "validated" if not issues else "flagged",
        "validation_issues": issues,
    }

    record_hash = sha256_text(canonical_json(normalized))

    raw_hash = sha256_text(canonical_json(raw))

    return {
        **normalized,
        "source_url": SOURCE_URL,
        "raw_record": raw,
        "raw_record_sha256": raw_hash,
        "raw_response_sha256": response_hash,
        "record_sha256": record_hash,
        "fetched_at": fetched_at,
    }


def read_existing_hashes():
    hashes = set()

    if not ARCHIVE_FILE.exists():
        return hashes

    with ARCHIVE_FILE.open("r", encoding="utf-8") as handle:
        for line in handle:
            try:
                record = json.loads(line)
                value = record.get("record_sha256")
                if value:
                    hashes.add(value)
            except json.JSONDecodeError:
                continue

    return hashes


def fetch_page():
    request = Request(
        SOURCE_URL,
        headers={
            "User-Agent": (
                "Mozilla/5.0 "
                "(compatible; KRUSHIK-AI-Research/1.0)"
            ),
            "Accept": "text/html,application/xhtml+xml",
        },
    )

    with urlopen(request, timeout=45) as response:
        status = response.status
        content_type = response.headers.get("Content-Type", "")
        final_url = response.geturl()
        body = response.read()

    return status, content_type, final_url, body


def main():
    parser = argparse.ArgumentParser(
        description="CommodityOnline arecanut mandi price collector"
    )

    parser.add_argument(
        "--apply",
        action="store_true",
        help="Save raw snapshot and append new records"
    )

    args = parser.parse_args()

    print("\nKRUSHIK AI — COMMODITYONLINE COLLECTOR")
    print("=" * 65)

    print("Source:", SOURCE_URL)
    print("Mode:", "APPLY" if args.apply else "DRY-RUN")

    try:
        status, content_type, final_url, body = fetch_page()
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        print("\nFETCH FAILED:", str(exc))
        sys.exit(1)

    if status != 200:
        print("\nUnexpected HTTP status:", status)
        sys.exit(1)

    if "html" not in content_type.lower():
        print("\nUnexpected content type:", content_type)
        sys.exit(1)

    response_hash = sha256_bytes(body)
    fetched_at = datetime.now(timezone.utc).isoformat()

    html = body.decode("utf-8", errors="replace")

    table_parser = TableParser()
    table_parser.feed(html)

    headers, rows = find_price_table(table_parser.tables)

    if not headers:
        print("\nCould not locate the expected mandi-price table.")
        print("No files written.")
        sys.exit(1)

    print("\nHTTP STATUS:", status)
    print("CONTENT TYPE:", content_type)
    print("FINAL URL:", final_url)
    print("RESPONSE BYTES:", len(body))
    print("RESPONSE SHA-256:", response_hash)
    print("TABLES DISCOVERED:", len(table_parser.tables))
    print("MATCHING DATA ROWS:", len(rows))

    records = []

    for row in rows:
        if len(row) < len(headers):
            continue

        record = make_record(
            row,
            headers,
            fetched_at,
            response_hash
        )

        if record["commodity"]:
            records.append(record)

    existing_hashes = read_existing_hashes()

    new_records = [
        record
        for record in records
        if record["record_sha256"] not in existing_hashes
    ]

    flagged = [
        record
        for record in records
        if record["validation_status"] == "flagged"
    ]

    print("\n========== COLLECTION SUMMARY ==========")
    print("Parsed records:", len(records))
    print("Already archived:", len(records) - len(new_records))
    print("New records:", len(new_records))
    print("Flagged records:", len(flagged))

    print("\n========== SAMPLE RECORDS ==========")

    for record in records[:10]:
        print(
            json.dumps(
                record,
                ensure_ascii=False,
                indent=2
            )
        )

    print("\n========== SOURCE SAFETY ==========")
    print("Source classification: aggregator-reported")
    print("Official AGMARKNET status: NOT ASSUMED")
    print("Independent verification: NOT COMPLETED")
    print("Existing AGMARKNET archive: NOT MODIFIED")
    print("Existing MAMCOS archive: NOT MODIFIED")
    print("Forecast models: NOT TRAINED")

    if not args.apply:
        print("\nDRY-RUN COMPLETE")
        print("No files written.")
        print("To save after reviewing this output, run:")
        print(
            "python3 scripts/commodityonline_source_collector.py --apply"
        )
        return

    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(timezone.utc).strftime(
        "%Y%m%dT%H%M%SZ"
    )

    snapshot_name = (
        f"commodityonline_arecanut_{timestamp}_"
        f"{response_hash[:12]}.html"
    )

    snapshot_path = RAW_DIR / snapshot_name

    manifest_path = RAW_DIR / (
        f"commodityonline_arecanut_{timestamp}.json"
    )

    snapshot_path.write_bytes(body)

    manifest = {
        "schema_version": 1,
        "source": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "final_url": final_url,
        "fetched_at": fetched_at,
        "http_status": status,
        "content_type": content_type,
        "response_bytes": len(body),
        "response_sha256": response_hash,
        "snapshot_file": snapshot_name,
        "parsed_record_count": len(records),
        "new_record_count": len(new_records),
        "flagged_record_count": len(flagged),
        "verification_status": "unverified_aggregator_source",
    }

    manifest_path.write_text(
        json.dumps(
            manifest,
            ensure_ascii=False,
            indent=2
        ) + "\n",
        encoding="utf-8"
    )

    appended = 0

    with ARCHIVE_FILE.open("a", encoding="utf-8") as handle:
        for record in new_records:
            handle.write(
                json.dumps(
                    record,
                    ensure_ascii=False,
                    sort_keys=True
                ) + "\n"
            )
            appended += 1

    print("\n========== SAVE RESULT ==========")
    print("STATUS: COMPLETED")
    print("RAW SNAPSHOT:", snapshot_path.relative_to(ROOT))
    print("MANIFEST:", manifest_path.relative_to(ROOT))
    print("ARCHIVE:", ARCHIVE_FILE.relative_to(ROOT))
    print("RECORDS APPENDED:", appended)
    print("DUPLICATES SKIPPED:", len(records) - appended)
    print("FLAGGED RECORDS:", len(flagged))
    print("Existing source archives were not modified.")
    print("No model training performed.")


if __name__ == "__main__":
    main()
