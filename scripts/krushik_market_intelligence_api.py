#!/usr/bin/env python3

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import krushik_market_intelligence_v2 as engine


def date_key(value):
    try:
        return datetime.strptime(str(value), "%d/%m/%Y")
    except (ValueError, TypeError):
        return datetime.min


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--question", required=True)
    parser.add_argument("--ai", action="store_true")
    args = parser.parse_args()

    records = engine.load_records()

    rows, market, commodity, variety = engine.filter_records(
        records,
        args.question,
        None,
        None,
        None
    )

    if not rows:
        result = {
            "success": True,
            "query": args.question,
            "market": market,
            "commodity": commodity,
            "variety": variety,
            "observationCount": 0,
            "observations": [],
            "summary": None,
            "source": "AGMARKNET via data.gov.in",
            "message": "No matching market observations found."
        }
        print(json.dumps(result, ensure_ascii=False))
        return

    observations = []

    for row in rows:
        record = row["record"]

        observations.append({
            "market": record.get("market"),
            "district": record.get("district"),
            "state": record.get("state"),
            "commodity": record.get("commodity"),
            "variety": record.get("variety"),
            "grade": record.get("grade"),
            "date": record.get("arrival_date"),
            "minimumPrice": float(row["minimum"]),
            "maximumPrice": float(row["maximum"]),
            "modalPrice": float(row["modal"]),
            "source": row.get("source")
        })

    highest = max(observations, key=lambda item: item["modalPrice"])
    lowest = min(observations, key=lambda item: item["modalPrice"])

    average = sum(
        item["modalPrice"] for item in observations
    ) / len(observations)

    dates = sorted(
        {item["date"] for item in observations if item["date"]},
        key=date_key
    )

    result = {
        "success": True,
        "query": args.question,
        "market": market,
        "commodity": commodity,
        "variety": variety,
        "observationCount": len(observations),
        "observations": observations,
        "summary": {
            "highestModalPrice": highest["modalPrice"],
            "highestVariety": highest["variety"],
            "lowestModalPrice": lowest["modalPrice"],
            "lowestVariety": lowest["variety"],
            "averageModalPrice": round(average, 2),
            "observationDateFrom": dates[0] if dates else None,
            "observationDateTo": dates[-1] if dates else None
        },
        "currency": "INR",
        "priceUnit": None,
        "unitDisclosure": (
            "The source API row does not explicitly provide a price unit. "
            "Do not treat an inferred unit as source-verified."
        ),
        "source": "AGMARKNET via data.gov.in",
        "dataDisclaimer": (
            "Source-reported observations, not guaranteed transaction "
            "prices or confirmation of today's live prices."
        ),
        "averageDisclaimer": (
            "Arithmetic average of retrieved modal observations; "
            "not volume-weighted."
        ),
        "aiExplanation": None
    }

    if args.ai:
        result["aiExplanation"] = engine.explain_with_qwen(
            args.question,
            rows
        )

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
