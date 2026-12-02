# Sources and worked examples

This workflow draws on Edward R. Tufte's public excerpts from *Beautiful Evidence* and related notes on his website. The examples, data, and figures below are original and fictional. [Beautiful Evidence](https://www.edwardtufte.com/book/beautiful-evidence/)

- Attach descriptions to the features they identify. [Mapped pictures](https://www.edwardtufte.com/notebook/mapped-pictures-image-annotation/)
- Put a short time series where the reader encounters the value. [Sparkline theory and practice](https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/)
- Check what the selection and presentation of observations let the audience infer. [Corrupt Techniques in Evidence Presentations](https://www.edwardtufte.com/notebook/corrupt-techniques-in-evidence-presentations/)
- Ask what evidence warrants each causal link. [Design of causal diagrams](https://www.edwardtufte.com/notebook/design-of-causal-diagrams-barr-art-chart-lombardi-diagrams-evolutionary-trees-feynman-diagrams-timelines/)
- Keep technical findings close to the detail a reader needs to scrutinize them. [PowerPoint Does Rocket Science and Better Techniques for Technical Reports](https://www.edwardtufte.com/notebook/powerpoint-does-rocket-science-and-better-techniques-for-technical-reports/)

## A cropped chart overstates a recovery

A slide headed “Returns cut in half” plots March and April on a 4–6% axis. Monthly return rates from January through April were 3.8%, 4.1%, 5.5%, and 4.8%, with 1,000 orders in each monthly cohort. The latest drop is 0.7 percentage points, about 13% relative to March. April is still 1.0 percentage point above January. Starting at the March peak hides that longer comparison, and the narrow axis makes the drop occupy 35% of the plot height.

Show all four months as one labeled line chart with a range that gives the rates context, such as 0–6%. Put “55 of 1,000” and “48 of 1,000” at the March and April points. Use “Returns fell from March's peak and remain above January's rate” as the headline.

## A table pairs the latest value with its history

Show median pickup wait next to four weekly observations on a common 0–7 minute scale. The columns in each sparkline represent weeks 1–4 at equal intervals. Each successive block height adds one minute, starting with `▁` for zero. The dot marks a missing measurement, with a gap at that week in a plotted line. Keep the numbers accessible alongside the graphic.

| Site | Week 4 median | Weeks 1–4 | Weekly values in minutes |
|---|---:|---|---|
| North | 4 min | `▃▄·▅` | 2, 3, missing, 4 |
| South | 3 min | `▇▆▅▄` | 6, 5, 4, 3 |

South's observed medians declined each week. North's last reading is above its first two readings, with week 3 unknown. The number of pickups per site and week would help assess how much weight to put on the medians.

## A slide arrow overstates a causal claim

The slide reads “Reminder emails caused fewer missed pickups” and draws an arrow from email launch to a decline from 18 of 200 bookings to 12 of 200. The evidence supports a fall from 9% to 6% after launch. A concurrent pickup-hours change could account for some or all of it.

Place the two rates beside the launch date and label the hours change on the same timeline. Use “Missed pickups fell from 9% to 6% after reminders launched” above the figure. To estimate an email effect, randomly assign otherwise comparable bookings to receive a reminder or no reminder under the same hours, and compare missed-pickup rates and their uncertainty.

## An annotation identifies a feature in place

On an inspection photo, point the label at the observed feature and include the scale in the same frame. Keep the interpretation in the caption if the image only supports a measurement.

```text
Cover seam ─────────┐
                    │ ─── 3 mm gap at lower seam
Base plate ─────────┘

Scale  ├────┤ 5 mm
```
