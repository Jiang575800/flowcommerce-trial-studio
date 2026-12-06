#!/usr/bin/env python3
"""从固定版本的 Amazon 美国站商品表准备本机历史研究库。"""

import argparse
import csv
import hashlib
import io
import os
import re
import sqlite3
import subprocess
import tempfile
import unicodedata
from contextlib import closing, contextmanager
from decimal import Decimal, InvalidOperation
from pathlib import Path
from zipfile import ZipFile, is_zipfile


DATASET = "asaniczka/amazon-products-dataset-2023-1-4m-products"
VERSION = 17
API = "https://www.kaggle.com/api/v1/datasets/download"
ASIN = re.compile(r"[A-Z0-9]{10}\Z")
WORD = re.compile(r"[a-z0-9]+")
PRODUCT_FIELDS = {"asin", "title", "price", "stars", "reviews", "category_id", "boughtInLastMonth"}
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / ".demo-data" / "us-market.sqlite"

SCHEMA = """
CREATE TABLE market_categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
);
CREATE TABLE market_products (
    id INTEGER PRIMARY KEY,
    asin TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category_id INTEGER NOT NULL,
    price_cents INTEGER,
    stars REAL,
    reviews INTEGER,
    purchase_signal INTEGER
);
CREATE TABLE market_terms (
    id INTEGER PRIMARY KEY,
    term TEXT NOT NULL UNIQUE
);
CREATE TABLE market_postings (
    term_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    PRIMARY KEY (term_id, product_id)
) WITHOUT ROWID;
CREATE TABLE market_snapshot (
    version INTEGER PRIMARY KEY,
    row_count INTEGER NOT NULL,
    category_count INTEGER NOT NULL,
    products_sha256 TEXT NOT NULL,
    categories_sha256 TEXT NOT NULL
);
"""


@contextmanager
def csv_reader(path, member, required):
    if is_zipfile(path):
        with ZipFile(path) as archive:
            with io.TextIOWrapper(archive.open(member), encoding="utf-8-sig", newline="") as stream:
                yield checked_reader(stream, required)
    else:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield checked_reader(stream, required)


def checked_reader(stream, required):
    reader = csv.DictReader(stream)
    missing = required - set(reader.fieldnames or ())
    if missing:
        raise ValueError("源文件缺少字段 " + "、".join(sorted(missing)))
    return reader


def decimal_value(value):
    try:
        number = Decimal(value)
    except (InvalidOperation, TypeError):
        return None
    return number if number.is_finite() else None


def count_value(value, *, allow_zero=False):
    number = decimal_value(value)
    minimum = 0 if allow_zero else 1
    return int(number) if number is not None and minimum <= number <= 2**53 - 1 and number == int(number) else None


def price_value(value):
    number = decimal_value(value)
    if number is None or not 0 < number <= Decimal("100000000"):
        return None
    return int(round(number * 100)) or None


def stars_value(value):
    number = decimal_value(value)
    return float(number) if number is not None and 0 < number <= 5 else None


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


def load_products(db, source):
    term_ids = {}
    products, postings = [], []
    product_count = 0

    def flush():
        db.executemany("INSERT INTO market_products VALUES (?, ?, ?, ?, ?, ?, ?, ?)", products)
        db.executemany("INSERT INTO market_postings VALUES (?, ?)", postings)
        products.clear()
        postings.clear()

    with csv_reader(source, "amazon_products.csv", PRODUCT_FIELDS) as rows:
        for row in rows:
            asin = row["asin"].strip().upper()
            category_id = count_value(row["category_id"])
            if not ASIN.fullmatch(asin) or category_id is None:
                raise ValueError(f"第 {rows.line_num} 行的 ASIN 或类目 ID 无效")
            product_count += 1
            title = (row["title"] or "").strip()
            products.append((
                product_count, asin, title, category_id, price_value(row["price"]),
                stars_value(row["stars"]), count_value(row["reviews"], allow_zero=True),
                count_value(row["boughtInLastMonth"]),
            ))
            words = set(WORD.findall(unicodedata.normalize("NFKC", title).lower()))
            for word in sorted(words):
                term_id = term_ids.setdefault(word, len(term_ids) + 1)
                postings.append((term_id, product_count))
            if len(products) >= 2_000:
                flush()

    flush()
    if not product_count:
        raise ValueError("商品目录为空")
    db.executemany("INSERT INTO market_terms VALUES (?, ?)", ((id_, word) for word, id_ in term_ids.items()))
    return product_count


def seed(destination, products, categories):
    with closing(sqlite3.connect(destination)) as db:
        db.executescript("""
            PRAGMA page_size = 8192;
            PRAGMA journal_mode = OFF;
            PRAGMA synchronous = OFF;
            PRAGMA cache_size = -131072;
            PRAGMA temp_store = MEMORY;
        """ + SCHEMA)
        with csv_reader(categories, "amazon_categories.csv", {"id", "category_name"}) as rows:
            db.executemany("INSERT INTO market_categories VALUES (?, ?)",
                           ((int(row["id"]), row["category_name"].strip()) for row in rows))
        category_count = db.execute("SELECT count(*) FROM market_categories").fetchone()[0]
        if not category_count:
            raise ValueError("类目表为空")
        product_count = load_products(db, products)
        db.execute("INSERT INTO market_snapshot VALUES (?, ?, ?, ?, ?)",
                   (VERSION, product_count, category_count, digest(products), digest(categories)))
        db.commit()
    return product_count, category_count


def download(filename, folder):
    path = folder / filename
    url = f"{API}/{DATASET}/{filename}?datasetVersionNumber={VERSION}"
    # Kaggle 的商品文件可能返回 ZIP，类目文件也可能直接返回 CSV。
    subprocess.run(["curl", "--fail", "--location", "--retry", "2", "--silent", "--show-error",
                    "--output", str(path), url], check=True)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--products", type=Path, help="产品 CSV 或 Kaggle ZIP")
    parser.add_argument("--categories", type=Path, help="类目 CSV 或 Kaggle ZIP")
    parser.add_argument("--output", type=Path, default=Path(os.environ.get("US_MARKET_DB_PATH", DEFAULT_OUTPUT)))
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent, prefix=".us-market-build-") as stage:
        folder = Path(stage)
        products = args.products or download("amazon_products.csv", folder)
        categories = args.categories or download("amazon_categories.csv", folder)
        database = folder / "us-market.sqlite"
        product_count, category_count = seed(database, products, categories)
        os.replace(database, args.output)
    print(f"Amazon 美国站 2023-09 · Kaggle v{VERSION} · {product_count:,} 条商品 · {category_count} 个字典类目")
    print(args.output)


if __name__ == "__main__":
    main()
