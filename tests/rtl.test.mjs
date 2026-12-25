// Unit tests for right-to-left layouts: edge-fade scroll position, the scroll model probe and the
// mirrored hourly graph.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const UTIL = readFileSync(new URL("../src/20-util.js", import.meta.url), "utf8");

// A fresh context per test, so the probe's cached result does not leak between cases.
function load(document) {
  const ctx = vm.createContext(document ? { document } : {});
  vm.runInContext(UTIL, ctx);
  return ctx;
}

// A fake document whose RTL probe reports the given layout. `probes` counts probes made.
function fakeDocument(layout) {
  const doc = {
    probes: 0,
    removed: 0,
    layout,
    body: { appendChild() {} },
    createElement() {
      doc.probes++;
      return { style: {}, ...doc.layout, remove: () => doc.removed++ };
    },
  };
  return doc;
}

test("scrollFromLeft is scrollLeft in left-to-right layouts", () => {
  const { scrollFromLeft } = load();
  assert.equal(scrollFromLeft(0, 100, false, false), 0);
  assert.equal(scrollFromLeft(30, 100, false, false), 30);
});

test("scrollFromLeft handles the standard RTL model, 0 at the right edge and negative leftwards", () => {
  const { scrollFromLeft } = load();
  assert.equal(scrollFromLeft(0, 100, true, false), 100);
  assert.equal(scrollFromLeft(-40, 100, true, false), 60);
  assert.equal(scrollFromLeft(-100, 100, true, false), 0);
});

test("scrollFromLeft handles the older WebView RTL model, the maximum at the right edge", () => {
  const { scrollFromLeft } = load();
  assert.equal(scrollFromLeft(100, 100, true, true), 100);
  assert.equal(scrollFromLeft(60, 100, true, true), 60);
  assert.equal(scrollFromLeft(0, 100, true, true), 0);
});

test("rtlScrollIsPositive detects the older model once and removes its probe", () => {
  const doc = fakeDocument({ scrollWidth: 8, clientWidth: 4, scrollLeft: 4 });
  const ctx = load(doc);
  assert.equal(ctx.rtlScrollIsPositive(), true);
  assert.equal(ctx.rtlScrollIsPositive(), true);
  assert.equal(doc.probes, 1);
  assert.equal(doc.removed, 1);
});

test("rtlScrollIsPositive detects the standard model and caches it", () => {
  const doc = fakeDocument({ scrollWidth: 8, clientWidth: 4, scrollLeft: 0 });
  const ctx = load(doc);
  assert.equal(ctx.rtlScrollIsPositive(), false);
  doc.layout = { scrollWidth: 8, clientWidth: 4, scrollLeft: 4 };
  assert.equal(ctx.rtlScrollIsPositive(), false);
  assert.equal(doc.probes, 1);
});

test("rtlScrollIsPositive does not cache a probe without layout", () => {
  const doc = fakeDocument({ scrollWidth: 0, clientWidth: 0, scrollLeft: 0 });
  const ctx = load(doc);
  assert.equal(ctx.rtlScrollIsPositive(), false);
  doc.layout = { scrollWidth: 8, clientWidth: 4, scrollLeft: 4 };
  assert.equal(ctx.rtlScrollIsPositive(), true);
  assert.equal(doc.probes, 2);
});

test("rtlScrollIsPositive is false without a document", () => {
  const { rtlScrollIsPositive } = load();
  assert.equal(rtlScrollIsPositive(), false);
});

const HOUR = 3600000;

// The same afternoon and night drawn in one direction, 360 px wide, with every kind of mark in it.
function graph(rtl) {
  const ctx = vm.createContext({});
  const files = ["00-header", "10-i18n", "20-util", "30-astro", "70-icons", "80-graph"];
  vm.runInContext(files.map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), "utf8")).join("\n"), ctx);
  const t0 = Date.UTC(2026, 11, 25, 12);
  const points = Array.from({ length: 25 }, (_, i) => ({ t: t0 + i * HOUR, temp: 10 + 6 * Math.sin(i / 3), prob: (i * 7) % 90, cond: "rainy", night: i > 5, key: "d" }));
  const g = ctx.buildGraph({
    uid: 1, width: 360, mode: "hourly", points, t0, t1: t0 + 24 * HOUR, now: t0 + HOUR / 4, unit: "°C",
    fmtTemp: (v) => `${Math.round(v)}°`,
    fmtHour: (ms) => `${new Date(ms).getUTCHours()}:00`,
    fmtTime: (ms) => new Date(ms).toISOString().slice(11, 16),
    hourOf: (ms) => new Date(ms).getUTCHours(),
    nights: [[t0 + 4.5 * HOUR, t0 + 19.5 * HOUR]],
    events: [{ type: "set", t: t0 + 4.5 * HOUR }, { type: "rise", t: t0 + 19.5 * HOUR }],
    labels: { now: "Now", sunrise: "Sunrise", sunset: "Sunset" },
    rtl,
  });
  return { g, t0 };
}

const near = (a, b, message) => assert.ok(Math.abs(a - b) <= 0.11, `${message}: ${a} is not ${b}`);

test("the hourly graph runs from right to left in right-to-left layouts", () => {
  const { g: ltr, t0 } = graph(false);
  const { g: rtl } = graph(true);
  assert.equal(ltr.xOf(t0), 18);
  assert.equal(rtl.xOf(t0), 342);
  for (const h of [0, 1.5, 12, 24]) {
    const time = t0 + h * HOUR;
    near(rtl.xOf(time), 360 - ltr.xOf(time), `x at ${h} h`);
    near((rtl.tOf(rtl.xOf(time)) - time) / HOUR, 0, `time under the pointer at ${h} h`);
    near(rtl.yAt(rtl.xOf(time)), ltr.yAt(ltr.xOf(time)), `curve height at ${h} h`);
  }
});

test("every mark of the hourly graph is mirrored and keeps its text", () => {
  const { g: ltr } = graph(false);
  const { g: rtl } = graph(true);
  const all = (svg, re) => [...svg.matchAll(re)].map((m) => m.slice(1));
  for (const cls of ["tl", "pl", "hl", "hl first", "hl sun"]) {
    const re = new RegExp(`<text class="${cls}" x="([\\d.]+)" y="([\\d.]+)"[^>]*>([^<]*)<`, "g");
    const [a, b] = [all(ltr.svg, re), all(rtl.svg, re)];
    assert.ok(a.length, `no ${cls} labels`);
    assert.equal(b.length, a.length);
    a.forEach(([x, y, text], i) => {
      near(+b[i][0], 360 - x, `${cls} ${text}`);
      assert.deepEqual(b[i].slice(1), [y, text]);
    });
  }
  for (const cls of ["night", "bar"]) {
    const re = new RegExp(`<rect class="${cls}" x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)"`, "g");
    const [a, b] = [all(ltr.svg, re), all(rtl.svg, re)];
    assert.ok(a.length, `no ${cls} shapes`);
    a.forEach(([x, , width], i) => near(+b[i][0], 360 - x - width, cls));
  }
  const curve = (svg) => all(svg, /class="curve" d="([^"]+)"/g)[0][0].match(/[\d.]+,[\d.]+/g).map((p) => p.split(",").map(Number));
  const mirrored = curve(rtl.svg);
  curve(ltr.svg).forEach(([x, y], i) => {
    near(mirrored[i][0], 360 - x, "curve x");
    near(mirrored[i][1], y, "curve y");
  });
});
