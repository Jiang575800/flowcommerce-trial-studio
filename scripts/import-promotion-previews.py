"""Import the finished artwork and original plans from the two Listing Studio exports."""
import argparse
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "studio" / "promotion-previews"


def jpeg_dimensions(data):
    """Read dimensions from the exported JPEG's start-of-frame segment."""
    pos = 2
    if data[:2] != b"\xff\xd8":
        raise ValueError("Expected a JPEG")
    while pos + 4 <= len(data) and data[pos] == 0xff:
        while pos < len(data) and data[pos] == 0xff:
            pos += 1
        marker = data[pos]
        size = int.from_bytes(data[pos+1:pos+3], "big")
        if marker in (0xc0, 0xc1, 0xc2) and size >= 8:
            return int.from_bytes(data[pos+6:pos+8], "big"), int.from_bytes(data[pos+4:pos+6], "big")
        if marker in (0xda, 0xd9) or size < 2:
            break
        pos += size + 1
    raise ValueError("Missing JPEG dimensions")


def read_plan(archive, product, platform):
    source = f"25款商品推广方案/{product['n']:02d} {product['name']}/{platform} 美国站.md"
    raw = archive.read(source).decode("utf-8-sig").replace("\r\n", "\n")
    pieces = re.split(r"^## (.+?)\s*$", raw, flags=re.M)
    sections = dict(zip(pieces[1::2], (s.strip() for s in pieces[2::2])))
    if not raw.startswith(f"# {product['n']:02d} {product['name']} · {platform} 美国站"):
        raise ValueError(source)
    settings = sections["推广设置"].splitlines()
    audience = next(s.split("　", 1)[1] for s in settings if s.startswith("目标买家　"))
    result = {"audience": audience, "ads": sections["广告投放"]}
    if platform == "TikTok Shop":
        result.update(partners=sections["达人合作"], incubation=sections["自营账号运营"])
    return result


def import_exports(folder):
    catalog = (ROOT / "studio/catalog.js").read_text()
    products, _ = json.JSONDecoder().raw_decode(catalog.split("window.FCproducts=", 1)[1])
    samples = [p for p in products if 1 <= p["n"] <= 25]
    if {p["n"] for p in samples} != set(range(1, 26)) or len(samples) != 25:
        raise ValueError("Expected the 25 promotion examples")
    labels = json.loads((ROOT / "data/tiktok-photo-labels.json").read_text(encoding="utf-8"))
    if set(labels) != {p["original"] for p in samples}:
        raise ValueError("Photo labels must match the original ASINs of the 25 examples")
    films = json.loads((ROOT / "成片与分镜/media-manifest.json").read_bytes())
    records = {}
    with ZipFile(folder / "25款商品 - 两平台上架图文.zip") as art, ZipFile(folder / "25款商品 - 两平台推广方案.zip") as plans:
        for p in samples:
            num = f"{p['n']:02d}"
            foldername, = {name.rsplit("/", 2)[0] for name in art.namelist()
                if name.startswith(f"25款上架图文/{num}-") and name.endswith(f"-{p['original']}/Amazon/内容与画面.json")}
            frames = {}
            for platform, key, basename in [("Amazon", "aplus", "A+图文"), ("TikTok Shop", "cards", "详情图文")]:
                base = foldername + "/" + platform + "/"
                spec = json.loads(art.read(base + "内容与画面.json"))
                if (spec["asin"], spec["platform"], spec["name"]) != (p["original"], platform, p["name"]):
                    raise ValueError(base)
                rows = spec["rich"]["rows"]
                if len(rows) != (5 if key == "aplus" else 3):
                    raise ValueError(base + "rich")
                groups = [[rows[0]], rows[1:4], [rows[4]]] if key == "aplus" else [[r] for r in rows]
                frames[key] = []
                for order, captions in enumerate(groups, 1):
                    data = art.read(base + f"{basename}-{order:02d}.jpg")
                    path = DEST / num / f"{key}-{order}.jpg"
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(data)  # Preserve the exported JPEG, including its typeset text.
                    width, height = jpeg_dimensions(data)
                    frames[key].append({"src": path.relative_to(ROOT).as_posix(), "width": width, "height": height, "copy": [[r["t"], r["b"]] for r in captions]})
                if key == "cards":
                    label = labels[p["original"]]
                    frames["caption"] = spec["copy"]["desc"]
                    frames["post"] = {"fullTitle": spec["copy"]["title"], "shortTitle": label["shortTitle"], "tags": label["tags"]}
            film, = [f for f in films if f["product"] == p["n"] and f["platform"] == "TikTok"]
            poster = "成片与分镜/posters/" + Path(film["file"]).stem + ".jpg"
            video = "成片与分镜/media/" + film["file"]
            if not all((ROOT / path).is_file() for path in (poster, video)):
                raise ValueError(video)
            records[p["id"]] = {**frames, "n": p["n"], "original": p["original"], "name": p["name"],
                "film": {"src": video, "poster": poster, "seconds": film["seconds"], "width": film["width"], "height": film["height"]},
                "Amazon": read_plan(plans, p, "Amazon"), "TikTok": read_plan(plans, p, "TikTok Shop")}
    # A classic script also works when the delivered homepage is opened via file://.
    (DEST / "examples.js").write_text("/* Listing Studio v1.4.1 · archived promotion examples with local photo labels */\n"
        + "window.FCPromotionExamples = " + json.dumps(records, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, help="folder containing the two original ZIP exports")
    import_exports(parser.parse_args().exports)
