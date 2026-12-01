(function (root) {
  "use strict";
  const today = "2026-11-30";
  const data = {
    today,
    salesOrders: [
      { order_number: "SO-1001", line_number: 1, item: "LAMP-01", quantity: 2, schedule_date: "2026-12-04", site: "North" },
      { order_number: "SO-1002", line_number: 1, item: "LAMP-01", quantity: 1, schedule_date: "2027-01-04", site: "North" },
      { order_number: "SO-1003", line_number: 1, item: "MUG-01", quantity: 12, schedule_date: "2027-02-04", site: "North" },
      { order_number: "SO-2001", line_number: 1, item: "LAMP-01", quantity: 1, schedule_date: "2027-03-04", site: "South" },
      { order_number: "SO-2002", line_number: 1, item: "MUG-01", quantity: 2, schedule_date: "2027-04-05", site: "South" }
    ],
    purchaseOrders: [
      { order_number: "PO-5001", line_number: 1, item: "BULB-01", quantity: 4, schedule_date: "2026-12-08", site: "North" },
      { order_number: "PO-5002", line_number: 1, item: "MUG-01", quantity: 4, schedule_date: "2027-01-08", site: "North" },
      { order_number: "PO-6001", line_number: 1, item: "BULB-01", quantity: 2, schedule_date: "2027-02-08", site: "South" }
    ],
    itemMaster: [
      { item: "LAMP-01", site: "North", item_type: "make", on_hand: 1, safety_stock: 0, lead_time_days: 2, moq: 1, order_multiple: 1, unit_cost: 28, unit_price: 42 },
      { item: "BASE-01", site: "North", item_type: "make", on_hand: 0, safety_stock: 0, lead_time_days: 1, moq: 1, order_multiple: 1, unit_cost: 10, unit_price: 15 },
      { item: "BULB-01", site: "North", item_type: "buy", on_hand: 1, safety_stock: 1, lead_time_days: 5, moq: 4, order_multiple: 2, unit_cost: 2, unit_price: 3 },
      { item: "FRAME-01", site: "North", item_type: "buy", on_hand: 0, safety_stock: 0, lead_time_days: 4, moq: 2, order_multiple: 1, unit_cost: 6, unit_price: 9 },
      { item: "MUG-01", site: "North", item_type: "buy", on_hand: 12, safety_stock: 2, lead_time_days: 5, moq: 4, order_multiple: 2, unit_cost: 4, unit_price: 6 },
      { item: "LAMP-01", site: "South", item_type: "make", on_hand: 1, safety_stock: 0, lead_time_days: 2, moq: 1, order_multiple: 1, unit_cost: 28, unit_price: 42 },
      { item: "BASE-01", site: "South", item_type: "make", on_hand: 0, safety_stock: 0, lead_time_days: 1, moq: 1, order_multiple: 1, unit_cost: 10, unit_price: 15 },
      { item: "BULB-01", site: "South", item_type: "buy", on_hand: 0, safety_stock: 0, lead_time_days: 5, moq: 2, order_multiple: 1, unit_cost: 2, unit_price: 3 },
      { item: "FRAME-01", site: "South", item_type: "buy", on_hand: 0, safety_stock: 0, lead_time_days: 4, moq: 1, order_multiple: 1, unit_cost: 6, unit_price: 9 },
      { item: "MUG-01", site: "South", item_type: "buy", on_hand: 8, safety_stock: 1, lead_time_days: 5, moq: 4, order_multiple: 2, unit_cost: 4, unit_price: 6 }
    ],
    bom: [
      { parent_item: "LAMP-01", component_item: "BASE-01", qty_per: 1 },
      { parent_item: "LAMP-01", component_item: "BULB-01", qty_per: 2 },
      { parent_item: "BASE-01", component_item: "FRAME-01", qty_per: 1 }
    ],
    suppliers: [
      { item: "BULB-01", supplier: "Standard Supply", lead_time_days: 5, unit_cost: 2 },
      { item: "BULB-01", supplier: "Swift Components", lead_time_days: 2, unit_cost: 3.5 },
      { item: "FRAME-01", supplier: "Standard Supply", lead_time_days: 4, unit_cost: 6 },
      { item: "FRAME-01", supplier: "Swift Components", lead_time_days: 2, unit_cost: 8 }
    ]
  };
  root.PromiseDateSample = data;
})(typeof globalThis !== "undefined" ? globalThis : window);
