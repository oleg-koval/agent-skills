---
name: beautiful-evidence
description: Create or review evidence in charts, tables, annotated images, diagrams, reports, and slides. Use when asked to critique this chart, redesign this evidence slide, or make a Tufte-style display.
---

# Beautiful Evidence

Start with the reader's question, the observations available, and the comparison that could answer it. Identify the source, units, population, dates, and denominator where they affect the inference. If only a screenshot is available, ground the review in what is visible and name any judgment that needs the underlying data.

## Create a display

- Choose a comparison the reader can make directly. Align time windows and use common units and scales when comparing magnitudes. Use a zero baseline for bars that encode quantity by length. For a line chart focused on small variation, label a narrower range clearly and give enough context to judge the size of the change.
- Put names, values, units, and annotations next to the marks or features they explain. In an annotated image, anchor labels to the observed features and include a scale or orientation when it affects interpretation.
- Place a sparkline beside a current value when history changes its meaning. Use the same cadence and time window across rows, and a shared scale when comparing levels. Show missing observations as gaps and distinguish measured zeros. For a rate, show the sample size or numerator and denominator when readers need them to judge the comparison.
- Put each conclusion beside its relevant chart, image, or table on a slide or report page. Supply a source and a concise note for exclusions or material uncertainty. Define what each diagram link means and reserve causal arrows for supported effects or explicitly labeled hypotheses.

## Review a display

1. State the claim the headline, marks, or arrows invite the reader to infer. Point to the observations actually shown.
2. Check whether a different time window, denominator, scale, baseline, or comparison group would change the inference. Look for omitted observations, changing definitions, and axes that make unlike quantities look comparable. Explain the effect of the design choice in this display.
3. Give the strongest conclusion the evidence supports. Distinguish association and sequence from causal evidence. Name the missing data or study design needed to make a stronger judgment.
4. Lead with the highest-impact fix. Supply a revised headline, chart specification, or slide arrangement when that makes the change concrete.

## Capture an interactive PR comparison

- Render the recorded baseline and the candidate. Replay the same route, fixture, consent state, viewport and interaction sequence for each desktop and applicable mobile pair.
- Capture the state that proves the change, such as a form's field values after Undo. Use an assertion for outcomes a screenshot cannot show, such as the submitted value.
- Use synthetic or sanitized fixture values. Inspect every capture for personal data, credentials and other sensitive values, remove any that appear, and have a human review the sanitized images before external publication.
- Run the shared [`pr-visual-evidence.py` recipe](https://github.com/oleg-koval/shared-agent-knowledge/blob/7c999f13e6a519cc4f7182fe32daa3e1989379fa/recipes/tools/pr-visual-evidence.py) only after verifying its SHA-256 is `0426280e4474fe75b7417a76add84e837c223c50a1026d7cd2067ccc1eef1aa9`. For a managed checkout, verify that file before execution. Otherwise, obtain the shared repository at commit `7c999f13e6a519cc4f7182fe32daa3e1989379fa` and verify the same hash before execution:

  ```sh
  git clone https://github.com/oleg-koval/shared-agent-knowledge.git shared-agent-knowledge
  git -C shared-agent-knowledge checkout --detach 7c999f13e6a519cc4f7182fe32daa3e1989379fa
  printf '%s  %s\n' '0426280e4474fe75b7417a76add84e837c223c50a1026d7cd2067ccc1eef1aa9' 'shared-agent-knowledge/recipes/tools/pr-visual-evidence.py' | shasum -a 256 -c -
  ```

  Validate the manifest, then publish with `--repo OWNER/REPO --pr NUMBER --manifest PATH --publish`. Verify the uploaded bytes and the same-PR comment against the candidate SHA before counting the evidence.

Use the [sources and worked examples](./references/evidence-design.md) for attribution and examples of these decisions. For Grafana provisioning and live verification, use `olko:evidence-dashboards`.
