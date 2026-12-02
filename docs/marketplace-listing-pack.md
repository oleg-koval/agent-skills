# Prepare one item for Vinted NL and Marktplaats

Save a private manifest with the shape below. Keep the same `item_id` across markets and revisions. Use a new output directory for each revision. Order `photos` relative to the seller's photo folder. Put platform-specific values such as brand, label size, parcel size or bid minimum in `attributes`. When research is authorized, include queries, sources, dates and any comparable condition and asking price in `research`.

```json
{
  "item_id": "shirt-001",
  "photos": ["front.webp", "label.jpg"],
  "facts": {"label size M": "photo 2 label", "lightly worn": "seller confirmed"},
  "drafts": {
    "vinted": {"title": "Geruit overhemd maat M", "description": "Licht gedragen. Maat M op het label.", "price_eur": "8.00", "category": "Overhemden", "condition": "Zeer goed", "shipping": "Verzenden", "attributes": {"maat": "M", "pakket": "Klein"}, "research": {}},
    "marktplaats": {"title": "Geruit herenoverhemd maat M", "description": "Licht gedragen geruit overhemd. Maat M.", "price_eur": "8.00", "category": "Overhemden", "condition": "Zo goed als nieuw", "shipping": "Ophalen", "attributes": {"maat": "M"}, "research": {}}
  }
}
```

From the [agent-skills catalog](https://github.com/oleg-koval/agent-skills) checkout or installed npm package, run `python3 scripts/listing-pack.py MANIFEST PHOTO_DIR NEW_OUTPUT_DIR` with Python 3.10+ and ImageMagick 7 (`magick`). If only the plugin is installed, obtain the helper from a trusted checkout of that catalog first. The pack contains `drafts.json`, `listing-rows.tsv` and ordered JPEG copies under `photos/`. Review the copies and provide the seller the pack location.

Import the TSV into a staging tab in the existing inventory workbook in Comet, using the tab separator and turning off **Convert text to numbers, dates, and formulas**. Paste values only into plain-text columns by header. Preserve formulas, recorded URLs and statuses, and fields outside the managed range. Read back both rows and record the local pack location. If the workbook is unavailable, provide the TSV. Track processing separately from active and check the account and listing ID before any retry.
