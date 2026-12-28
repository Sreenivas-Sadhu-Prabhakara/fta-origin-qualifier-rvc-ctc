/* FTA origin qualifier — pure logic. No DOM, no network.
   Loaded as a browser global (window.Origin) and as a CommonJS module for node --test.

   Model: a finished product (HS code, FOB value) made from a bill of materials, each line with
   its own HS code, country of origin and value. For each trade agreement the tool decides which
   lines are ORIGINATING (made in any party to the agreement — full cumulation of party inputs)
   and then applies the agreement's general rule:
     RVC  Regional Value Content, build-down  (FOB - VNM) / FOB
                                  build-up    (VOM + labour + overhead + profit + other) / FOB
     CTC  every non-originating input must change tariff classification at the chapter (2-digit),
          heading (4-digit) or subheading (6-digit) level, with an optional de minimis allowance.
   Money is integer minor units (paise / centavos); percentages are integer basis points
   (1 % = 100 bp). Products of comparisons use BigInt so nothing rounds. */
(function (root) {
  "use strict";

  var ASEAN = ["BN", "KH", "ID", "LA", "MY", "MM", "PH", "SG", "TH", "VN"];

  var COUNTRIES = {
    IN: "India", PH: "Philippines", BN: "Brunei", KH: "Cambodia", ID: "Indonesia", LA: "Lao PDR",
    MY: "Malaysia", MM: "Myanmar", SG: "Singapore", TH: "Thailand", VN: "Viet Nam", CN: "China",
    JP: "Japan", KR: "Korea", AU: "Australia", NZ: "New Zealand", AE: "United Arab Emirates",
    TW: "Taiwan", HK: "Hong Kong", US: "United States", DE: "Germany", GB: "United Kingdom",
    CH: "Switzerland", BD: "Bangladesh", LK: "Sri Lanka", OTHER: "Other country"
  };
  var UNKNOWN = "";

  /* Starting presets: the general (default) rule of each agreement. Product-specific rules (PSR)
     for many HS codes differ — every field is user-editable and the UI says "check current rules".
     groups: one group = any party to any other party (plurilateral); two groups = trade between
     the two sides (an ASEAN+1 or bilateral agreement). */
  var AGREEMENTS = [
    { id: "AITIGA", name: "ASEAN–India Trade in Goods Agreement", groups: [ASEAN, ["IN"]],
      rvcPct: "35", combine: "AND", ctc: "CTSH", methods: ["build-down"], deMinimisPct: "0" },
    { id: "IN-AE-CEPA", name: "India–UAE Comprehensive Economic Partnership Agreement", groups: [["IN"], ["AE"]],
      rvcPct: "40", combine: "AND", ctc: "CTSH", methods: ["build-down"], deMinimisPct: "0" },
    { id: "IN-AU-ECTA", name: "India–Australia Economic Cooperation and Trade Agreement", groups: [["IN"], ["AU"]],
      rvcPct: "35", combine: "AND", ctc: "CTSH", methods: ["build-down"], deMinimisPct: "0" },
    { id: "IN-JP-CEPA", name: "India–Japan Comprehensive Economic Partnership Agreement", groups: [["IN"], ["JP"]],
      rvcPct: "35", combine: "AND", ctc: "CTSH", methods: ["build-down"], deMinimisPct: "0" },
    { id: "IN-KR-CEPA", name: "India–Korea Comprehensive Economic Partnership Agreement", groups: [["IN"], ["KR"]],
      rvcPct: "35", combine: "AND", ctc: "CTSH", methods: ["build-down"], deMinimisPct: "0" },
    { id: "ATIGA", name: "ASEAN Trade in Goods Agreement", groups: [ASEAN],
      rvcPct: "40", combine: "OR", ctc: "CTH", methods: ["build-down", "build-up"], deMinimisPct: "0" },
    { id: "ACFTA", name: "ASEAN–China Free Trade Area (Trade in Goods Agreement)", groups: [ASEAN, ["CN"]],
      rvcPct: "40", combine: "RVC", ctc: "CTH", methods: ["build-down", "build-up"], deMinimisPct: "0" },
    { id: "RCEP", name: "Regional Comprehensive Economic Partnership", groups: [ASEAN.concat(["CN", "JP", "KR", "AU", "NZ"])],
      rvcPct: "40", combine: "OR", ctc: "CTH", methods: ["build-down", "build-up"], deMinimisPct: "0" }
  ];

  /* Agreements in force for an exporter that this tool does NOT test: named so the user is told they
     exist, never assessed (no thresholds are guessed for them). Before its in-force date no preference
     existed under it. Sources: law audit of 22 Dec 2026, second check; links in the README rules table. */
  var NOT_MODELLED = [
    { exporter: "IN", name: "India–Oman Comprehensive Economic Partnership Agreement", inForce: "2026-06-01",
      source: "https://taxguru.in/custom-duty/customs-tariff-determination-origin-goods-comprehensive-economic-partnership-agreement-india-oman-rules-2026.html" },
    { exporter: "IN", name: "India–UK Comprehensive Economic and Trade Agreement", inForce: "2026-07-15",
      source: "https://newsonair.gov.in/india-uk-comprehensive-economic-and-trade-agreement-comes-into-force-today/" },
    { exporter: "IN", name: "India–New Zealand Free Trade Agreement", inForce: "2026-10-20",
      source: "https://openthemagazine.com/world/india-new-zealand-fta-comes-into-force-on-october-20-canada-deal-targeted-by-year-end" }
  ];
  function notModelled(exporter) { return NOT_MODELLED.filter(function (a) { return a.exporter === exporter; }); }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso) { var d = iso.split("-"); return Number(d[2]) + " " + MONTHS[Number(d[1]) - 1] + " " + d[0]; }
  function notModelledList(list) { return list.map(function (a) { return a.name + " (in force " + fmtDate(a.inForce) + ")"; }).join("; "); }
  /* The note under "Export to". Not a complete list: older agreements (e.g. India–Singapore CECA) are not tested either. */
  function notModelledNote(exporter) {
    var list = notModelled(exporter);
    return list.length ? "Also in force and not tested here, among others: " + notModelledList(list) +
      ". If you export under one of them, check its product-specific rule and tariff schedule; this tool cannot say whether you qualify or what duty applies. Shipments before an agreement's start date had no preference under it. Older agreements this tool does not model, such as the India–Singapore CECA, are not tested either." : "";
  }

  var COMBINES = { AND: "RVC and CTC", OR: "RVC or CTC", RVC: "RVC only", CTC: "CTC only" };
  var CTC_DIGITS = { CC: 2, CTH: 4, CTSH: 6 };
  var CTC_NAMES = { CC: "change of chapter", CTH: "change of tariff heading", CTSH: "change of tariff subheading" };
  var METHODS = { "build-down": "Build-down", "build-up": "Build-up" };
  var MAX_MINOR = 1e15; // ₹/₱ 10 trillion — anything larger is a typo
  var MONEY_HELP = ": use a dot for decimals and commas only between groups of digits, e.g. 1,000.50 or 1,00,000.50.";

  /* Worked example used in the README, the tests and the "Load example" button. */
  var EXAMPLE = {
    exporter: "PH", importer: "CN",
    product: { desc: "Electric desk fan", hs: "8414.51", fob: "1000.00",
      labour: "80.00", overhead: "50.00", profit: "60.00", other: "20.00" },
    lines: [
      { desc: "Motor", hs: "8501.10", origin: "CN", value: "350.00" },
      { desc: "Plastic blades", hs: "3926.90", origin: "PH", value: "60.00" },
      { desc: "Fan guard and base (fan parts)", hs: "8414.90", origin: "TW", value: "150.00" },
      { desc: "Power cord", hs: "8544.42", origin: "JP", value: "120.00" },
      { desc: "Carton", hs: "4819.10", origin: "PH", value: "40.00" },
      { desc: "Screws (supplier gave no origin)", hs: "7318.15", origin: "", value: "30.00" }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* "1,234.5" -> 123450 (minor units). Up to 2 decimals, no sign. null if not a valid amount. */
  function parseMoney(s) {
    var t = String(s == null ? "" : s).replace(/[\s₹₱]/g, "");
    if (t === "") return 0;
    // A comma is only a thousands separator: 1,000,000 or Indian 10,00,000. "1,5" or "80,50" is refused, never read as 15 or 8050.
    var whole = t.split(".")[0];
    if (whole.indexOf(",") >= 0) {
      if (!/^\d{1,3}(,\d{3})+$/.test(whole) && !/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole)) return null;
      t = t.replace(/,/g, "");
    }
    var m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(t);
    if (!m || (m[1] === "" && !m[2])) return null;
    var v = Number(m[1] || "0") * 100 + Number(((m[2] || "") + "00").slice(0, 2));
    return v > MAX_MINOR ? null : v;
  }

  /* "35" / "40.5" -> basis points (3500 / 4050). 0..100 %, up to 2 decimals. null if invalid. */
  function parsePct(s) {
    var t = String(s == null ? "" : s).trim();
    var m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(t);
    if (!m) return null;
    var bp = Number(m[1]) * 100 + Number(((m[2] || "") + "00").slice(0, 2));
    return bp > 10000 ? null : bp;
  }

  /* HS code -> digits only ("8414.51" -> "841451"). */
  function hsDigits(s) { return String(s == null ? "" : s).replace(/[\s.\-]/g, ""); }
  function hsValid(s) { var d = hsDigits(s); return /^\d{6,10}$/.test(d); }

  function formatMinor(v, cur) {
    var neg = v < 0, a = Math.abs(Math.round(v));
    var whole = String(Math.floor(a / 100)), frac = String(a % 100).padStart(2, "0");
    if (cur === "INR" && whole.length > 3) { // Indian grouping 12,34,567
      var last3 = whole.slice(-3), rest = whole.slice(0, -3);
      whole = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
    } else {
      whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
    return (neg ? "−" : "") + (cur === "PHP" ? "₱" : cur === "INR" ? "₹" : "") + whole + "." + frac;
  }

  /* basis points -> "40.25%" (truncated, never rounded up across a threshold) */
  function formatBp(bp) {
    var neg = bp < 0, a = Math.abs(bp);
    return (neg ? "−" : "") + Math.floor(a / 100) + "." + String(a % 100).padStart(2, "0") + "%";
  }

  function parties(ag) {
    var out = [];
    ag.groups.forEach(function (g) { g.forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); }); });
    return out;
  }

  /* Does this agreement cover a shipment exporter -> importer? */
  function covers(ag, exporter, importer) {
    if (!exporter || !importer || exporter === importer) return false;
    if (ag.groups.length === 1) return ag.groups[0].indexOf(exporter) >= 0 && ag.groups[0].indexOf(importer) >= 0;
    var a = ag.groups[0], b = ag.groups[1];
    return (a.indexOf(exporter) >= 0 && b.indexOf(importer) >= 0) || (b.indexOf(exporter) >= 0 && a.indexOf(importer) >= 0);
  }

  function applicable(agreements, exporter, importer) {
    return agreements.filter(function (ag) { return covers(ag, exporter, importer); });
  }

  /* Destinations reachable from an exporter under at least one agreement. */
  function destinations(agreements, exporter) {
    var out = [];
    agreements.forEach(function (ag) {
      parties(ag).forEach(function (c) { if (covers(ag, exporter, c) && out.indexOf(c) < 0) out.push(c); });
    });
    return out;
  }

  /* An input is originating under an agreement when its origin is a party (unknown origin never is). */
  function originating(line, ag) {
    return !!line.origin && line.origin !== UNKNOWN && parties(ag).indexOf(line.origin) >= 0;
  }

  /* floor(num * 10000 / den) as a Number of basis points, exact via BigInt. */
  function ratioBp(num, den) {
    if (den <= 0) return null;
    var n = BigInt(num) * 10000n, d = BigInt(den);
    var q = n / d; // BigInt division truncates toward zero
    if (n < 0n && q * d !== n) q -= 1n; // floor for negatives
    return Number(q);
  }

  /* num/den >= bp/10000, exactly */
  function meets(num, den, bp) { return BigInt(num) * 10000n >= BigInt(bp) * BigInt(den); }

  /* Validate a whole case; returns { ok, errors[], product, lines } with parsed minor units. */
  function validate(input) {
    var errors = [];
    var p = input.product || {};
    var fob = parseMoney(p.fob);
    if (!hsValid(p.hs)) errors.push("Product HS code must have 6 to 10 digits.");
    if (fob === null) errors.push("FOB value '" + p.fob + "' is not a valid amount" + MONEY_HELP);
    else if (fob <= 0) errors.push("FOB value must be more than zero.");
    var costs = {};
    ["labour", "overhead", "profit", "other"].forEach(function (k) {
      var v = parseMoney(p[k]);
      if (v === null) errors.push("Build-up cost '" + k + "' value '" + p[k] + "' is not a valid amount" + MONEY_HELP);
      costs[k] = v || 0;
    });
    var lines = [];
    (input.lines || []).forEach(function (l, i) {
      var blank = !l.desc && !l.hs && !l.value;
      if (blank) return;
      var v = parseMoney(l.value);
      var n = i + 1;
      if (v === null) errors.push("Line " + n + ": value '" + l.value + "' is not a valid amount" + MONEY_HELP);
      if (!hsValid(l.hs)) errors.push("Line " + n + ": HS code must have 6 to 10 digits.");
      lines.push({ index: i, desc: l.desc || "", hs: hsDigits(l.hs), origin: l.origin || UNKNOWN, value: v || 0 });
    });
    if (!lines.length) errors.push("Add at least one bill-of-materials line.");
    return { ok: errors.length === 0, errors: errors,
      product: { hs: hsDigits(p.hs), fob: fob || 0, costs: costs }, lines: lines };
  }

  /* Parse an agreement's editable rule fields. */
  function ruleOf(ag) {
    var rvcBp = parsePct(ag.rvcPct), dmBp = parsePct(ag.deMinimisPct);
    var errors = [];
    if (rvcBp === null) errors.push(ag.id + ": RVC threshold must be a percentage 0–100.");
    if (dmBp === null) errors.push(ag.id + ": de minimis must be a percentage 0–100.");
    if (!COMBINES[ag.combine]) errors.push(ag.id + ": unknown rule combination.");
    if (!CTC_DIGITS[ag.ctc]) errors.push(ag.id + ": unknown CTC level.");
    var methods = (ag.methods || []).filter(function (m) { return METHODS[m]; });
    if (!methods.length) errors.push(ag.id + ": choose at least one RVC method.");
    return { rvcBp: rvcBp || 0, dmBp: dmBp || 0, combine: ag.combine, ctc: ag.ctc, methods: methods, errors: errors };
  }

  /* RVC by one method. Returns { method, num, den, bp, pass }. */
  function rvc(product, lines, ag, method, rvcBp) {
    var vnm = 0, vom = 0;
    lines.forEach(function (l) { if (originating(l, ag)) vom += l.value; else vnm += l.value; });
    var c = product.costs || {};
    var num = method === "build-up"
      ? vom + (c.labour || 0) + (c.overhead || 0) + (c.profit || 0) + (c.other || 0)
      : product.fob - vnm;
    return { method: method, num: num, den: product.fob, vnm: vnm, vom: vom,
      bp: ratioBp(num, product.fob), pass: product.fob > 0 && meets(num, product.fob, rvcBp) };
  }

  /* Largest non-originating value the build-down rule can absorb: FOB - ceil(FOB * bp / 10000). */
  function maxVnm(fob, rvcBp) {
    var need = (BigInt(fob) * BigInt(rvcBp) + 9999n) / 10000n;
    return fob - Number(need);
  }

  /* CTC: every non-originating line must differ from the product at the required digit level.
     Lines that do not shift may pass together under de minimis (share of FOB). */
  function ctc(product, lines, ag, level, dmBp) {
    var digits = CTC_DIGITS[level];
    var key = product.hs.slice(0, digits);
    var blocking = [], blockingValue = 0;
    lines.forEach(function (l) {
      if (originating(l, ag)) return;
      if (l.hs.slice(0, digits) === key) { blocking.push(l.index); blockingValue += l.value; }
    });
    var withinDeMinimis = blocking.length > 0 && dmBp > 0 &&
      BigInt(blockingValue) * 10000n <= BigInt(dmBp) * BigInt(product.fob);
    return { level: level, digits: digits, blocking: blocking, blockingValue: blockingValue,
      deMinimisUsed: withinDeMinimis, pass: blocking.length === 0 || withinDeMinimis };
  }

  /* Full verdict for one agreement on a validated case. */
  function assess(v, ag) {
    var r = ruleOf(ag);
    var out = { id: ag.id, name: ag.name, rule: r, errors: r.errors.slice(), rvc: [], ctc: null,
      rvcPass: false, ctcPass: false, qualifies: false, reasons: [] };
    if (!v.ok || r.errors.length) { out.errors = out.errors.concat(v.errors || []); return out; }
    r.methods.forEach(function (m) { out.rvc.push(rvc(v.product, v.lines, ag, m, r.rvcBp)); });
    out.rvcPass = out.rvc.some(function (x) { return x.pass; });
    out.ctc = ctc(v.product, v.lines, ag, r.ctc, r.dmBp);
    out.ctcPass = out.ctc.pass;
    var needR = r.combine === "AND" || r.combine === "RVC" || r.combine === "OR";
    var needC = r.combine === "AND" || r.combine === "CTC" || r.combine === "OR";
    if (r.combine === "AND") out.qualifies = out.rvcPass && out.ctcPass;
    else if (r.combine === "OR") out.qualifies = out.rvcPass || out.ctcPass;
    else if (r.combine === "RVC") out.qualifies = out.rvcPass;
    else out.qualifies = out.ctcPass;
    out.maxVnm = maxVnm(v.product.fob, r.rvcBp);
    if (needR) {
      out.rvc.forEach(function (x) {
        out.reasons.push(METHODS[x.method] + " RVC " + formatBp(x.bp) + (x.pass ? " meets " : " is below ") + formatBp(r.rvcBp) + ".");
      });
    }
    if (needC) {
      out.reasons.push(out.ctc.blocking.length === 0
        ? "Every non-originating input makes a " + CTC_NAMES[r.ctc] + " (" + r.ctc + ")."
        : out.ctc.blocking.length + " non-originating input(s) stay in the product's " +
          (r.ctc === "CC" ? "chapter" : r.ctc === "CTH" ? "heading" : "subheading") +
          (out.ctc.deMinimisUsed ? ", but within the " + formatBp(r.dmBp) + " de minimis." : " — " + r.ctc + " not met."));
    }
    return out;
  }

  /* Assess a raw case against every agreement that covers the shipment. */
  function assessAll(input, agreements) {
    var v = validate(input);
    var list = applicable(agreements, input.exporter, input.importer);
    return { valid: v, results: v.ok ? list.map(function (ag) { return assess(v, ag); }) : [], agreements: list };
  }

  var api = {
    ASEAN: ASEAN, COUNTRIES: COUNTRIES, AGREEMENTS: AGREEMENTS, COMBINES: COMBINES, CTC_DIGITS: CTC_DIGITS,
    CTC_NAMES: CTC_NAMES, METHODS: METHODS, UNKNOWN: UNKNOWN, EXAMPLE: EXAMPLE, NOT_MODELLED: NOT_MODELLED, notModelled: notModelled, notModelledList: notModelledList, notModelledNote: notModelledNote,
    clone: clone, parseMoney: parseMoney, parsePct: parsePct, hsDigits: hsDigits, hsValid: hsValid,
    formatMinor: formatMinor, formatBp: formatBp, parties: parties, covers: covers, applicable: applicable,
    destinations: destinations, originating: originating, ratioBp: ratioBp, meets: meets, validate: validate,
    ruleOf: ruleOf, rvc: rvc, maxVnm: maxVnm, ctc: ctc, assess: assess, assessAll: assessAll
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Origin = api;
})(typeof self !== "undefined" ? self : this);
