import hashlib
import json
import re
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent.parent

URL = (
    "https://www.commodityonline.com/"
    "mandiprices/arecanut-betelnutsupari"
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,*/*",
    "Accept-Language": "en-IN,en;q=0.9",
}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables = []
        self.table = None
        self.row = None
        self.cell = None
        self.links = []
        self.scripts = []
        self.current_script = False
        self.script_text = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)

        if tag == "table":
            self.table = []

        elif tag == "tr" and self.table is not None:
            self.row = []

        elif tag in ("td", "th") and self.row is not None:
            self.cell = []

        elif tag == "a" and attrs.get("href"):
            self.links.append({
                "text": "",
                "href": attrs["href"]
            })

        elif tag == "script":
            self.current_script = True
            self.script_text = []
            if attrs.get("src"):
                self.scripts.append(attrs["src"])

    def handle_data(self, data):
        value = data.strip()

        if self.cell is not None:
            self.cell.append(data)

        if value and self.links:
            self.links[-1]["text"] += " " + value

        if self.current_script:
            self.script_text.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None

        elif tag == "tr" and self.row is not None:
            if self.row:
                self.table.append(self.row)
            self.row = None

        elif tag == "table" and self.table is not None:
            self.tables.append(self.table)
            self.table = None

        elif tag == "script":
            content = "".join(self.script_text)
            if content.strip():
                self.scripts.append(
                    "[INLINE] " + content[:5000]
                )
            self.current_script = False
            self.script_text = []

def main():
    print("\nKRUSHIK AI — COMMODITYONLINE SOURCE PROBE")
    print("URL:", URL)

    request = urllib.request.Request(URL, headers=HEADERS)

    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            raw = response.read()
            print("HTTP STATUS:", response.status)
            print("CONTENT TYPE:", response.headers.get("Content-Type"))
            print("FINAL URL:", response.geturl())

    except Exception as exc:
        print("\nFETCH FAILED:", type(exc).__name__, str(exc))
        print("No existing project data was changed.")
        return

    digest = hashlib.sha256(raw).hexdigest()
    html = raw.decode("utf-8", errors="replace")

    print("RESPONSE BYTES:", len(raw))
    print("SHA-256:", digest)

    parser = PageParser()
    parser.feed(html)

    print("\n========== TABLE INSPECTION ==========")
    print("Tables discovered:", len(parser.tables))

    total_rows = 0

    for table_number, table in enumerate(parser.tables, 1):
        print(f"\nTABLE {table_number}")
        print("Rows:", len(table))

        for row in table[:15]:
            print(json.dumps(row, ensure_ascii=False))

        total_rows += max(0, len(table) - 1)

    print("\nPotential price-related links:")

    keywords = (
        "page", "previous", "next", "history",
        "historical", "date", "api", "arecanut"
    )

    seen = set()

    for link in parser.links:
        href = urljoin(URL, link["href"])
        text = link["text"].strip()

        if any(word in (href + " " + text).lower()
               for word in keywords):
            if href not in seen:
                print(text[:100], "=>", href)
                seen.add(href)

    print("\nScript references:")
    for item in parser.scripts[:20]:
        print(item[:500])

    print("\n========== DATA DETECTION ==========")

    flat_text = html.lower()

    for word in (
        "arrival date", "variety", "district",
        "market", "min price", "max price",
        "avg price", "historical", "pagination",
        "api"
    ):
        print(word, ":", word in flat_text)

    print("\nParsed potential data rows:", total_rows)

    print("\n========== RAW SNAPSHOT ==========")
    print("Snapshot hash:", digest)

    print("\nDRY-RUN ONLY")
    print("No files written.")
    print("No existing archives modified.")
    print("No model training performed.")

if __name__ == "__main__":
    main()
