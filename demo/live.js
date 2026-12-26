// Real weather for the demo, from Open-Meteo (https://open-meteo.com, CC BY 4.0). The browser
// asks for it directly, without a key, and it is shaped like a Home Assistant weather entity.

import { ZONES, ZONE_ALIASES } from "./zones.js";

const HOUR = 3600000;
const DAYS = 12;

/** The city of a time zone, or null for zones without a place, such as UTC. */
export function placeFromTimeZone(tz) {
  const zone = ZONE_ALIASES[tz] || tz;
  if (!Object.hasOwn(ZONES, zone)) return null;
  const [lat, lon] = ZONES[zone];
  return { name: zone.split("/").pop().replaceAll("_", " "), lat, lon, tz: zone };
}

// WMO weather codes as Home Assistant conditions.
const CODES = {
  0: "sunny", 1: "sunny", 2: "partlycloudy", 3: "cloudy",
  45: "fog", 48: "fog",
  51: "rainy", 53: "rainy", 55: "rainy", 56: "snowy-rainy", 57: "snowy-rainy",
  61: "rainy", 63: "rainy", 65: "pouring", 66: "snowy-rainy", 67: "snowy-rainy",
  71: "snowy", 73: "snowy", 75: "snowy", 77: "snowy",
  80: "rainy", 81: "rainy", 82: "pouring", 85: "snowy", 86: "snowy",
  95: "lightning-rainy", 96: "hail", 99: "hail",
};
export function conditionFor(code, isDay = 1) {
  const condition = CODES[code] || "cloudy";
  return condition === "sunny" && !isDay ? "clear-night" : condition;
}

const NOW = {
  temperature_2m: "temperature",
  apparent_temperature: "apparent_temperature",
  dew_point_2m: "dew_point",
  relative_humidity_2m: "humidity",
  pressure_msl: "pressure",
  wind_speed_10m: "wind_speed",
  wind_gusts_10m: "wind_gust_speed",
  wind_direction_10m: "wind_bearing",
  cloud_cover: "cloud_coverage",
  uv_index: "uv_index",
};
const HOURLY = { ...NOW, precipitation: "precipitation", precipitation_probability: "precipitation_probability" };
const DAILY = {
  temperature_2m_max: "temperature",
  temperature_2m_min: "templow",
  precipitation_sum: "precipitation",
  precipitation_probability_max: "precipitation_probability",
  wind_speed_10m_max: "wind_speed",
  wind_gusts_10m_max: "wind_gust_speed",
  wind_direction_10m_dominant: "wind_bearing",
  uv_index_max: "uv_index",
};

const entry = (fields, source, i) => {
  const out = {};
  for (const [from, to] of Object.entries(fields)) {
    const value = i === undefined ? source[from] : source[from]?.[i];
    if (Number.isFinite(value)) out[to] = value;
  }
  return out;
};

/** Fetches the weather of a place: yesterday, now and the days ahead. */
export async function fetchWeather({ lat, lon }, { timeout = 8000 } = {}) {
  const query = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone: "auto",
    timeformat: "unixtime",
    past_days: 1,
    forecast_days: DAYS,
    current: [...Object.keys(NOW), "weather_code", "is_day", "visibility"].join(),
    hourly: [...Object.keys(HOURLY), "weather_code", "is_day"].join(),
    daily: [...Object.keys(DAILY), "weather_code"].join(),
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  return parseWeather(await response.json());
}

export function parseWeather(data) {
  const { current, hourly, daily } = data;
  return {
    tz: data.timezone,
    now: {
      time: current.time * 1000,
      condition: conditionFor(current.weather_code, current.is_day),
      ...entry(NOW, current),
      ...(Number.isFinite(current.visibility) ? { visibility: Math.round(current.visibility / 100) / 10 } : {}),
    },
    hourly: hourly.time.map((t, i) => ({
      time: t * 1000,
      condition: conditionFor(hourly.weather_code[i], hourly.is_day[i]),
      ...entry(HOURLY, hourly, i),
    })),
    daily: daily.time.map((t, i) => ({ time: t * 1000, condition: conditionFor(daily.weather_code[i]), ...entry(DAILY, daily, i) })),
  };
}

const dated = ({ time, ...rest }) => ({ datetime: new Date(time).toISOString(), ...rest });

/** The entity and its forecasts at an instant, in the shape simulate() gives them; null outside the data. */
export function weatherAt(weather, place, at) {
  const hour = weather.hourly.findIndex((h) => at >= h.time && at < h.time + HOUR);
  if (hour < 0) return null;
  // The measured values hold around the present; elsewhere on the timeline the forecast speaks.
  const forecast = weather.hourly[hour];
  const { time, condition, ...values } = Math.abs(at - weather.now.time) < HOUR ? weather.now : forecast;
  const { precipitation, precipitation_probability, ...attributes } = values;
  const today = weather.daily.findLastIndex((d) => d.time <= at);
  const stamp = new Date(at).toISOString();
  return {
    state: {
      entity_id: "weather.demo",
      state: condition,
      attributes: {
        ...attributes,
        temperature_unit: "°C",
        pressure_unit: "hPa",
        wind_speed_unit: "km/h",
        visibility_unit: "km",
        precipitation_unit: "mm",
        supported_features: 3,
        friendly_name: place.name,
        attribution: "Weather data by Open-Meteo.com",
      },
      last_changed: stamp,
      last_updated: stamp,
      context: { id: "demo" },
    },
    hourly: [{ ...forecast, condition, ...attributes }, ...weather.hourly.slice(hour + 1, hour + 96)].map(dated),
    daily: weather.daily.slice(Math.max(0, today), Math.max(0, today) + 8).map(dated),
  };
}
