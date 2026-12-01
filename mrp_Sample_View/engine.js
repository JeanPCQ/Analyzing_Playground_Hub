/* Pure planning functions. Dates are YYYY-MM-DD strings and quantities are units. */
(function (root) {
  "use strict";

  const DAY = 86400000;
  const HOLIDAYS = new Set(["01-01", "12-25"]);
  const dateValue = (date) => new Date(`${date}T12:00:00Z`);
  const dateString = (date) => date.toISOString().slice(0, 10);
  const isWorkingDay = (date) => {
    const value = dateValue(date);
    return value.getUTCDay() !== 0 && value.getUTCDay() !== 6 &&
      !HOLIDAYS.has(date.slice(5));
  };

  function addWorkingDays(date, days) {
    let value = dateValue(date);
    let remaining = Math.max(0, Number(days) || 0);
    while (remaining > 0) {
      value = new Date(value.getTime() + DAY);
      const next = dateString(value);
      if (isWorkingDay(next)) remaining -= 1;
    }
    return dateString(value);
  }

  function subtractWorkingDays(date, days) {
    let value = dateValue(date);
    let remaining = Math.max(0, Number(days) || 0);
    while (remaining > 0) {
      value = new Date(value.getTime() - DAY);
      const previous = dateString(value);
      if (isWorkingDay(previous)) remaining -= 1;
    }
    return dateString(value);
  }

  const itemKey = (item, site) => `${site}::${item}`;
  const lineKey = (line) => `${line.order_number}::${line.line_number}`;
  const compareLines = (rule) => (a, b) => {
    if (rule === "fcfs") {
      const orderCompare = String(a.order_number).localeCompare(String(b.order_number));
      if (orderCompare) return orderCompare;
    }
    return String(a.schedule_date).localeCompare(String(b.schedule_date)) ||
      String(a.order_number).localeCompare(String(b.order_number)) ||
      Number(a.line_number) - Number(b.line_number);
  };

  function explodeDemand(data) {
    const requirements = [];
    const bomByParent = new Map();
    for (const row of data.bom || []) {
      const rows = bomByParent.get(row.parent_item) || [];
      rows.push(row);
      bomByParent.set(row.parent_item, rows);
    }

    function explode(item, quantity, order, depth, path) {
      if (depth >= 2) return;
      for (const component of bomByParent.get(item) || []) {
        if (path.has(component.component_item)) continue;
        const required = quantity * Number(component.qty_per);
        requirements.push({
          item: component.component_item,
          site: order.site,
          quantity: required,
          schedule_date: order.schedule_date,
          order_number: order.order_number,
          line_number: order.line_number,
          parent_item: item,
          what_if: Boolean(order.what_if)
        });
        explode(component.component_item, required, order, depth + 1,
          new Set([...path, component.component_item]));
      }
    }

    for (const order of data.salesOrders || []) {
      requirements.push({
        item: order.item,
        site: order.site,
        quantity: Number(order.quantity),
        schedule_date: order.schedule_date,
        order_number: order.order_number,
        line_number: order.line_number,
        parent_item: "",
        what_if: Boolean(order.what_if)
      });
      explode(order.item, Number(order.quantity), order, 0, new Set([order.item]));
    }
    return requirements;
  }

  function supplyEvents(data, item, site, today) {
    const master = (data.itemMaster || []).find((row) =>
      row.item === item && row.site === site);
    if (!master) return { master: null, events: [] };
    const events = [{
      date: today,
      quantity: Math.max(0, Number(master.on_hand) - Number(master.safety_stock)),
      source: "on-hand"
    }];
    for (const po of data.purchaseOrders || []) {
      if (po.item === item && po.site === site) {
        events.push({
          date: addWorkingDays(po.schedule_date, 1),
          quantity: Number(po.quantity),
          source: po.order_number
        });
      }
    }
    return { master, events: events.sort((a, b) => a.date.localeCompare(b.date)) };
  }

  function allocateItem(data, item, site, today, rule, demandRows) {
    const { events } = supplyEvents(data, item, site, today);
    const lines = demandRows.filter((line) => line.item === item && line.site === site)
      .sort(compareLines(rule));
    const remaining = events.map((event) => Number(event.quantity));
    const result = [];
    for (const line of lines) {
      let needed = Number(line.quantity);
      const sources = [];
      for (let index = 0; index < events.length && needed > 0; index += 1) {
        if (events[index].date > line.schedule_date || remaining[index] <= 0) continue;
        const quantity = Math.min(needed, remaining[index]);
        remaining[index] -= quantity;
        needed -= quantity;
        sources.push({
          source: events[index].source,
          source_type: events[index].source === "on-hand" ? "Stock" : "PO",
          available_date: events[index].date,
          quantity
        });
      }
      const allocated = Number(line.quantity) - needed;
      const short = needed;
      const runningBalance = remaining.reduce((sum, quantity, index) =>
        sum + (events[index].date <= line.schedule_date ? quantity : 0), 0);
      const status = allocated === 0 ? "Empty"
        : short > 0 ? "Partial" : "Covered";
      const timingStatus = allocated === 0 ? "-" : "On-Time";
      result.push({
        ...line,
        allocated,
        short,
        status,
        timing_status: timingStatus,
        sources,
        running_balance: runningBalance
      });
    }
    return result;
  }

  function inventoryTimeline(data, options = {}) {
    const today = options.today || data.today;
    const item = options.item;
    const site = options.site;
    const start = dateValue(`${today.slice(0, 7)}-01`);
    const horizon = Math.max(1, Number(options.horizonMonths) || 6);
    const demand = explodeDemand(data).filter((row) =>
      (item === "All" || row.item === item) && (site === "All" || row.site === site));
    const masters = (data.itemMaster || []).filter((row) =>
      (item === "All" || row.item === item) && (site === "All" || row.site === site));

    return masters.flatMap((master) => {
      const itemDemand = demand.filter((row) =>
        row.item === master.item && row.site === master.site);
      const receipts = (data.purchaseOrders || []).filter((row) =>
        row.item === master.item && row.site === master.site).map((row) => ({
        date: addWorkingDays(row.schedule_date, 1),
        quantity: Number(row.quantity),
        order_number: row.order_number
      }));
      let projected = Number(master.on_hand) - Number(master.safety_stock);
      for (const receipt of receipts) {
        if (receipt.date < today) projected += receipt.quantity;
      }

      const result = [];
      for (let index = 0; index < horizon; index += 1) {
        const month = new Date(start.getTime() + index * 32 * DAY);
        month.setUTCDate(1);
        const monthStart = dateString(month);
        const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1, 12));
        const monthEnd = dateString(nextMonth);
        const receiptsThisMonth = receipts.filter((receipt) =>
          receipt.date >= today && receipt.date >= monthStart && receipt.date < monthEnd);
        const scheduledReceipts = receiptsThisMonth.reduce((sum, receipt) => sum + receipt.quantity, 0);
        const grossRequirements = itemDemand.filter((row) =>
          row.schedule_date >= monthStart && row.schedule_date < monthEnd)
          .reduce((sum, row) => sum + Number(row.quantity), 0);
        const whatIfRequirements = itemDemand.filter((row) =>
          row.what_if && row.schedule_date >= monthStart && row.schedule_date < monthEnd)
          .reduce((sum, row) => sum + Number(row.quantity), 0);
        projected += scheduledReceipts - grossRequirements;
        result.push({
          item: master.item, site: master.site, month: monthStart,
          scheduled_receipts: scheduledReceipts,
          receipt_orders: receiptsThisMonth.map((receipt) => receipt.order_number),
          gross_requirements: grossRequirements,
          what_if_requirements: whatIfRequirements,
          projected_on_hand: Math.max(0, projected)
        });
      }
      return result;
      });
  }

  function plan(data, options = {}) {
    const today = options.today || data.today;
    const rule = options.rule || "schedule";
    const demand = (data.salesOrders || []).map((line) => ({ ...line }));
    const allocations = [];
    const keys = new Set(demand.map((line) => itemKey(line.item, line.site)));
    for (const key of keys) {
      const [site, item] = key.split("::");
      allocations.push(...allocateItem(data, item, site, today, rule, demand));
    }
    const exploded = explodeDemand(data);
    const itemSites = new Set([
      ...(data.itemMaster || []).map((row) => itemKey(row.item, row.site)),
      ...exploded.map((row) => itemKey(row.item, row.site))
    ]);
    const buyerShortages = [];
    const mrp = [];
    for (const key of itemSites) {
      const [site, item] = key.split("::");
      const master = (data.itemMaster || []).find((row) => row.item === item && row.site === site);
      if (!master) continue;
      const demands = exploded.filter((row) => row.item === item && row.site === site);
      const receipts = (data.purchaseOrders || []).filter((row) => row.item === item && row.site === site);
      const totalDemand = demands.reduce((sum, row) => sum + Number(row.quantity), 0);
      const available = Number(master.on_hand) - Number(master.safety_stock);
      const receiptQty = receipts.reduce((sum, row) => sum + Number(row.quantity), 0);
      let shortage = Math.max(0, totalDemand - available - receiptQty);
      const sortedDemands = demands.sort((a, b) => a.schedule_date.localeCompare(b.schedule_date));
      let running = available;
      let needDate = sortedDemands[0]?.schedule_date || today;
      let firstShortDate = null;
      let peakShortage = 0;
      const events = receipts.map((po) => ({
        date: addWorkingDays(po.schedule_date, 1),
        quantity: Number(po.quantity)
      })).sort((a, b) => a.date.localeCompare(b.date));
      const dates = [...new Set([...sortedDemands.map((row) => row.schedule_date), ...events.map((row) => row.date)])].sort();
      let demandIndex = 0;
      let receiptIndex = 0;
      for (const date of dates) {
        while (receiptIndex < events.length && events[receiptIndex].date <= date) {
          running += events[receiptIndex++].quantity;
        }
        while (demandIndex < sortedDemands.length && sortedDemands[demandIndex].schedule_date <= date) {
          running -= sortedDemands[demandIndex++].quantity;
        }
        if (running < 0) {
          if (firstShortDate === null) {
            firstShortDate = date;
            needDate = date;
          }
          peakShortage = Math.max(peakShortage, -running);
        }
      }
      shortage = Math.max(shortage, peakShortage);
      const moq = Number(master.moq) || 1;
      const multiple = Number(master.order_multiple) || 1;
      const plannedQty = shortage > 0
        ? Math.ceil(Math.max(shortage, moq) / multiple) * multiple
        : 0;
      const releaseDate = subtractWorkingDays(needDate, Number(master.lead_time_days));
      if (shortage > 0 && master.item_type === "buy") {
        const suppliers = (data.suppliers || []).filter((row) => row.item === item);
        const supplierOptions = suppliers.map((supplier) => ({
          ...supplier,
          extra_cost: Math.max(0, Number(supplier.unit_cost) - Number(master.unit_cost)) * plannedQty
        })).sort((a, b) => Number(a.lead_time_days) - Number(b.lead_time_days));
        buyerShortages.push({
          item, site, shortage, order_quantity: plannedQty, need_date: needDate,
          release_date: releaseDate, past_due: releaseDate < today,
          recommendation: releaseDate <= today ? "BUY NOW" : "EOQ Suggested",
          supplier_options: supplierOptions
        });
      }

      const dayRows = [];
      const buckets = new Set([...sortedDemands.map((row) => row.schedule_date), ...events.map((row) => row.date)]);
      let projected = available;
      for (const date of [...buckets].sort()) {
        const gross = sortedDemands.filter((row) => row.schedule_date === date)
          .reduce((sum, row) => sum + Number(row.quantity), 0);
        const receiptsOnDate = events.filter((row) => row.date === date)
          .reduce((sum, row) => sum + Number(row.quantity), 0);
        const before = projected + receiptsOnDate;
        const net = Math.max(0, gross - before);
        projected = before - gross;
        dayRows.push({
          item, site, date, gross_requirements: gross, scheduled_receipts: receiptsOnDate,
          projected_on_hand: projected, net_requirements: net,
          planned_release_date: net > 0
            ? subtractWorkingDays(date, Number(master.lead_time_days)) : "",
          planned_order_releases: net > 0
            ? Math.ceil(Math.max(net, moq) / multiple) * multiple : 0
        });
      }
      mrp.push(...dayRows);
    }
    const recommendations = [];
    const poGroups = new Map();
    for (const po of data.purchaseOrders || []) {
      const key = itemKey(po.item, po.site);
      poGroups.set(key, [...(poGroups.get(key) || []), po]);
    }
    for (const [key, orders] of poGroups) {
      const [site, item] = key.split("::");
      const master = (data.itemMaster || []).find((row) => row.item === item && row.site === site);
      const demands = exploded.filter((row) => row.item === item && row.site === site)
        .sort((a, b) => a.schedule_date.localeCompare(b.schedule_date));
      const demandTotal = demands.reduce((sum, row) => sum + Number(row.quantity), 0);
      const available = master ? Number(master.on_hand) - Number(master.safety_stock) : 0;
      let neededFromPos = Math.max(0, demandTotal - available);
      for (const po of orders.slice().sort((a, b) =>
        a.schedule_date.localeCompare(b.schedule_date) ||
        String(a.order_number).localeCompare(String(b.order_number)))) {
        const needDate = demands[0]?.schedule_date || today;
        const targetDate = subtractWorkingDays(needDate, 1);
        if (neededFromPos <= 0) {
          recommendations.push({ ...po, action: "cancel", target_date: null });
          continue;
        }
        neededFromPos -= Number(po.quantity);
        const usableDate = addWorkingDays(po.schedule_date, 1);
        if (usableDate > needDate) {
          recommendations.push({ ...po, action: "expedite", target_date: targetDate });
        } else if (po.schedule_date < targetDate) {
          recommendations.push({ ...po, action: "defer", target_date: targetDate });
        } else {
          recommendations.push({ ...po, action: "keep", target_date: needDate });
        }
      }
    }
    const whatIf = demand.find((line) => line.what_if);
    let bumped = [];
    if (whatIf && !options._skipBump) {
      const baseline = plan({ ...data, salesOrders: demand.filter((line) => !line.what_if) }, {
        ...options, _skipBump: true, _skipRuleChanges: true
      });
      const before = new Map(baseline.allocations.map((line) => [lineKey(line), line]));
      bumped = allocations.filter((line) => !line.what_if).filter((line) => {
        const previous = before.get(lineKey(line));
        return previous && (previous.status !== line.status ||
          previous.timing_status !== line.timing_status ||
          previous.allocated !== line.allocated || previous.short !== line.short);
      }).map((line) => lineKey(line));
    }
    let ruleChanges = [];
    if (!options._skipRuleChanges) {
      const otherRule = rule === "schedule" ? "fcfs" : "schedule";
      const alternate = plan(data, {
        ...options, rule: otherRule, _skipBump: true, _skipRuleChanges: true
      });
      const alternateByKey = new Map(alternate.allocations.map((line) => [lineKey(line), line]));
      ruleChanges = allocations.filter((line) => {
        const other = alternateByKey.get(lineKey(line));
        return other && (other.status !== line.status ||
          other.timing_status !== line.timing_status);
      }).map((line) => lineKey(line));
    }
    return {
      allocations, buyerShortages, recommendations, mrp,
      explodedDemand: exploded, bumped, ruleChanges
    };
  }

  function supplyDate(data, item, site, quantity, today, requiredBy, selectedSuppliers = {}) {
    const { master, events } = supplyEvents(data, item, site, today);
    if (!master) return { date: null, reason: `No item master for ${item} at ${site}.` };
    const priorDemand = explodeDemand(data).filter((row) =>
      row.item === item && row.site === site && row.schedule_date <= requiredBy)
      .reduce((sum, row) => sum + Number(row.quantity), 0);
    const directDemand = (data.salesOrders || []).filter((row) =>
      row.item === item && row.site === site && row.schedule_date <= requiredBy)
      .reduce((sum, row) => sum + Number(row.quantity), 0);
    const safetyGap = Math.max(0, Number(master.safety_stock) - Number(master.on_hand));
    const required = Number(quantity) + Math.max(priorDemand, directDemand) + safetyGap;
    let cumulative = 0;
    let receiptDate = null;
    for (const event of events) {
      cumulative += event.quantity;
      if (cumulative >= required) {
        receiptDate = event.date;
        if (event.source === "on-hand") {
          return { date: event.date, reason: `${quantity} unit(s) are available from unreserved stock.` };
        }
        break;
      }
    }

    if (master.item_type === "make") {
      const components = (data.bom || []).filter((row) => row.parent_item === item);
      if (components.length) {
        const makeQuantity = Math.max(0, required - cumulative);
        const componentDates = components.map((component) => {
          const result = supplyDate(data, component.component_item, site,
            makeQuantity * Number(component.qty_per), today, requiredBy, selectedSuppliers);
          return { ...result, item: component.component_item, quantity: makeQuantity * Number(component.qty_per) };
        });
        const ready = componentDates.reduce((latest, row) =>
          row.date && row.date > latest ? row.date : latest, today);
        const date = addWorkingDays(ready, Number(master.lead_time_days));
        const limiting = componentDates.sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
        return {
          date,
          reason: limiting?.date && limiting.date > today
            ? `Assembly waits on ${limiting.item} (${limiting.quantity} unit(s) needed): ${limiting.reason} Assembly adds ${master.lead_time_days} working day(s).`
            : `${makeQuantity} unit(s) require ${master.lead_time_days} working day(s) of assembly.`
        };
      }
    }

    let leadDays = Number(master.lead_time_days);
    let source = `the ${item} replenishment lead time`;
    const supplierName = selectedSuppliers[item];
    if (supplierName) {
      const supplier = (data.suppliers || []).find((row) => row.item === item && row.supplier === supplierName);
      if (supplier) {
        leadDays = Number(supplier.lead_time_days);
        source = supplier.supplier;
      }
    }
    const replenishmentDate = addWorkingDays(today, leadDays);
    if (receiptDate && receiptDate > replenishmentDate) {
      const sourceEvent = events.find((event) => event.date === receiptDate && event.source !== "on-hand");
      const usableBeforeReplenishment = events.filter((event) => event.date <= replenishmentDate)
        .reduce((sum, event) => sum + event.quantity, 0);
      return {
        date: replenishmentDate,
        reason: `Open PO ${sourceEvent?.source || "supply"} is usable ${receiptDate}; ${source} can cover the ${Math.max(0, required - usableBeforeReplenishment)} unit(s) short by ${replenishmentDate}.`
      };
    }
    if (receiptDate && receiptDate <= replenishmentDate) {
      const sourceEvent = events.find((event) => event.date === receiptDate && event.source !== "on-hand");
      return {
        date: receiptDate,
        reason: `${quantity} unit(s) are covered by ${sourceEvent?.source || "an open PO"}, usable after receiving.`
      };
    }
    const date = replenishmentDate;
    return {
      date,
      reason: `${item} is short by ${Math.max(0, required - cumulative)} unit(s); replenishment through ${source} takes ${leadDays} working day(s).`
    };
  }

  function promiseOrder(data, request, options = {}) {
    const today = options.today || data.today;
    const result = supplyDate(data, request.item, request.site, Number(request.quantity),
      today, request.requestedDate, options.selectedSuppliers || {});
    const promiseDate = result.date;
    const lateDays = promiseDate && promiseDate > request.requestedDate
      ? Math.round((dateValue(promiseDate) - dateValue(request.requestedDate)) / DAY) : 0;
    const availableNow = supplyEvents(data, request.item, request.site, today).events
      .filter((event) => event.date <= today)
      .reduce((sum, event) => sum + event.quantity, 0);
    const reservedBeforePromise = (data.salesOrders || []).filter((line) =>
      !line.what_if && line.item === request.item && line.site === request.site &&
      line.schedule_date <= request.requestedDate)
      .reduce((sum, line) => sum + Number(line.quantity), 0);
    const immediateBalance = Math.max(0, availableNow - reservedBeforePromise);
    return {
      promise_date: promiseDate,
      on_time: Boolean(promiseDate && promiseDate <= request.requestedDate),
      days_late: lateDays,
      partial_ship: Math.min(Number(request.quantity), immediateBalance),
      remaining_quantity: Math.max(0, Number(request.quantity) - immediateBalance),
      reason: result.reason
    };
  }

  root.PromiseDateEngine = {
    addWorkingDays, subtractWorkingDays, isWorkingDay, explodeDemand,
    inventoryTimeline, plan, promiseOrder
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
