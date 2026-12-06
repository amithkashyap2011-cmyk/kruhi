import json
import urllib.parse
import urllib.request
import hashlib
import sys

DATASET = "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"
BASE = "https://datasets-server.huggingface.co"

def get_json(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "KRUSHIK-AI/1.0"}
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        body = response.read()
        return json.loads(body.decode("utf-8")), body

def main():
    print("=" * 65)
    print("KRUSHIK AI — HISTORICAL ARECANUT DATASET FILTER")
    print("=" * 65)

    try:
        query = urllib.parse.urlencode({"dataset": DATASET})

        print("\n1. Checking dataset availability...")
        validity, _ = get_json(BASE + "/is-valid?" + query)
        print(json.dumps(validity, indent=2))

        print("\n2. Checking dataset split...")
        splits, _ = get_json(BASE + "/splits?" + query)
        print(json.dumps(splits, indent=2)[:3000])

        print("\n3. Inspecting dataset columns...")
        params = {
            "dataset": DATASET,
            "config": "default",
            "split": "train",
        }
        first_url = BASE + "/first-rows?" + urllib.parse.urlencode(params)
        first, _ = get_json(first_url)

        features = [
            item.get("name")
            for item in first.get("features", [])
        ]
        print("Columns:", features)

        required = [
            "State", "District", "Market", "Commodity",
            "Variety", "Arrival_Date", "Modal_Price"
        ]
        missing = [name for name in required if name not in features]

        if missing:
            print("Required columns missing:", missing)
            sys.exit(1)

        print("\n4. Filtering Karnataka Arecanut...")
        where = '"State"=\'Karnataka\' AND "Commodity"=\'Arecanut\''

        params = {
            "dataset": DATASET,
            "config": "default",
            "split": "train",
            "where": where,
            "length": 100,
            "offset": 0,
        }

        url = BASE + "/filter?" + urllib.parse.urlencode(params)
        result, body = get_json(url)

        rows = [
            item.get("row", {})
            for item in result.get("rows", [])
        ]

        print("Matching rows reported:", result.get("num_rows_total"))
        print("Sample rows returned:", len(rows))
        print("Partial result:", result.get("partial", False))
        print("Response SHA-256:", hashlib.sha256(body).hexdigest())

        print("\n5. Sample historical records:")
        for row in rows[:15]:
            print(json.dumps({
                "state": row.get("State"),
                "district": row.get("District"),
                "market": row.get("Market"),
                "commodity": row.get("Commodity"),
                "variety": row.get("Variety"),
                "date": str(row.get("Arrival_Date")),
                "min_price": row.get("Min_Price"),
                "max_price": row.get("Max_Price"),
                "modal_price": row.get("Modal_Price"),
            }, ensure_ascii=False))

        print("\nREAD ONLY: True")
        print("LOCAL ARCHIVES MODIFIED: False")
        print("MODEL TRAINING: False")

    except Exception as exc:
        print("\nPROBE FAILED:", type(exc).__name__, str(exc))
        print("No local archives were modified.")
        sys.exit(1)

if __name__ == "__main__":
    main()
