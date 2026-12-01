(function () {
  "use strict";

  const E = PromiseDateEngine;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  let data = clone(PromiseDateSample);
  let selectedSuppliers = {};
  let lastPromise = null;
  let allocationRule = "schedule";
  let buyerFilter = "all";
  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const numberFields = new Set(["line_number", "quantity", "on_hand", "safety_stock", "lead_time_days", "moq", "order_multiple", "unit_cost", "unit_price", "qty_per"]);
  const dateFields = new Set(["schedule_date"]);
  const columns = {
    salesOrders: ["order_number", "line_number", "item", "quantity", "schedule_date", "site"],
    purchaseOrders: ["order_number", "line_number", "item", "quantity", "schedule_date", "site"],
    itemMaster: ["item", "site", "item_type", "on_hand", "safety_stock", "lead_time_days", "moq", "order_multiple", "unit_cost", "unit_price"],
    bom: ["parent_item", "component_item", "qty_per"],
    suppliers: ["item", "supplier", "lead_time_days", "unit_cost"]
  };
  const displayNames = {
    order_number: "Order", line_number: "Line", item: "Item", quantity: "Qty",
    schedule_date: "Schedule date", site: "Site", item_type: "Type", on_hand: "On hand",
    safety_stock: "Safety", lead_time_days: "Lead days", moq: "MOQ",
    order_multiple: "Multiple", unit_cost: "Unit cost", unit_price: "Unit price", parent_item: "Parent",
    component_item: "Component", qty_per: "Qty / parent", supplier: "Supplier"
  };

  function currentPlan() { return E.plan(data, { today: data.today, rule: allocationRule }); }
  function itemsAt(site) {
    return [...new Set(data.itemMaster.filter((row) => site === "All" || row.site === site)
      .map((row) => row.item))].sort();
  }
  function sites() { return [...new Set(data.itemMaster.map((row) => row.site))].sort(); }
  function fillSelect(select, values, preferred) {
    const previous = select.value;
    select.innerHTML = values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
    select.value = values.includes(previous) ? previous : values.includes(preferred) ? preferred : values[0] || "";
  }
  function statusTag(status) {
    const className = String(status).toLowerCase().replace(/\s+/g, "-");
    return `<span class="status ${esc(className)}">${esc(status)}</span>`;
  }
  const dateValue = (date) => new Date(`${date}T12:00:00Z`);
  const dateLabel = (date) => dateValue(date).toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: "UTC"
  });
  const monthLabel = (date) => dateValue(date).toLocaleDateString("en-US", {
    month: "short", year: "2-digit", timeZone: "UTC"
  });
  const money = (value) => Number.isFinite(value)
    ? new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0
    }).format(value)
    : "—";
  const moneyAxis = (value) => new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0
  }).format(value);
  function table(headers, rows, emptyText = "No rows to display.") {
    if (!rows.length) return `<table><tbody><tr><td class="empty-row" colspan="${headers.length}">${esc(emptyText)}</td></tr></tbody></table>`;
    return `<table><thead><tr>${headers.map((header) => `<th>${esc(header)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
  }
  function editableTable(container, key) {
    const fields = columns[key];
    const rows = data[key];
    const html = rows.map((row, rowIndex) => `<tr>${fields.map((field) => {
      const type = dateFields.has(field) ? "date" : numberFields.has(field) ? "number" : "text";
      const min = numberFields.has(field) && field !== "unit_cost" ? ' min="0"' : "";
      return `<td><input class="cell-input" type="${type}" value="${esc(row[field])}" data-list="${key}" data-row="${rowIndex}" data-field="${field}"${min} aria-label="${esc(displayNames[field])} row ${rowIndex + 1}"></td>`;
    }).join("")}</tr>`).join("");
    container.innerHTML = fields.length
      ? `<table><thead><tr>${fields.map((field) => `<th>${esc(displayNames[field] || field)}</th>`).join("")}</tr></thead><tbody>${rows.length ? html : `<tr><td class="empty-row" colspan="${fields.length}">No rows yet.</td></tr>`}</tbody></table>`
      : "";
  }
  function renderSales(plan) {
    const rows = data.salesOrders.map((line) => {
      const allocation = plan.allocations.find((entry) =>
        entry.order_number === line.order_number && entry.line_number === line.line_number);
      return `<tr class="${line.what_if ? "what-if-row" : ""}"><td>${esc(line.order_number)}${line.what_if ? '<span class="what-if-tag">what-if</span>' : ""}</td><td>${esc(line.line_number)}</td><td>${esc(line.item)}</td><td>${esc(line.site)}</td><td>${esc(line.quantity)}</td><td>${esc(line.schedule_date)}</td><td>${allocation ? statusTag(allocation.status) : "—"}</td></tr>`;
    });
    $("#sales-table").innerHTML = table(["Order", "Line", "Item", "Site", "Qty", "Ship date", "Status"], rows, "Add a what-if line to share it with planning.");
    $("#so-total").textContent = `(${data.salesOrders.length} lines)`;
    editableTable($("#sales-editor"), "salesOrders");
  }
  function renderPromise() {
    if (!lastPromise) return;
    const promiseData = { ...data, salesOrders: data.salesOrders.filter((line) => !line.what_if) };
    const request = lastPromise.request;
    const result = E.promiseOrder(promiseData, request, {
      today: data.today, selectedSuppliers
    });
    lastPromise.result = result;
    const onTime = result.on_time;
    const prefix = result.promise_date === data.today
      ? `Available now <span class="promise-date">${esc(result.promise_date)}</span>`
      : `Promise date <span class="promise-date">${esc(result.promise_date || "Unavailable")}</span>`;
    const timing = onTime
      ? `On time for <span class="requested-date">${esc(lastPromise.request.requestedDate)}</span>`
      : `${result.days_late} calendar day(s) late against <span class="requested-date">${esc(lastPromise.request.requestedDate)}</span>`;
    const partial = result.partial_ship > 0 && result.remaining_quantity > 0
      ? `Partial-shipment option: ${result.partial_ship} unit(s) now, the remaining ${result.remaining_quantity} by ${result.promise_date}.`
      : result.partial_ship > 0
        ? `The full quantity can ship now (${result.partial_ship} unit(s)).`
        : `No units are available to ship immediately; the full quantity is due ${result.promise_date}.`;
    $("#promise-output").className = `promise-output${onTime ? "" : " late"}`;
    $("#promise-output").innerHTML = `<div class="empty-icon">${onTime ? "✓" : "!"}</div><div><strong>${prefix} <span class="status ${onTime ? "covered" : "late"}">${timing}</span></strong><p><b>Why this date?</b> ${esc(result.reason)} ${esc(partial)}</p></div>`;
  }
  function renderBuyer(plan) {
    const shortages = plan.buyerShortages.filter((row) =>
      buyerFilter === "all" || row.recommendation === buyerFilter);
    renderBuyerChart(shortages);
    const shortageRows = shortages.map((row) => {
      const suppliers = row.supplier_options;
      const selected = selectedSuppliers[row.item] || "";
      const supplierMarkup = suppliers.length
        ? `<select class="supplier-choice" data-item="${esc(row.item)}" aria-label="Choose supplier for ${esc(row.item)}"><option value=""${selected ? "" : " selected"}>Use item lead time</option>${suppliers.map((supplier) => `<option value="${esc(supplier.supplier)}"${supplier.supplier === selected ? " selected" : ""}>${esc(supplier.supplier)} · ${supplier.lead_time_days}d · ${money(Number(supplier.unit_cost))}${supplier.extra_cost ? ` (+${money(supplier.extra_cost)})` : ""}</option>`).join("")}</select>`
        : "No supplier options";
      return `<tr><td>${esc(row.item)}</td><td>${esc(row.site)}</td><td>${row.shortage}</td><td>${row.order_quantity}</td><td>${esc(row.need_date)}</td><td>${esc(row.release_date)} ${row.past_due ? '<span class="status past-due">past due</span>' : ""}</td><td><span class="status ${row.recommendation === "BUY NOW" ? "buy-now" : "eoq-suggested"}">${esc(row.recommendation)}</span></td><td>${supplierMarkup}</td></tr>`;
    });
    $("#shortage-table").innerHTML = table(["Item", "Site", "Net short", "Order qty", "Need date", "Planned release", "Recommendation", "Supplier · lead · unit cost"], shortageRows, "No recommendations match this filter.");

    const actions = new Map(plan.recommendations.map((row) => [`${row.order_number}::${row.line_number}`, row]));
    const poRows = data.purchaseOrders.map((po) => {
      const action = actions.get(`${po.order_number}::${po.line_number}`);
      const target = action?.target_date ? ` · target ${esc(action.target_date)}` : "";
      return `<tr><td>${esc(po.order_number)}</td><td>${esc(po.line_number)}</td><td>${esc(po.item)}</td><td>${esc(po.site)}</td><td>${esc(po.quantity)}</td><td>${esc(po.schedule_date)}</td><td><span class="status ${action?.action === "expedite" ? "partial" : action?.action === "cancel" ? "short" : "covered"}">${esc(action?.action || "review")}</span>${target}</td></tr>`;
    });
    $("#po-table").innerHTML = table(["PO", "Line", "Item", "Site", "Qty", "Due date", "Suggested action"], poRows, "No open purchase orders.");
    editableTable($("#item-master-table"), "itemMaster");
    editableTable($("#bom-table"), "bom");
    editableTable($("#suppliers-table"), "suppliers");
    $("#buyer-count").textContent = plan.buyerShortages.length;
  }
  function renderBuyerChart(shortages) {
    const target = $("#buyer-chart");
    if (!shortages.length) {
      target.innerHTML = '<div class="timeline-empty">No recommendations match this filter.</div>';
      return;
    }
    const rows = shortages.slice().sort((a, b) =>
      a.release_date.localeCompare(b.release_date) || a.item.localeCompare(b.item));
    const start = new Date(`${rows.reduce((earliest, row) =>
      row.release_date < earliest ? row.release_date : earliest, data.today).slice(0, 7)}-01T12:00:00Z`);
    const lastDate = rows.reduce((latest, row) =>
      row.need_date > latest ? row.need_date : latest, data.today);
    const end = new Date(`${lastDate.slice(0, 7)}-01T12:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const day = 86400000;
    const totalDays = Math.max(1, (dateValue(endDate) - dateValue(startDate)) / day);
    const width = 980, left = 175, right = 95, top = 41;
    const plotWidth = width - left - right;
    const x = (date) => left + ((dateValue(date) - dateValue(startDate)) / day) / totalDays * plotWidth;
    const height = top + rows.length * 48 + 28;
    const ticks = [];
    for (let month = new Date(start); month <= end; month.setUTCMonth(month.getUTCMonth() + 1)) {
      const date = month.toISOString().slice(0, 10);
      ticks.push(`<line x1="${x(date)}" y1="${top - 10}" x2="${x(date)}" y2="${height - 24}" stroke="#edf1ed"/>
        <text x="${x(date)}" y="${height - 7}" text-anchor="middle">${monthLabel(date)}</text>`);
    }
    const todayX = x(data.today);
    const chartRows = rows.map((row, index) => {
      const center = top + index * 48 + 13;
      const releaseX = x(row.release_date);
      const needX = x(row.need_date);
      const barStart = Math.min(releaseX, needX);
      const barWidth = Math.max(3, Math.abs(needX - releaseX));
      const color = row.recommendation === "BUY NOW" ? "#d46b5f" : "#66a77c";
      return `<text class="chart-label" x="0" y="${center - 3}">${esc(row.item)}</text>
        <text class="chart-small" x="0" y="${center + 12}">${esc(row.site)} · ${row.order_quantity} units</text>
        <line x1="${barStart}" y1="${center}" x2="${barStart + barWidth}" y2="${center}" stroke="${color}" stroke-width="8" stroke-linecap="round"/>
        <circle cx="${releaseX}" cy="${center}" r="5" fill="${color}"><title>${esc(row.recommendation)} · release ${esc(row.release_date)}</title></circle>
        <circle cx="${needX}" cy="${center}" r="5" fill="#33483d"><title>Need date ${esc(row.need_date)}</title></circle>`;
    }).join("");
    target.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Buyer order release dates compared with material need dates">
      ${ticks.join("")}
      <line x1="${todayX}" y1="${top - 13}" x2="${todayX}" y2="${height - 24}" stroke="#377ea5" stroke-width="2" stroke-dasharray="4 4"/>
      <text x="${todayX}" y="14" text-anchor="middle" fill="#377ea5">Today</text>
      ${chartRows}
    </svg>
    <div class="chart-legend"><span><i class="buy-now-key"></i>BUY NOW / release date</span><span><i class="order-qty"></i>EOQ Suggested / release date</span><span><i class="need-date-key"></i>Material need date</span></div>`;
  }
  function renderPlanning(plan) {
    const bumped = new Set(plan.bumped);
    const ruleChanges = new Set(plan.ruleChanges);
    const allocRows = plan.allocations.map((line) => {
      const key = `${line.order_number}::${line.line_number}`;
      const rowClass = bumped.has(key) ? "bumped" : ruleChanges.has(key) ? "rule-changed" : "";
      const supplyUsed = line.sources.length
        ? line.sources.map((source) => `<div class="supply-entry"><strong class="supply-label ${source.source_type === "Stock" ? "stock" : "po"}">${source.source_type === "Stock" ? "STOCK" : esc(source.source)}</strong><span>${source.quantity}</span></div>`).join("")
        : '<span class="muted-cell">—</span>';
      const timingStatus = line.timing_status === "-"
        ? '<span class="muted-cell" aria-label="No timing status">—</span>'
        : statusTag(line.timing_status);
      const master = data.itemMaster.find((row) => row.item === line.item && row.site === line.site);
      const salesValue = master ? Number(line.quantity) * Number(master.unit_price) : NaN;
      const valueIn = master ? Number(line.quantity) * Number(master.unit_cost) : NaN;
      const profit = salesValue - valueIn;
      return `<tr class="${rowClass}"><td>${esc(line.order_number)}${line.what_if ? '<span class="what-if-tag">what-if</span>' : ""}</td><td>${esc(line.item)}</td><td>${esc(line.site)}</td><td>${esc(line.schedule_date)}</td><td>${esc(line.allocated)}</td><td>${money(salesValue)}</td><td>${money(valueIn)}</td><td>${money(profit)}</td><td>${supplyUsed}</td><td>${statusTag(line.status)}</td><td>${timingStatus}</td></tr>`;
    });
    $("#allocation-table").innerHTML = table(["Sales order", "Item", "Site", "Ship date", "Quantity", "$ Value", "Value In", "Profit", "Supply used", "Coverage", "Timing"], allocRows, "No sales orders in the plan.");
    $("#bump-callout").hidden = !plan.bumped.length && !plan.ruleChanges.length;
    $("#bump-callout").textContent = [
      plan.bumped.length ? `What-if impact: ${plan.bumped.join(", ")} change allocation status or quantity.` : "",
      plan.ruleChanges.length ? `Priority-rule impact: ${plan.ruleChanges.join(", ")} change status under the alternate rule.` : ""
    ].filter(Boolean).join(" ");
    fillSelect($("#timeline-site"), ["All", ...sites()], "All");
    fillSelect($("#timeline-item"), ["All", ...itemsAt($("#timeline-site").value)], "All");
    renderInventoryChart();
    editableTable($("#planning-po-table"), "purchaseOrders");
  }
  function renderInventoryChart() {
    const item = $("#timeline-item").value;
    const site = $("#timeline-site").value;
    const rows = E.inventoryTimeline(data, { today: data.today, item, site, horizonMonths: 6 });
    const target = $("#inventory-chart");
    if (!rows.length) {
      target.innerHTML = '<div class="timeline-empty">Select an item and site with item-master data.</div>';
      return;
    }
    const months = [...new Set(rows.map((row) => row.month))].sort();
    const monthly = months.map((month) => {
      const monthRows = rows.filter((row) => row.month === month);
      const valueAtCost = (row, quantity) => {
        const master = data.itemMaster.find((entry) => entry.item === row.item && entry.site === row.site);
        return quantity * Number(master?.unit_cost || 0);
      };
      return {
        month,
        inventory: monthRows.reduce((sum, row) => sum + valueAtCost(row, row.projected_on_hand), 0),
        demand: monthRows.reduce((sum, row) => sum + valueAtCost(row, row.gross_requirements), 0),
        whatIfDemand: monthRows.reduce((sum, row) => sum + valueAtCost(row, row.what_if_requirements), 0),
        demandQuantity: monthRows.reduce((sum, row) => sum + row.gross_requirements, 0),
        whatIfQuantity: monthRows.reduce((sum, row) => sum + row.what_if_requirements, 0),
        receipts: monthRows.reduce((sum, row) => sum + valueAtCost(row, row.scheduled_receipts), 0),
        purchaseOrders: [...new Set(monthRows.flatMap((row) => row.receipt_orders))]
      };
    });
    const maximum = Math.max(1, ...monthly.flatMap((row) =>
      [row.inventory, row.demand, row.receipts]));
    const range = maximum;
    const width = 900, height = 190;
    const left = 58, right = 18, top = 12, bottom = 32;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const y = (value) => top + (maximum - Math.max(0, value)) / range * plotHeight;
    const zeroY = y(0);
    const step = plotWidth / monthly.length;
    const grids = Array.from({ length: 5 }, (_, index) => {
      const value = maximum - index * range / 4;
      const position = y(value);
      return `<line x1="${left}" y1="${position}" x2="${width - right}" y2="${position}" stroke="#edf1ed"/>
        <text x="${left - 10}" y="${position + 3}" text-anchor="end">${moneyAxis(value)}</text>`;
    }).join("");
    const x = (index) => left + index * step + step / 2;
    const inventoryPoints = monthly.map((row, index) => `${x(index)},${y(row.inventory)}`).join(" ");
    const bars = monthly.map((row, index) => {
      const center = x(index);
      const baseDemand = row.demand - row.whatIfDemand;
      const baseDemandY = y(baseDemand);
      const whatIfY = y(row.whatIfDemand);
      const receiptY = y(row.receipts);
      const baseDemandQuantity = row.demandQuantity - row.whatIfQuantity;
      const orderList = row.purchaseOrders.length ? ` (${row.purchaseOrders.join(", ")})` : "";
      const baseDemandBar = baseDemand > 0
        ? `<rect x="${center - 25}" y="${baseDemandY}" width="12" height="${Math.max(1, zeroY - baseDemandY)}" rx="3" fill="#e5a84e"><title>${monthLabel(row.month)} demand value at cost: ${money(baseDemand)} (${baseDemandQuantity} units)</title></rect>`
        : "";
      const whatIfBar = row.whatIfDemand > 0
        ? `<rect x="${center - 8}" y="${whatIfY}" width="12" height="${Math.max(1, zeroY - whatIfY)}" rx="3" fill="#8768b5"><title>${monthLabel(row.month)} what-if demand value at cost: ${money(row.whatIfDemand)} (${row.whatIfQuantity} units)</title></rect>`
        : "";
      const receiptBar = row.receipts > 0
        ? `<rect x="${center + 9}" y="${receiptY}" width="12" height="${Math.max(1, zeroY - receiptY)}" rx="3" fill="#4d9b70"><title>${monthLabel(row.month)} PO receipt value at cost: ${money(row.receipts)}${esc(orderList)}</title></rect>`
        : "";
      return `${baseDemandBar}${whatIfBar}${receiptBar}`;
    }).join("");
    const inventoryMarkers = monthly.map((row, index) =>
      `<circle cx="${x(index)}" cy="${y(row.inventory)}" r="3.5" fill="#287c56"><title>${monthLabel(row.month)} inventory value at cost: ${money(row.inventory)}</title></circle>`).join("");
    const monthLabels = monthly.map((row, index) =>
      `<text x="${x(index)}" y="${height - 12}" text-anchor="middle">${monthLabel(row.month)}</text>`).join("");
    target.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly inventory, demand, and PO receipt values at item cost in US dollars for ${esc(item)} at ${esc(site)}. Inventory is floored at zero.">
      ${grids}
      <line x1="${left}" y1="${zeroY}" x2="${width - right}" y2="${zeroY}" stroke="#a9b7ae" stroke-width="1.5"/>
      ${bars}
      <polyline points="${inventoryPoints}" fill="none" stroke="#287c56" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${inventoryMarkers}
      ${monthLabels}
    </svg>
    <div class="chart-legend inventory-legend"><span><i class="inventory-line"></i>Inventory value at cost</span><span><i class="demand-bar"></i>Demand value at cost</span><span><i class="what-if-bar"></i>What-if demand</span><span><i class="receipt-bar"></i>Receipt value at cost</span></div>`;
  }
  function render() {
    $("#today").value = data.today;
    fillSelect($("#promise-site"), sites(), "North");
    fillSelect($("#promise-item"), itemsAt($("#promise-site").value), "EQUIP-01");
    $("#promise-date").value ||= data.salesOrders[0]?.schedule_date || data.today;
    const plan = currentPlan();
    renderSales(plan);
    renderBuyer(plan);
    renderPlanning(plan);
    renderPromise();
  }

  function setView(viewName) {
    document.querySelectorAll(".tab").forEach((tab) => {
      const active = tab.id === `tab-${viewName}`;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".view").forEach((view) => {
      const active = view.id === `view-${viewName}`;
      view.classList.toggle("active", active);
      view.hidden = !active;
    });
  }
  document.querySelectorAll(".tab").forEach((tab) =>
    tab.addEventListener("click", () => setView(tab.id.replace("tab-", ""))));

  $("#promise-site").addEventListener("change", () => {
    fillSelect($("#promise-item"), itemsAt($("#promise-site").value));
    if (!lastPromise) renderPromise();
  });
  $("#timeline-site").addEventListener("change", () => {
    fillSelect($("#timeline-item"), ["All", ...itemsAt($("#timeline-site").value)], "All");
    renderInventoryChart();
  });
  $("#timeline-item").addEventListener("change", renderInventoryChart);
  $("#buyer-filter").addEventListener("change", (event) => {
    buyerFilter = event.target.value;
    renderBuyer(currentPlan());
  });
  $("#promise-form").addEventListener("input", () => {
    if (!lastPromise) renderPromise();
  });
  $("#promise-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (data.salesOrders.some((row) => row.what_if)) {
      data.salesOrders = data.salesOrders.filter((row) => !row.what_if);
    }
    const request = {
      item: $("#promise-item").value,
      quantity: Number($("#promise-quantity").value),
      requestedDate: $("#promise-date").value,
      site: $("#promise-site").value
    };
    const result = E.promiseOrder(data, request, { today: data.today, selectedSuppliers });
    const lineNumber = Math.max(0, ...data.salesOrders.filter((row) => row.order_number === "WHAT-IF").map((row) => Number(row.line_number))) + 1;
    data.salesOrders.push({
      order_number: "WHAT-IF", line_number: lineNumber, ...request,
      schedule_date: request.requestedDate, what_if: true
    });
    lastPromise = { request, result };
    render();
  });
  $("#reset-what-if").addEventListener("click", () => {
    data.salesOrders = data.salesOrders.filter((row) => !row.what_if);
    lastPromise = null;
    $("#promise-output").className = "promise-output empty-state";
    $("#promise-output").innerHTML = '<div class="empty-icon">↗</div><div><strong>Ready when you are</strong><p>Choose an item and requested date to calculate a promise.</p></div>';
    render();
  });
  $("#allocation-rule").addEventListener("change", (event) => {
    allocationRule = event.target.value;
    render();
  });
  $("#today").addEventListener("change", (event) => {
    if (!event.target.value) {
      showImportMessage("The planning date is required.", true);
      event.target.value = data.today;
      return;
    }
    data.today = event.target.value;
    render();
  });
  document.addEventListener("change", (event) => {
    const input = event.target.closest(".cell-input");
    if (input) {
      const { list, row, field } = input.dataset;
      const value = numberFields.has(field) ? Number(input.value) : input.value;
      input.setCustomValidity("");
      const mustBePositiveInteger = ["quantity", "line_number", "moq", "order_multiple"].includes(field);
      const mustBePositive = field === "qty_per";
      if ((!input.value.trim() && !numberFields.has(field)) ||
          (dateFields.has(field) && !validIsoDate(input.value)) ||
          (numberFields.has(field) && (!Number.isFinite(value) || value < 0 ||
          (mustBePositiveInteger && (!Number.isInteger(value) || value < 1)) ||
          (mustBePositive && value <= 0)))) {
        input.setCustomValidity(mustBePositiveInteger
          ? "Enter a positive whole number."
          : mustBePositive ? "Enter a positive number."
            : dateFields.has(field) ? "Enter a real ISO date."
              : numberFields.has(field) ? "Enter a non-negative number." : "This field is required.");
        input.reportValidity();
        return;
      }
      data[list][Number(row)][field] = value;
      render();
      return;
    }
    const supplier = event.target.closest(".supplier-choice");
    if (supplier) {
      selectedSuppliers[supplier.dataset.item] = supplier.value;
      render();
    }
  });

  function showImportMessage(message, isError, errors = []) {
    const target = $("#import-messages");
    target.innerHTML = `<div class="message ${isError ? "error" : "success"}">${esc(message)}${errors.length ? `<ul>${errors.map((error) => `<li>${esc(error)}</li>`).join("")}</ul>` : ""}</div>`;
  }
  const requiredHeaders = {
    sales_orders: columns.salesOrders,
    purchase_orders: columns.purchaseOrders,
    item_master: columns.itemMaster.filter((field) => field !== "unit_price"),
    bom: columns.bom,
    suppliers: columns.suppliers
  };
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted) {
        if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1; }
        else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"') quoted = true;
      else if (char === ",") { row.push(field); field = ""; }
      else if (char === "\n" || char === "\r") {
        if (char === "\r" && text[index + 1] === "\n") index += 1;
        row.push(field); field = "";
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
      } else field += char;
    }
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    if (quoted) throw new Error("Unclosed quoted field.");
    return rows;
  }
  function validIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  async function importFiles(fileList) {
    const files = [...fileList];
    const errors = [];
    const parsed = {};
    const fileHeaders = {};
    for (const file of files) {
      const stem = file.name.replace(/\.csv$/i, "").toLowerCase();
      if (!requiredHeaders[stem]) {
        errors.push(`${file.name}: unrecognized CSV filename. Use sales_orders, purchase_orders, item_master, bom, or suppliers.`);
        continue;
      }
      let raw;
      try { raw = parseCsv(await file.text()); }
      catch (error) { errors.push(`${file.name}: ${error.message}`); continue; }
      if (!raw.length) {
        errors.push(`${file.name}, row 1: missing header row.`);
        continue;
      }
      const headers = raw[0].map((cell) => cell.trim());
      if (new Set(headers).size !== headers.length) {
        errors.push(`${file.name}, row 1: column names must be unique.`);
        continue;
      }
      fileHeaders[stem] = headers;
      const required = requiredHeaders[stem];
      const missing = required.filter((header) => !headers.includes(header));
      if (missing.length) {
        errors.push(`${file.name}, row 1: missing column(s): ${missing.join(", ")}.`);
        continue;
      }
      const rows = [];
      const seenLines = new Set();
      raw.slice(1).forEach((values, index) => {
        const rowNumber = index + 2;
        if (values.length !== headers.length) {
          errors.push(`${file.name}, row ${rowNumber}: expected ${headers.length} fields, found ${values.length}.`);
          return;
        }
        const row = Object.fromEntries(headers.map((header, i) => [header, values[i].trim()]));
        for (const header of required) {
          if (!row[header]) errors.push(`${file.name}, row ${rowNumber}: ${header} is required.`);
        }
        if (headers.includes("quantity")) {
          if (!/^[1-9]\d*$/.test(row.quantity)) errors.push(`${file.name}, row ${rowNumber}: quantity must be a positive integer.`);
          else row.quantity = Number(row.quantity);
        }
        if (headers.includes("schedule_date") && row.schedule_date && !validIsoDate(row.schedule_date)) {
          errors.push(`${file.name}, row ${rowNumber}: schedule_date must be a real ISO date (YYYY-MM-DD).`);
        }
        if (headers.includes("line_number")) {
          if (!/^[1-9]\d*$/.test(row.line_number)) errors.push(`${file.name}, row ${rowNumber}: line_number must be a positive integer.`);
          else row.line_number = Number(row.line_number);
          const unique = `${row.order_number}::${row.line_number}`;
          if (seenLines.has(unique)) errors.push(`${file.name}, row ${rowNumber}: duplicate order_number + line_number (${unique}).`);
          seenLines.add(unique);
        }
        const hasUnitPrice = headers.includes("unit_price") && row.unit_price !== "";
        for (const field of ["on_hand", "safety_stock", "lead_time_days", "moq", "order_multiple", "unit_cost", "unit_price", "qty_per"]) {
          if (headers.includes(field)) {
            if (field === "unit_price" && !hasUnitPrice) continue;
            const value = Number(row[field]);
            if (!Number.isFinite(value) || value < 0 || (["moq", "order_multiple", "qty_per"].includes(field) && value === 0)) {
              errors.push(`${file.name}, row ${rowNumber}: ${field} must be ${["moq", "order_multiple", "qty_per"].includes(field) ? "a positive" : "a non-negative"} number.`);
            } else row[field] = value;
          }
        }
        if (!hasUnitPrice) row.unit_price = Number(row.unit_cost) * 1.5;
        if (headers.includes("item_type") && !["make", "buy"].includes(row.item_type)) {
          errors.push(`${file.name}, row ${rowNumber}: item_type must be make or buy.`);
        }
        rows.push(row);
      });
      parsed[stem] = rows;
    }
    if (!Object.hasOwn(parsed, "sales_orders")) errors.push("sales_orders.csv: required file is missing.");
    if (!Object.hasOwn(parsed, "purchase_orders")) errors.push("purchase_orders.csv: required file is missing.");
    if (fileHeaders.sales_orders && fileHeaders.purchase_orders &&
        JSON.stringify(fileHeaders.sales_orders) !== JSON.stringify(fileHeaders.purchase_orders)) {
      errors.push("purchase_orders.csv, row 1: columns must match sales_orders.csv in the same order.");
    }
    const masters = parsed.item_master || data.itemMaster;
    const knownItems = new Set(masters.map((row) => `${row.item}::${row.site}`));
    const knownItemNames = new Set(masters.map((row) => row.item));
    if (parsed.item_master) {
      const seenMasterKeys = new Set();
      parsed.item_master.forEach((row, index) => {
        const key = `${row.item}::${row.site}`;
        if (seenMasterKeys.has(key)) errors.push(`item_master.csv, row ${index + 2}: duplicate item + site (${key}).`);
        seenMasterKeys.add(key);
      });
    }
    for (const name of ["sales_orders", "purchase_orders"]) {
      for (const [index, row] of (parsed[name] || []).entries()) {
        if (row.item && row.site && !knownItems.has(`${row.item}::${row.site}`)) {
          errors.push(`${name}.csv, row ${index + 2}: unknown item/site ${row.item} at ${row.site}; add it to item_master.csv.`);
        }
      }
      for (const [index, row] of (parsed.bom || []).entries()) {
        if (row.parent_item && !knownItemNames.has(row.parent_item)) {
          errors.push(`bom.csv, row ${index + 2}: unknown parent item ${row.parent_item}.`);
        }
        if (row.component_item && !knownItemNames.has(row.component_item)) {
          errors.push(`bom.csv, row ${index + 2}: unknown component item ${row.component_item}.`);
        }
      }
      for (const [index, row] of (parsed.suppliers || []).entries()) {
        if (row.item && !knownItemNames.has(row.item)) {
          errors.push(`suppliers.csv, row ${index + 2}: unknown item ${row.item}.`);
        }
      }
    }
    if (errors.length) {
      showImportMessage("Import was not applied. Fix the following issues and try again:", true, errors);
      return;
    }
    data.salesOrders = parsed.sales_orders;
    data.purchaseOrders = parsed.purchase_orders;
    if (parsed.item_master) data.itemMaster = parsed.item_master;
    if (parsed.bom) data.bom = parsed.bom;
    if (parsed.suppliers) data.suppliers = parsed.suppliers;
    data.salesOrders = data.salesOrders.map((row) => ({ ...row, what_if: false }));
    selectedSuppliers = {};
    lastPromise = null;
    showImportMessage(`Imported ${files.length} file(s). Both order files were validated; optional supporting files use your imports or the current sample data.`);
    render();
  }
  $("#import-open").addEventListener("click", () => {
    $("#import-section").scrollIntoView({ behavior: "smooth" });
    $("#file-input").click();
  });
  $("#choose-files").addEventListener("click", () => $("#file-input").click());
  $("#file-input").addEventListener("change", (event) => {
    if (event.target.files.length) importFiles(event.target.files);
    event.target.value = "";
  });
  const dropZone = $("#drop-zone");
  ["dragenter", "dragover"].forEach((name) => dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragover");
  }));
  ["dragleave", "drop"].forEach((name) => dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragover");
  }));
  dropZone.addEventListener("drop", (event) => {
    if (event.dataTransfer.files.length) importFiles(event.dataTransfer.files);
  });

  document.querySelectorAll(".scenario-button").forEach((button) => {
    button.addEventListener("click", () => {
      data = clone(PromiseDateSample);
      selectedSuppliers = {};
      lastPromise = null;
      const scenario = button.dataset.scenario;
      let request;
      if (scenario === "stock") {
        request = { item: "TOOL-01", quantity: 1, requestedDate: "2026-12-02", site: "North" };
      } else if (scenario === "expedite") {
        data.purchaseOrders[0] = { ...data.purchaseOrders[0], quantity: 12, schedule_date: "2026-12-03" };
        data.itemMaster.find((row) => row.item === "BASE-01" && row.site === "North").on_hand = 6;
        request = { item: "EQUIP-01", quantity: 1, requestedDate: "2027-01-08", site: "North" };
      } else {
        data.purchaseOrders[0] = { ...data.purchaseOrders[0], quantity: 12, schedule_date: "2027-01-20" };
        data.itemMaster.find((row) => row.item === "BASE-01" && row.site === "North").on_hand = 6;
        selectedSuppliers["BULB-01"] = "Swift Components";
        request = { item: "EQUIP-01", quantity: 1, requestedDate: "2027-02-04", site: "North" };
      }
      $("#promise-item").value = request.item;
      $("#promise-site").value = request.site;
      $("#promise-quantity").value = request.quantity;
      $("#promise-date").value = request.requestedDate;
      lastPromise = { request };
      data.salesOrders.push({
        order_number: "WHAT-IF", line_number: 1, item: request.item,
        quantity: request.quantity, schedule_date: request.requestedDate,
        site: request.site, what_if: true
      });
      render();
      setView("service");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  render();
})();
