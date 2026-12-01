(function (root) {
  "use strict";
  const E = PromiseDateEngine;
  const base = PromiseDateSample;
  const results = [];
  function check(name, data, request, options, expected) {
    const actual = E.promiseOrder(data, request, options).promise_date;
    results.push(`${actual === expected ? "PASS" : "FAIL"} ${name}: expected ${expected}, actual ${actual}`);
  }
  function checkValue(name, actual, expected) {
    results.push(`${actual === expected ? "PASS" : "FAIL"} ${name}: expected ${expected}, actual ${actual}`);
  }

  check("In stock and on time", base,
    { item: "MUG-01", quantity: 1, requestedDate: "2026-12-02", site: "North" },
    { today: base.today }, "2026-11-30");

  const expedite = JSON.parse(JSON.stringify(base));
  expedite.purchaseOrders[0] = { ...expedite.purchaseOrders[0], quantity: 12, schedule_date: "2026-12-03" };
  expedite.itemMaster.find((row) => row.item === "BASE-01" && row.site === "North").on_hand = 6;
  check("Component short, expedited PO helps", expedite,
    { item: "LAMP-01", quantity: 1, requestedDate: "2026-12-08", site: "North" },
    { today: base.today }, "2026-12-08");

  const faster = JSON.parse(JSON.stringify(expedite));
  faster.purchaseOrders[0] = { ...faster.purchaseOrders[0], quantity: 12, schedule_date: "2027-01-20" };
  faster.itemMaster.find((row) => row.item === "BASE-01" && row.site === "North").on_hand = 6;
  check("Late open PO; standard supplier", faster,
    { item: "LAMP-01", quantity: 1, requestedDate: "2026-12-10", site: "North" },
    { today: base.today }, "2026-12-09");
  check("Late open PO; faster supplier selected", faster,
    { item: "LAMP-01", quantity: 1, requestedDate: "2026-12-04", site: "North" },
    { today: base.today, selectedSuppliers: { "BULB-01": "Swift Components" } }, "2026-12-04");
  const latePlan = JSON.parse(JSON.stringify(faster));
  latePlan.salesOrders.push({
    order_number: "WHAT-IF", line_number: 1, item: "LAMP-01", quantity: 1,
    schedule_date: "2026-12-04", site: "North", what_if: true
  });
  checkValue("Buyer shows component short before late PO", E.plan(latePlan, { today: base.today })
    .buyerShortages.find((row) => row.item === "BULB-01" && row.site === "North").shortage, 8);
  const samplePlan = E.plan(base, { today: base.today });
  checkValue("Past release is flagged BUY NOW",
    samplePlan.buyerShortages.find((row) => row.item === "BULB-01" && row.site === "North").recommendation, "BUY NOW");
  checkValue("A partially supplied line is labeled Partial",
    samplePlan.allocations.find((line) => line.order_number === "SO-1001").status, "Partial");
  checkValue("Partial supply is labeled Late",
    samplePlan.allocations.find((line) => line.order_number === "SO-1001").timing_status, "Late");
  checkValue("A fully supplied line is labeled Covered",
    samplePlan.allocations.find((line) => line.order_number === "SO-2002").status, "Covered");
  checkValue("A covered line is labeled On-Time",
    samplePlan.allocations.find((line) => line.order_number === "SO-2002").timing_status, "On-Time");
  checkValue("A line without allocated supply has no timing status",
    samplePlan.allocations.find((line) => line.order_number === "SO-1002").timing_status, "-");
  const peggedMug = samplePlan.allocations.find((line) => line.order_number === "SO-1003");
  checkValue("Sample SO shows complete PO pegging", peggedMug.status, "Covered");
  checkValue("Sample SO identifies its PO", peggedMug.sources.some((source) => source.source === "PO-5002"), true);
  const mugTimeline = E.inventoryTimeline(base, { item: "MUG-01", site: "North", horizonMonths: 6 });
  checkValue("Inventory timeline has six monthly buckets", mugTimeline.length, 6);
  checkValue("Timeline includes PO supply at usable ETA",
    mugTimeline.find((row) => row.month === "2027-01-01").scheduled_receipts, 4);
  const allTimeline = E.inventoryTimeline(base, { item: "All", site: "All", horizonMonths: 6 });
  checkValue("All timeline includes every item/site", allTimeline.length,
    base.itemMaster.length * 6);
  checkValue("Timeline floors projected stock at zero",
    allTimeline.every((row) => row.projected_on_hand >= 0), true);
  checkValue("Sample SO dates span consecutive months",
    new Set(base.salesOrders.map((line) => line.schedule_date.slice(0, 7))).size, 5);

  checkValue("Holiday-aware receipt calendar", E.addWorkingDays("2026-12-24", 1), "2026-12-28");
  const allocationFixture = {
    today: base.today,
    salesOrders: [
      { order_number: "SO-B", line_number: 1, item: "MUG-01", quantity: 5, schedule_date: "2026-12-01", site: "North" },
      { order_number: "SO-A", line_number: 1, item: "MUG-01", quantity: 5, schedule_date: "2026-12-02", site: "North" },
      { order_number: "SO-C", line_number: 1, item: "MUG-01", quantity: 1, schedule_date: "2026-12-01", site: "South" }
    ],
    purchaseOrders: [],
    itemMaster: [
      { item: "MUG-01", site: "North", item_type: "buy", on_hand: 5, safety_stock: 0, lead_time_days: 2, moq: 1, order_multiple: 1, unit_cost: 1 },
      { item: "MUG-01", site: "South", item_type: "buy", on_hand: 0, safety_stock: 0, lead_time_days: 2, moq: 1, order_multiple: 1, unit_cost: 1 }
    ],
    bom: [],
    suppliers: []
  };
  const schedulePlan = E.plan(allocationFixture, { today: base.today, rule: "schedule" });
  const fcfsPlan = E.plan(allocationFixture, { today: base.today, rule: "fcfs" });
  checkValue("Rule toggle changes covered line", schedulePlan.allocations.find((line) => line.order_number === "SO-B").status ===
    fcfsPlan.allocations.find((line) => line.order_number === "SO-B").status, false);
  checkValue("Rule comparison highlights changed lines", schedulePlan.ruleChanges.length, 2);
  checkValue("No supply at another site is labeled Empty",
    schedulePlan.allocations.find((line) => line.order_number === "SO-C").status, "Empty");
  checkValue("No allocated supply has no timing status",
    schedulePlan.allocations.find((line) => line.order_number === "SO-C").timing_status, "-");
  const bumpedFixture = {
    ...allocationFixture,
    salesOrders: [
      { order_number: "SO-EXISTING", line_number: 1, item: "MUG-01", quantity: 5, schedule_date: "2026-12-03", site: "North" },
      { order_number: "WHAT-IF", line_number: 1, item: "MUG-01", quantity: 2, schedule_date: "2026-12-01", site: "North", what_if: true }
    ]
  };
  checkValue("What-if flags an existing order it bumps",
    E.plan(bumpedFixture, { today: base.today }).bumped.includes("SO-EXISTING::1"), true);

  const lotFixture = {
    ...allocationFixture,
    salesOrders: [{ order_number: "SO-L", line_number: 1, item: "MUG-01", quantity: 3, schedule_date: "2026-12-02", site: "North" }],
    itemMaster: [{ ...allocationFixture.itemMaster[0], on_hand: 0, moq: 5, order_multiple: 2 }]
  };
  checkValue("Lot size meets MOQ and order multiple",
    E.plan(lotFixture, { today: base.today }).buyerShortages[0].order_quantity, 6);
  const safetyFixture = {
    ...lotFixture,
    salesOrders: [{ order_number: "SO-S", line_number: 1, item: "MUG-01", quantity: 1, schedule_date: "2026-12-02", site: "North" }],
    itemMaster: [{ ...lotFixture.itemMaster[0], on_hand: 1, safety_stock: 2, moq: 1, order_multiple: 1 }]
  };
  checkValue("Safety-stock deficit stays protected",
    E.plan(safetyFixture, { today: base.today }).buyerShortages[0].shortage, 2);
  const eoqFixture = {
    ...allocationFixture,
    salesOrders: [{ order_number: "SO-E", line_number: 1, item: "MUG-01", quantity: 100, schedule_date: "2027-03-31", site: "North" }],
    itemMaster: [{ ...allocationFixture.itemMaster[0], on_hand: 0, lead_time_days: 30, moq: 1, order_multiple: 1 }]
  };
  const eoqRecommendation = E.plan(eoqFixture, { today: base.today }).buyerShortages[0];
  checkValue("Future shortage is an EOQ suggestion",
    eoqRecommendation.recommendation, "EOQ Suggested");
  checkValue("Thirty-day lead-time release is timed before March demand",
    eoqRecommendation.release_date.slice(0, 7), "2027-02");

  if (typeof document !== "undefined") {
    document.getElementById("results").textContent = results.join("\n");
  }
  root.PromiseDateTestResults = results;
  if (results.some((line) => line.startsWith("FAIL"))) {
    if (typeof process !== "undefined") process.exitCode = 1;
  }
  if (typeof console !== "undefined") console.log(results.join("\n"));
})(typeof globalThis !== "undefined" ? globalThis : window);
