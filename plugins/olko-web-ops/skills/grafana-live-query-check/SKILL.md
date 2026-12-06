---
name: grafana-live-query-check
description: Verify production Grafana panel queries through their configured datasource after provisioning or deployment. Use for HTTP errors, empty panels, and dashboards that passed fixture tests.
license: MIT
metadata:
  author: Oleg Koval
  tags: [grafana, observability, verification]
---

# Grafana live query check

1. Identify the dashboard UID, environment, datasource and reported panel. Read the deployed dashboard definition. Capture the selected time range, timezone, variable values and panel query references. Include repeated panels or shared targets when they affect the reported state.
2. Use Grafana Query Inspector or the repository's authenticated Grafana query client to replay the actual targets through the configured datasource. Preserve interpolation, transforms that affect the displayed value, and each target's refId. A direct upstream request can help isolate a fault but cannot establish that Grafana works. Keep credentials and returned customer data out of the report.
3. Inspect the outer HTTP response, each target's error/status, and the returned frames. Then inspect the panel's configured transformations and verify the transformed data shown by the panel; Query Inspector and datasource responses can contain pre-transformation frames. Check that filters, calculations, and other transformations do not change the result unexpectedly. Classify a panel as query failure, successful empty result, or populated result only after comparing both outputs. If the transformed result is unavailable, report it as unverified. Record zero only if the displayed value is zero or a documented aggregation defines it. Check the expected schema even when only one summary row comes back.
4. If several panels fail, trace their first shared dependency. For example, an HTTP 400 for a new metrics section can occur when the dashboard was provisioned before the matching backend deployed. Check the running release and datasource configuration before changing panel queries. Capture evidence before retrying and keep this diagnostic read-only unless remediation is authorized.
5. After an authorized repair, replay every affected panel with the original variables and time window. Verify each result. If the report concerns a visible error, refresh the dashboard and inspect the rendered panels. Record browser verification separately when the UI is unavailable.

Return one row per panel with query reference, effective variables, datasource status, frame/value state, and rendered result. Include the release and observation time. A successful provisioning response proves only that the dashboard definition was saved.
