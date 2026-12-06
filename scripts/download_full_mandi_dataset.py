import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parents[1]

REPO = "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"
BRANCH = "main"
REMOTE_FOLDER = "data/mandi_daily_by_year"

BASE_URL = f"https://huggingface.co/datasets/{REPO}"
TREE_URL = (
    f"https://huggingface.co/api/datasets/{REPO}"
    f"/tree/{BRANCH}/{REMOTE_FOLDER}?recursive=false&expand=true"
)

DESTINATION = (
    ROOT
    / "data/market-intelligence/source-datasets/"
    / "mandi-india-daily-prices-2001-2026"
)

DATA_DIR = DESTINATION / REMOTE_FOLDER
MANIFEST = DESTINATION / "download_manifest.json"

CHUNK_SIZE = 1024 * 1024
USER_AGENT = "KRUSHIK-AI-Historical-Dataset-Downloader/1.0"


def fetch_json(url):
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
        },
    )
    with urlopen(request, timeout=90) as response:
        return json.loads(response.read().decode("utf-8"))


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while True:
            chunk = file.read(CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def save_manifest(files, status):
    DESTINATION.mkdir(parents=True, exist_ok=True)

    manifest = {
        "schema_version": 1,
        "dataset": REPO,
        "branch": BRANCH,
        "remote_folder": REMOTE_FOLDER,
        "download_status": status,
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(),
        "expected_file_count": len(files),
        "files": files,
        "existing_project_archives_modified": False,
        "forecast_models_modified": False,
        "model_training_performed": False,
    }

    temporary = MANIFEST.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    temporary.replace(MANIFEST)


def download_file(item):
    relative_path = item["path"]
    expected_size = int(item["size"])

    filename = Path(relative_path).name
    destination = DATA_DIR / filename
    partial = DATA_DIR / (filename + ".part")

    if destination.exists() and destination.stat().st_size == expected_size:
        print(f"\nALREADY COMPLETE: {filename}")
        return {
            "file": filename,
            "size_bytes": expected_size,
            "sha256": sha256_file(destination),
            "status": "already_complete",
        }

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    offset = partial.stat().st_size if partial.exists() else 0

    if offset > expected_size:
        partial.unlink()
        offset = 0

    url = f"{BASE_URL}/resolve/{BRANCH}/{relative_path}"

    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/octet-stream",
    }

    if offset:
        headers["Range"] = f"bytes={offset}-"
        print(f"\nRESUMING: {filename} from {offset:,} bytes")
    else:
        print(f"\nDOWNLOADING: {filename}")

    request = Request(url, headers=headers)

    with urlopen(request, timeout=180) as response:
        status = response.status

        if offset and status == 206:
            mode = "ab"
        else:
            mode = "wb"
            offset = 0

        if status not in (200, 206):
            raise RuntimeError(
                f"Unexpected HTTP status {status} for {filename}"
            )

        downloaded = offset
        last_report = downloaded

        with partial.open(mode) as output:
            while True:
                chunk = response.read(CHUNK_SIZE)
                if not chunk:
                    break

                output.write(chunk)
                downloaded += len(chunk)

                if downloaded - last_report >= 8 * CHUNK_SIZE:
                    percent = (
                        downloaded / expected_size * 100
                        if expected_size else 0
                    )
                    print(
                        f"  {downloaded:,} / {expected_size:,} bytes "
                        f"({percent:.1f}%)"
                    )
                    last_report = downloaded

    actual_size = partial.stat().st_size

    if actual_size != expected_size:
        raise RuntimeError(
            f"SIZE MISMATCH: {filename}; "
            f"expected {expected_size:,}, got {actual_size:,}. "
            "Partial file retained for resuming."
        )

    digest = sha256_file(partial)
    partial.replace(destination)

    print(f"COMPLETED: {filename}")
    print(f"Size: {actual_size:,} bytes")
    print(f"SHA-256: {digest}")

    return {
        "file": filename,
        "size_bytes": actual_size,
        "sha256": digest,
        "status": "downloaded_and_size_verified",
    }


def main():
    print("=" * 70)
    print("KRUSHIK AI — COMPLETE INDIA MANDI DATASET DOWNLOAD")
    print("=" * 70)
    print("Dataset:", REPO)
    print("Destination:", DATA_DIR.relative_to(ROOT))
    print("Mode: FULL DOWNLOAD — NO FILTERING")

    print("\nSTEP 1: Reading complete remote file listing...")

    listing = fetch_json(TREE_URL)

    files = [
        item for item in listing
        if item.get("type") == "file"
        and item.get("path", "").endswith(".parquet")
    ]

    files.sort(key=lambda item: item["path"])

    if not files:
        raise RuntimeError(
            "No Parquet files found. Nothing has been downloaded."
        )

    total_bytes = sum(int(item["size"]) for item in files)

    print("Parquet files found:", len(files))
    print(f"Total expected size: {total_bytes:,} bytes")
    print(f"Approximate size: {total_bytes / (1024**2):.2f} MB")

    print("\nSTEP 2: Downloading EVERY yearly file...")
    print("Downloads are sequential to reduce Mac/network load.")
    print("Interrupted downloads can be resumed by running this script again.")

    results = []
    failures = []

    for index, item in enumerate(files, start=1):
        print(f"\nFILE {index} OF {len(files)}")

        try:
            result = download_file(item)
            results.append(result)

            save_manifest(
                results,
                "in_progress" if index < len(files) else "completed",
            )

        except Exception as exc:
            message = f"{item['path']}: {type(exc).__name__}: {exc}"
            failures.append(message)

            print("\nDOWNLOAD STOPPED:", message)
            save_manifest(results, "incomplete")
            break

    print("\n" + "=" * 70)
    print("DOWNLOAD SUMMARY")
    print("=" * 70)
    print("Files listed:", len(files))
    print("Files completed:", len(results))
    print("Failures:", len(failures))
    print(
        "Verified downloaded bytes:",
        f"{sum(item['size_bytes'] for item in results):,}",
    )

    if failures:
        print("\nSTATUS: INCOMPLETE")
        print("Run the same command again to resume.")
        for failure in failures:
            print("-", failure)
        sys.exit(1)

    if len(results) != len(files):
        print("\nSTATUS: INCOMPLETE")
        sys.exit(1)

    print("\nSTATUS: ALL FILES DOWNLOADED")
    print("Manifest:", MANIFEST.relative_to(ROOT))
    print("Existing project archives modified: False")
    print("Forecast models modified: False")
    print("Model training performed: False")
    print("\nNEXT: Verify and inspect the complete local dataset.")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as exc:
        print("\nHTTP ERROR:", exc.code)
        print(exc.read(2000).decode("utf-8", "replace"))
        print("Run again later if the remote service is temporarily unavailable.")
        sys.exit(1)
    except (URLError, TimeoutError, OSError) as exc:
        print("\nNETWORK ERROR:", str(exc))
        print("Any completed files and partial downloads are retained.")
        print("Run the same command again to resume.")
        sys.exit(1)
    except Exception as exc:
        print("\nERROR:", type(exc).__name__, str(exc))
        print("Completed files are retained.")
        print("Run again to resume where possible.")
        sys.exit(1)
