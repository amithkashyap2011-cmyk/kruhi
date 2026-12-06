import json
import re
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]

FILES = {
    "COMMODITYONLINE": ROOT / "data/market-intelligence/commodityonline/commodityonline_mandi_prices.jsonl",
    "AGMARKNET": ROOT / "data/market-intelligence/daily/agmarknet_daily_prices.jsonl",
}

ALIASES = {
    "date": ["observation_date", "arrival_date", "date", "reported_date"],
    "market": ["market", "market_name", "mandi", "apmc"],
    "district": ["district", "district_name"],
    "state": ["state", "state_name"],
    "variety": ["variety", "variety_name", "grade"],
    "commodity": ["commodity", "commodity_name", "crop"],
    "price": ["average_price", "avg_price", "modal_price", "modal", "price"],
}

def read_jsonl(path):
    records = []
    if not path.exists():
        print("MISSING FILE:", path)
        return records

    with path.open("r", encoding="utf-8") as f:
        for line_number, line in enumerate(f, 1):
            try:
                obj = json.loads(line)
                if isinstance(obj, dict):
                    records.append(obj)
            except Exception:
                print(f"Invalid JSON: {path.name}, line {line_number}")
    return records

def get_value(record, aliases):
    for key in aliases:
        value = record.get(key)
        if value is not None and str(value).strip():
            return value
    return None

def clean(value):
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip().upper()

def normalize_date(value):
    if not value:
        return ""
    value = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        from datetime import datetime
        try:
            return datetime.strptime(value, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return value

def normalize_price(value):
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    match = re.search(r"\d[\d,]*(?:\.\d+)?", str(value).replace(",", ""))
    if not match:
        return None
    try:
        return float(match.group())
    except ValueError:
        return None

def extract(record):
    return {
        "date": normalize_date(get_value(record, ALIASES["date"])),
        "market": clean(get_value(record, ALIASES["market"])),
        "district": clean(get_value(record, ALIASES["district"])),
        "state": clean(get_value(record, ALIASES["state"])),
        "variety": clean(get_value(record, ALIASES["variety"])),
        "commodity": clean(get_value(record, ALIASES["commodity"])),
        "price": normalize_price(get_value(record, ALIASES["price"])),
    }

def main():
    print("KRUSHIK AI — COMMODITYONLINE / AGMARKNET OVERLAP AUDIT")
    print("=" * 65)

    data = {
        name: read_jsonl(path)
        for name, path in FILES.items()
    }

    for name, records in data.items():
        print(f"\n{name}")
        print("Records:", len(records))
        if records:
            print("Available fields:", ", ".join(sorted(records[0].keys())))
            print("First record sample:")
            print(json.dumps(records[0], indent=2, ensure_ascii=False)[:2500])

    co = [extract(r) for r in data["COMMODITYONLINE"]]
    ag = [extract(r) for r in data["AGMARKNET"]]

    print("\n" + "=" * 65)
    print("FIELD COVERAGE")
    print("=" * 65)

    for name, records in (("COMMODITYONLINE", co), ("AGMARKNET", ag)):
        print(f"\n{name}")
        for field in ALIASES:
            count = sum(bool(r.get(field)) for r in records)
            print(f"{field}: {count}/{len(records)}")

    def identity(r):
        return (
            r["date"], r["market"], r["variety"],
            r["district"], r["state"]
        )

    ag_index = {}
    for record in ag:
        key = identity(record)
        if all(key):
            ag_index.setdefault(key, []).append(record)

    matched = []
    unmatched = []
    incomplete = []

    for record in co:
        key = identity(record)
        if not all(key):
            incomplete.append(record)
            continue

        candidates = ag_index.get(key, [])
        if candidates:
            for candidate in candidates:
                matched.append((record, candidate))
        else:
            unmatched.append(record)

    exact = 0
    different = 0
    no_comparable_price = 0

    print("\n" + "=" * 65)
    print("OVERLAP RESULTS")
    print("=" * 65)
    print("CommodityOnline records:", len(co))
    print("AGMARKNET records:", len(ag))
    print("Matching market/date/variety identities:", len(matched))
    print("No matching AGMARKNET identity:", len(unmatched))
    print("Incomplete identity fields:", len(incomplete))

    print("\nMATCH DETAILS")
    for left, right in matched:
        a = left["price"]
        b = right["price"]

        if a is None or b is None:
            status = "PRICE_NOT_COMPARABLE"
            no_comparable_price += 1
        elif abs(a - b) < 0.01:
            status = "SAME_PRICE"
            exact += 1
        else:
            status = "PRICE_DIFFERENCE"
            different += 1

        print(
            f"{status} | {left['date']} | {left['market']} | "
            f"{left['variety']} | CO={a} | AGMARKNET={b}"
        )

    print("\nUNMATCHED COMMODITYONLINE RECORDS")
    for record in unmatched:
        print(
            record["date"], "|", record["state"], "|",
            record["district"], "|", record["market"], "|",
            record["variety"], "| price:", record["price"]
        )

    print("\nINCOMPLETE COMMODITYONLINE RECORDS")
    for record in incomplete:
        print(json.dumps(record, ensure_ascii=False))

    print("\n" + "=" * 65)
    print("PRICE COMPARISON SUMMARY")
    print("=" * 65)
    print("Same price:", exact)
    print("Different price:", different)
    print("Price not comparable:", no_comparable_price)

    print("\nSAFETY")
    print("READ ONLY: True")
    print("AGMARKNET archive modified: False")
    print("CommodityOnline archive modified: False")
    print("Records promoted to verified: 0")
    print("Model training performed: False")

if __name__ == "__main__":
    main()
