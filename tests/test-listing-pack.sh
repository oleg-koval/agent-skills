#!/bin/sh
set -eu
python3 - <<'PY'
import csv
import json
import runpy
import subprocess
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory
from unittest import TestCase

script = "scripts/listing-pack.py"
helper = runpy.run_path(script)
draft = dict(title="Geruit overhemd maat M", description="Maat M\nLicht gedragen.",
             price_eur="8.00", category="Overhemden", condition="Goed", shipping="Ophalen",
             attributes={"maat": "M"}, research={"terms": ["geruit overhemd"]})
pack = dict(item_id="shirt-001", photos=["front.webp"], facts={"maat M": "photo 1"},
            drafts={market: draft for market in helper["MARKETS"]})
helper["validate_drafts"](pack)
with TemporaryDirectory() as folder:
    root = Path(folder).resolve()
    photos = root / "sources"
    photos.mkdir()
    photo = photos / "front.webp"
    photo.touch()
    assert helper["photo_sources"](pack["photos"], photos) == [photo]
    (root / "outside.webp").touch()
    for rejected in (["../outside.webp"], ["front.webp", "./front.webp"]):
        with TestCase().assertRaises(ValueError):
            helper["photo_sources"](rejected, photos)
    helper["write_rows"](root, pack, ["photos/01.jpg"])
    with (root / "listing-rows.tsv").open(newline="", encoding="utf-8") as file:
        rows = list(csv.DictReader(file, delimiter="\t"))
    assert [row["marketplace"] for row in rows] == list(helper["MARKETS"])
    assert all(row["description"] == draft["description"] and row["price_eur"] == "8.00"
               and row["status"] == "draft" and row["listing_url"] == "" for row in rows)
    if which("magick"):
        subprocess.run(["magick", "-size", "20x10", "xc:red", str(photo)], check=True)
        input_path = root / "input.json"
        input_path.write_text(json.dumps(pack), encoding="utf-8")
        output = root / "pack"
        command = ["python3", script, str(input_path), str(photos), str(output)]
        subprocess.run(command, check=True)
        assert (output / "photos/01.jpg").read_bytes().startswith(b"\xff\xd8")
        assert subprocess.run(command, capture_output=True).returncode == 1
        photo.write_text("invalid", encoding="utf-8")
        failed = root / "failed"
        assert subprocess.run([*command[:-1], str(failed)], capture_output=True).returncode == 1
        assert not failed.exists()
PY
