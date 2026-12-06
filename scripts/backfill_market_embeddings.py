import json
import hashlib
import urllib.request
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "market-intelligence"

INPUT = DATA / "market_records.jsonl"
OUTPUT = DATA / "ollama_embeddings.jsonl"

OLLAMA = "http://127.0.0.1:11434"
MODEL = "nomic-embed-text"
BATCH_SIZE = 16


def fingerprint(record):
    raw = json.dumps(record, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def valid_record(record):
    try:
        minimum = float(record["min_price"])
        maximum = float(record["max_price"])
        modal = float(record["modal_price"])

        datetime.strptime(record["arrival_date"], "%d/%m/%Y")

        return (
            minimum >= 0
            and minimum <= modal <= maximum
        )
    except (KeyError, ValueError, TypeError):
        return False


def make_text(record):
    fields = [
        ("State", record.get("state")),
        ("District", record.get("district")),
        ("Market", record.get("market")),
        ("Commodity", record.get("commodity")),
        ("Variety", record.get("variety")),
        ("Grade", record.get("grade")),
        ("Arrival date", record.get("arrival_date")),
        ("Minimum reported price", record.get("min_price")),
        ("Maximum reported price", record.get("max_price")),
        ("Modal reported price", record.get("modal_price")),
    ]

    return "\n".join(
        f"{key}: {value}"
        for key, value in fields
        if value is not None
    )


def embed(texts):
    payload = json.dumps({
        "model": MODEL,
        "input": texts,
        "truncate": True
    }).encode()

    request = urllib.request.Request(
        OLLAMA + "/api/embed",
        data=payload,
        headers={"Content-Type": "application/json"}
    )

    with urllib.request.urlopen(request, timeout=120) as response:
        result = json.loads(response.read().decode())

    vectors = result.get("embeddings", [])

    if len(vectors) != len(texts):
        raise RuntimeError("Embedding count mismatch")

    return vectors


if not INPUT.exists():
    raise SystemExit(f"Input file missing: {INPUT}")

records = []

with INPUT.open(encoding="utf-8") as file:
    for line in file:
        if not line.strip():
            continue

        item = json.loads(line)
        record = item.get("record", item)

        if valid_record(record):
            records.append(record)

existing = set()

if OUTPUT.exists():
    with OUTPUT.open(encoding="utf-8") as file:
        for line in file:
            if line.strip():
                item = json.loads(line)
                existing.add(item["record_hash"])

pending = []
for record in records:
    key = fingerprint(record)
    if key not in existing:
        pending.append((key, record))

print("Valid source records:", len(records))
print("Already embedded:", len(existing))
print("Pending embeddings:", len(pending))

created = 0

for start in range(0, len(pending), BATCH_SIZE):
    batch = pending[start:start + BATCH_SIZE]
    texts = [make_text(record) for _, record in batch]

    vectors = embed(texts)

    with OUTPUT.open("a", encoding="utf-8") as file:
        for (key, record), text, vector in zip(batch, texts, vectors):
            item = {
                "record_hash": key,
                "source": "AGMARKNET via data.gov.in",
                "indexed_at": datetime.now().astimezone().isoformat(),
                "embedding_model": MODEL,
                "text": text,
                "embedding": vector,
                "record": record
            }

            file.write(json.dumps(item, ensure_ascii=False) + "\n")
            created += 1

    print(f"Embedded {created}/{len(pending)}")

print("Backfill complete.")
print("New embeddings:", created)
print("Output:", OUTPUT)
