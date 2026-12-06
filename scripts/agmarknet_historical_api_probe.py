import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://agmarknet.ceda.ashoka.edu.in/api"

def request_json(url, payload=None):
    headers = {
        "User-Agent": "KRUSHIK-AI/1.0",
        "Accept": "application/json",
    }

    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    req = Request(url, data=data, headers=headers)

    with urlopen(req, timeout=90) as response:
        body = response.read()
        return response.status, response.headers.get("Content-Type", ""), body

def walk(obj):
    if isinstance(obj, dict):
        yield obj
        for value in obj.values():
            yield from walk(value)
    elif isinstance(obj, list):
        for value in obj:
            yield from walk(value)

def find_named_id(data, target):
    target = target.lower()

    for item in walk(data):
        name = None
        identifier = None

        for key in ("name", "commodity", "state", "label", "display_name"):
            value = item.get(key)
            if isinstance(value, str):
                name = value
                break

        for key in ("id", "commodity_id", "state_id", "value"):
            value = item.get(key)
            if isinstance(value, (int, str)) and str(value).isdigit():
                identifier = int(value)
                break

        if name and identifier is not None and target in name.lower():
            return {"name": name, "id": identifier, "record": item}

    return None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2025-10-01")
    parser.add_argument("--end", default="2025-10-31")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    try:
        datetime.strptime(args.start, "%Y-%m-%d")
        datetime.strptime(args.end, "%Y-%m-%d")
    except ValueError:
        print("ERROR: Dates must use YYYY-MM-DD.")
        sys.exit(1)

    if args.start > args.end:
        print("ERROR: Start date must be before end date.")
        sys.exit(1)

    print("=" * 65)
    print("KRUSHIK AI — CEDA HISTORICAL PRICE DISCOVERY")
    print("=" * 65)
    print("Period:", args.start, "to", args.end)
    print("Mode:", "APPLY" if args.apply else "DRY-RUN")

    try:
        print("\n1. Discovering commodities...")
        status, content_type, body = request_json(
            BASE + "/commodities"
        )
        commodities = json.loads(body.decode("utf-8-sig"))
        print("Commodity endpoint HTTP:", status)
        print("Commodity response type:", type(commodities).__name__)

        commodity = find_named_id(commodities, "arecanut")
        if not commodity:
            print("Arecanut not found automatically.")
            print(json.dumps(commodities, indent=2)[:5000])
            sys.exit(1)

        print("Commodity found:", commodity["name"])
        print("Commodity ID:", commodity["id"])

        print("\n2. Discovering Karnataka...")
        status, content_type, body = request_json(
            BASE + "/geographies"
        )
        geographies = json.loads(body.decode("utf-8-sig"))
        print("Geography endpoint HTTP:", status)

        state = find_named_id(geographies, "karnataka")
        if not state:
            print("Karnataka ID not found automatically.")
            print(json.dumps(geographies, indent=2)[:5000])
            sys.exit(1)

        print("State found:", state["name"])
        print("State ID:", state["id"])

        print("\n3. Requesting historical daily prices...")

        payload = {
            "state_id": state["id"],
            "commodity_id": commodity["id"],
            "district_id": 0,
            "calculation_type": "d",
            "chart_type": "datadownload",
            "start_date": args.start + "T00:00:00Z",
            "end_date": args.end + "T23:59:59Z",
        }

        status, content_type, body = request_json(
            BASE + "/prices",
            payload
        )

        digest = hashlib.sha256(body).hexdigest()

        print("Price endpoint HTTP:", status)
        print("Content type:", content_type)
        print("Response bytes:", len(body))
        print("Response SHA-256:", digest)

        try:
            result = json.loads(body.decode("utf-8-sig"))
        except Exception:
            print("Response is not JSON.")
            print(body[:3000].decode("utf-8", "replace"))
            sys.exit(1)

        print("\n4. Response inspection")
        print("Root type:", type(result).__name__)

        if isinstance(result, dict):
            print("Root keys:", list(result.keys()))

        print("\nResponse preview:")
        print(json.dumps(result, indent=2, ensure_ascii=False)[:7000])

        if status != 200:
            print("\nHistorical request unsuccessful.")
            print("No files saved.")
            sys.exit(1)

        if not args.apply:
            print("\nDRY-RUN COMPLETE")
            print("No files saved.")
            print("Existing archives unchanged.")
            print("No model training performed.")
            print("\nIf this response contains historical records,")
            print("we can build the full resumable collector next.")
            return

        directory = (
            ROOT / "data/market-intelligence/"
            "ceda_historical"
        )
        directory.mkdir(parents=True, exist_ok=True)

        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        stem = f"arecanut_karnataka_{args.start}_{args.end}_{stamp}"

        snapshot = directory / f"{stem}.json"
        manifest_path = directory / f"{stem}_manifest.json"

        snapshot.write_bytes(body)

        manifest = {
            "schema_version": 1,
            "source": "CEDA Ashoka Agri Market Data",
            "upstream_attribution": "AGMARKNET",
            "source_type": "public_historical_api",
            "state": state,
            "commodity": commodity,
            "start_date": args.start,
            "end_date": args.end,
            "request_payload": payload,
            "http_status": status,
            "content_type": content_type,
            "response_bytes": len(body),
            "response_sha256": digest,
            "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
            "snapshot_file": snapshot.name,
        }

        manifest_path.write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        print("\nSAVE COMPLETED")
        print("Raw response:", snapshot.relative_to(ROOT))
        print("Manifest:", manifest_path.relative_to(ROOT))
        print("Existing AGMARKNET archives modified: False")
        print("Forecast models modified: False")
        print("Model training performed: False")

    except HTTPError as exc:
        print("\nHTTP ERROR:", exc.code)
        print(exc.read(3000).decode("utf-8", "replace"))
        print("No existing archive was modified.")
        sys.exit(1)
    except (URLError, TimeoutError, OSError) as exc:
        print("\nNETWORK ERROR:", str(exc))
        print("No existing archive was modified.")
        sys.exit(1)
    except Exception as exc:
        print("\nERROR:", type(exc).__name__, str(exc))
        print("No existing archive was modified.")
        sys.exit(1)

if __name__ == "__main__":
    main()
