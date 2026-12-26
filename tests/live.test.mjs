import assert from "node:assert/strict";
import { test } from "node:test";
import { conditionFor, parseWeather, placeFromTimeZone, weatherAt } from "../demo/live.js";

// The live weather of the demo

const HOUR = 3600;
const midnight = Date.UTC(2026, 11, 25, 23) / 1000; // 26 December in Rome
const hours = Array.from({ length: 96 }, (_, i) => midnight + (i - 24) * HOUR);
const days = Array.from({ length: 4 }, (_, i) => midnight + (i - 1) * 24 * HOUR);
const weather = parseWeather({
  timezone: "Europe/Rome",
  current: { time: midnight + 13.25 * HOUR, weather_code: 0, is_day: 1, temperature_2m: 12.6, precipitation: 0, visibility: 40940 },
  hourly: {
    time: hours,
    weather_code: hours.map((_, i) => (i === 45 ? 63 : 0)),
    is_day: hours.map((_, i) => (i % 24 > 7 && i % 24 < 17 ? 1 : 0)),
    temperature_2m: hours.map((_, i) => i),
    precipitation: hours.map((_, i) => (i === 45 ? 1.2 : 0)),
    uv_index: hours.map(() => null),
  },
  daily: { time: days, weather_code: [3, 0, 71, 95], temperature_2m_max: [1, 2, 3, 4], temperature_2m_min: [0, 1, 2, 3] },
});
const rome = { name: "Rome", lat: 41.9, lon: 12.48 };
const at = (hour) => weatherAt(weather, rome, (midnight + hour * HOUR) * 1000);

test("a time zone gives the city to open on, under its former names too", () => {
  assert.deepEqual(placeFromTimeZone("Europe/Rome"), { name: "Rome", lat: 41.9, lon: 12.48, tz: "Europe/Rome" });
  assert.equal(placeFromTimeZone("Asia/Calcutta").name, "Kolkata");
  assert.equal(placeFromTimeZone("America/Argentina/Buenos_Aires").name, "Buenos Aires");
  assert.ok(placeFromTimeZone("Australia/Sydney").lat < 0);
  for (const zone of ["UTC", "Etc/GMT+3", "constructor", undefined]) assert.equal(placeFromTimeZone(zone), null);
});

test("WMO codes become Home Assistant conditions", () => {
  assert.deepEqual([0, 2, 3, 45, 61, 65, 75, 95, 99].map((c) => conditionFor(c)), [
    "sunny", "partlycloudy", "cloudy", "fog", "rainy", "pouring", "snowy", "lightning-rainy", "hail",
  ]);
  assert.equal(conditionFor(1, 0), "clear-night");
  assert.equal(conditionFor(61, 0), "rainy");
  assert.equal(conditionFor(1234), "cloudy");
});

test("the present shows the measured weather, the rest of the timeline the forecast", () => {
  const now = at(13.5);
  assert.deepEqual([now.state.state, now.state.attributes.temperature, now.state.attributes.visibility], ["sunny", 12.6, 40.9]);
  assert.equal(now.state.attributes.friendly_name, "Rome");
  assert.equal("precipitation" in now.state.attributes, false, "Home Assistant has it in the forecast only");
  assert.equal(now.hourly[0].datetime, new Date((midnight + 13 * HOUR) * 1000).toISOString());
  assert.deepEqual([now.hourly[0].temperature, now.hourly[1].temperature], [12.6, 38], "the hour under way agrees with the present");
  assert.equal("uv_index" in now.hourly[0], false, "missing values stay missing");

  const evening = at(21.2);
  assert.deepEqual([evening.state.state, evening.state.attributes.temperature, evening.hourly[0].precipitation], ["rainy", 45, 1.2]);
  assert.equal(at(3).state.state, "clear-night");
});

test("the days start from the day on screen, and nothing is made up outside the data", () => {
  assert.deepEqual(at(0).daily.map((d) => d.condition), ["sunny", "snowy", "lightning-rainy"]);
  assert.deepEqual(at(23.9).daily.map((d) => [d.temperature, d.templow]), [[2, 1], [3, 2], [4, 3]]);
  assert.equal(at(25).daily[0].condition, "snowy");
  assert.equal(at(-1).daily.length, 4);
  assert.equal(at(-30), null);
  assert.equal(at(80), null);
});
