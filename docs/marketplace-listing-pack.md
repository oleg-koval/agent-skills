# Prepare one item for Vinted NL and Marktplaats

## Research and draft

1. Inspect the seller's photos and notes. Record each material fact with a source such as `photo 3 label`, `seller confirmed`, or an exact product reference. Ask about material gaps such as condition, size conflicts, accessories, working order, shipping and the final asking price. Leave unsupported claims out. Choose a whole-item cover, then details, labels and defects. Verify the seller owns the photos.
2. Research each marketplace separately using the exact model and a natural Dutch category phrase with a verified feature. Save the queries, source links or observed suggestions, date, and chosen terms. Follow the Vinted wardrobe and Marktplaats search references in the installed skill. Capture observed rank for an existing listing ID when requested. Catalogue counts measure supply. Leave unmeasured buyer searches and ranking lift unknown.
3. If researching price, use current comparable asks in each marketplace, with URLs, condition, date, and match quality. Offer an asking range only with at least three reasonably close matches for that market. Label it an asking range and get the seller's price before finalizing. Use the approved price if supplied.
4. Draft independently for each market using its current category and form fields. Put the recognizable type or exact model early in the Dutch title. Use buyer-relevant facts in the description, including wear, measurements, what's included and fulfillment. Keep platform-specific options in attributes, such as brand, label size, parcel size, pickup area or bidding minimum when applicable.

Save a private manifest using the shape below. Adapt the example and replace the sample research with actual evidence. Keep the same `item_id` across markets and revisions. Use a new output directory for each revision. Paths in `photos` are ordered relative to the seller's photo folder.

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

## Save the fields and hand off in Comet

1. Use the seller's existing inventory workbook in Comet. Import the TSV into a staging tab with the tab separator and **Convert text to numbers, dates, and formulas** unchecked. This preserves literal text, multiline descriptions, and price strings. Paste values only into plain-text columns. Upsert by `item_id + marketplace`, mapping every exported field by its header. Preserve formulas, URLs, live statuses, and fields outside the managed range. Read back both rows and record the local pack location with the photo references. If the workbook is unavailable, provide the TSV and report that the rows are ready to import.
2. When the seller wants to list, work one marketplace at a time in the signed-in Comet session. Recheck availability and look for existing drafts, pending or active listings before proceeding. Follow each platform's form and listing rules. Use the JPEGs from the pack, verify their order and count, and compare the title, description, price, category, condition, attributes and fulfillment to the Sheet. Review each fee and turn off paid extras for ordinary placement. If the browser or a picker cannot stage a field, hand that step to the seller.
3. Let the seller submit the verified draft or form. If the outcome is unclear, check the account and listing ID before retrying. Record the observed status and URL in the same Sheet row. Treat processing and active as distinct. If the item sells, mark it sold and flag the other listing for the seller to withdraw promptly.
