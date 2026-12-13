# Exergy Factor

**[exergyfactor.com](https://exergyfactor.com)** — a free tool for reporting energy as *quantity plus quality*.

[![Site](https://img.shields.io/website?url=https%3A%2F%2Fexergyfactor.com&label=exergyfactor.com)](https://exergyfactor.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## The problem

A megawatt-hour is not a megawatt-hour. One MWh of electricity can do a full
MWh of work. One MWh of 80 °C hot water, against a 20 °C environment, can do
about 0.17 MWh of work — the rest cannot be recovered, no matter how good your
equipment is. Add them up as "2 MWh" and the number is arithmetically fine and
physically meaningless.

Energy reporting almost universally records the first law (how much) and
discards the second (how useful). Decisions get made on the sum.

## The fix

Report one extra field alongside the quantity:

```text
1 MWh_th, fx = 0.170 [Th = 80 C, T0 = 20 C]
```

`fx` is the **Exergy Factor**: accessible work potential per unit of reported
energy, against a stated reference environment. It is nonnegative and can exceed
1 when the denominator is an accounting basis such as LHV. It is computed from
stated conditions rather than assumed, and it makes electricity, fuels, heat,
cooling, and storage comparable on the axis that actually determines what they
can do.

The reference environment is part of the report, not a hidden default — the
same 80 °C stream is worth more in winter than in summer, and the notation says
so.

## What this repo is

The static site behind `exergyfactor.com`. Zero build step, no runtime
dependencies, served directly by GitHub Pages.

| Page | What it does |
|---|---|
| `index.html` | Single-stream calculator producing `quantity, fx = value`, plain-language work equivalents, an Exergy Match Meter, and CSV/PNG exports |
| `compare.html` | Side-by-side comparison of two energy sources by accessible exergy |
| `energy-costs.html` | Delivered energy cost comparison by fuel type and browser for the open Exergy Ledger dataset |
| `resolve.html` | Steam pressure and common-process estimator when a temperature reading is missing, with expandable technical details |
| `batch.html` | Local multi-stream and CSV spreadsheet calculator with combined totals and chart |
| `methodology.html` | Thermodynamic definitions, reference conditions, calculation basis, and full dataset download |
| `api-key.html` | Keyless public HTTP API, local MCP setup, and open dataset download |

The canonical framework paper is available at
[`paper/quantity-and-quality-standard-reporting-framework.pdf`](paper/quantity-and-quality-standard-reporting-framework.pdf).

## Local preview

```bash
python -m http.server 8765
```

Then open <http://127.0.0.1:8765/>.

Before publishing changes:

```bash
python scripts/check_site.py
python scripts/check_search_metadata.py
node --check script.js
node scripts/check_calculations.js
node --test tests/site_contract.test.mjs
```

The optional public-browser regressions use an existing Playwright installation
and local Chromium. No package is added to the website. Start the preview above,
then set `EXERGY_FACTOR_BASE_URL` to its localhost URL,
`EXERGY_FACTOR_PLAYWRIGHT_MODULE` to the absolute file URL of Playwright's
`index.mjs`, and `EXERGY_FACTOR_CHROME` to the Chromium executable. Then run:

```bash
node --test tests/browser_workflows.mjs
```

## Syncing the reference data

The bundled reference examples are generated from the companion Python package:

```bash
python -m quantity_quality export-web-data \
  --output ../exergy-factor/data/reference_examples.json \
  --js-output ../exergy-factor/data/reference_examples.js
```

To refresh the bundled public energy dataset and process reference table:

```bash
python scripts/sync_suite_data.py
```

## Hosted API

The public beta API is keyless and available at:

```text
https://exergy-factor-api.onrender.com/v1
```

Interactive documentation is at
<https://exergy-factor-api.onrender.com/docs>. A health check and sample
calculation are available from the `API` page on the website.

## One Product Stack

Exergy Factor is the browser entry point to the five-repo MIT-licensed **Exergy Lab** suite:

| Product | Use it when |
|---|---|
| **Exergy Factor** | You need a free, no-install browser calculator, cost analyzer, and keyless hosted HTTP API. |
| **[Quantity and Quality](https://github.com/cdimurro/quantity-and-quality)** | You need the canonical `fx` calculation kernel, CLI, schemas, and keyless MCP server (`quantity-and-quality`). |
| **[Exergy Ledger](https://github.com/cdimurro/exergy-ledger)** | You need the open glocal physical-state energy-quality database, SQLite views, Parquet exports, and MCP server (`exergy-ledger`). |
| **[The Exergy Imperative](https://github.com/cdimurro/the-exergy-imperative)** | You need to turn utility, telemetry, or ledger data into prioritized losses, emissions, public-health benefit screening, economics, and reports (`exergy-imperative`). |
| **[Information Physics](https://github.com/cdimurro/information-physics)** | You need *The Physics of Information Capital*: observation channels, identifiability, Value of Information, and vector Real-Value Accounts (`information-physics`). |

## Exergy Matching

The Match Meter on the calculator compares the quality of the source
(`fx_source`) with the quality the task needs (`fx_demand`). The accounting is
Gouy-Stodola:

```text
X_dest = X_source - X_demand = T0 * S_gen
entropy_generated_mj_per_k = exergy_destroyed_mwh * 3600 / (sink_c + 273.15)
matching_efficiency = X_demand / X_source
```

Source energy is the useful demand divided by the device's first-law efficiency,
or by its COP for a heat pump (a COP above 1 is physical because the device moves
heat rather than creating it). The Second Law still forbids any COP that would
deliver more exergy than the source carries, and the meter reports that instead
of a number. The meter is a screening guide: it does not predict actual equipment
output.

## License

[MIT](LICENSE)
