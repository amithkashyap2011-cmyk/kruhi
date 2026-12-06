import argparse
import json
import math
import os
import sys
import urllib.request
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data/market-intelligence/ollama_embeddings.jsonl"

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")
CHAT_MODEL = os.getenv("OLLAMA_CHAT_MODEL", "qwen:latest")
TOP_K = int(os.getenv("KRUSHIK_TOP_K", "5"))


def ollama_post(endpoint, payload, timeout=180):
    url = f"{OLLAMA_URL}{endpoint}"
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST"
    )

    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Ollama HTTP {exc.code}: {detail}") from exc
    except Exception as exc:
        raise RuntimeError(f"Cannot connect to Ollama: {exc}") from exc


def load_records():
    if not DATA_FILE.exists():
        raise RuntimeError(f"Embedding file not found: {DATA_FILE}")

    records = []
    with DATA_FILE.open(encoding="utf-8") as file:
        for line_number, line in enumerate(file, 1):
            if not line.strip():
                continue

            try:
                item = json.loads(line)
                vector = item.get("embedding")
                if not isinstance(vector, list) or not vector:
                    continue

                if not item.get("text") and not item.get("record"):
                    continue

                records.append(item)

            except json.JSONDecodeError:
                print(f"Warning: skipped invalid JSON at line {line_number}")

    if not records:
        raise RuntimeError("No usable embedded records found.")

    return records


def cosine_similarity(a, b):
    if len(a) != len(b):
        return -1.0

    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))

    if not norm_a or not norm_b:
        return -1.0

    return dot / (norm_a * norm_b)


def embed_query(question):
    result = ollama_post("/api/embed", {
        "model": EMBED_MODEL,
        "input": question,
        "truncate": True
    })

    vectors = result.get("embeddings")
    if not vectors or not vectors[0]:
        raise RuntimeError("Ollama did not return a query embedding.")

    return vectors[0]


def retrieve(question, records):
    query_vector = embed_query(question)
    ranked = []

    for item in records:
        vector = item.get("embedding", [])

        if len(vector) != len(query_vector):
            continue

        score = cosine_similarity(query_vector, vector)
        ranked.append((score, item))

    ranked.sort(key=lambda x: x[0], reverse=True)
    return ranked[:TOP_K]


def generate_answer(question, matches):
    evidence = []

    for index, (score, item) in enumerate(matches, 1):
        evidence.append(
            f"SOURCE RECORD {index}\n"
            f"Similarity: {score:.4f}\n"
            f"Source: {item.get('source', 'Not specified')}\n"
            f"Record text: {item.get('text', '')}\n"
            f"Original record: "
            f"{json.dumps(item.get('record', {}), ensure_ascii=False)}"
        )

    context = "\n\n".join(evidence)

    system_prompt = """
You are KRUSHIK AI, an agricultural market intelligence assistant.

STRICT DATA RULES:
1. Answer using ONLY the supplied source records.
2. Never invent, estimate, predict or assume a market price.
3. Never present an old observation as today's live price.
4. Preserve the source's commodity, variety, market and arrival date.
5. Distinguish minimum, maximum and modal prices.
6. Preserve the original price unit. Do not silently convert units.
7. If the requested market, commodity, variety or date is absent,
   clearly say that the available records do not establish the answer.
8. If records have different dates, identify those dates in comparisons.
9. Similarity scores are retrieval scores, not confidence percentages.
10. Do not treat retrieved records as a complete market survey.
11. State that prices are source-reported observations, not guaranteed
    transaction prices.
12. Do not make up sources or citations.

Give a clear, concise answer. Include relevant market, commodity,
variety, date, minimum, maximum, modal price and unit when available.
"""

    result = ollama_post("/api/chat", {
        "model": CHAT_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": (
                    f"Question: {question}\n\n"
                    f"Retrieved source evidence:\n{context}"
                )
            }
        ],
        "options": {
            "temperature": 0.1
        }
    })

    return result.get("message", {}).get("content", "").strip()


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI local agricultural intelligence"
    )
    parser.add_argument("question", help="Your agricultural market question")
    args = parser.parse_args()

    print("\nKRUSHIK AI - LOCAL INTELLIGENCE")
    print("=" * 45)

    records = load_records()
    print(f"Loaded embedded records: {len(records)}")
    print(f"Embedding model: {EMBED_MODEL}")
    print(f"Language model: {CHAT_MODEL}")

    matches = retrieve(args.question, records)

    if not matches:
        raise RuntimeError("No compatible records were retrieved.")

    print("\nGenerating answer...\n")
    answer = generate_answer(args.question, matches)

    if not answer:
        raise RuntimeError("The language model returned an empty answer.")

    print("=" * 45)
    print("KRUSHIK AI ANSWER")
    print("=" * 45)
    print(answer)

    print("\n" + "=" * 45)
    print("RETRIEVED SOURCE RECORDS")
    print("=" * 45)

    for index, (score, item) in enumerate(matches, 1):
        print(f"\n[{index}] Similarity: {score:.4f}")
        print("Source:", item.get("source", "Not specified"))
        print("Data:", item.get("text", ""))
        print("Record hash:", item.get("record_hash", "Not available"))

    print("\nNote: Similarity is not a confidence percentage.")
    print("Only the retrieved source records were supplied to the AI.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(130)
    except Exception as exc:
        print(f"\nERROR: {exc}", file=sys.stderr)
        sys.exit(1)
