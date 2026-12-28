# FTA Origin Qualifier (RVC/CTC)

A free, single-page tool that does the **rules-of-origin math** before you claim a free-trade-agreement
tariff cut. Enter the product's HS code and FOB value and its bill of materials — each input's HS code,
country of origin and value — and it computes **Regional Value Content** and checks **change in tariff
classification** for every agreement that covers your shipment, then says whether the product qualifies
and under which agreement. Part of the **Open MSME** family of free tools for micro and small businesses
in **India and the Philippines**.

Live: <https://sreenivas-sadhu-prabhakara.github.io/fta-origin-qualifier-rvc-ctc/>

## What it does

1. Pick **Export from** (India or the Philippines) and **Export to**; the destination list only offers
   countries reachable under at least one modelled agreement.
2. For each agreement covering that route, every BOM line is classed **originating** if its origin is
   any party to that agreement (so a Chinese motor is originating under ACFTA and RCEP, but not under
   AITIGA). Unknown origin is always non-originating.
3. **RVC build-down** = (FOB − VNM) ÷ FOB. **RVC build-up** = (VOM + direct labour + direct overhead +
   profit + other costs) ÷ FOB. Where an agreement allows both, either may pass.
4. **CTC**: each non-originating input must sit in a different chapter (CC, 2 digits), heading
   (CTH, 4 digits) or subheading (CTSH, 6 digits) than the product. Inputs that do not shift are
   listed by name; an optional de minimis share of FOB can excuse them.
5. Each agreement combines the tests its own way (RVC **and** CTC, RVC **or** CTC, RVC only, CTC
   only) and gets a Qualifies / Does not qualify verdict, plus the most non-originating value the
   build-down threshold can absorb — the headroom you have before a cheaper import tips you over.

Money is held as integer paise/centavos and every threshold comparison is exact integer arithmetic:
35.00 % meets a 35 % rule; 34.99 % does not. Rule parameters are editable and saved in your browser.

### Worked example (built in — "Load worked example")

Electric desk fan, HS 8414.51, FOB ₱1,000.00, made in the Philippines from: motor (China) ₱350,
blades (PH) ₱60, fan parts HS 8414.90 (Taiwan) ₱150, power cord (Japan) ₱120, carton (PH) ₱40,
screws of unknown origin ₱30.

| Route | Agreement | Build-down RVC | CTC | Verdict |
|---|---|---|---|---|
| PH → China | ACFTA (RVC 40 %) | 70.00 % | — | Qualifies |
| PH → China | RCEP (RVC 40 % or CTH) | 82.00 % | CTH fails (Taiwan parts in 8414) | Qualifies (via RVC) |
| PH → India | AITIGA (RVC 35 % and CTSH) | 35.00 % — exactly on the line | CTSH met | Qualifies, zero headroom |
| PH → Viet Nam | ATIGA (RVC 40 % or CTH) | 35.00 % (build-up 31.00 %) | CTH fails | Does not qualify (RCEP does) |

## Who it's for

Exporters using India's FTAs (ASEAN, UAE, Australia, Japan, Korea) and Philippine exporters using
ATIGA, ACFTA and RCEP — and the customs brokers and chambers who prepare certificates of origin for
them — who want to stop over-claiming (denial and penalty) or under-claiming (lost duty saving).

## The named rules it implements

| Agreement | Parties modelled | Preset general rule (editable — check current rules) | RVC methods preset |
|---|---|---|---|
| ASEAN–India Trade in Goods Agreement (AITIGA) | ASEAN 10 ↔ India | RVC ≥ 35 % **and** CTSH | build-down |
| India–UAE CEPA | India ↔ UAE | RVC ≥ 40 % **and** CTSH | build-down |
| India–Australia ECTA | India ↔ Australia | RVC ≥ 35 % **and** CTSH | build-down |
| India–Japan CEPA | India ↔ Japan | RVC ≥ 35 % **and** CTSH | build-down |
| India–Korea CEPA | India ↔ Korea | RVC ≥ 35 % **and** CTSH | build-down |
| ASEAN Trade in Goods Agreement (ATIGA) | ASEAN 10 | RVC ≥ 40 % **or** CTH | build-down, build-up |
| ASEAN–China FTA (ACFTA) | ASEAN 10 ↔ China | RVC ≥ 40 % | build-down, build-up |
| Regional Comprehensive Economic Partnership (RCEP) | ASEAN 10 + AU, CN, JP, KR, NZ | RVC ≥ 40 % **or** CTH | build-down, build-up |

The presets are each agreement's **general** rule as a starting point only. Many HS codes carry a
**product-specific rule** (different RVC %, CTC level or a process rule) in the agreement's annex,
and the precise RVC formula and valuation basis differ between agreements. Every RVC %, rule
combination, CTC level, method and de minimis % is a user-editable parameter — look up the PSR for
your HS code and set it before relying on the verdict. De minimis defaults to 0 % (the conservative
choice).

### In force but not tested here

Listed in one place, `NOT_MODELLED` in `assets/origin.js`, and shown under "Export to" when you
export from India, worded "among others": it is not a complete list of what this tool leaves out. The tool has no preset for these and guesses no threshold. A preference under any
of them needs a proof of origin under that agreement and goods that meet its product-specific rule;
before its start date no preference existed under it.

| Agreement | In force from | Source (found by the law audit on 22 Dec 2026; re-opened 29 Dec 2026) |
|---|---|---|
| India–Oman Comprehensive Economic Partnership Agreement | 1 June 2026 | Notification 48/2026-Customs (N.T.) of 29 May 2026, origin rules in force 1 June 2026: [text on taxguru](https://taxguru.in/custom-duty/customs-tariff-determination-origin-goods-comprehensive-economic-partnership-agreement-india-oman-rules-2026.html) |
| India–UK Comprehensive Economic and Trade Agreement | 15 July 2026 | [All India Radio News, 15 July 2026](https://newsonair.gov.in/india-uk-comprehensive-economic-and-trade-agreement-comes-into-force-today/) |
| India–New Zealand Free Trade Agreement | 20 October 2026 | [Open Magazine, 15 October 2026](https://openthemagazine.com/world/india-new-zealand-fta-comes-into-force-on-october-20-canada-deal-targeted-by-year-end); [India Briefing FTA tracker 2026](https://india-briefing.com/news/india-fta-tracker-2026-updates-42864.html) |

The India–EU agreement is **not** in force (signing was expected in December 2026; ratification follows).

## Install and run

Static page — no build step, no dependencies, no network calls. Serve the folder and open it:

```sh
python3 -m http.server 8137
```

then visit <http://localhost:8137/> (or open `index.html` directly).

Tests (Node 18+): `node --test` — they exercise the pure logic in `assets/origin.js`
(parsing, exact ratios, agreement coverage, cumulation, RVC, CTC, de minimis, the worked example).

## Scope and accuracy (what it does NOT do)

- It is a **pre-check**, not a ruling. The certificate-of-origin issuing authority and the importing
  country's customs decide; confirm the product-specific rule for your HS code.
- It does not judge whether an input is itself originating (e.g. a local part made from imported
  material) — that is your entry; mark it Unknown when the supplier cannot prove origin.
- Not modelled: wholly-obtained goods, process rules (e.g. textile yarn-forward), regional
  accumulation of non-party processing, direct consignment, operations deemed insufficient,
  and other agreements (Philippines–Japan EPA, ASEAN–Korea, ASEAN–Japan, ASEAN–Australia–New Zealand,
  India–Singapore CECA, etc.). Three newer Indian agreements are **in force but not tested here**:
  India–Oman CEPA (from 1 June 2026), India–UK CETA (from 15 July 2026) and India–New Zealand FTA
  (from 20 October 2026). The tool names them under "Export to" when you export from India, but has
  no preset for them and guesses no threshold: check the product-specific rule and tariff schedule of
  the agreement. The India–EU agreement is not in force. Party lists are fixed in code; only rule parameters are editable.
- All values are in the exporter's currency (₹ or ₱); nothing is converted. Imported inputs should be
  entered at the valuation the agreement prescribes (commonly CIF).
- Data stays in your browser (localStorage). Nothing is sent anywhere.

MIT licensed. Part of Open MSME: <https://sreenivas-sadhu-prabhakara.github.io/openmsme/>
