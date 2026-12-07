# Macro Tracker

A mobile-first market dashboard served by GitHub Pages: equity indexes, performance drivers and headlines, policy rates, government bond yields and credit spreads.

- **Page:** `index.html`, `style.css`, `app.js` (no build step, no external scripts).
- **Data:** `data/*.json`, refreshed by `scripts/update.py` via the **Update data** workflow (Tue–Sat 6:47 AM SGT; run it by hand from the Actions tab any time).
- **Hand-written content** (edit when things change): `data/drivers.json` and `data/drivers_note.json` (written drivers per index), `data/policy.json` (policy rates), `data/outlook.json` (meeting calendar and expectations).
- `data/status.json` records which sources worked on the last run; the page shows any failures at the top.

Sources: Yahoo Finance, Eastmoney (CSI 300), FRED (US Treasury yields, ICE BofA OAS, Moody's Baa), ECB Data Portal, Bank of England, Japan Ministry of Finance, Google News RSS. For information only, not investment advice.
