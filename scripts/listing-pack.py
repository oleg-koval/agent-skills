"""Package reviewed marketplace drafts and seller photos for handoff."""

import argparse
import csv
import json
import re
import shutil
import subprocess
from pathlib import Path

MARKETS = ("vinted", "marktplaats")
FIELDS = ("title", "description", "price_eur", "category", "condition", "shipping")
FORMATS = {".jpg": "jpeg", ".jpeg": "jpeg", ".png": "png", ".webp": "webp",
           ".heic": "heic", ".heif": "heic"}


def nonempty(value):
    return isinstance(value, str) and bool(value.strip()) and "\0" not in value


def validate_drafts(pack):
    item_id = pack.get("item_id") if isinstance(pack, dict) else None
    if not nonempty(item_id) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", item_id):
        raise ValueError("A stable lowercase item_id is required")
    facts = pack.get("facts")
    if not isinstance(facts, dict) or not facts or not all(nonempty(v) for v in facts.values()):
        raise ValueError("Provide at least one fact with its source")
    drafts = pack.get("drafts")
    if not isinstance(drafts, dict) or set(drafts) != set(MARKETS):
        raise ValueError("Provide one draft for each marketplace")
    for market in MARKETS:
        draft = drafts[market]
        if not isinstance(draft, dict) or not all(nonempty(draft.get(key)) for key in FIELDS):
            raise ValueError(f"{market}: all listing fields must be filled")
        if not re.fullmatch(r"(?:[1-9][0-9]*\.[0-9]{2}|0\.(?!00)[0-9]{2})", draft["price_eur"]):
            raise ValueError(f"{market}: price_eur must be a positive decimal such as 12.50")
        if not all(isinstance(draft.get(key), dict) for key in ("attributes", "research")):
            raise ValueError(f"{market}: attributes and research must be objects")


def photo_sources(names, root):
    if not isinstance(names, list) or not names or not all(nonempty(name) for name in names):
        raise ValueError("Provide an ordered list of seller photo filenames")
    sources = []
    for name in names:
        path = (root / name).resolve()
        if Path(name).is_absolute() or not path.is_relative_to(root) or not path.is_file():
            raise ValueError(f"Photo must be a file inside the photo folder: {name}")
        if path.suffix.lower() not in FORMATS or path in sources:
            raise ValueError(f"Unsupported or repeated photo: {name}")
        sources.append(path)
    return sources


def write_rows(output, pack, photos):
    with (output / "listing-rows.tsv").open("x", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, delimiter="\t")
        writer.writerow(("item_id", "marketplace", *FIELDS, "attributes", "photos",
                         "facts", "research", "status", "listing_url"))
        for market in MARKETS:
            draft = pack["drafts"][market]
            details = (draft["attributes"], photos, pack["facts"], draft["research"])
            writer.writerow((pack["item_id"], market, *(draft[key] for key in FIELDS),
                             *(json.dumps(value, ensure_ascii=False, allow_nan=False) for value in details),
                             "draft", ""))


def build_pack(pack, root, output):
    validate_drafts(pack)
    sources = photo_sources(pack.get("photos"), root)
    if not shutil.which("magick"):
        raise ValueError("ImageMagick (magick) is required to prepare upload JPEGs")
    output.mkdir(mode=0o700)
    try:
        (output / "photos").mkdir()
        photos = [f"photos/{index:02d}.jpg" for index in range(1, len(sources) + 1)]
        for source, photo in zip(sources, photos):
            format_name = FORMATS[source.suffix.lower()]
            with source.open("rb") as original, (output / photo).open("xb") as converted:
                subprocess.run(
                    ["magick", f"{format_name}:-[0]", "-auto-orient", "-colorspace", "sRGB", "-strip", "-resize",
                     "2400x2400>", "-background", "white", "-alpha", "remove", "-quality", "90", "jpeg:-"],
                    stdin=original, stdout=converted, stderr=subprocess.PIPE, check=True,
                )
        write_rows(output, pack, photos)
        (output / "drafts.json").write_text(
            json.dumps({**pack, "photos": photos}, ensure_ascii=False, allow_nan=False, indent=2) + "\n",
            encoding="utf-8")
    except BaseException:
        shutil.rmtree(output)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("manifest", "photo_dir", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        pack = json.loads(args.manifest.read_text(encoding="utf-8"))
        build_pack(pack, args.photo_dir.resolve(), args.output)
    except subprocess.CalledProcessError as error:
        parser.exit(1, f"Photo conversion failed: {error.stderr.decode(errors='replace')}\n")
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
