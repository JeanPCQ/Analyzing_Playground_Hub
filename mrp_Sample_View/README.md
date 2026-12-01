# Promise Date Engine

A browser-only MRP and supply-allocation portfolio demo. Open `index.html` locally or publish this folder with GitHub Pages. The sample dataset loads on startup; CSV imports are parsed in the browser and are never uploaded.

## What it demonstrates

- **Customer Service:** promise-date what-ifs, on-time/late comparison, immediate partial-ship quantity, and an explanation of the limiting material and supply.
- **Buyer:** net buy shortages, MOQ/order-multiple sizing, lead-time offsetting, past-due releases, supplier lead-time/cost trade-offs, and open-PO action suggestions. The release timeline and filter separate **BUY NOW** releases from future **EOQ Suggested** releases.
- **Planning:** a sales-order-to-supply view with allocated quantity, sales value, cost value-in, and profit, plus separate source labels for stock and each PO. The compact all-items, all-sites timeline shows inventory, demand, and receipt values at item cost. **Coverage** is **Covered**, **Partial**, or **Empty**; **Timing** is **On-Time**, **Late**, or `—` when no supply is allocated.
- Buyer includes a release-date chart that places the planning date, recommended release date, and material need date on a monthly timeline.
- All three views use the same editable in-memory dataset. A what-if line is shared with the buyer and planner until reset.

## Run it

Open `index.html` in a modern browser. For local testing, serve the folder with any static web server; no build step or backend is needed. The standalone `tests.html` page runs deterministic promise-date, allocation, and buyer-timing checks and prints expected and actual results.

## MRP logic in plain language

1. **Netting:** usable on-hand is `on_hand - safety_stock`. Safety stock stays protected; it is not automatically allocated. Purchase-order quantities enter the plan on the next working day after their scheduled receipt, allowing one working day for inspection.
2. **Site boundaries:** each supply balance and requirement is keyed by both item and site. No cross-site netting or transfers are assumed.
3. **Allocation:** finished-good demand is ordered by scheduled ship date, then order number and line. The alternate FCFS rule sorts by order number first. Receipts due after a line's ship date are not allocated to that line. Each order line is pegged to stock and/or the purchase order supplying it. Coverage is **Covered** when the full quantity is allocated, **Partial** when some but not all is allocated, and **Empty** when none is allocated. Timing is **On-Time** when fully covered by the ship date, **Late** when partially covered, and `—` when no supply is allocated. A new what-if order is compared with the baseline to highlight changed existing allocations.
4. **Inventory timeline:** the default All view draws one inventory-value line with existing demand, highlighted what-if demand, and PO receipt values as separate bars, all valued at item unit cost. The All scope totals across the selected sites; negative projections are displayed as zero, while shortages remain visible in the Buyer and allocation views.
5. **BOM explosion:** make-item demand adds its direct requirement and recursively creates component requirements, up to two component levels. Component demand retains its parent's site and ship date.
6. **Lead-time offsetting:** the buyer need date is the first date projected available inventory falls below zero; the order quantity still covers the peak net shortage across the demand horizon. The planned release date backs the item's lead time off that first material need date using working days. Releases due on or before the planning date are **BUY NOW**; future releases are **EOQ Suggested**. This demo uses lead-time netting and lot sizing for the suggestion; it does not calculate textbook EOQ from holding and ordering costs. Purchased material still receives the one-day inspection offset.
7. **Lot sizing:** a net buy shortage is raised to at least MOQ, then rounded up to the configured order multiple.
8. **Calendar:** Saturdays, Sundays, January 1, and December 25 are non-working days. The planning-today date can be changed in the header.

The UI focuses on explainable planning mechanics, not a complete ERP solver. Its promise calculation recursively checks available supply and make-item components. The sample sales orders and purchase orders are spaced across months so the inventory timeline has a visible horizon. Capacity, alternate BOMs, pegging across competing parent items, and production scheduling are intentionally out of scope.

## Import format

Import both required files together. Supporting files can be included in the same selection; when omitted, built-in sample item, BOM, and supplier data remain in use.

| File | Required columns |
| --- | --- |
| `sales_orders.csv` | `order_number,line_number,item,quantity,schedule_date,site` |
| `purchase_orders.csv` | `order_number,line_number,item,quantity,schedule_date,site` |
| `item_master.csv` (optional) | `item,site,item_type,on_hand,safety_stock,lead_time_days,moq,order_multiple,unit_cost` and optional `unit_price` |
| `bom.csv` (optional) | `parent_item,component_item,qty_per` |
| `suppliers.csv` (optional) | `item,supplier,lead_time_days,unit_cost` |

Dates use real ISO calendar dates (`YYYY-MM-DD`). Order quantities and line numbers must be positive integers, and each `order_number + line_number` pair must be unique within its order file. Item/site references must exist in the item master. Import validation reports the filename, row, and issue and applies none of the files if an error is found. CSVs may contain additional columns; required columns must be present.

Blank headers and complete sample CSVs are in `templates/` and `sample-data/`. Import accepts file-picker selection or drag-and-drop.

Built-in sample unit costs range from $20 to $600, with selling prices from $30 to $900; these reflect the sample parts, tools, and equipment. Selling prices use an editable 1.5× unit-cost markup. Older item-master CSVs without `unit_price` remain supported and receive that same illustrative default. Imported price values are used as entered, without automatic scaling. Planning calculates `$ Value` as order quantity × selling price, `Value In` as order quantity × unit cost, and `Profit` as their difference.

## Design decisions

- **Safety stock is never consumed automatically.** It is a planning buffer, not free supply. The engine deducts it before allocation and purchasing calculations.
- **Receipt availability is delayed one working day.** This makes inspection explicit and prevents an arrival from being treated as usable on its dock date.
- **Sites never share supply implicitly.** Inter-site movement needs its own transfer order, lead time, and cost model; quietly netting across sites would overpromise.
- **No dependencies or backend.** The rules live in `engine.js` as input/output functions so they can be ported to Python. `app.js` owns the browser UI, CSV handling, and editable state.

## What I'd add next

- Finite work-center capacity and production calendars.
- Forecast consumption and time fences.
- Supplier reliability, confirmed dates, and risk-adjusted lead times.
- Explicit multi-site transfer orders and transfer costs.
- A Python engine with shared fixtures and parity tests against this JavaScript implementation.
