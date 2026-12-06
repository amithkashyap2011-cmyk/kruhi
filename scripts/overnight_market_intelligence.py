import os
import json
import time
import hashlib
import urllib.request
import urllib.parse
from pathlib import Path
from datetime import datetime, time as dt_time
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "market-intelligence"
RAW = DATA / "raw"
RAW.mkdir(parents=True, exist_ok=True)

TZ = ZoneInfo("Asia/Kolkata")
END_TIME = dt_time(8, 0)
INTERVAL = int(os.getenv("POLL_INTERVAL_SECONDS", "900"))

API_KEY = os.getenv("DATA_GOV_IN_API_KEY", "").strip()
RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070"
API_URL = f"https://api.data.gov.in/resource/{RESOURCE_ID}"

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")

CATALOG_URL = (
    "https://www.data.gov.in/catalog/"
    "current-daily-price-various-commodities-various-markets-mandi"
)

SEEN_FILE = DATA / "seen_records.json"
RECORDS_FILE = DATA / "market_records.jsonl"
EMBEDDINGS_FILE = DATA / "ollama_embeddings.jsonl"
LOG_FILE = DATA / "overnight.log"

MARKETS = [
    "shivamogga", "shimoga", "thirthahalli",
    "sagar", "bhadravathi", "shikaripura",
    "hosanagar", "soraba"
]

COMMODITIES = [
    "arecanut", "paddy", "coffee", "black pepper",
    "coconut", "maize", "finger millet", "ginger"
]


def log(message):
    line = f"[{datetime.now(TZ).isoformat(timespec='seconds')}] {message}"
    print(line, flush=True)
    with LOG_FILE.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def request_json(url, payload=None, timeout=60):
    headers = {"User-Agent": "KRUSHIK-AI-local-research/1.0"}

    if payload is not None:
        body = json.dumps(payload).encode()
        headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            url, data=body, headers=headers, method="POST"
        )
    else:
        req = urllib.request.Request(url, headers=headers)

    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def get_records():
    params = {
        "api-key": API_KEY,
        "format": "json",
        "limit": "1000",
        "filters[state]": "Karnataka",
        "filters[district]": "Shivamogga",
    }
    url = API_URL + "?" + urllib.parse.urlencode(params)

    try:
        result = request_json(url)
    except Exception as error:
        log(f"Filtered AGMARKNET request failed: {error}")
        log("No unfiltered national fallback will be attempted.")
        raise

    # A valid API response must be an object with an explicit records array.
    # Missing or malformed response fields must never be treated as zero prices.
    if not isinstance(result, dict):
        raise ValueError(
            "Unexpected AGMARKNET response: expected a JSON object."
        )

    if "records" not in result:
        response_keys = sorted(str(k) for k in result.keys())
        raise ValueError(
            "Unexpected AGMARKNET response: records field is missing; "
            f"response fields={response_keys[:20]}"
        )

    records = result["records"]

    if not isinstance(records, list):
        raise ValueError(
            "Unexpected AGMARKNET response: records field is not a list."
        )

    malformed = [
        index for index, record in enumerate(records)
        if not isinstance(record, dict) or not record
    ]

    if malformed:
        raise ValueError(
            "Malformed AGMARKNET records: expected non-empty objects; "
            f"invalid row indexes={malformed[:20]}"
        )

    if not records:
        log("AGMARKNET returned a valid empty Karnataka/Shivamogga records list.")

    return records

def value(record, *names):
    normalized = {
        str(k).strip().lower().replace(" ", "_"): v
        for k, v in record.items()
    }

    for name in names:
        result = normalized.get(name.lower().replace(" ", "_"))
        if result is not None and str(result).strip():
            return result

    return None


def local_relevance(record):
    state = str(value(record, "state") or "").lower()
    district = str(value(record, "district") or "").lower()
    market = str(value(record, "market", "market_name") or "").lower()
    commodity = str(value(record, "commodity", "commodity_name") or "").lower()

    if "karnataka" not in state:
        return False

    local_area = (
        "shivamogga" in district
        or "shimoga" in district
        or any(m in market for m in MARKETS)
    )

    relevant_crop = any(c in commodity for c in COMMODITIES)

    return local_area and relevant_crop


def valid_price_record(record):
    modal = value(record, "modal_price", "modal price")
    minimum = value(record, "min_price", "minimum_price", "min price")
    maximum = value(record, "max_price", "maximum_price", "max price")
    date = value(record, "price_date", "arrival_date", "date")

    try:
        modal = float(str(modal).replace(",", ""))
        if modal < 0 or not date:
            return False

        if minimum not in (None, ""):
            minimum = float(str(minimum).replace(",", ""))
            if minimum < 0 or minimum > modal:
                return False

        if maximum not in (None, ""):
            maximum = float(str(maximum).replace(",", ""))
            if maximum < modal:
                return False

        return True
    except (ValueError, TypeError):
        return False


def fingerprint(record):
    raw = json.dumps(record, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def load_seen():
    if SEEN_FILE.exists():
        return set(json.loads(SEEN_FILE.read_text()))
    return set()


def save_seen(seen):
    SEEN_FILE.write_text(json.dumps(sorted(seen)))


def record_text(record):
    fields = [
        ("Market", value(record, "market", "market_name")),
        ("District", value(record, "district")),
        ("State", value(record, "state")),
        ("Commodity", value(record, "commodity", "commodity_name")),
        ("Variety", value(record, "variety")),
        ("Grade", value(record, "grade")),
        ("Date", value(record, "price_date", "arrival_date", "date")),
        ("Minimum price", value(record, "min_price", "minimum_price")),
        ("Maximum price", value(record, "max_price", "maximum_price")),
        ("Modal price", value(record, "modal_price")),
        ("Arrivals", value(record, "arrivals", "arrival_quantity")),
    ]

    return "\n".join(
        f"{key}: {val}" for key, val in fields if val is not None
    )


def ollama_model_available():
    try:
        result = request_json(OLLAMA_URL + "/api/tags")
        models = [
            item.get("name", "")
            for item in result.get("models", [])
        ]
        return any(
            m == EMBED_MODEL or m.startswith(EMBED_MODEL + ":")
            for m in models
        )
    except Exception:
        return False


def create_embeddings(records):
    if not ollama_model_available():
        log(
            f"Ollama embedding model '{EMBED_MODEL}' unavailable. "
            "Raw records will still be collected."
        )
        return 0

    texts = [record_text(r) for r in records]
    embedded_count = 0

    for start in range(0, len(records), 16):
        batch_records = records[start:start + 16]
        batch_texts = texts[start:start + 16]

        try:
            result = request_json(
                OLLAMA_URL + "/api/embed",
                {
                    "model": EMBED_MODEL,
                    "input": batch_texts,
                    "truncate": True
                }
            )

            vectors = result.get("embeddings", [])

            if len(vectors) != len(batch_records):
                log("Embedding count mismatch; batch skipped.")
                continue

            with EMBEDDINGS_FILE.open("a", encoding="utf-8") as f:
                for record, text, vector in zip(
                    batch_records, batch_texts, vectors
                ):
                    item = {
                        "source": "AGMARKNET via data.gov.in",
                        "source_catalog": CATALOG_URL,
                        "indexed_at": datetime.now(TZ).isoformat(),
                        "text": text,
                        "embedding_model": EMBED_MODEL,
                        "embedding": vector,
                        "record": record
                    }
                    f.write(json.dumps(item, ensure_ascii=False) + "\n")
                    embedded_count += 1

        except Exception as error:
            log(f"Ollama embedding error: {error}")

    return embedded_count


def collect_cycle(seen):
    records = get_records()
    timestamp = datetime.now(TZ).strftime("%Y%m%d_%H%M%S")
    raw_path = RAW / f"agmarknet_{timestamp}.json"
    raw_path.write_text(json.dumps(records, ensure_ascii=False, indent=2))

    if not records:
        log("SOURCE WARNING: zero records; existing data preserved.")
        return {"fetched": 0, "local_matches": 0, "new_records": 0}

    relevant = [r for r in records if local_relevance(r)]
    if not relevant:
        log("SOURCE WARNING: no local matches; existing data preserved.")
        return {
            "fetched": len(records),
            "local_matches": 0,
            "new_records": 0,
        }

    updated_seen = set(seen)
    new_records = []
    for record in relevant:
        key = fingerprint(record)
        if key not in updated_seen:
            new_records.append(record)
            updated_seen.add(key)

    if not new_records:
        log(
            f"Fetched={len(records)} | Local matches={len(relevant)} | "
            "New=0 | Existing records preserved."
        )
        return {
            "fetched": len(records),
            "local_matches": len(relevant),
            "new_records": 0,
        }

    with RECORDS_FILE.open("a", encoding="utf-8") as f:
        for record in new_records:
            item = {
                "source": "AGMARKNET via data.gov.in",
                "source_catalog": CATALOG_URL,
                "collected_at": datetime.now(TZ).isoformat(),
                "price_validated": valid_price_record(record),
                "record": record
            }
            f.write(json.dumps(item, ensure_ascii=False) + chr(10))

    valid = [r for r in new_records if valid_price_record(r)]
    embedded = create_embeddings(valid) if valid else 0
    save_seen(updated_seen)
    seen.update(updated_seen)

    log(
        f"Fetched={len(records)} | Local matches={len(relevant)} | "
        f"New={len(new_records)} | Valid price rows={len(valid)} | "
        f"Embedded={embedded}"
    )
    return {
        "fetched": len(records),
        "local_matches": len(relevant),
        "new_records": len(new_records),
    }

def main():
    if not API_KEY:
        raise SystemExit(
            "Missing DATA_GOV_IN_API_KEY. Set your data.gov.in API key first."
        )

    now = datetime.now(TZ)
    deadline = datetime.combine(now.date(), END_TIME, tzinfo=TZ)

    if now >= deadline:
        raise SystemExit("It is already 8:00 AM IST or later. Nothing started.")

    log("KRUSHIK AI overnight collection started.")
    log(f"Stop deadline: {deadline.isoformat()}")
    log(f"Polling interval: {INTERVAL} seconds")

    seen = load_seen()

    while datetime.now(TZ) < deadline:
        try:
            collect_cycle(seen)
        except Exception as error:
            log(f"Collection cycle failed: {error}")

        remaining = (deadline - datetime.now(TZ)).total_seconds()
        if remaining <= 0:
            break

        time.sleep(min(INTERVAL, remaining))

    log("8:00 AM IST reached. Overnight collection stopped.")
    log(f"Raw records file: {RECORDS_FILE}")
    log(f"Embedding file: {EMBEDDINGS_FILE}")


if __name__ == "__main__":
    main()
