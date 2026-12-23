import test from "node:test";
import assert from "node:assert/strict";
import {
  AnalyticsBodyTooLarge, AnalyticsUnavailable, EVENT_LIMIT_BYTES, MAX_DAILY_EVENTS,
  RETENTION_SECONDS, analyticsConfig, analyticsDates, parseAnalyticsEvent,
  readAnalyticsReport, readBoundedAnalyticsJson, recordAnalyticsEvent,
  sameOriginAnalyticsRequest, hasTrackingOptOut
} from "../lib/analytics-core.mjs";

const env = {
  KROINOS_ANALYTICS_ENABLED: "1",
  UPSTASH_REDIS_REST_URL: "https://example-redis.upstash.io/",
  UPSTASH_REDIS_REST_TOKEN: "private-token"
};
const config = analyticsConfig(env);
const regions = new Set(["piemonte"]);
const known = ["story-a", "story-b"];
const now = new Date("2026-12-23T12:00:00Z");
const before = new Date("2026-12-22T23:59:59Z");
const view = (path) => parseAnalyticsEvent({ type: "view", path }, regions);
const engage = (path) => parseAnalyticsEvent({ type: "engaged", path }, regions);

test("explicit opt-in, credentials pair, namespace and provider transport validation", () => {
  assert.deepEqual(config, { url: "https://example-redis.upstash.io", token: "private-token", namespace: "kroinos:analytics:v1" });
  assert.equal(analyticsConfig({ ...env, KROINOS_ANALYTICS_ENABLED: "0" }), null);
  assert.equal(analyticsConfig({ ...env, VERCEL_ENV: "preview" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_TOKEN: "" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_URL: "http://example.upstash.io" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_URL: "https://example.upstash.io.evil.test" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_URL: "https://example.upstash.io/path" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_URL: "https://secret@example.upstash.io" }), null);
  assert.equal(analyticsConfig({ ...env, KROINOS_ANALYTICS_NAMESPACE: "shared\nsecret" }), null);
  assert.equal(analyticsConfig({ ...env, UPSTASH_REDIS_REST_TOKEN: "", KV_REST_API_TOKEN: "alternate" }), null);
  assert.ok(analyticsConfig({ KROINOS_ANALYTICS_ENABLED: "1", KV_REST_API_URL: env.UPSTASH_REDIS_REST_URL, KV_REST_API_TOKEN: "legacy" }));
  const fixture = { ...env, UPSTASH_REDIS_REST_URL: "http://127.0.0.1:3321", KROINOS_ANALYTICS_TEST_REDIS: "1", NODE_ENV: "development" };
  assert.ok(analyticsConfig(fixture));
  assert.equal(analyticsConfig({ ...fixture, NODE_ENV: "production" }), null);
  assert.equal(analyticsConfig({ ...fixture, VERCEL: "1" }), null);
});

test("strict canonical event schema", () => {
  assert.deepEqual(view("/"), { kind: "page", type: "view" });
  assert.deepEqual(view("/regions/piemonte"), { kind: "page", type: "view" });
  assert.deepEqual(view("/article/story-a"), { kind: "article", type: "view", slug: "story-a" });
  assert.deepEqual(engage("/article/story-a"), { kind: "article", type: "engaged", slug: "story-a" });
  for (const path of ["/article", "/article/", "/article/story-a?email=x", "/article/story-a#anchor",
      "/article/UPPER", "/article/a--b", "/article/a%2Fb", "/articles/story-a", "/wine-reviews",
      "/regions/unknown", "/api/admin", "/feed.xml", "/missing", "https://example.test/", "//example.test/"]) {
    assert.equal(view(path), null, path);
  }
  assert.equal(engage("/"), null);
  assert.equal(parseAnalyticsEvent({ type: "view", path: "/", deviceId: "do-not-store" }, regions), null);
  assert.equal(parseAnalyticsEvent({ type: "visit", path: "/" }, regions), null);
  assert.equal(parseAnalyticsEvent(["view", "/"], regions), null);
});

test("same-origin browser POST and tracking preference guards", () => {
  const request = (headers) => new Request("https://kroinos.test/api/analytics/event", { headers });
  const good = { host: "kroinos.test", origin: "https://kroinos.test", "sec-fetch-site": "same-origin" };
  assert.equal(sameOriginAnalyticsRequest(request(good)), true);
  assert.equal(sameOriginAnalyticsRequest(request({ ...good, origin: "http://kroinos.test" })), false);
  assert.equal(sameOriginAnalyticsRequest(request({ ...good, origin: "https://kroinos.test.evil.test" })), false);
  assert.equal(sameOriginAnalyticsRequest(request({ ...good, origin: "https://kroinos.test/foo" })), false);
  assert.equal(sameOriginAnalyticsRequest(request({ ...good, "sec-fetch-site": "cross-site" })), false);
  assert.equal(sameOriginAnalyticsRequest(request({ host: "kroinos.test" })), false);
  assert.equal(hasTrackingOptOut(new Headers({ DNT: "1" })), true);
  assert.equal(hasTrackingOptOut(new Headers({ "Sec-GPC": "1" })), true);
  assert.equal(hasTrackingOptOut(new Headers({ DNT: "0" })), false);
});

test("bounded body even when length is absent or dishonest", async () => {
  const valid = new Request("http://localhost/", { method: "POST", body: '{"type":"view","path":"/"}' });
  assert.deepEqual(await readBoundedAnalyticsJson(valid), { type: "view", path: "/" });
  const huge = new Request("http://localhost/", { method: "POST", body: "x".repeat(EVENT_LIMIT_BYTES + 1), headers: { "content-length": "1" } });
  await assert.rejects(() => readBoundedAnalyticsJson(huge), AnalyticsBodyTooLarge);
  await assert.rejects(() => readBoundedAnalyticsJson(new Request("http://localhost/", { method: "POST", body: "hi", headers: { "content-length": "9999" } })), AnalyticsBodyTooLarge);
  await assert.rejects(() => readBoundedAnalyticsJson(new Request("http://localhost/", { method: "POST", body: "{invalid" })), SyntaxError);
});

test("UTC range includes today, including month/year boundary", () => {
  const dates = analyticsDates(7, new Date("2027-01-03T00:01:00Z"));
  assert.equal(dates[0], "2026-12-28");
  assert.equal(dates.at(-1), "2027-01-03");
  assert.deepEqual(analyticsDates(90, now).length, 90);
  assert.throws(() => analyticsDates(8, now), TypeError);
});

function redisFixture() {
  const hashes = new Map();
  const expiries = new Map();
  const requests = [];
  let failed = false;
  const send = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer private-token");
    assert.equal(options.redirect, "error");
    assert.equal(options.method, "POST");
    const command = JSON.parse(options.body);
    requests.push({ url, command });
    if (failed) return Response.json({ error: "provider problem" }, { status: 401 });
    if (url.endsWith("/pipeline")) {
      assert.ok(command.length <= 90);
      return Response.json(command.map(([op, key]) => {
        assert.equal(op, "HGETALL");
        return { result: [...(hashes.get(key) || new Map()).entries()].flat().map(String) };
      }));
    }
    const [op, script, countKeys, key, ttl, max, ...fields] = command;
    assert.equal(op, "EVAL");
    assert.match(script, /HINCRBY/);
    assert.match(script, /EXPIRE/);
    assert.equal(countKeys, 1);
    assert.equal(ttl, RETENTION_SECONDS);
    assert.equal(max, MAX_DAILY_EVENTS);
    assert.ok(fields.every((field) => /^(pv|av|er|[ve]:[a-z0-9-]+)$/.test(field)));
    const existing = hashes.get(key) || new Map();
    if ((existing.get("events") || 0) >= max) return Response.json({ result: 0 });
    for (const field of ["events", ...fields]) existing.set(field, (existing.get(field) || 0) + 1);
    hashes.set(key, existing);
    expiries.set(key, ttl);
    return Response.json({ result: 1 });
  };
  return { send, hashes, expiries, requests, fail() { failed = true; } };
}

test("atomic daily aggregate increments, independent per-article counters, all zero articles included", async () => {
  const redis = redisFixture();
  assert.equal(await recordAnalyticsEvent(config, view("/"), before, redis.send), true);
  assert.equal(await recordAnalyticsEvent(config, view("/article/story-a"), before, redis.send), true);
  assert.equal(await recordAnalyticsEvent(config, engage("/article/story-a"), now, redis.send), true);
  await recordAnalyticsEvent(config, view("/article/story-a"), now, redis.send);
  await recordAnalyticsEvent(config, view("/article/story-a"), now, redis.send);
  await recordAnalyticsEvent(config, view("/article/story-removed"), now, redis.send);
  const report = await readAnalyticsReport(config, 7, known, now, redis.send);
  assert.deepEqual(report.totals, { pageViews: 5, articleViews: 4, engagedReads: 1 });
  assert.deepEqual(report.daily.at(-2), { date: "2026-12-22", pageViews: 2, articleViews: 1, engagedReads: 0 });
  assert.deepEqual(report.daily.at(-1), { date: "2026-12-23", pageViews: 3, articleViews: 3, engagedReads: 1 });
  assert.deepEqual(report.articles.map(({ slug, views, engagedReads }) => ({ slug, views, engagedReads })), [
    { slug: "story-a", views: 3, engagedReads: 1 },
    { slug: "story-b", views: 0, engagedReads: 0 }
  ]);
  assert.deepEqual(report.articles[0].daily.at(-1), { date: "2026-12-23", views: 2, engagedReads: 1 });
  assert.equal(redis.expiries.get("kroinos:analytics:v1:2026-12-22"), RETENTION_SECONDS);
  assert.equal(redis.expiries.get("kroinos:analytics:v1:2026-12-23"), RETENTION_SECONDS);
  assert.equal(redis.requests.at(-1).command.length, 7);
  const wire = JSON.stringify(redis.requests);
  assert.ok(!wire.includes("http://localhost") && !wire.includes("deviceId"));
  redis.hashes.get("kroinos:analytics:v1:2026-12-23").set("events", MAX_DAILY_EVENTS);
  assert.equal(await recordAnalyticsEvent(config, view("/"), now, redis.send), false);
});

test("disabled state is explicit, storage failure never becomes an empty successful chart", async () => {
  const redis = redisFixture();
  const disabled = await readAnalyticsReport(null, 30, known, now, redis.send);
  assert.equal(disabled.configured, false);
  assert.deepEqual(disabled.daily, []);
  assert.deepEqual(disabled.articles, []);
  assert.equal(redis.requests.length, 0);
  redis.fail();
  await assert.rejects(() => readAnalyticsReport(config, 7, known, now, redis.send), AnalyticsUnavailable);
  await assert.rejects(() => recordAnalyticsEvent(config, view("/"), now, redis.send), AnalyticsUnavailable);
});

test("malformed Redis responses fail closed", async () => {
  const malformed = async () => Response.json([{ result: ["pv", "NaN"] }]);
  await assert.rejects(() => readAnalyticsReport(config, 7, known, now, malformed), AnalyticsUnavailable);
  const malformedCounters = async () => Response.json(Array.from({ length: 7 }, () => ({ result: ["pv", "NaN"] })));
  await assert.rejects(() => readAnalyticsReport(config, 7, known, now, malformedCounters), AnalyticsUnavailable);
  const errors = async () => Response.json(Array.from({ length: 7 }, () => ({ error: "bad" })));
  await assert.rejects(() => readAnalyticsReport(config, 7, known, now, errors), AnalyticsUnavailable);
  await assert.rejects(() => recordAnalyticsEvent(config, view("/"), now, async () => Response.json({ result: "1" })), AnalyticsUnavailable);
});
