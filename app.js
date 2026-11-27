/* AI Sales Dashboard & Report Maker — aggregation, chart + report logic.
   Everything is computed from the sample data in data.js. The core is pure
   functions over (data, filters); the DOM code only reads inputs and renders
   the result. No server, no API calls. */

(function () {
  "use strict";

  var DATA = (typeof SALES_DATA !== "undefined") ? SALES_DATA : null;

  /* ---------- small helpers ---------- */

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function fmtMoney(n) {
    var neg = n < 0;
    var abs = Math.abs(Math.round(n));
    var s = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-$" : "$") + s;
  }

  function fmtMoneyShort(n) {
    if (Math.abs(n) >= 1000000) return "$" + (n / 1000000).toFixed(1) + "M";
    if (Math.abs(n) >= 1000) return "$" + (n / 1000).toFixed(1) + "k";
    return fmtMoney(n);
  }

  function fmtNum(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function pctChange(cur, prev) {
    if (!prev || prev === 0) return null;
    return (cur - prev) / prev * 100;
  }

  function fmtDelta(pct) {
    if (pct === null || pct === undefined || isNaN(pct)) return "—";
    var sign = pct > 0 ? "+" : "";
    return sign + pct.toFixed(1) + "%";
  }

  function deltaClass(pct) {
    if (pct === null || pct === undefined || isNaN(pct)) return "flat";
    if (pct > 0.5) return "up";
    if (pct < -0.5) return "down";
    return "flat";
  }

  function parseDate(s) {
    var p = s.split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function iso(d) { return d.toISOString().slice(0, 10); }

  function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function dayLabel(dateStr) {
    var d = parseDate(dateStr);
    return DAYS_SHORT[d.getUTCDay()] + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCDate();
  }

  function shortLabel(dateStr) {
    var d = parseDate(dateStr);
    return MONTHS[d.getUTCMonth()] + " " + d.getUTCDate();
  }

  function productById(id) {
    for (var i = 0; i < DATA.products.length; i++) {
      if (DATA.products[i].id === id) return DATA.products[i];
    }
    return null;
  }

  /* ---------- period definitions ---------- */

  var PERIODS = {
    week:    { days: 7,  label: "this week",    title: "This week" },
    month:   { days: 30, label: "this month",   title: "This month" },
    quarter: { days: 91, label: "this quarter", title: "This quarter" }
  };

  /* ---------- aggregation ---------- */

  /* One day, reduced to the selected category + channel.
     Returns { revenue, orders, visitors, units, byProduct: {id: {units, revenue}} }. */
  function filterDay(day, category, channel) {
    var gross = 0;
    var catGross = 0;
    var catUnits = 0;
    var totalUnits = 0;
    var byProduct = {};
    DATA.products.forEach(function (p) {
      var u = day.units[p.id] || 0;
      var g = u * p.price;
      gross += g;
      totalUnits += u;
      if (category === "all" || p.category === category) {
        catGross += g;
        catUnits += u;
      }
      byProduct[p.id] = { units: u, gross: g };
    });
    var discount = gross > 0 ? day.revenue / gross : 1;
    var revenue = catGross * discount;
    var chScale = 1;
    if (channel !== "all") {
      chScale = day.revenue > 0 ? (day.channelRev[channel] || 0) / day.revenue : 0;
      revenue = revenue * chScale;
    }
    var units = catUnits * chScale;
    var orders = totalUnits > 0 ? day.orders * (catUnits / totalUnits) * chScale : 0;
    var visitors = day.revenue > 0 ? day.visitors * (revenue / day.revenue) : 0;
    var prodOut = {};
    DATA.products.forEach(function (p) {
      if (category !== "all" && p.category !== category) return;
      prodOut[p.id] = {
        units: byProduct[p.id].units * chScale,
        revenue: byProduct[p.id].gross * discount * chScale
      };
    });
    return { revenue: revenue, orders: orders, visitors: visitors, units: units, byProduct: prodOut };
  }

  function sumSlice(slice, category, channel) {
    var t = { revenue: 0, orders: 0, visitors: 0, units: 0, byProduct: {}, byChannel: {} };
    DATA.channels.forEach(function (c) { t.byChannel[c.id] = 0; });
    slice.forEach(function (day) {
      var f = filterDay(day, category, channel);
      t.revenue += f.revenue;
      t.orders += f.orders;
      t.visitors += f.visitors;
      t.units += f.units;
      Object.keys(f.byProduct).forEach(function (pid) {
        if (!t.byProduct[pid]) t.byProduct[pid] = { units: 0, revenue: 0 };
        t.byProduct[pid].units += f.byProduct[pid].units;
        t.byProduct[pid].revenue += f.byProduct[pid].revenue;
      });
      /* Channel split follows the day's revenue mix, scaled to the category.
         With a channel filter active, all filtered revenue belongs to it. */
      if (channel === "all") {
        var catShare = day.revenue > 0 ? f.revenue / day.revenue : 0;
        DATA.channels.forEach(function (c) {
          t.byChannel[c.id] += (day.channelRev[c.id] || 0) * catShare;
        });
      } else {
        t.byChannel[channel] += f.revenue;
      }
    });
    return t;
  }

  function aggregate(opts) {
    var period = PERIODS[opts.period] || PERIODS.month;
    var category = opts.category || "all";
    var channel = opts.channel || "all";
    var goal = (typeof opts.goal === "number" && opts.goal > 0) ? opts.goal : DATA.store.defaultGoal;
    var days = DATA.days;
    var n = period.days;
    var cur = days.slice(days.length - n);
    var prev = days.slice(days.length - 2 * n, days.length - n);
    var c = sumSlice(cur, category, channel);
    var p = sumSlice(prev, category, channel);

    var revenue = Math.round(c.revenue);
    var prevRevenue = Math.round(p.revenue);
    var orders = Math.round(c.orders);
    var prevOrders = Math.round(p.orders);
    var visitors = Math.round(c.visitors);
    var aov = orders > 0 ? c.revenue / orders : 0;
    var prevAov = prevOrders > 0 ? p.revenue / prevOrders : 0;
    var conversion = visitors > 0 ? c.orders / visitors * 100 : 0;
    var prevConversion = Math.round(p.visitors) > 0 ? p.orders / p.visitors * 100 : 0;

    /* Daily / weekly series for the chart. */
    var series = [];
    if (opts.period === "quarter") {
      for (var w = 0; w < 13; w++) {
        var wk = cur.slice(w * 7, w * 7 + 7);
        var rev = 0, ord = 0;
        wk.forEach(function (day) {
          var f = filterDay(day, category, channel);
          rev += f.revenue; ord += f.orders;
        });
        series.push({
          label: "Wk " + shortLabel(wk[0].date),
          fullLabel: "Week of " + dayLabel(wk[0].date),
          revenue: Math.round(rev), orders: Math.round(ord)
        });
      }
    } else {
      cur.forEach(function (day) {
        var f = filterDay(day, category, channel);
        series.push({
          label: dayLabel(day.date),
          fullLabel: dayLabel(day.date),
          revenue: Math.round(f.revenue), orders: Math.round(f.orders)
        });
      });
    }

    /* Top products, with growth vs the previous period. */
    var topProducts = Object.keys(c.byProduct).map(function (pid) {
      var prod = productById(pid);
      var prevRev = (p.byProduct[pid] || { revenue: 0 }).revenue;
      return {
        id: pid, name: prod.name, short: prod.short, category: prod.category,
        price: prod.price, units: Math.round(c.byProduct[pid].units),
        revenue: Math.round(c.byProduct[pid].revenue),
        share: c.revenue > 0 ? c.byProduct[pid].revenue / c.revenue * 100 : 0,
        growth: pctChange(c.byProduct[pid].revenue, prevRev)
      };
    }).sort(function (a, b) { return b.revenue - a.revenue; });

    var channels = DATA.channels.map(function (ch) {
      var rev = Math.round(c.byChannel[ch.id]);
      var prevRev = Math.round(p.byChannel[ch.id]);
      return {
        id: ch.id, label: ch.label, revenue: rev,
        share: c.revenue > 0 ? c.byChannel[ch.id] / c.revenue * 100 : 0,
        growth: pctChange(c.byChannel[ch.id], prevRev)
      };
    }).sort(function (a, b) { return b.revenue - a.revenue; });

    /* Best day of the period. */
    var bestDay = null;
    series.forEach(function (s) {
      if (!bestDay || s.revenue > bestDay.revenue) bestDay = s;
    });

    /* Best category this period. */
    var bestCategory = null;
    DATA.categories.slice(1).forEach(function (cat) {
      var tot = sumSlice(cur, cat.value, channel);
      if (!bestCategory || tot.revenue > bestCategory.revenue) {
        bestCategory = { value: cat.value, label: cat.label, revenue: Math.round(tot.revenue) };
      }
    });

    /* Month-to-date vs goal. */
    var end = parseDate(DATA.endDate);
    var monthStart = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    var daysInMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    var daysElapsed = end.getUTCDate();
    var mtdDays = days.filter(function (day) { return parseDate(day.date) >= monthStart; });
    var mtd = sumSlice(mtdDays, category, channel);
    var mtdRevenue = Math.round(mtd.revenue);
    var projected = daysElapsed > 0 ? mtdRevenue / daysElapsed * daysInMonth : 0;

    return {
      period: opts.period, periodLabel: period.label, periodTitle: period.title,
      category: category, channel: channel, goal: goal,
      revenue: revenue, prevRevenue: prevRevenue,
      revenueDelta: pctChange(c.revenue, p.revenue),
      orders: orders, prevOrders: prevOrders,
      ordersDelta: pctChange(c.orders, p.orders),
      visitors: visitors,
      aov: aov, prevAov: prevAov, aovDelta: pctChange(aov, prevAov),
      conversion: conversion, prevConversion: prevConversion,
      conversionDelta: pctChange(conversion, prevConversion),
      avgDaily: c.revenue / n,
      totalUnits: Math.round(c.units),
      series: series, topProducts: topProducts, channels: channels,
      bestDay: bestDay, bestCategory: bestCategory,
      mtdRevenue: mtdRevenue, daysElapsed: daysElapsed, daysInMonth: daysInMonth,
      daysLeft: daysInMonth - daysElapsed,
      projected: Math.round(projected),
      goalProgress: goal > 0 ? mtdRevenue / goal * 100 : 0
    };
  }

  /* ---------- chart (SVG bar chart, no libraries) ---------- */

  function chartSvg(series) {
    var W = 720, H = 260, padL = 52, padB = 30, padT = 14, padR = 8;
    var max = 0;
    series.forEach(function (s) { if (s.revenue > max) max = s.revenue; });
    if (max <= 0) max = 1;
    var nice = Math.ceil(max / 1000) * 1000;
    var iw = W - padL - padR, ih = H - padT - padB;
    var bw = iw / series.length;
    var barW = Math.min(34, bw * 0.62);
    var out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Sales trend chart" preserveAspectRatio="none" style="width:100%;height:auto;display:block">');
    for (var g = 0; g <= 4; g++) {
      var v = nice * g / 4;
      var y = padT + ih - (ih * g / 4);
      out.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="#e6e3db" stroke-width="1"/>');
      out.push('<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#a39f94" font-family="JetBrains Mono, monospace">' + fmtMoneyShort(v) + '</text>');
    }
    series.forEach(function (s, i) {
      var h = Math.max(2, ih * s.revenue / nice);
      var x = padL + i * bw + (bw - barW) / 2;
      var y = padT + ih - h;
      var isBest = s === series.reduce(function (m, c) { return c.revenue > m.revenue ? c : m; }, series[0]);
      var fill = isBest ? "#0d9488" : "#0f766e";
      out.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="' + fill + '"' + (isBest ? ' opacity="1"' : ' opacity="0.82"') + '>');
      out.push('<title>' + escapeHtml(s.fullLabel + ": " + fmtMoney(s.revenue) + " · " + fmtNum(s.orders) + " orders") + '</title></rect>');
      var showLabel = series.length <= 7 || i % 5 === 0 || i === series.length - 1;
      if (showLabel) {
        /* Week view: full "Mon Nov 3". Quarter: buckets already carry "Wk Nov 3".
           Month: strip the weekday from "Mon Nov 3" -> "Nov 3". */
        var lbl = series.length <= 7 ? s.label
          : series.length === 13 ? s.label
          : s.fullLabel.replace(/^[A-Za-z]{3} /, "");
        out.push('<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="#6e6c64">' + escapeHtml(lbl) + '</text>');
      }
    });
    out.push('</svg>');
    return out.join("");
  }

  /* ---------- insights (the "AI" reading of the numbers) ---------- */

  function buildInsights(agg) {
    var copy = DATA.reportCopy.insightTemplates;
    var out = [];
    function fill(t, vars) {
      return String(t).replace(/\{(\w+)\}/g, function (_, k) { return (k in vars) ? vars[k] : "{" + k + "}"; });
    }
    if (agg.bestDay) {
      out.push(fill(copy.bestDay, {
        dayLabel: agg.bestDay.fullLabel, money: fmtMoney(agg.bestDay.revenue),
        orders: fmtNum(agg.bestDay.orders),
        pct: Math.round((agg.bestDay.revenue - agg.avgDaily) / agg.avgDaily * 100)
      }));
    }
    var top = agg.topProducts[0];
    if (top) {
      out.push(fill(copy.topProduct, {
        product: top.short, money: fmtMoney(top.revenue),
        units: fmtNum(top.units), share: top.share.toFixed(0)
      }));
    }
    var grower = agg.topProducts.slice().sort(function (a, b) {
      return (b.growth || -999) - (a.growth || -999);
    })[0];
    if (grower && grower.growth !== null && grower.growth > 3) {
      out.push(fill(copy.grower, { product: grower.short, pct: grower.growth.toFixed(0) }));
    }
    var ch = agg.channels[0];
    if (ch) {
      out.push(fill(copy.channel, {
        channel: ch.label, share: ch.share.toFixed(0), money: fmtMoney(ch.revenue)
      }));
    }
    if (agg.aovDelta !== null && agg.aovDelta > 2) {
      out.push(fill(copy.aovUp, { pct: agg.aovDelta.toFixed(1), money: fmtMoney(agg.aov) }));
    } else if (agg.aovDelta !== null && agg.aovDelta < -2) {
      out.push(fill(copy.aovDown, { pct: Math.abs(agg.aovDelta).toFixed(1), money: fmtMoney(agg.aov) }));
    }
    if (agg.conversionDelta !== null && agg.conversionDelta < -2) {
      out.push(fill(copy.conversionDown, {
        pct: Math.abs(agg.conversionDelta).toFixed(1), pctValue: agg.conversion.toFixed(2)
      }));
    }
    if (agg.goalProgress >= 100) {
      out.push("Monthly goal already hit: " + fmtMoney(agg.mtdRevenue) + " banked against a " + fmtMoney(agg.goal) + " goal.");
    } else if (agg.projected >= agg.goal) {
      out.push(fill(copy.goalOnTrack, { mtd: fmtMoney(agg.mtdRevenue), goal: fmtMoney(agg.goal) }));
    } else {
      out.push(fill(copy.goalBehind, {
        mtd: fmtMoney(agg.mtdRevenue), goal: fmtMoney(agg.goal), daysLeft: agg.daysLeft
      }));
    }
    return out;
  }

  function pickRecommendations(agg, focusProduct) {
    var recs = DATA.reportCopy.recommendations;
    var top = agg.topProducts[0];
    var second = agg.topProducts[1] || top;
    var grower = agg.topProducts.slice().sort(function (a, b) {
      return (b.growth || -999) - (a.growth || -999);
    })[0];
    var laggard = agg.topProducts[agg.topProducts.length - 1];
    var ch = agg.channels[0];
    function fill(t, vars) {
      return String(t).replace(/\{(\w+)\}/g, function (_, k) { return (k in vars) ? vars[k] : "{" + k + "}"; });
    }
    var scored = [];
    if (grower && grower.growth !== null && grower.growth > 5) {
      scored.push({ score: 3, text: fill(recs[0].text, { product: grower.short, pct: grower.growth.toFixed(0) }) });
    }
    if (top && second && top.id !== second.id) {
      scored.push({ score: 3, text: fill(recs[1].text, { product: top.short, other: second.short }) });
    }
    if (ch && ch.share > 40) {
      scored.push({ score: 2, text: fill(recs[2].text, { channel: ch.label, share: ch.share.toFixed(0) }) });
    }
    if (agg.aovDelta !== null && agg.aovDelta > 2) {
      scored.push({ score: 2, text: fill(recs[3].text, { pct: agg.aovDelta.toFixed(1) }) });
    }
    if (agg.conversionDelta !== null && agg.conversionDelta < -2) {
      scored.push({ score: 3, text: fill(recs[4].text, { pct: Math.abs(agg.conversionDelta).toFixed(1) }) });
    }
    if (laggard && laggard.share < 10 && laggard.id !== (top && top.id)) {
      scored.push({ score: 1, text: fill(recs[5].text, { product: laggard.short, pct: laggard.share.toFixed(0) }) });
    }
    if (agg.projected < agg.goal && agg.daysLeft > 0) {
      scored.push({ score: 3, text: fill(recs[6].text, {
        money: fmtMoney(agg.goal - agg.mtdRevenue), daysLeft: agg.daysLeft
      }) });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    var out = scored.slice(0, 3).map(function (s) { return s.text; });
    if (focusProduct) {
      var fp = null;
      agg.topProducts.forEach(function (p) { if (p.id === focusProduct) fp = p; });
      if (fp) {
        out.unshift("Focus — " + fp.short + ": " + fmtMoney(fp.revenue) + " in revenue (" + fmtNum(fp.units) +
          " units, " + fp.share.toFixed(1) + "% of sales). " +
          (fp.growth !== null
            ? (fp.growth >= 0 ? "Up " : "Down ") + Math.abs(fp.growth).toFixed(1) + "% on the previous period."
            : "No previous-period comparison available."));
      }
    }
    return out;
  }

  /* ---------- report builder ---------- */

  function words(str) {
    var t = String(str || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function buildReport(agg, opts) {
    var style = (opts && opts.style) || "executive";
    var focusProduct = (opts && opts.focusProduct) || null;
    var copy = DATA.reportCopy;
    var store = DATA.store.name;
    function fill(t, vars) {
      return String(t).replace(/\{(\w+)\}/g, function (_, k) { return (k in vars) ? vars[k] : "{" + k + "}"; });
    }
    var opener = fill(copy[style === "full" ? "fullOpeners" : "executiveOpeners"][0], {
      store: store, periodLabel: agg.periodLabel
    });
    var insights = buildInsights(agg);
    var recs = pickRecommendations(agg, focusProduct);
    var top = agg.topProducts[0];
    var lines = [];
    if (style === "executive") {
      lines.push("SALES SUMMARY — " + store.toUpperCase() + " (" + agg.periodTitle + ")");
      lines.push("");
      lines.push(opener);
      lines.push("");
      lines.push("Revenue " + fmtMoney(agg.revenue) + " (" + fmtDelta(agg.revenueDelta) + " vs previous " +
        agg.periodLabel.replace("this ", "") + ") · Orders " + fmtNum(agg.orders) + " (" + fmtDelta(agg.ordersDelta) +
        ") · Average order " + fmtMoney(agg.aov) + " (" + fmtDelta(agg.aovDelta) + ") · Conversion " +
        agg.conversion.toFixed(2) + "% (" + fmtDelta(agg.conversionDelta) + ").");
      lines.push("");
      if (top) {
        lines.push("Top seller: " + top.name + " — " + fmtMoney(top.revenue) + " from " + fmtNum(top.units) +
          " units (" + top.share.toFixed(1) + "% of revenue).");
      }
      if (insights.length) { lines.push(""); lines.push("What stands out: " + insights[0]); }
      if (recs.length) { lines.push(""); lines.push("Do next: " + recs[0]); }
      lines.push("");
      lines.push("Month to date: " + fmtMoney(agg.mtdRevenue) + " of a " + fmtMoney(agg.goal) +
        " goal (" + agg.goalProgress.toFixed(0) + "%). " +
        (agg.projected >= agg.goal ? "On pace to finish at " + fmtMoney(agg.projected) + "." :
          "Pace points to " + fmtMoney(agg.projected) + " — " + fmtMoney(agg.goal - agg.mtdRevenue) + " still needed."));
    } else {
      lines.push("SALES REPORT — " + store.toUpperCase());
      lines.push(agg.periodTitle + " · All figures in USD · Sample data for demonstration");
      lines.push("");
      lines.push(opener);
      lines.push("");
      lines.push("OVERVIEW");
      lines.push("Revenue: " + fmtMoney(agg.revenue) + " (" + fmtDelta(agg.revenueDelta) + " vs previous period).");
      lines.push("Orders: " + fmtNum(agg.orders) + " (" + fmtDelta(agg.ordersDelta) + ").");
      lines.push("Average order value: " + fmtMoney(agg.aov) + " (" + fmtDelta(agg.aovDelta) + ").");
      lines.push("Visitors: " + fmtNum(agg.visitors) + " · Conversion: " + agg.conversion.toFixed(2) + "% (" + fmtDelta(agg.conversionDelta) + ").");
      lines.push("Units sold: " + fmtNum(agg.totalUnits) + " · Daily average: " + fmtMoney(agg.avgDaily) + ".");
      lines.push("");
      lines.push("WHAT SOLD");
      agg.topProducts.forEach(function (p, i) {
        lines.push((i + 1) + ". " + p.name + " — " + fmtMoney(p.revenue) + " (" + fmtNum(p.units) + " units, " +
          p.share.toFixed(1) + "% of revenue" +
          (p.growth !== null ? ", " + fmtDelta(p.growth) + " vs previous period" : "") + ").");
      });
      lines.push("");
      lines.push("CHANNELS");
      agg.channels.forEach(function (c) {
        lines.push("- " + c.label + ": " + fmtMoney(c.revenue) + " (" + c.share.toFixed(1) + "% of revenue" +
          (c.growth !== null ? ", " + fmtDelta(c.growth) : "") + ").");
      });
      lines.push("");
      lines.push("WHAT STANDS OUT");
      insights.forEach(function (s) { lines.push("- " + s); });
      lines.push("");
      lines.push("WHAT TO DO NEXT");
      recs.forEach(function (r, i) { lines.push((i + 1) + ". " + r); });
      lines.push("");
      lines.push("MONTHLY GOAL");
      lines.push(fmtMoney(agg.mtdRevenue) + " of " + fmtMoney(agg.goal) + " (" + agg.goalProgress.toFixed(0) +
        "%) with " + agg.daysLeft + " days left in the month. Current pace: " + fmtMoney(agg.projected) + ".");
      lines.push("");
      lines.push("Note: all figures are sample data for demonstration only.");
    }
    var text = lines.join("\n");
    return {
      title: "Sales report — " + store + " (" + agg.periodTitle + ")",
      text: text,
      words: words(text)
    };
  }

  /* ---------- DOM wiring ---------- */

  var state = { period: "month", category: "all", channel: "all", style: "executive", focusProduct: null, goal: null, report: null };

  function $(id) { return document.getElementById(id); }

  function renderKpis(agg) {
    function setKpi(valueId, deltaId, value, delta, goodWhenUp) {
      var v = $(valueId), d = $(deltaId);
      if (!v || !d) return;
      v.textContent = value;
      d.textContent = fmtDelta(delta) + " vs prev";
      d.className = "kpi-delta " + deltaClass(delta);
      if (goodWhenUp === false && delta !== null) {
        d.className = "kpi-delta " + (delta > 0.5 ? "down" : delta < -0.5 ? "up" : "flat");
      }
    }
    setKpi("kpiRevenue", "kpiRevenueDelta", fmtMoney(agg.revenue), agg.revenueDelta, true);
    setKpi("kpiOrders", "kpiOrdersDelta", fmtNum(agg.orders), agg.ordersDelta, true);
    setKpi("kpiAov", "kpiAovDelta", fmtMoney(agg.aov), agg.aovDelta, true);
    setKpi("kpiConv", "kpiConvDelta", agg.conversion.toFixed(2) + "%", agg.conversionDelta, true);
  }

  function renderChart(agg) {
    var wrap = $("chartWrap");
    if (wrap) wrap.innerHTML = chartSvg(agg.series);
    var total = $("chartTotal");
    if (total) total.textContent = fmtMoney(agg.revenue) + " in " + agg.series.length +
      (agg.period === "quarter" ? " weeks" : " days");
    var note = $("chartNote");
    if (note) {
      var ins = buildInsights(agg);
      note.textContent = ins.length ? "AI read: " + ins[0] : "";
    }
  }

  function renderTopProducts(agg) {
    var list = $("topProductsList");
    if (!list) return;
    list.innerHTML = "";
    var max = agg.topProducts.length ? agg.topProducts[0].revenue : 1;
    agg.topProducts.forEach(function (p, i) {
      var row = document.createElement("button");
      row.type = "button";
      row.className = "product-row" + (state.focusProduct === p.id ? " focused" : "");
      row.setAttribute("aria-pressed", state.focusProduct === p.id ? "true" : "false");
      row.innerHTML =
        '<span class="product-rank">' + (i + 1) + '</span>' +
        '<span class="product-main"><span class="product-name">' + escapeHtml(p.short) + '</span>' +
        '<span class="product-sub">' + fmtNum(p.units) + ' units · ' + escapeHtml(p.category) + ' · ' + fmtMoney(p.price) + ' each</span>' +
        '<span class="share-bar"><span style="width:' + Math.max(2, p.revenue / max * 100).toFixed(1) + '%"></span></span></span>' +
        '<span class="product-side"><span class="product-revenue">' + fmtMoney(p.revenue) + '</span>' +
        '<span class="product-delta ' + deltaClass(p.growth) + '">' + fmtDelta(p.growth) + '</span></span>';
      row.addEventListener("click", function () {
        state.focusProduct = state.focusProduct === p.id ? null : p.id;
        state.report = null;
        renderAll();
        var hint = $("focusHint");
        if (hint) {
          hint.textContent = state.focusProduct
            ? "Focused on " + p.short + " — the next report will lead with it. Click again to clear."
            : "Click a product to make the next report lead with it.";
        }
      });
      list.appendChild(row);
    });
  }

  function renderChannels(agg) {
    var list = $("channelList");
    if (!list) return;
    list.innerHTML = "";
    agg.channels.forEach(function (c) {
      var row = document.createElement("div");
      row.className = "channel-row";
      row.innerHTML =
        '<div class="channel-head"><span>' + escapeHtml(c.label) + '</span><span class="channel-money">' + fmtMoney(c.revenue) + '</span></div>' +
        '<div class="share-bar"><span style="width:' + Math.max(2, c.share).toFixed(1) + '%"></span></div>' +
        '<div class="channel-sub">' + c.share.toFixed(1) + '% of revenue · <span class="' + deltaClass(c.growth) + '">' + fmtDelta(c.growth) + ' vs prev</span></div>';
      list.appendChild(row);
    });
  }

  function renderGlance(agg) {
    var bd = $("glanceBestDay");
    if (bd && agg.bestDay) bd.textContent = agg.bestDay.fullLabel + " — " + fmtMoney(agg.bestDay.revenue);
    var bc = $("glanceBestCategory");
    if (bc && agg.bestCategory) bc.textContent = agg.bestCategory.label + " — " + fmtMoney(agg.bestCategory.revenue);
    var bar = $("glanceGoalBar");
    if (bar) bar.style.width = Math.min(100, agg.goalProgress).toFixed(1) + "%";
    var gt = $("glanceGoalText");
    if (gt) gt.textContent = fmtMoney(agg.mtdRevenue) + " of " + fmtMoney(agg.goal) + " (" + agg.goalProgress.toFixed(0) + "%)";
    var pace = $("glancePace");
    if (pace) {
      pace.textContent = agg.projected >= agg.goal
        ? "On pace: projected " + fmtMoney(agg.projected) + " by month end."
        : "Pace points to " + fmtMoney(agg.projected) + " — " + fmtMoney(agg.goal - agg.mtdRevenue) + " short of the goal.";
    }
  }

  function renderReportMeta() {
    var meta = $("reportMeta");
    if (!meta) return;
    if (!state.report) {
      meta.textContent = "No report yet — pick a period above, then generate one.";
      return;
    }
    meta.textContent = state.report.words + " words · " + state.report.title + " · Generated just now";
  }

  function renderAll() {
    if (!DATA) return;
    var agg = aggregate({
      period: state.period, category: state.category,
      channel: state.channel, goal: state.goal || DATA.store.defaultGoal
    });
    renderKpis(agg);
    renderChart(agg);
    renderTopProducts(agg);
    renderChannels(agg);
    renderGlance(agg);
    var out = $("reportOutput");
    if (out) {
      out.value = state.report ? state.report.text : "";
      out.placeholder = state.report ? "" :
        "Your report will appear here. Choose a period and a style, then press “Generate report”.";
    }
    var copyBtn = $("copyBtn"), dlBtn = $("downloadBtn");
    if (copyBtn) copyBtn.disabled = !state.report;
    if (dlBtn) dlBtn.disabled = !state.report;
    renderReportMeta();
  }

  function init() {
    if (typeof document === "undefined" || !DATA) return;
    state.goal = DATA.store.defaultGoal;
    var goalInput = $("goalInput");
    if (goalInput) {
      goalInput.value = DATA.store.defaultGoal;
      goalInput.addEventListener("change", function () {
        var v = parseInt(goalInput.value, 10);
        if (!isNaN(v) && v > 0) {
          state.goal = v;
          state.report = null;
          renderAll();
        } else {
          goalInput.value = state.goal;
        }
      });
    }
    var cat = $("categorySelect");
    if (cat) {
      DATA.categories.forEach(function (c) {
        var o = document.createElement("option");
        o.value = c.value; o.textContent = c.label;
        cat.appendChild(o);
      });
      cat.addEventListener("change", function () {
        state.category = cat.value;
        state.report = null;
        renderAll();
      });
    }
    document.querySelectorAll("[data-period]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.period = btn.getAttribute("data-period");
        state.report = null;
        document.querySelectorAll("[data-period]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderAll();
      });
    });
    document.querySelectorAll("[data-channel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.channel = btn.getAttribute("data-channel");
        state.report = null;
        document.querySelectorAll("[data-channel]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderAll();
      });
    });
    document.querySelectorAll("[data-style]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.style = btn.getAttribute("data-style");
        state.report = null;
        document.querySelectorAll("[data-style]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderAll();
      });
    });
    var gen = $("generateBtn");
    if (gen) {
      gen.addEventListener("click", function () {
        var agg = aggregate({
          period: state.period, category: state.category,
          channel: state.channel, goal: state.goal || DATA.store.defaultGoal
        });
        state.report = buildReport(agg, { style: state.style, focusProduct: state.focusProduct });
        renderAll();
        var out = $("reportOutput");
        if (out) out.focus();
      });
    }
    var copyBtn = $("copyBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!state.report) return;
        var text = state.report.text;
        function done() {
          copyBtn.textContent = "Copied ✓";
          setTimeout(function () { copyBtn.textContent = "Copy report"; }, 2000);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
        } else { fallbackCopy(text); done(); }
      });
    }
    var dlBtn = $("downloadBtn");
    if (dlBtn) {
      dlBtn.addEventListener("click", function () {
        if (!state.report) return;
        var blob = new Blob([state.report.text], { type: "text/plain" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "sales-report-" + state.period + ".txt";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      });
    }
    renderAll();
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
    ta.remove();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else { init(); }
  }

  /* ---------- exports (Node smoke tests) ---------- */

  var api = {
    fmtMoney: fmtMoney, fmtMoneyShort: fmtMoneyShort, fmtNum: fmtNum,
    fmtDelta: fmtDelta, deltaClass: deltaClass, pctChange: pctChange,
    aggregate: aggregate, chartSvg: chartSvg,
    buildInsights: buildInsights, pickRecommendations: pickRecommendations,
    buildReport: buildReport, words: words, PERIODS: PERIODS
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
