---
name: pdf-to-moodboard
description: Import a supplied moodboard PDF into an editable, responsive website and verify the published photographs, sequence and credits against the source.
license: MIT
allowed-tools: Bash, Read, Write, Edit
compatibility: Codex, Claude Code, Cursor and Hermes Agent.
metadata:
  targets: [_source-only]
  author: Oleg Koval
  tags: [pdf, moodboard, photography, publishing]
---

# PDF to web moodboard

1. **Identify the source.** Prefer the owner's explicit revision. If several exports claim to be latest, compare content and confirm ambiguous versions. Record the file hash before using any version-specific mapping. Use editorial-moodboards for PDF authoring.
2. **Inventory the rendered pages.** Record each section, palette, typography, copy and ordered photo occurrences with crop, caption, creator and source URL. Count deliberate repeats. Separate credit-only pages from photo spreads.
3. **Import into a draft.** Prefer the existing admin importer. Inspect embedded images and link annotations. Use a link rectangle as a crop only after checking its boundaries against the rendered page, accounting for rotation, scale and inverted Y coordinates. Match credits visually. Flag ambiguous matches and flattened pages for review.
4. **Preserve the design.** Keep sections and credits editable. Use optimized previews, retain the original separately and keep the PDF parser off the public page. Preserve order and aspect ratios as columns collapse. Count a cover lifted from a section once.
5. **Check publication scope.** Compare stored, approved and publicly rendered photos. A published board may hide individual photos. For an existing board, match the revision and ordered credits, check for concurrent edits and update only the requested visibility flags. Keep private bytes out of public responses. Confirm any unclear publication scope before changing visibility. Attribution alone does not establish permission.
6. **Prove the result.** Compare the full preview and public preview with the source. After authorized publication open the public URL signed out at desktop and mobile widths. Scroll through lazy images, await decoding, check positive dimensions, compare order, crop, captions and link destinations, and check overflow. Report mismatches by section.

Example: four groups of 5, 5, 3 and 3 require 16 visible images for a full publication. One cover and 16 credit links means 15 photos are missing. Check visibility flags before reimporting.
