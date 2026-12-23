/* Pure aggregate-store helpers. Secret configuration is consumed only on the server. */
import { classifyAnalyticsPath, validArticleSlug } from "./analytics-routes.mjs";

export const EVENT_LIMIT_BYTES = 512;
export const RETENTION_SECONDS = 100 * 24 * 60 * 60;
export const MAX_DAILY_EVENTS = 50000;
const DAY_MS = 86400000;
const MAX_COUNTER = MAX_DAILY_EVENTS;
const MAX_REDIS_BODY = 8 * 1024 * 1024;
const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9:_-]{0,62}$/;

export class AnalyticsUnavailable extends Error {
  constructor() {
    super("Analytics storage unavailable.");
    this.name = "AnalyticsUnavailable";
  }
}

/** Explicit production opt-in; Vercel Preview deployments never collect data. */
export function analyticsConfig(env = process.env) {
  if (env.KROINOS_ANALYTICS_ENABLED !== "1" || (env.VERCEL_ENV && env.VERCEL_ENV !== "production") || env.IS_PULL_REQUEST === "true") return null;
  const primaryUrl = (env.UPSTASH_REDIS_REST_URL || "").trim();
  const primaryToken = (env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  const legacyUrl = (env.KV_REST_API_URL || "").trim();
  const legacyToken = (env.KV_REST_API_TOKEN || "").trim();
  // Never mix URL/token from two different integrations.
  const [urlValue, token] = primaryUrl || primaryToken ? [primaryUrl, primaryToken] : [legacyUrl, legacyToken];
  if (!urlValue || !token || token.length > 4096) return null;
  const namespace = (env.KROINOS_ANALYTICS_NAMESPACE || "kroinos:analytics:v1").trim();
  if (!NAMESPACE_PATTERN.test(namespace)) return null;
  try {
    const url = new URL(urlValue);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    const remote = url.protocol === "https:" && url.hostname.endsWith(".upstash.io") && !url.port;
    // Explicit, loopback-only fake store for isolated local integration tests.
    const localFixture = env.NODE_ENV !== "production" && !env.VERCEL && env.KROINOS_ANALYTICS_TEST_REDIS === "1"
      && url.protocol === "http:" && url.hostname === "127.0.0.1" && Boolean(url.port);
    if (!remote && !localFixture) return null;
    return { url: url.origin, token, namespace };
  } catch {
    return null;
  }
}

export function parseAnalyticsEvent(value, regionIds) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (Object.keys(value).length !== 2 || !Object.hasOwn(value, "type") || !Object.hasOwn(value, "path")) return null;
  if (value.type !== "view" && value.type !== "engaged") return null;
  const page = classifyAnalyticsPath(value.path, regionIds);
  if (!page || (value.type === "engaged" && page.kind !== "article")) return null;
  return { type: value.type, ...page };
}

export function sameOriginAnalyticsRequest(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || !host || (fetchSite && fetchSite !== "same-origin")) return false;
  try {
    const parsedOrigin = new URL(origin);
    const protocol = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.slice(0, -1);
    return (parsedOrigin.protocol === "https:" || parsedOrigin.protocol === "http:")
      && parsedOrigin.origin === origin
      && parsedOrigin.host.toLowerCase() === host.toLowerCase()
      && parsedOrigin.protocol === protocol + ":";
  } catch {
    return false;
  }
}

export function hasTrackingOptOut(headers) {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}

export class AnalyticsBodyTooLarge extends Error {}

export async function readBoundedAnalyticsJson(request, maxBytes = EVENT_LIMIT_BYTES) {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    throw new AnalyticsBodyTooLarge();
  }
  if (!request.body) throw new Error("Missing body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new AnalyticsBodyTooLarge();
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return JSON.parse(raw);
  } finally {
    reader.releaseLock();
  }
}

export function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function analyticsDates(days, now = new Date()) {
  if (![7, 30, 90].includes(days)) throw new TypeError("Unsupported date range");
  const today = Date.parse(utcDate(now) + "T00:00:00.000Z");
  return Array.from({ length: days }, (_, index) => utcDate(new Date(today - (days - 1 - index) * DAY_MS)));
}

export function analyticsRangeResponse(days, dates, configured, daily = [], articles = []) {
  return {
    configured, days, since: dates[0], through: dates.at(-1),
    totals: daily.reduce((sum, day) => ({
      pageViews: sum.pageViews + day.pageViews,
      articleViews: sum.articleViews + day.articleViews,
      engagedReads: sum.engagedReads + day.engagedReads
    }), { pageViews: 0, articleViews: 0, engagedReads: 0 }),
    daily, articles
  };
}

function key(config, date) {
  return config.namespace + ":" + date;
}

// A day is a single Redis hash. Lua makes all increments, the daily bound and TTL atomic.
const RECORD_EVENT_SCRIPT = [
  "local consumed = tonumber(redis.call('HGET', KEYS[1], 'events') or '0')",
  "if consumed >= tonumber(ARGV[2]) then return 0 end",
  "redis.call('HINCRBY', KEYS[1], 'events', 1)",
  "for i = 3, #ARGV do redis.call('HINCRBY', KEYS[1], ARGV[i], 1) end",
  "redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))",
  "return 1"
].join("\n");

async function providerRequest(config, path, command, timeout = 2500, send = fetch) {
  try {
    const response = await send(config.url + path, {
      method: "POST",
      headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeout)
    });
    if (!response.ok) throw new AnalyticsUnavailable();
    return await readBoundedAnalyticsJson(response, MAX_REDIS_BODY);
  } catch {
    // Don't log provider response content, endpoint, credentials or event data.
    throw new AnalyticsUnavailable();
  }
}

export async function recordAnalyticsEvent(config, event, now = new Date(), send = fetch) {
  const fields = event.type === "engaged"
    ? ["er", "e:" + event.slug]
    : event.kind === "article" ? ["pv", "av", "v:" + event.slug] : ["pv"];
  const payload = ["EVAL", RECORD_EVENT_SCRIPT, 1, key(config, utcDate(now)), RETENTION_SECONDS, MAX_DAILY_EVENTS, ...fields];
  const response = await providerRequest(config, "", payload, 2500, send);
  if (!response || (response.result !== 0 && response.result !== 1)) throw new AnalyticsUnavailable();
  return response.result === 1;
}

function readHash(entry) {
  if (!entry || entry.error || !Object.hasOwn(entry, "result")) throw new AnalyticsUnavailable();
  const result = entry.result;
  if (Array.isArray(result)) {
    if (result.length % 2 !== 0) throw new AnalyticsUnavailable();
    const pairs = [];
    for (let index = 0; index < result.length; index += 2) {
      if (typeof result[index] !== "string") throw new AnalyticsUnavailable();
      pairs.push([result[index], result[index + 1]]);
    }
    return new Map(pairs);
  }
  if (result && typeof result === "object") return new Map(Object.entries(result));
  throw new AnalyticsUnavailable();
}

function count(hash, field) {
  if (!hash.has(field)) return 0;
  const value = hash.get(field);
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) {
    throw new AnalyticsUnavailable();
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0 || number > MAX_COUNTER) throw new AnalyticsUnavailable();
  return number;
}

export async function readAnalyticsReport(config, days, knownSlugs, now = new Date(), send = fetch) {
  const dates = analyticsDates(days, now);
  if (!config) return analyticsRangeResponse(days, dates, false);
  // One bounded pipeline, one hash per UTC date, never scan Redis or retrieve raw events.
  const commands = dates.map((date) => ["HGETALL", key(config, date)]);
  const response = await providerRequest(config, "/pipeline", commands, 6000, send);
  if (!Array.isArray(response) || response.length !== dates.length) throw new AnalyticsUnavailable();
  const hashes = response.map(readHash);
  const daily = dates.map((date, index) => ({
    date,
    pageViews: count(hashes[index], "pv"),
    articleViews: count(hashes[index], "av"),
    engagedReads: count(hashes[index], "er")
  }));
  const articles = [...new Set(knownSlugs)].filter(validArticleSlug).map((slug) => {
    const series = dates.map((date, index) => ({
      date,
      views: count(hashes[index], "v:" + slug),
      engagedReads: count(hashes[index], "e:" + slug)
    }));
    return {
      slug,
      views: series.reduce((sum, day) => sum + day.views, 0),
      engagedReads: series.reduce((sum, day) => sum + day.engagedReads, 0),
      daily: series
    };
  });
  return analyticsRangeResponse(days, dates, true, daily, articles);
}
