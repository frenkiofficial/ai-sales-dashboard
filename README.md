# AI Sales Dashboard & Report Maker — Interactive Demo

A sample sales dashboard for a fictional outdoor-gear store: revenue, orders, average order value and conversion by week, month or quarter — plus a one-click sales report, written from the numbers on screen and ready to copy. Everything is computed in the browser from sample data; no server, no API calls.

**Live demo:** https://frenkiofficial.github.io/ai-sales-dashboard/

## What it does

- **Period filter that moves everything** — Week (7 days), Month (30 days) or Quarter (13 weeks). KPIs, the trend chart, top products, channels and the monthly goal all recalculate; every delta compares against the previous period of the same length.
- **Category & channel filters** — Gear / Apparel / Accessories and Online store / Marketplace / Social shop. The whole dashboard follows the filter.
- **Sales trend chart** — pure-SVG bar chart, no libraries. Hover a bar for the exact figure; the teal bar marks the best day in the period.
- **Top products** — ranked by revenue with share bars and growth vs the previous period. Click a product and the next report leads with a paragraph about it.
- **Monthly goal** — set your own revenue target; the progress bar and the report's goal section update, with an on-pace projection.
- **Report generator** — Executive summary (fits in an email) or Full report (overview, what sold, channels, what stands out, what to do next). The insights and recommendations are derived from the filtered numbers, not filled into a fixed template. Copy to clipboard or download as .txt.

## Files

- `index.html` — page structure
- `styles.css` — styling (modern minimal, paper + deep-teal accent)
- `data.js` — sample store, products, channels, and 182 days of deterministic sample sales
- `app.js` — aggregation, chart, insight + report logic and page wiring (pure functions, testable in Node)

## Notes

- All content on the page is sample/demo data for demonstration only.
- Built by Aqua Ter — AI sales dashboards & reports for online stores.
