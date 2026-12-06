import argparse
import json
import re
import sys
import urllib.request
import urllib.error
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data/market-intelligence/ollama_embeddings.jsonl"

OLLAMA_URL = "http://127.0.0.1:11434"
CHAT_MODEL = "qwen:latest"

MARKET_ALIASES = {
    "thirthahalli": ["thirthahalli", "tirthahalli"],
    "shivamogga": ["shivamogga", "shimoga"],
    "sagar": ["sagar"],
    "bhadravathi": ["bhadravathi", "bhadra"],
    "shikaripura": ["shikaripura"],
    "hosanagar": ["hosanagar"],
    "soraba": ["soraba"],
}

COMMODITY_ALIASES = {
    "arecanut": ["arecanut", "betelnut", "supari"],
    "black pepper": ["black pepper", "pepper"],
    "paddy": ["paddy", "rice"],
    "coffee": ["coffee"],
    "coconut": ["coconut"],
    "maize": ["maize", "corn"],
    "finger millet": ["finger millet", "ragi"],
    "ginger": ["ginger"],
}


def normalize(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def parse_date(value):
    if not value:
        return None

    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(str(value), fmt).date()
        except ValueError:
            pass

    return None


def number(value):
    try:
        result = float(str(value).replace(",", "").strip())
        if result < 0:
            return None
        return result
    except (TypeError, ValueError):
        return None


def format_price(value):
    if value is None:
        return "Not available"

    if value.is_integer():
        return f"₹{value:,.0f}"

    return f"₹{value:,.2f}"


def load_records():
    if not DATA_FILE.exists():
        raise RuntimeError(f"File not found: {DATA_FILE}")

    records = []
    seen = set()

    with DATA_FILE.open(encoding="utf-8") as file:
        for line_number, line in enumerate(file, 1):
            if not line.strip():
                continue

            try:
                item = json.loads(line)
                record = item.get("record", {})

                if not isinstance(record, dict):
                    continue

                key = item.get("record_hash")
                if not key:
                    key = json.dumps(record, sort_keys=True)

                if key in seen:
                    continue

                seen.add(key)

                minimum = number(record.get("min_price"))
                maximum = number(record.get("max_price"))
                modal = number(record.get("modal_price"))

                if minimum is None or maximum is None or modal is None:
                    continue

                if minimum > maximum or not minimum <= modal <= maximum:
                    print(
                        f"Warning: invalid price range at line {line_number}",
                        file=sys.stderr
                    )
                    continue

                records.append({
                    "record": record,
                    "hash": key,
                    "minimum": minimum,
                    "maximum": maximum,
                    "modal": modal,
                    "date": parse_date(record.get("arrival_date")),
                    "source": item.get("source", "Source not specified"),
                    "text": item.get("text", "")
                })

            except (json.JSONDecodeError, AttributeError):
                print(
                    f"Warning: skipped invalid record at line {line_number}",
                    file=sys.stderr
                )

    return records


def detect_filter(question, aliases):
    q = normalize(question)

    for canonical, variants in aliases.items():
        for variant in variants:
            if normalize(variant) in q:
                return canonical

    return None


def detect_variety(question, records):
    q = normalize(question)

    varieties = {
        normalize(row["record"].get("variety", "")): row["record"].get("variety")
        for row in records
        if row["record"].get("variety")
    }

    for normalized, original in sorted(
        varieties.items(), key=lambda x: len(x[0]), reverse=True
    ):
        if normalized and normalized in q:
            return original

    return None


def filter_records(records, question, market, commodity, variety):
    selected_market = market or detect_filter(question, MARKET_ALIASES)
    selected_commodity = commodity or detect_filter(
        question, COMMODITY_ALIASES
    )
    selected_variety = variety or detect_variety(question, records)

    filtered = []

    for row in records:
        record = row["record"]

        market_name = normalize(record.get("market"))
        commodity_name = normalize(record.get("commodity"))
        variety_name = normalize(record.get("variety"))

        if selected_market:
            aliases = MARKET_ALIASES.get(
                selected_market, [selected_market]
            )
            if not any(normalize(a) in market_name for a in aliases):
                continue

        if selected_commodity:
            aliases = COMMODITY_ALIASES.get(
                selected_commodity, [selected_commodity]
            )
            if not any(normalize(a) in commodity_name for a in aliases):
                continue

        if selected_variety:
            if normalize(selected_variety) != variety_name:
                continue

        filtered.append(row)

    return filtered, selected_market, selected_commodity, selected_variety


def print_report(rows, market, commodity, variety):
    print("\n" + "=" * 76)
    print("KRUSHIK AI - MARKET INTELLIGENCE V2")
    print("=" * 76)

    print("Market:", market or "All available markets")
    print("Commodity:", commodity or "All available commodities")
    print("Variety:", variety or "All available varieties")
    print("Matching valid records:", len(rows))

    if not rows:
        print("\nNo matching verified price observations were found.")
        print("Do not interpret missing records as zero prices.")
        return

    rows.sort(
        key=lambda x: (
            x["date"] is not None,
            x["date"] or datetime.min.date()
        ),
        reverse=True
    )

    print("\n" + "-" * 76)
    print(
        f"{'Market':20} {'Variety':14} {'Min':>10} "
        f"{'Max':>10} {'Modal':>10} {'Date':>12}"
    )
    print("-" * 76)

    for row in rows:
        record = row["record"]
        market_name = str(record.get("market", "Unknown"))[:20]
        variety_name = str(record.get("variety", "Unknown"))[:14]
        date_text = (
            row["date"].strftime("%d/%m/%Y")
            if row["date"] else str(record.get("arrival_date", "Unknown"))
        )

        print(
            f"{market_name:20} {variety_name:14} "
            f"{format_price(row['minimum']):>10} "
            f"{format_price(row['maximum']):>10} "
            f"{format_price(row['modal']):>10} "
            f"{date_text:>12}"
        )

    print("-" * 76)

    highest = max(rows, key=lambda x: x["modal"])
    lowest = min(rows, key=lambda x: x["modal"])

    print("\nDETERMINISTIC PRICE ANALYSIS")
    print("-" * 40)

    print(
        "Highest modal price:",
        format_price(highest["modal"]),
        "|",
        highest["record"].get("market"),
        "|",
        highest["record"].get("variety"),
        "|",
        highest["record"].get("arrival_date")
    )

    print(
        "Lowest modal price:",
        format_price(lowest["modal"]),
        "|",
        lowest["record"].get("market"),
        "|",
        lowest["record"].get("variety"),
        "|",
        lowest["record"].get("arrival_date")
    )

    average_modal = sum(row["modal"] for row in rows) / len(rows)

    print("Average modal price across matching records:",
          format_price(average_modal))

    dates = [row["date"] for row in rows if row["date"]]
    if dates:
        print("Observation date range:",
              min(dates).strftime("%d/%m/%Y"),
              "to",
              max(dates).strftime("%d/%m/%Y"))

    units = {
        str(row["record"].get("price_unit"))
        for row in rows
        if row["record"].get("price_unit")
    }

    if len(units) > 1:
        print("Warning: records have different price units:", units)
    elif len(units) == 1:
        print("Source price unit:", next(iter(units)))
    else:
        print("Price unit: INR/quintal")
        print("Unit basis: Standard AGMARKNET reporting convention")
        print("Disclosure: Unit is not explicitly present in the API row.")

    sources = sorted({row["source"] for row in rows})
    print("Source:", "; ".join(sources))

    print("\nIMPORTANT")
    print("These are source-reported observations, not guaranteed")
    print("transaction prices or confirmation of today's live prices.")
    print("The average above is an arithmetic average of the retrieved")
    print("modal observations, not a volume-weighted market average.")



def explain_with_qwen(question, rows):
    if not rows:
        return "No matching market observations are available."

    modal_values = [float(row["modal"]) for row in rows]

    highest = max(rows, key=lambda row: float(row["modal"]))
    lowest = min(rows, key=lambda row: float(row["modal"]))

    average = sum(modal_values) / len(modal_values)

    highest_record = highest["record"]
    lowest_record = lowest["record"]

    dates = sorted({
        str(row["record"].get("arrival_date", "Unknown"))
        for row in rows
    })

    date_text = dates[0] if len(dates) == 1 else ", ".join(dates)

    market = highest_record.get("market", "Unknown market")
    commodity = highest_record.get("commodity", "Unknown commodity")

    highest_name = highest_record.get("variety") or "Unspecified"
    lowest_name = lowest_record.get("variety") or "Unspecified"

    # All calculations are performed by Python, not by the language model.
    facts = {
        "market": market,
        "commodity": commodity,
        "observation_dates": dates,
        "number_of_observations": len(rows),
        "highest_modal_price": round(float(highest["modal"]), 2),
        "highest_variety": highest_name,
        "lowest_modal_price": round(float(lowest["modal"]), 2),
        "lowest_variety": lowest_name,
        "average_modal_price": round(average, 2),
        "source": highest.get("source", "AGMARKNET via data.gov.in")
    }

    if len(rows) == 1:
        fallback = (
            f"One matching {commodity} observation was found at {market} "
            f"on {date_text}. Its modal price was "
            f"₹{modal_values[0]:,.2f}. This is a source-reported "
            f"observation, not confirmation of today's live price."
        )
    else:
        fallback = (
            f"{len(rows)} matching {commodity} observations were found "
            f"at {market} for {date_text}. "
            f"{highest_name} recorded the highest modal price at "
            f"₹{float(highest['modal']):,.2f}, while {lowest_name} "
            f"recorded the lowest at ₹{float(lowest['modal']):,.2f}. "
            f"The arithmetic average modal price was ₹{average:,.2f}. "
            f"These are source-reported observations, not guaranteed "
            f"transaction prices or confirmation of today's live prices."
        )

    payload = {
        "model": CHAT_MODEL,
        "stream": False,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are KRUSHIK AI, an agricultural market "
                    "information assistant. Explain the supplied "
                    "precalculated facts in 2 or 3 short sentences. "
                    "Do not calculate or change numbers. Do not invent "
                    "facts, units, trends, causes or recommendations. "
                    "Do not list every observation. Clearly describe "
                    "the figures as recorded observations, not live "
                    "transaction prices. Return only the explanation."
                )
            },
            {
                "role": "user",
                "content": (
                    "User question: " + question +
                    "\nPython-verified summary facts:\n" +
                    json.dumps(facts, ensure_ascii=False)
                )
            }
        ],
        "options": {
            "temperature": 0,
            "num_predict": 120,
            "num_ctx": 2048
        }
    }

    request = urllib.request.Request(
        OLLAMA_URL + "/api/chat",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"}
    )

    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            result = json.loads(response.read().decode())

        message = result.get("message", {}).get("content", "").strip()

        if not message or result.get("done_reason") == "length":
            return fallback

        return message

    except Exception as exc:
        print(f"Qwen unavailable; using Python summary: {exc}")
        return fallback

def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI deterministic market intelligence"
    )
    parser.add_argument("question", help="Natural language market question")
    parser.add_argument("--market", help="Explicit market filter")
    parser.add_argument("--commodity", help="Explicit commodity filter")
    parser.add_argument("--variety", help="Explicit variety filter")
    parser.add_argument(
        "--ai",
        action="store_true",
        help="Request an optional Qwen explanation"
    )

    args = parser.parse_args()

    records = load_records()
    print("Loaded valid embedded source records:", len(records))

    rows, market, commodity, variety = filter_records(
        records,
        args.question,
        args.market,
        args.commodity,
        args.variety
    )

    print_report(rows, market, commodity, variety)

    if rows and args.ai:
        print("\n" + "=" * 76)
        print("QWEN EXPLANATION")
        print("=" * 76)
        print(explain_with_qwen(args.question, rows))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(130)
    except Exception as exc:
        print(f"\nERROR: {exc}", file=sys.stderr)
        sys.exit(1)
