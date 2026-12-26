---
name: editorial-moodboards
description: Create and revise image-led editorial moodboard PDFs with page-specific palettes. Use when planning visual direction or changing page colors while preserving photos, text, and layout.
license: MIT
compatibility: Codex, Claude Code, Cursor, and Hermes Agent. PDF inspection requires pdfinfo, pdftotext, and pdftoppm or equivalent tools.
metadata:
  targets: [_source-only]
  author: Oleg Koval
  tags: [moodboard, editorial, pdf, palette, visual-direction]
---

# Editorial moodboards

Create or revise image-led, multi-page editorial moodboards as finished, inspectable PDFs. Treat a moodboard as a sequence of visual arguments, not a collage of attractive pictures. Use the user's existing source and composition workflow when available; do not claim a named renderer exists without checking it.

For a website edition, use pdf-to-moodboard to compare the visible photo count, order and credits with the rendered PDF at desktop and mobile widths.

## When to use
- A user asks for an editorial moodboard, visual direction deck, or a revision to a moodboard PDF.
- Especially useful when a user wants different page atmospheres while preserving the original photographs, text, and layout.
- Not for a plain markdown report or a new photo essay without visual-direction intent.

## Procedure
1. **Inventory before designing.** Identify purpose, audience, intended format, editable source, page count, image provenance, and explicit invariants. For a revision, render the original PDF pages and inventory each page's photographs, copy, crops, layout, and colors. If preservation is requested but no source or PDF is accessible, ask for it rather than reconstructing unseen content.
2. **Write a page matrix.** Give every page a narrative job, one dominant photograph or image group, background, title, body color, accent, and contrast check. Avoid repeating a generic background and changing only the headings. Keep rhythm across spreads: opener, development, contrast, pause, resolution. See `templates/page-matrix.md`.
3. **Establish palette deliberately.** One reference sequence is ivory/oxblood, pale sage/bottle green, cool concrete/slate, warm limestone/oxblood, then deep green on the final page. These are roles and color families, not approved hex values for every future job; explicit brief or existing source wins. For a color-only revision, do not move images, replace photos, rewrite text, change crops, or alter the final page if it was marked unchanged.
4. **Build the actual artifact.** Prefer editing the existing editable file or project in place; export a new version, not a silent overwrite. If only a PDF exists, make the smallest safe change that preserves text and image quality. Use only user-supplied or licensed/authorized images; record provenance and do not invent photographic subjects or quotations. Choose a renderer supported by the current environment, not one mentioned in an old conversation without verification.
5. **Verify the *rendered* result.** Use `pdfinfo` to check page count and size, `pdftotext` to check retained copy, and `pdftoppm` plus an available image-viewing tool to inspect **every** page at a consistent scale. Compare before/after for a revision: text, photo identity, crop, order, and layout must remain unchanged unless the brief says otherwise. Check title/background contrast, image reproduction, clipping, page edges, and any final page marked unchanged. Fix and rerender any failed page; checking color variables or source alone is not enough.
6. **Deliver.** Provide the PDF and, if useful, a contact sheet or editable source. Summarize the per-page palette and exactly what changed and stayed fixed. State any missing asset or unverified visual check rather than calling an unrendered draft finished.

## Pitfalls
- A title-color-only change does not satisfy a request for different *document colors*; compare full-page backgrounds and typography too.
- Moodboard imagery should support a claim about the concept. Cut redundant decoration and unsupported captions.
- Never describe the final page as preserved without a visual before/after comparison.
- On small formats, verify print legibility, not only a zoomed screen preview.

## Verification
The job is complete only when the generated PDF opens, its page count matches the requested sequence, each page has been visually inspected, and a revision's fixed elements have been compared to the source. Report the actual artifact path and the checks performed.