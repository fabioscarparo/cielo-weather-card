// Unit tests for the sky model: framing of the sun and the moon, and light under closed skies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { Intl };
vm.createContext(ctx);
const source = ["20-util", "30-astro", "40-sky-model"]
  .map((name) => readFileSync(new URL(`../src/${name}.js`, import.meta.url), "utf8"))
  .join("\n");
vm.runInContext(source, ctx);

const HOUR = 3600000;
const PLACES = { Rome: [41.9, 12.5], Oslo: [59.9, 10.75], Sydney: [-33.9, 151.2], Longyearbyen: [78.2, 15.6] };
// Horizontal field of view and top edge of the sky, as CieloWeatherCard._layout() derives them.
const VIEWS = { card: { hfov: 2.2, hMax: 0.69 }, landscape: { hfov: 1.76, hMax: 0.53 }, portrait: { hfov: 1.1, hMax: 0.56 } };

const sky = (t, [lat, lon], hfov, weather) => ctx.buildSkyTarget({ t, lat, lon, hfov, cond: "clear-night", ...weather });

function inFrame(dir, view) {
  const across = Math.abs(Math.atan2(dir[0], dir[2]));
  const up = dir[1] / Math.hypot(dir[0], dir[2]);
  return across < view.hfov / 2 && up < view.hMax;
}

for (const [viewName, view] of Object.entries(VIEWS)) {
  test(`the sun and the moon stay in the ${viewName} frame all year`, () => {
    for (const [place, coords] of Object.entries(PLACES)) {
      for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 1.7 * HOUR) {
        const s = sky(t, coords, view.hfov);
        const when = `${place} ${new Date(t).toISOString()}`;
        if (s.moonDir[1] > 0) assert.ok(inFrame(s.moonDir, view), `moon ${when}`);
        if (s.sunDir[1] > 0) assert.ok(inFrame(s.sunDir, view), `sun ${when}`);
      }
    }
  });
}

test("the moon covers the sun during the April 2024 eclipse", () => {
  const s = sky(Date.parse("2024-04-08T18:42:00Z"), [32.8, -96.8], 2.2);
  const dot = s.sunDir.reduce((sum, v, i) => sum + v * s.moonDir[i], 0);
  assert.ok(Math.acos(Math.min(dot, 1)) < 0.04, `separation ${Math.acos(dot)}`);
});

test("a low sun colors broken clouds but not a closed deck", () => {
  const noon = Date.parse("2026-12-25T12:00:00Z");
  const warmth = (cond, cloud) => {
    const [r, , b] = sky(noon, [51.5, -0.1], 2.2, { cond, cloud }).lightCol;
    return r / b;
  };
  assert.ok(warmth("partlycloudy", 45) > 1.5, `broken ${warmth("partlycloudy", 45)}`);
  for (const [cond, cloud] of [["pouring", 100], ["rainy", 95], ["snowy", 95], ["cloudy", 95]]) {
    assert.ok(warmth(cond, cloud) < 1.05, `${cond} ${warmth(cond, cloud)}`);
  }
});
