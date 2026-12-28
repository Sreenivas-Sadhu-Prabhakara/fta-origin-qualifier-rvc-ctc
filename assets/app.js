/* FTA origin qualifier — DOM wiring. All rules-of-origin logic lives in origin.js (window.Origin). */
(function () {
  "use strict";
  var O = window.Origin;
  var KEY = "omsme-fta-origin-v1";
  var CUR = { IN: "INR", PH: "PHP" };
  var SYM = { IN: "₹", PH: "₱" };
  var RULE_FIELDS = ["rvcPct", "combine", "ctc", "methods", "deMinimisPct"];

  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "className") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function blankCase() {
    return { exporter: "PH", importer: "", product: { desc: "", hs: "", fob: "", labour: "", overhead: "", profit: "", other: "" },
      lines: [{ desc: "", hs: "", origin: "", value: "" }] };
  }
  function defaultRules() { return O.clone(O.AGREEMENTS); }

  var state = load();

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && s.case && s.case.product && Array.isArray(s.case.lines)) {
        var rules = defaultRules();
        // only rule parameters are user-editable; parties and names always come from origin.js
        (s.rules || []).forEach(function (r) {
          var ag = rules.find(function (a) { return a.id === r.id; });
          if (ag) RULE_FIELDS.forEach(function (f) { if (r[f] !== undefined) ag[f] = r[f]; });
        });
        return { case: s.case, rules: rules };
      }
    } catch (e) { /* corrupt or blocked storage: start fresh */ }
    return { case: O.clone(O.EXAMPLE), rules: defaultRules() };
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ case: state.case, rules: state.rules.map(function (a) {
        var r = { id: a.id }; RULE_FIELDS.forEach(function (f) { r[f] = a[f]; }); return r;
      }) }));
    } catch (e) { /* storage full or disabled: the tool still works for this visit */ }
  }

  function name(code) { return code ? (O.COUNTRIES[code] || code) : "Unknown"; }

  /* ---- shipment ---- */
  var pf = { desc: $("p-desc"), hs: $("p-hs"), fob: $("p-fob"), labour: $("c-labour"), overhead: $("c-overhead"), profit: $("c-profit"), other: $("c-other") };

  function fillImporters() {
    var sel = $("importer"), c = state.case;
    var dests = O.destinations(state.rules, c.exporter);
    if (dests.indexOf(c.importer) < 0) c.importer = dests[0] || "";
    sel.textContent = "";
    dests.forEach(function (d) { sel.appendChild(el("option", { value: d, text: name(d) })); });
    sel.value = c.importer;
  }

  function fmtDate(iso) {
    var m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], d = iso.split("-");
    return Number(d[2]) + " " + m[Number(d[1]) - 1] + " " + d[0];
  }
  function nmText(list) { return list.map(function (a) { return a.name + " (in force " + fmtDate(a.inForce) + ")"; }).join("; "); }

  function fillNotModelled() {
    var list = O.notModelled(state.case.exporter), note = $("nm-note");
    $("nm-list").textContent = nmText(O.NOT_MODELLED);
    note.hidden = !list.length;
    note.textContent = list.length ? "In force but not tested here: " + nmText(list) +
      ". If you export under one of them, check its product-specific rule and tariff schedule; this tool cannot say whether you qualify or what duty applies. Shipments before an agreement's start date had no preference under it." : "";
  }

  function fillShipment() {
    var c = state.case;
    $("exporter").value = c.exporter;
    Object.keys(pf).forEach(function (k) { pf[k].value = c.product[k] || ""; });
    var syms = document.querySelectorAll(".cursym");
    for (var i = 0; i < syms.length; i++) syms[i].textContent = SYM[c.exporter];
    fillImporters();
    fillNotModelled();
  }

  /* ---- bill of materials ---- */
  function originSelect(val, n) {
    var s = el("select", { "aria-label": "Origin of input " + n, "data-f": "origin" });
    s.appendChild(el("option", { value: "", text: "Unknown" }));
    Object.keys(O.COUNTRIES).forEach(function (k) { s.appendChild(el("option", { value: k, text: O.COUNTRIES[k] })); });
    s.value = val || "";
    return s;
  }

  function renderBom() {
    var body = $("bom-body");
    body.textContent = "";
    state.case.lines.forEach(function (l, i) {
      var n = i + 1;
      var del = el("button", { type: "button", className: "del", "aria-label": "Remove input " + n, text: "×" });
      del.addEventListener("click", function () {
        state.case.lines.splice(i, 1);
        if (!state.case.lines.length) state.case.lines.push({ desc: "", hs: "", origin: "", value: "" });
        renderBom(); update();
      });
      var tr = el("tr", { "data-i": String(i) }, [
        el("td", { text: String(n) }),
        el("td", null, [el("input", { type: "text", "data-f": "desc", "aria-label": "Input " + n + " description", autocomplete: "off" })]),
        el("td", { className: "c-hs" }, [el("input", { type: "text", "data-f": "hs", inputmode: "numeric", "aria-label": "Input " + n + " HS code", autocomplete: "off", placeholder: "0000.00" })]),
        el("td", { className: "c-origin" }, [originSelect(l.origin, n)]),
        el("td", { className: "c-val" }, [el("input", { type: "text", "data-f": "value", inputmode: "decimal", className: "num", "aria-label": "Input " + n + " value", autocomplete: "off" })]),
        el("td", null, [del])
      ]);
      tr.querySelector("[data-f=desc]").value = l.desc || "";
      tr.querySelector("[data-f=hs]").value = l.hs || "";
      tr.querySelector("[data-f=value]").value = l.value || "";
      body.appendChild(tr);
    });
  }

  $("bom-body").addEventListener("input", onBomEdit);
  $("bom-body").addEventListener("change", onBomEdit);
  function onBomEdit(ev) {
    var t = ev.target, f = t.getAttribute("data-f"), tr = t.closest("tr");
    if (!f || !tr) return;
    state.case.lines[Number(tr.getAttribute("data-i"))][f] = t.value;
    update();
  }

  $("add-line").addEventListener("click", function () {
    state.case.lines.push({ desc: "", hs: "", origin: "", value: "" });
    renderBom(); update();
    var rows = $("bom-body").querySelectorAll("tr");
    rows[rows.length - 1].querySelector("input").focus();
  });

  /* ---- agreement rules ---- */
  function renderRules() {
    var body = $("rules-body");
    body.textContent = "";
    state.rules.forEach(function (ag, i) {
      var rvc = el("input", { type: "text", inputmode: "decimal", "aria-label": ag.id + " RVC threshold percent", "data-r": "rvcPct" });
      rvc.value = ag.rvcPct;
      var comb = el("select", { "aria-label": ag.id + " rule combination", "data-r": "combine" });
      Object.keys(O.COMBINES).forEach(function (k) { comb.appendChild(el("option", { value: k, text: O.COMBINES[k] })); });
      comb.value = ag.combine;
      var ctc = el("select", { "aria-label": ag.id + " CTC level", "data-r": "ctc" });
      Object.keys(O.CTC_DIGITS).forEach(function (k) { ctc.appendChild(el("option", { value: k, text: k + " (" + O.CTC_DIGITS[k] + "-digit)" })); });
      ctc.value = ag.ctc;
      var meth = el("td");
      Object.keys(O.METHODS).forEach(function (m) {
        var cb = el("input", { type: "checkbox", "data-m": m });
        cb.checked = ag.methods.indexOf(m) >= 0;
        meth.appendChild(el("label", { className: "chk" }, [cb, document.createTextNode(O.METHODS[m])]));
      });
      var dm = el("input", { type: "text", inputmode: "decimal", "aria-label": ag.id + " de minimis percent", "data-r": "deMinimisPct" });
      dm.value = ag.deMinimisPct;
      var tr = el("tr", { "data-i": String(i) }, [
        el("td", { className: "agname" }, [document.createTextNode(ag.id), el("small", { text: ag.name })]),
        el("td", null, [rvc]), el("td", null, [comb]), el("td", null, [ctc]), meth, el("td", null, [dm])
      ]);
      body.appendChild(tr);
    });
  }

  $("rules-body").addEventListener("input", onRuleEdit);
  $("rules-body").addEventListener("change", onRuleEdit);
  function onRuleEdit(ev) {
    var t = ev.target, tr = t.closest("tr");
    if (!tr) return;
    var ag = state.rules[Number(tr.getAttribute("data-i"))];
    var r = t.getAttribute("data-r"), m = t.getAttribute("data-m");
    if (r) ag[r] = t.value;
    else if (m) {
      ag.methods = ag.methods.filter(function (x) { return x !== m; });
      if (t.checked) ag.methods.push(m);
    } else return;
    if (r === "rvcPct" || r === "deMinimisPct") t.setAttribute("aria-invalid", O.parsePct(t.value) === null ? "true" : "false");
    update();
  }

  $("rules-reset").addEventListener("click", function () { state.rules = defaultRules(); renderRules(); update(); });

  /* ---- results ---- */
  function row(label, value, cls) {
    return el("tr", null, [el("td", { text: label }), el("td", { className: "num" + (cls ? " " + cls : ""), text: value })]);
  }

  function markInvalid(v) {
    var c = state.case;
    pf.hs.setAttribute("aria-invalid", c.product.hs && !O.hsValid(c.product.hs) ? "true" : "false");
    pf.fob.setAttribute("aria-invalid", O.parseMoney(c.product.fob) === null ? "true" : "false");
    ["labour", "overhead", "profit", "other"].forEach(function (k) {
      pf[k].setAttribute("aria-invalid", O.parseMoney(c.product[k]) === null ? "true" : "false");
    });
    var rows = $("bom-body").querySelectorAll("tr");
    for (var i = 0; i < rows.length; i++) {
      var l = c.lines[i];
      rows[i].querySelector("[data-f=hs]").setAttribute("aria-invalid", l.hs && !O.hsValid(l.hs) ? "true" : "false");
      rows[i].querySelector("[data-f=value]").setAttribute("aria-invalid", O.parseMoney(l.value) === null ? "true" : "false");
    }
    var total = 0;
    v.lines.forEach(function (l) { total += l.value; });
    $("bom-total").textContent = O.formatMinor(total, CUR[c.exporter]);
  }

  function lineLabel(v, idx) {
    var l = v.lines.find(function (x) { return x.index === idx; });
    return "#" + (idx + 1) + (l.desc ? " " + l.desc : "") + " (" + l.hs.slice(0, 4) + "." + l.hs.slice(4, 6) + ", " + name(l.origin) + ")";
  }

  function update() {
    save();
    var c = state.case, cur = CUR[c.exporter];
    var res = O.assessAll(c, state.rules);
    var v = res.valid;
    markInvalid(v);

    var errs = $("errs");
    errs.textContent = "";
    var allErr = v.errors.slice();
    res.results.forEach(function (r) { r.rule.errors.forEach(function (e) { allErr.push(e); }); });
    allErr.forEach(function (e) { errs.appendChild(el("li", { text: e })); });
    errs.hidden = allErr.length === 0;

    var box = $("results");
    box.textContent = "";
    var route = name(c.exporter) + " → " + name(c.importer);
    if (!res.agreements.length) {
      $("res-main").textContent = "No agreement modelled";
      $("res-sub").textContent = "None of the modelled agreements covers " + route + ".";
      return;
    }
    if (!v.ok) {
      $("res-main").textContent = "—";
      $("res-sub").textContent = "Fix the inputs above to see a verdict for " + route + ".";
      return;
    }
    var yes = res.results.filter(function (r) { return r.qualifies && !r.errors.length; });
    $("res-main").textContent = yes.length ? "Qualifies: " + yes.map(function (r) { return r.id; }).join(", ") : "Does not qualify";
    $("res-sub").textContent = yes.length + " of " + res.results.length + " agreement(s) covering " + route +
      (c.product.desc ? " · " + c.product.desc : "") + " · HS " + c.product.hs;

    res.results.forEach(function (r) {
      var ok = r.qualifies && !r.errors.length;
      var card = el("div", { className: "agres " + (ok ? "yes" : "no") }, [
        el("h3", null, [document.createTextNode(r.id), el("span", { className: "verdict " + (ok ? "yes" : "no"), text: ok ? "Qualifies" : "Does not qualify" })]),
        el("p", { className: "full", text: r.name })
      ]);
      if (r.errors.length) {
        card.appendChild(el("p", { className: "small", text: "Fix this agreement's rule settings below to assess it." }));
        box.appendChild(card);
        return;
      }
      var rule = r.rule;
      var t = el("table", { className: "breakdown" });
      var tb = el("tbody");
      var ruleText = rule.combine === "RVC" ? "RVC ≥ " + O.formatBp(rule.rvcBp)
        : rule.combine === "CTC" ? rule.ctc
        : "RVC ≥ " + O.formatBp(rule.rvcBp) + (rule.combine === "AND" ? " and " : " or ") + rule.ctc;
      tb.appendChild(row("Rule applied", ruleText));
      tb.appendChild(row("Non-originating materials (VNM)", O.formatMinor(r.rvc[0].vnm, cur)));
      tb.appendChild(row("Originating materials (VOM)", O.formatMinor(r.rvc[0].vom, cur)));
      if (rule.combine !== "CTC") {
        r.rvc.forEach(function (x) {
          tb.appendChild(row(O.METHODS[x.method] + " RVC", O.formatBp(x.bp) + (x.pass ? "  ✓" : "  ✗"), x.pass ? "pass" : "fail"));
        });
        tb.appendChild(row("Most VNM the " + O.formatBp(rule.rvcBp) + " build-down allows", O.formatMinor(Math.max(r.maxVnm, 0), cur)));
      }
      if (rule.combine !== "RVC") {
        tb.appendChild(row(rule.ctc + " — " + O.CTC_NAMES[rule.ctc], r.ctcPass ? (r.ctc.deMinimisUsed ? "met (de minimis) ✓" : "met ✓") : "not met ✗", r.ctcPass ? "pass" : "fail"));
      }
      t.appendChild(tb);
      card.appendChild(t);
      if (rule.combine !== "RVC" && r.ctc.blocking.length) {
        var ul = el("ul");
        r.ctc.blocking.forEach(function (idx) {
          ul.appendChild(el("li", { text: lineLabel(v, idx) + " stays in the product's " + (rule.ctc === "CC" ? "chapter" : rule.ctc === "CTH" ? "heading" : "subheading") }));
        });
        card.appendChild(el("p", { className: "small", text: "Inputs blocking " + rule.ctc + " (" + O.formatMinor(r.ctc.blockingValue, cur) + "):" }));
        card.appendChild(ul);
      }
      box.appendChild(card);
    });
  }

  /* ---- shipment events ---- */
  $("exporter").addEventListener("change", function (e) { state.case.exporter = e.target.value; fillShipment(); update(); });
  $("importer").addEventListener("change", function (e) { state.case.importer = e.target.value; update(); });
  Object.keys(pf).forEach(function (k) {
    pf[k].addEventListener("input", function () { state.case.product[k] = pf[k].value; update(); });
  });

  $("example").addEventListener("click", function () { state.case = O.clone(O.EXAMPLE); renderAll(); });
  $("clear").addEventListener("click", function () {
    var ex = state.case.exporter;
    state.case = blankCase(); state.case.exporter = ex;
    renderAll();
  });
  $("print").addEventListener("click", function () { window.print(); });

  function renderAll() { fillShipment(); renderBom(); renderRules(); update(); }
  renderAll();
})();
