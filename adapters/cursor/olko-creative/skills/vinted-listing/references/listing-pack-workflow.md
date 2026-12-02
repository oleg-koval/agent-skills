# Vinted and Marktplaats listing pack

Start with your own photos and whatever you know about the item. For example, “Prepare both listings for this jacket. It’s size M and has wear on the cuffs. Research Dutch keywords and comparable asking prices.”

```mermaid
flowchart TD
    A["Your photos and rough notes"] --> B["Read labels and condition. Confirm key gaps"]
    B --> C{"Research requested?"}
    C -->|Yes| D["Check Dutch keywords and comparable asks by marketplace"]
    C -->|No| E["Confirm asking price. Draft separately for Vinted and Marktplaats"]
    D --> E
    E --> F["Package drafts, ordered JPEGs, and copy-ready rows"]
    F --> G["Sheets: one row per item and marketplace"]
    G -->|When you want to list| H["Stage in signed-in Comet. Check duplicates, photos, fields, and fees"]
    H --> I{"Checks pass?"}
    I -->|No| J["Keep the draft and flag the issue"]
    I -->|Yes| K["You submit the listing"]
    K --> L["Record status and URL in the same Sheet row"]
```

If the item sells, mark it sold in Sheets and flag the other listing for withdrawal.
