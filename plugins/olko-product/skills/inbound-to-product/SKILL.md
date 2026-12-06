---
name: inbound-to-product
description: Turn a concrete customer enquiry into a testable product change. Use when a buyer assembles a list, repeats information, or works around a missing step.
license: MIT
metadata:
  author: Oleg Koval
  tags: [product, customer-research, conversion]
---

# Inbound to product

1. Read the original enquiry in the authorized source. Record what the buyer supplied, what they want back, and what the operator must do to fulfil it. Keep customer names, email addresses, private links and commercial terms out of public artifacts.
2. Reconstruct the journey in two columns: observed action or artifact, and inferred step. An email listing 18 products proves the list existed. It does not establish how the buyer found the items or copied the links. Mark the cheapest way to check a consequential assumption.
3. Identify the work the product already has enough information to do. Compare a small change in the existing journey with the current manual route. Keep decisions requiring operator input visible, such as shipping per supplier or stock confirmation.
4. Write one acceptance scenario using the original scale and a realistic exception. For example, a buyer reviews 18 products across suppliers, corrects one quantity, and sends one request with the selection intact. The operator can quote even when one item needs an availability check.
5. Define exposure, first use and successful completion with a denominator and time window. For a quote feature, measure accepted requests per eligible basket and count retries once. Keep personal details out of analytics. If volume is low, inspect subsequent enquiries before promising a conversion lift.

Return a short decision brief with the evidence, remaining assumption, proposed change, acceptance scenario, and the signal that would justify keeping or revising it. One enquiry supports an experiment. Leave frequency and willingness to pay unknown until measured.
