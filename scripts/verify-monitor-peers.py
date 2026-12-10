"""Check the product-to-peer matches, optionally against the original Kaggle v17 ZIP.

The shortlist in studio/monitor-peers.js is manually curated by product function.
Verify its source fields with: python scripts/verify-monitor-peers.py --source <zip>
The original, versioned download URL is defined in scripts/seed-us-market.py.
"""
import argparse
import csv
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def assigned_json(path, marker):
    text = (ROOT / path).read_text(encoding="utf-8")
    return json.JSONDecoder().raw_decode(text.split(marker, 1)[1])[0]


def verify_archive(path, source, selected):
    with path.open("rb") as archive:
        digest = hashlib.sha256()
        for chunk in iter(lambda: archive.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != source["sha256"]:
        raise ValueError("Expected the original amazon_products.csv ZIP from Kaggle v17")

    found = set()
    with zipfile.ZipFile(path) as archive, archive.open("amazon_products.csv") as stream:
        for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
            asin = row["asin"]
            if asin not in selected:
                continue
            expected = {
                "title": row["title"],
                "sourceUrl": row["productURL"],
                "imageUrl": row["imgUrl"],
                "price": float(row["price"]) or None,
                "rating": float(row["stars"]) or None,
                "reviews": int(row["reviews"]) or None,
                "purchaseSignal": int(row["boughtInLastMonth"]) or None,
            }
            if any(selected[asin][field] != value for field, value in expected.items()):
                raise ValueError(f"{asin}: catalog fields differ from the published snapshot")
            found.add(asin)
    if found != set(selected):
        raise ValueError(f"Missing from source: {sorted(set(selected) - found)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Original amazon_products.csv ZIP from Kaggle v17")
    args = parser.parse_args()

    snapshots = assigned_json("studio/monitor-peers.js", "window.FlowPeerSnapshots=")
    samples = assigned_json("studio/catalog.js", "window.FCproducts=")
    original = assigned_json("frontend/monitor/original-data.js", "const DATA=")["catalog"]
    own = {p["id"]: p for p in samples + original}
    if set(snapshots["byProduct"]) != set(own):
        raise ValueError("The catalog and monitored product IDs must match")
    selected = {}
    for product_id, group in snapshots["byProduct"].items():
        rows = group["peers"]
        identifiers = {row["id"] for row in rows}
        product = own[product_id]
        if len(rows) not in (5, 6) or len(identifiers) != len(rows):
            raise ValueError(f"{product_id}: expected five to six distinct peers")
        if identifiers & {product.get("asin"), product.get("original")}:
            raise ValueError(f"{product_id}: comparison includes the monitored product")
        for row in rows:
            asin = row["id"]
            source = snapshots["sources"][row["sourceId"]]
            if not re.fullmatch("[A-Z0-9]{10}", asin) or row["sourceUrl"] != f"https://www.amazon.com/dp/{asin}":
                raise ValueError(f"{product_id}: invalid Amazon product link")
            if (row["market"], row["platform"], row["currency"]) != ("US", "Amazon", "USD"):
                raise ValueError(f"{asin}: inconsistent marketplace")
            if not (source["asOf"] == row["asOf"] == row["metric"]["asOf"] == "2023-09"):
                raise ValueError(f"{asin}: inconsistent snapshot date")
            if row["metric"]["key"] != "monthly_purchase_floor" or row["metric"]["value"] != row["purchaseSignal"]:
                raise ValueError(f"{asin}: inconsistent purchase signal")
            prior = selected.setdefault(asin, row)
            if prior != row:
                raise ValueError(f"{asin}: conflicting records for the same snapshot")
    if args.source:
        verify_archive(args.source, snapshots["sources"]["amazon-us-2023-09"], selected)
    print(f"Verified {len(own)} product groups, {len(selected)} distinct competitors")


if __name__ == "__main__":
    main()
