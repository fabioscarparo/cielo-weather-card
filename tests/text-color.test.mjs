// text_color / secondary_text_color / overlay_text_color options (#5):
// user colors must be validated before becoming CSS custom properties, and
// the card styles must fall back to the Home Assistant theme colors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const util = readFileSync(new URL("../src/20-util.js", import.meta.url), "utf8");
const card = readFileSync(new URL("../src/90-card.js", import.meta.url), "utf8");
const editor = readFileSync(new URL("../src/95-editor.js", import.meta.url), "utf8");

const match = util.match(/function cssColor\(value\) \{[\s\S]*?\n\}/);
assert.ok(match, "cssColor helper exists in src/20-util.js");
const cssColor = new Function(`${match[0]}; return cssColor;`)();

test("cssColor accepts common CSS color forms", () => {
  assert.equal(cssColor("#fff"), "#fff");
  assert.equal(cssColor(" #ffffff "), "#ffffff");
  assert.equal(cssColor("#ffffffcc"), "#ffffffcc");
  assert.equal(cssColor("rgb(255, 255, 255)"), "rgb(255, 255, 255)");
  assert.equal(cssColor("rgba(255,255,255,0.9)"), "rgba(255,255,255,0.9)");
  assert.equal(cssColor("hsl(210, 50%, 40%)"), "hsl(210, 50%, 40%)");
  assert.equal(cssColor("var(--my-color)"), "var(--my-color)");
  assert.equal(cssColor("white"), "white");
});

test("cssColor rejects invalid values and CSS injection", () => {
  assert.equal(cssColor(undefined), undefined);
  assert.equal(cssColor(""), undefined);
  assert.equal(cssColor(123), undefined);
  assert.equal(cssColor("#ff"), undefined);
  assert.equal(cssColor("red; background: url(x)"), undefined);
  assert.equal(cssColor("} .x { color: red"), undefined);
  assert.equal(cssColor("url(javascript:alert(1))"), undefined);
});

test("card styles use the color options with theme fallbacks", () => {
  assert.match(card, /var\(--cw-text-color, var\(--primary-text-color\)\)/);
  assert.match(card, /var\(--cw-secondary-text-color, var\(--secondary-text-color\)\)/);
  assert.match(card, /var\(--cw-overlay-text-color, var\(--text-primary-color, #fff\)\)/);
  assert.doesNotMatch(card, /(?<!cw-)color: var\(--primary-text-color\)/);
  for (const key of ["text_color", "secondary_text_color", "overlay_text_color"]) {
    assert.match(card, new RegExp(`"${key}"`), `card applies ${key}`);
    assert.match(editor, new RegExp(`name: "${key}"`), `editor exposes ${key}`);
  }
});
