"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../assets/origin.js");

const AG = (id) => O.AGREEMENTS.find((a) => a.id === id);
const withRoute = (exporter, importer) => Object.assign(O.clone(O.EXAMPLE), { exporter, importer });
const run = (exporter, importer, agreements) => O.assessAll(withRoute(exporter, importer), agreements || O.AGREEMENTS);
const byId = (res, id) => res.results.find((r) => r.id === id);

test("parseMoney: decimal strings to integer minor units, never floats", () => {
  assert.equal(O.parseMoney("1000.00"), 100000);
  assert.equal(O.parseMoney("1,23,456.7"), 12345670);
  assert.equal(O.parseMoney("₱ 0.1"), 10);
  assert.equal(O.parseMoney("0.29"), 29); // 0.29 * 100 = 28.999… as a float
  assert.equal(O.parseMoney(""), 0);
  assert.equal(O.parseMoney("-5"), null);
  assert.equal(O.parseMoney("1.234"), null);
  assert.equal(O.parseMoney("abc"), null);
  assert.equal(O.parseMoney("."), null);
});

test("parsePct to basis points, bounded 0..100", () => {
  assert.equal(O.parsePct("40"), 4000);
  assert.equal(O.parsePct("35.5"), 3550);
  assert.equal(O.parsePct("0"), 0);
  assert.equal(O.parsePct("100"), 10000);
  assert.equal(O.parsePct("100.01"), null);
  assert.equal(O.parsePct("-1"), null);
});

test("HS codes and formatting", () => {
  assert.equal(O.hsDigits("8414.51"), "841451");
  assert.ok(O.hsValid("8414.51.10"));
  assert.ok(!O.hsValid("8414"));
  assert.equal(O.formatMinor(12345670, "INR"), "₹1,23,456.70");
  assert.equal(O.formatMinor(12345670, "PHP"), "₱123,456.70");
  assert.equal(O.formatBp(3999), "39.99%");
  assert.equal(O.formatBp(-250), "−2.50%");
});

test("which agreements cover a shipment", () => {
  const ids = (e, i) => O.applicable(O.AGREEMENTS, e, i).map((a) => a.id);
  assert.deepEqual(ids("PH", "CN"), ["ACFTA", "RCEP"]);
  assert.deepEqual(ids("PH", "IN"), ["AITIGA"]); // India is not in RCEP
  assert.deepEqual(ids("PH", "VN"), ["ATIGA", "RCEP"]);
  assert.deepEqual(ids("IN", "PH"), ["AITIGA"]);
  assert.deepEqual(ids("IN", "AE"), ["IN-AE-CEPA"]);
  assert.deepEqual(ids("IN", "CN"), []);
  assert.deepEqual(ids("PH", "PH"), []);
  // an ASEAN+1 agreement never covers intra-ASEAN trade
  assert.ok(!O.covers(AG("AITIGA"), "PH", "VN"));
  assert.ok(O.destinations(O.AGREEMENTS, "IN").includes("JP"));
  assert.ok(!O.destinations(O.AGREEMENTS, "IN").includes("NZ"));
});

test("origin cumulation follows the agreement's parties; unknown origin is non-originating", () => {
  const cn = { origin: "CN" }, tw = { origin: "TW" }, none = { origin: "" };
  assert.ok(O.originating(cn, AG("ACFTA")));
  assert.ok(!O.originating(cn, AG("AITIGA")));
  assert.ok(!O.originating(tw, AG("RCEP")));
  assert.ok(!O.originating(none, AG("RCEP")));
});

test("exact ratios: no float drift at the threshold", () => {
  assert.equal(O.ratioBp(35, 100), 3500);
  assert.equal(O.ratioBp(1, 3), 3333);
  assert.equal(O.ratioBp(-1, 3), -3334);
  assert.ok(O.meets(35, 100, 3500));
  assert.ok(!O.meets(3499999, 10000000, 3500));
  assert.equal(O.maxVnm(100000, 4000), 60000);
  assert.equal(O.maxVnm(100001, 4000), 60000); // need ceil(40000.4)=40001 originating
});

test("worked example PH -> CN: ACFTA (RVC only) and RCEP (RVC or CTH) both qualify", () => {
  const res = run("PH", "CN");
  assert.ok(res.valid.ok, res.valid.errors.join("; "));
  const acfta = byId(res, "ACFTA");
  assert.equal(acfta.rvc[0].method, "build-down");
  assert.equal(acfta.rvc[0].vnm, 30000); // TW 150 + JP 120 + unknown 30
  assert.equal(acfta.rvc[0].bp, 7000);
  assert.equal(acfta.rvc[1].bp, 6600); // CN 350 + PH 100 + costs 210 = 660 / 1000
  assert.ok(acfta.qualifies);
  const rcep = byId(res, "RCEP");
  assert.equal(rcep.rvc[0].bp, 8200); // JP now originating: only TW 150 + unknown 30 are VNM
  assert.equal(rcep.rvc[1].bp, 7800);
  assert.ok(!rcep.ctcPass); // the TW fan parts stay in heading 8414
  assert.deepEqual(rcep.ctc.blocking, [2]);
  assert.ok(rcep.qualifies); // OR rule: RVC alone is enough
});

test("worked example PH -> IN: AITIGA RVC lands exactly on 35% and CTSH passes", () => {
  const r = byId(run("PH", "IN"), "AITIGA");
  assert.equal(r.rvc.length, 1);
  assert.equal(r.rvc[0].bp, 3500); // 1000 - (CN 350 + TW 150 + JP 120 + unknown 30) = 350
  assert.ok(r.rvc[0].pass);
  assert.ok(r.ctcPass); // 8414.90 -> 8414.51 is a change of subheading
  assert.ok(r.qualifies);
  assert.equal(r.maxVnm, 65000); // no room left: one more centavo of VNM and it fails
});

test("worked example PH -> VN: ATIGA fails both tests; a de minimis allowance rescues CTH", () => {
  const r = byId(run("PH", "VN"), "ATIGA");
  assert.equal(r.rvc[0].bp, 3500);
  assert.equal(r.rvc[1].bp, 3100); // PH 100 + costs 210
  assert.ok(!r.rvcPass);
  assert.ok(!r.ctcPass);
  assert.ok(!r.qualifies);
  const ags = O.clone(O.AGREEMENTS);
  ags.find((a) => a.id === "ATIGA").deMinimisPct = "15"; // TW parts are exactly 15% of FOB
  const r2 = byId(run("PH", "VN", ags), "ATIGA");
  assert.ok(r2.ctc.deMinimisUsed);
  assert.ok(r2.qualifies);
  ags.find((a) => a.id === "ATIGA").deMinimisPct = "14.99";
  assert.ok(!byId(run("PH", "VN", ags), "ATIGA").qualifies);
});

test("AND rule: India -> UAE fails CTSH even with high RVC", () => {
  const input = {
    exporter: "IN", importer: "AE",
    product: { hs: "7113.19", fob: "50,000" },
    lines: [
      { desc: "Gold findings", hs: "7113.19", origin: "CH", value: "5000" },
      { desc: "Gold bar", hs: "7108.13", origin: "IN", value: "30000" }
    ]
  };
  const r = byId(O.assessAll(input, O.AGREEMENTS), "IN-AE-CEPA");
  assert.equal(r.rvc[0].bp, 9000);
  assert.ok(r.rvcPass);
  assert.ok(!r.ctcPass);
  assert.ok(!r.qualifies);
  input.lines[0].hs = "7113.11"; // different subheading -> CTSH met
  assert.ok(byId(O.assessAll(input, O.AGREEMENTS), "IN-AE-CEPA").qualifies);
});

test("CTC levels: chapter vs heading vs subheading", () => {
  const v = O.validate({ product: { hs: "841451", fob: "100" }, lines: [{ hs: "8414.90", origin: "US", value: "10" }] });
  assert.ok(!O.ctc(v.product, v.lines, AG("RCEP"), "CC", 0).pass);
  assert.ok(!O.ctc(v.product, v.lines, AG("RCEP"), "CTH", 0).pass);
  assert.ok(O.ctc(v.product, v.lines, AG("RCEP"), "CTSH", 0).pass);
});

test("CTC-only rule and edited rule parameters", () => {
  const ags = O.clone(O.AGREEMENTS);
  const rcep = ags.find((a) => a.id === "RCEP");
  rcep.combine = "CTC";
  assert.ok(!byId(run("PH", "CN", ags), "RCEP").qualifies);
  rcep.combine = "RVC"; rcep.rvcPct = "82";
  assert.ok(byId(run("PH", "CN", ags), "RCEP").qualifies);
  rcep.rvcPct = "82.01";
  assert.ok(!byId(run("PH", "CN", ags), "RCEP").qualifies);
  rcep.methods = ["build-up"]; rcep.rvcPct = "78";
  assert.ok(byId(run("PH", "CN", ags), "RCEP").qualifies);
});

test("validation: bad inputs are reported, not silently scored", () => {
  const bad = O.validate({ product: { hs: "84", fob: "0" }, lines: [{ desc: "x", hs: "12", value: "1.234" }] });
  assert.ok(!bad.ok);
  assert.equal(bad.errors.length, 4);
  assert.ok(!O.validate({ product: { hs: "841451", fob: "10" }, lines: [] }).ok);
  const blankLinesIgnored = O.validate({ product: { hs: "841451", fob: "10" }, lines: [{}, { hs: "391690", value: "1" }] });
  assert.ok(blankLinesIgnored.ok);
  assert.equal(blankLinesIgnored.lines[0].index, 1);
  const ag = O.clone(AG("RCEP")); ag.rvcPct = "120"; ag.methods = [];
  assert.equal(O.ruleOf(ag).errors.length, 2);
  assert.equal(O.assessAll(withRoute("PH", "CN"), [ag]).results[0].qualifies, false);
});

test("VNM above FOB gives a negative RVC, never a pass", () => {
  const v = O.validate({ product: { hs: "841451", fob: "100" }, lines: [{ hs: "850110", origin: "US", value: "150" }] });
  const r = O.rvc(v.product, v.lines, AG("RCEP"), "build-down", 0);
  assert.equal(r.bp, -5000);
  assert.ok(!r.pass);
});

test("agreements in force but not modelled are named for India, dated, and never assessed", () => {
  const list = O.notModelled("IN");
  assert.deepEqual(list.map((a) => a.inForce), ["2026-06-01", "2026-07-15", "2026-10-20"]);
  for (const a of list) {
    assert.match(a.name, /^India–(Oman|UK|New Zealand) /);
    assert.match(a.source, /^https:\/\//);
    assert.ok(!O.AGREEMENTS.some((g) => g.name === a.name), a.name + " must not get a preset");
  }
  assert.deepEqual(O.notModelled("PH"), []);
  // no guessed preference: India to the UK, Oman or New Zealand is still not a modelled route
  for (const to of ["GB", "NZ"]) assert.equal(run("IN", to).agreements.length, 0);
});

test("parseMoney: a comma is only a well-formed thousands separator (trap 25)", () => {
  assert.equal(O.parseMoney("1,000,000.50"), 100000050); // international grouping
  assert.equal(O.parseMoney("10,00,000.50"), 100000050); // Indian grouping
  assert.equal(O.parseMoney("₹ 1,000"), 100000);
  assert.equal(O.parseMoney("1,5"), null); // a decimal comma, never 15
  assert.equal(O.parseMoney("80,50"), null); // never 8050
  assert.equal(O.parseMoney("1,00,00"), null); // misplaced group, never 10000
  assert.equal(O.parseMoney("1,0000"), null);
  assert.equal(O.parseMoney("1.5,0"), null);
  const c = withRoute("IN", "SG");
  c.lines[0].value = "1,5";
  const v = O.validate(c);
  assert.ok(!v.ok);
  assert.ok(v.errors.some((e) => e.includes("'1,5'")), "the message says what was typed");
});

test("the India note names the 2026 agreements but does not read as the complete list", () => {
  const note = O.notModelledNote("IN");
  for (const d of ["1 Jun 2026", "15 Jul 2026", "20 Oct 2026"]) assert.ok(note.includes(d), d);
  assert.match(note, /among others/);
  assert.match(note, /India–Singapore CECA/);
  assert.match(note, /no preference under it/);
  assert.equal(O.notModelledNote("PH"), "");
});
