#!/usr/bin/env python3
"""只读历史母表，按类目生成美国／日本与两平台的独立仿真分配库。"""

import argparse
import hashlib
import json
import os
import sqlite3
import sys
import tempfile
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / ".demo-data" / "us-market.sqlite"
DEFAULT_OUTPUT = ROOT / ".demo-data" / "simulated-market.sqlite"
VERSION = "SIM-MARKET-2026-12-04-v1"
SEED = "crossborder-demo-v1"
MARKETS = (("US", "amazon"), ("US", "tiktok_shop"),
           ("JP", "amazon"), ("JP", "tiktok_shop"))

SCHEMA = """
CREATE TABLE market_assignments (
    product_id INTEGER PRIMARY KEY,
    source_asin TEXT NOT NULL UNIQUE,
    market TEXT NOT NULL CHECK (market IN ('US', 'JP')),
    platform TEXT NOT NULL CHECK (platform IN ('amazon', 'tiktok_shop'))
);
CREATE INDEX market_assignments_market_platform
    ON market_assignments (market, platform, product_id);
CREATE TABLE simulation_snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    metadata_json TEXT NOT NULL
);
"""


def category_offset(category_id):
    # Python 内置 hash 会随进程改变；使用固定 SHA256 保证重建得到相同分配。
    digest = hashlib.sha256(f"{SEED}:{category_id}".encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big") % len(MARKETS)


def build(source, destination):
    source = source.expanduser().resolve()
    destination = destination.expanduser().absolute()
    if not source.is_file():
        raise ValueError(f"源商品库不存在：{source}")
    if source == destination.resolve():
        raise ValueError("输出不能指向源商品库；请选择独立分配库路径。")
    if os.path.lexists(destination):
        raise ValueError(f"输出已存在，不会覆盖：{destination}；重建请指定新路径。")

    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
        original.row_factory = sqlite3.Row
        original.execute("PRAGMA query_only = ON")
        original.execute("BEGIN")
        snapshots = original.execute("SELECT * FROM market_snapshot").fetchall()
        if len(snapshots) != 1 or snapshots[0]["version"] != 17:
            raise ValueError("源快照须为已准备的 Kaggle v17 单一历史快照。")
        snapshot = snapshots[0]
        categories = {row[0] for row in original.execute("SELECT id FROM market_categories")}
        if snapshot["row_count"] <= 0 or len(categories) != snapshot["category_count"]:
            raise ValueError("源快照记录数或类目数不一致。")

        destination.parent.mkdir(parents=True, exist_ok=True)
        # 同目录暂存，完整提交后以排他硬链接发布，避免覆盖竞态或留下半成品。
        with tempfile.TemporaryDirectory(prefix=".simulated-market-build-", dir=destination.parent) as stage:
            staged = Path(stage) / "simulated-market.sqlite"
            with closing(sqlite3.connect(staged)) as derived:
                derived.executescript("""
                    PRAGMA page_size = 8192;
                    PRAGMA journal_mode = OFF;
                    PRAGMA synchronous = OFF;
                    PRAGMA cache_size = -65536;
                """ + SCHEMA)
                counts = [0] * len(MARKETS)
                category_sets = [set() for _ in MARKETS]
                batch = []
                total = 0
                current_category = None
                ordinal = 0
                offset = 0
                for row in original.execute(
                    "SELECT id, asin, category_id FROM market_products ORDER BY category_id, asin"
                ):
                    category_id = row["category_id"]
                    if category_id not in categories:
                        raise ValueError("源商品存在未登记类目，不能生成完整分配。")
                    if category_id != current_category:
                        current_category = category_id
                        ordinal = 0
                        offset = category_offset(category_id)
                    slot = (offset + ordinal) % len(MARKETS)
                    market, platform = MARKETS[slot]
                    batch.append((row["id"], row["asin"], market, platform))
                    counts[slot] += 1
                    category_sets[slot].add(category_id)
                    ordinal += 1
                    total += 1
                    if len(batch) >= 10_000:
                        derived.executemany("INSERT INTO market_assignments VALUES (?, ?, ?, ?)", batch)
                        batch.clear()
                if batch:
                    derived.executemany("INSERT INTO market_assignments VALUES (?, ?, ?, ?)", batch)
                if total != snapshot["row_count"]:
                    raise ValueError(f"源快照记录数不一致：元数据 {snapshot['row_count']}，实际 {total}。")

                metadata = {
                    "version": VERSION,
                    "seed": SEED,
                    "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "source": {
                        "version": snapshot["version"],
                        "rowCount": total,
                        "categoryCount": len(categories),
                        "productsSha256": snapshot["products_sha256"],
                        "categoriesSha256": snapshot["categories_sha256"],
                        "month": "2023-09",
                        "market": "US",
                        "platform": "amazon",
                    },
                    "markets": [
                        {"market": market, "platform": platform, "rowCount": counts[index],
                         "categoryCount": len(category_sets[index])}
                        for index, (market, platform) in enumerate(MARKETS)
                    ],
                }
                derived.execute("INSERT INTO simulation_snapshot VALUES (1, ?)",
                                (json.dumps(metadata, ensure_ascii=False),))
                derived.commit()
                if derived.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise ValueError("分配库完整性校验失败，未发布。")
            os.link(staged, destination)
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="只读 Kaggle v17 历史商品索引")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="新的独立分配库；不覆盖已有文件")
    args = parser.parse_args()
    started = time.monotonic()
    try:
        metadata = build(args.source, args.output)
    except (ValueError, OSError, sqlite3.Error) as error:
        print(f"生成失败：{error}", file=sys.stderr)
        return 1
    print(f"已生成仿真市场分配：{metadata['source']['rowCount']:,} 条；母表未修改，价格等来源值未调整。")
    for market in metadata["markets"]:
        print(f"{market['market']} / {market['platform']}：{market['rowCount']:,} 条，{market['categoryCount']} 个类目")
    print(f"耗时 {time.monotonic() - started:.2f} 秒；分配库 {args.output.stat().st_size / 1024**2:.2f} MiB")
    print(args.output.resolve())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
