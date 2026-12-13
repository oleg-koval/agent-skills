---
name: legacy-architecture-guide
description: Reconstruct a legacy system from checked-out source and turn it into a source-linked architecture guide for maintainers. Use for unfamiliar multi-repo systems, event-driven workflows, migration discovery, or archives with uncertain deployment history.
license: MIT
metadata:
  author: Oleg Koval
  tags: [architecture, documentation, legacy, event-driven]
---

# Legacy architecture guide

1. **Inventory the evidence.** Record checkout revisions, service entry points, build and deployment definitions, resolved dependency versions, and missing packages. In an archive of independent repositories, distinguish working-file snapshots from deployed versions. Use source and metadata first. Run old scripts only when the user requests runtime verification and their external effects are understood.
2. **Trace one user action end to end.** Start at the actual UI, API, callback, or scheduled entry point. Follow validation, durable writes, background consumers, downstream requests, and the final UI read. Record who owns each state change and what the caller sees on success, delay, retry, or failure. Cite files and symbols.
3. **Check the important variants.** Include scheduled work, external callbacks, failures, retries, and replay where relevant. Check whether replay can repeat side effects and whether a consumer can see duplicate or out-of-order work. Confirm test registration and skips before treating a scenario as covered. Label deployed behavior and missing private dependencies as unverified when only source is available.
4. **Publish for the intended reader.** For agents, provide a Markdown index with relative links to ownership, execution flows, impact questions, and evidence gaps. For people, start with the question the diagram answers. Use connected boxes and labelled arrows for ownership and handoffs, comparable lanes for customer journeys, and a separate lifecycle diagram for persistence and replay. If an offline HTML guide is requested, keep the diagrams self-contained and render it in a real browser. Inspect the visible diagram at desktop and mobile sizes and check source links.
5. **Preserve provenance when archiving is requested.** Record nested repository revisions and omissions. Check the import for credentials, customer records, generated output, and bundled dependencies before publishing. Preserve originals by default and verify that the destination matches the requested visibility.

## Check the result

- A reader can follow a request from its entry point to its visible result and identify the first missing transition.
- Each material boundary links to source or names the evidence still needed.
- The guide distinguishes command acceptance, completed side effects, and projection visibility.
- A simple example is an order accepted by an API, dispatched by a worker, fulfilled by a provider, and shown as shipped after a dashboard projection updates. A cancelled order should exercise the same ownership and retry questions.
