/* AI Sales Dashboard & Report Maker — sample data.
   A fictional outdoor-gear store, "Northwind Outdoor Co.".
   182 days of daily sales, generated deterministically (seeded PRNG),
   so every reload shows the same numbers. All figures are sample data
   for demonstration only — not a real store's sales. */

var SALES_DATA = (function () {
  "use strict";

  /* Seeded PRNG (mulberry32) — stable numbers, no surprises on reload. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var END_DATE = "2026-11-26"; /* a Thursday; the dashboard's "today" */
  var DAYS = 182;              /* two full quarters: current + previous */

  var store = {
    name: "Northwind Outdoor Co.",
    tagline: "Trail gear, apparel & camp accessories",
    currency: "USD",
    defaultGoal: 100000, /* monthly revenue goal, dollars */
    launched: "March 2024"
  };

  var products = [
    { id: "backpack",  name: "Trailhead 40L Hiking Backpack", short: "Trailhead 40L Backpack", category: "gear",        price: 89,  base: 6.0, trend: 1.00 },
    { id: "jacket",    name: "Meridian Insulated Jacket",     short: "Meridian Jacket",        category: "apparel",     price: 129, base: 4.0, trend: 1.18 },
    { id: "poles",     name: "Summit Trekking Poles (Pair)",  short: "Summit Trekking Poles",  category: "gear",        price: 59,  base: 5.0, trend: 0.96 },
    { id: "shoes",     name: "Ridgeline Trail Running Shoes", short: "Ridgeline Trail Shoes",  category: "apparel",     price: 119, base: 5.0, trend: 1.22 },
    { id: "mug",       name: "Campfire Enamel Mug Set",       short: "Campfire Mug Set",       category: "accessories", price: 24,  base: 9.0, trend: 1.04 },
    { id: "headlamp",  name: "Aurora Headlamp 300",           short: "Aurora Headlamp 300",    category: "accessories", price: 34,  base: 8.0, trend: 1.10 }
  ];

  var categories = [
    { value: "all",         label: "All categories" },
    { value: "gear",        label: "Gear" },
    { value: "apparel",     label: "Apparel" },
    { value: "accessories", label: "Accessories" }
  ];

  var channels = [
    { id: "online",      label: "Online store",   share: 0.55 },
    { id: "marketplace", label: "Marketplace",    share: 0.30 },
    { id: "social",      label: "Social shop",    share: 0.15 }
  ];

  /* ---------- daily sales generation ---------- */

  function parseDate(s) {
    var p = s.split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function iso(d) {
    return d.toISOString().slice(0, 10);
  }

  /* Weekend lift: people shop for the trail on Saturday. */
  var dowFactor = [0.82, 0.88, 0.92, 0.97, 1.00, 1.18, 1.38]; /* Sun..Sat */

  /* Two promo spikes: an autumn sale and a pre-holiday push. */
  function promoFactor(dayIndex) {
    if (dayIndex >= 38 && dayIndex <= 41) return 1.55;   /* autumn sale */
    if (dayIndex >= 150 && dayIndex <= 153) return 1.65; /* holiday push */
    return 1.0;
  }

  function generateDays() {
    var rand = mulberry32(20261126);
    var end = parseDate(END_DATE);
    var out = [];
    for (var i = DAYS - 1; i >= 0; i--) {
      var d = new Date(end.getTime() - i * 86400000);
      var dayIndex = DAYS - 1 - i; /* 0 = oldest day */
      var dow = d.getUTCDay();
      var growth = 1 + dayIndex * 0.0016; /* slow upward trend, ~+34% over 6 months */
      var units = {};
      var totalUnits = 0;
      var revenue = 0;
      products.forEach(function (p) {
        var noise = 0.72 + rand() * 0.56;
        var u = Math.max(0, Math.round(
          p.base * p.trend * growth * dowFactor[dow] * promoFactor(dayIndex) * noise
        ));
        units[p.id] = u;
        totalUnits += u;
        revenue += u * p.price;
      });
      var discount = 0.965 + rand() * 0.03; /* small everyday discounts */
      revenue = Math.round(revenue * discount);
      var orders = Math.max(1, Math.round(totalUnits / (1.7 + rand() * 0.3)));
      var conversion = 0.026 + rand() * 0.008; /* 2.6–3.4% */
      var visitors = Math.round(orders / conversion);
      var chRev = {};
      var jitter = channels.map(function (c) { return c.share * (0.88 + rand() * 0.24); });
      var jSum = jitter.reduce(function (a, b) { return a + b; }, 0);
      channels.forEach(function (c, ci) {
        chRev[c.id] = Math.round(revenue * jitter[ci] / jSum);
      });
      out.push({
        date: iso(d), dow: dow, units: units, revenue: revenue,
        orders: orders, visitors: visitors, channelRev: chRev
      });
    }
    return out;
  }

  /* ---------- report copy banks ---------- */

  var reportCopy = {
    executiveOpeners: [
      "Sales for {store} — {periodLabel} in one page.",
      "{store}: the {periodLabel} numbers, and what to do about them."
    ],
    fullOpeners: [
      "Sales report for {store} — {periodLabel}.\nGenerated from the store's own sales data. All figures are sample data for demonstration.",
      "{store} — {periodLabel} sales report.\nEvery number below comes from the dashboard data on this page."
    ],
    insightTemplates: {
      bestDay: "Best day: {dayLabel} brought in {money} ({orders} orders) — {pct}% above the daily average.",
      topProduct: "{product} led the period with {money} in revenue ({units} units, {share}% of sales).",
      grower: "{product} is the fastest riser: revenue up {pct}% on the previous period.",
      channel: "{channel} is the strongest channel at {share}% of revenue ({money}).",
      aovUp: "Average order value rose {pct}% to {money} — shoppers are buying more per order.",
      aovDown: "Average order value slipped {pct}% to {money} — worth a look at bundles or free-shipping thresholds.",
      conversionDown: "Conversion dipped {pct}% to {pctValue}%. Check the checkout flow and slow product pages first.",
      goalOnTrack: "The month is on pace: {mtd} of the {goal} monthly goal is already banked.",
      goalBehind: "The month is behind pace: {mtd} of the {goal} goal with {daysLeft} days left — a push is needed."
    },
    recommendations: [
      { id: "restock",   text: "Restock {product}: it is the fastest riser (+{pct}% on last period) and stock-outs would cost the most sales." },
      { id: "bundle",    text: "Bundle {product} with {other}: they are the two best sellers, and a bundle lifts average order value without discounting either." },
      { id: "channel",   text: "Put the next promotion on {channel} — it already brings {share}% of revenue, so extra traffic there converts best." },
      { id: "aov",       text: "Average order value is up {pct}%. Add a free-shipping threshold just above the current average to pull it higher." },
      { id: "conversion",text: "Conversion fell {pct}%. Before spending on ads, fix the leak: test checkout on mobile and speed up the slowest product pages." },
      { id: "laggard",   text: "{product} is lagging ({pct}% of revenue). Try it as a gift-with-purchase or a limited bundle before cutting its price." },
      { id: "goal",      text: "The monthly goal needs {money} more in {daysLeft} days. A short, honest sale on the two best sellers is the fastest honest way to close the gap." }
    ]
  };

  return {
    store: store,
    products: products,
    categories: categories,
    channels: channels,
    endDate: END_DATE,
    days: generateDays(),
    reportCopy: reportCopy
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = SALES_DATA;
