import test from "node:test";
import assert from "node:assert/strict";
import { brevoConfig, signupConfig, parseLetter, renderLetter, parseSignup, parseSendConfirmation, readNewsletterJson, newsletterSiteOrigin } from "../lib/newsletter-core.mjs";
import { createNewsletterCampaign, newsletterStatus, sendNewsletterCampaign, subscribeWithDoi, subscribeWithWebhook } from "../lib/newsletter-provider.mjs";

const env = {
  NODE_ENV: "production", KROINOS_NEWSLETTER_ENABLED: "1", KROINOS_NEWSLETTER_PRIVACY_READY: "1",
  BREVO_API_KEY: "fixture-brevo-key", BREVO_LIST_ID: "12", BREVO_SENDER_ID: "26", BREVO_DOI_TEMPLATE_ID: "33",
  NEXT_PUBLIC_SITE_URL: "https://kroinos.example.org", KROINOS_NEWSLETTER_REDIRECT_URL: "https://kroinos.example.org/newsletter",
  UPSTASH_REDIS_REST_URL: "https://fixture.upstash.io", UPSTASH_REDIS_REST_TOKEN: "fixture-redis-token"
};
const config = brevoConfig(env);
const baseLetter = {
  subject: "Una nuova lettera", preheader: "Le nostre storie", headline: "Dentro i territori",
  body: "Primo paragrafo.\n\nSecondo paragrafo.", ctaLabel: "Leggi", ctaUrl: "https://kroinos.example.org/article/grandi-langhe-sergio-germano"
};
const letter = parseLetter(baseLetter, config.origin);
const confirm = { confirm: true, subject: letter.subject, listId: config.listId };
const status = (n) => (error) => error.status === n;
const noContent = (n) => new Response(null, { status: n });

test("production opt-in and explicit single provider; Render/Vercel previews and partial config fail closed", () => {
  assert.ok(config);
  for (const extra of [
    { NODE_ENV: "development" }, { IS_PULL_REQUEST: "true" }, { VERCEL_ENV: "preview" },
    { KROINOS_NEWSLETTER_ENABLED: "0" }, { KROINOS_NEWSLETTER_PRIVACY_READY: "0" },
    { NEWSLETTER_WEBHOOK_URL: "https://hook.example.org" }, { NEWSLETTER_WEBHOOK_TOKEN: "old" },
    { BREVO_LIST_ID: "0" }, { BREVO_SENDER_ID: "12.5" }, { BREVO_DOI_TEMPLATE_ID: "abc" },
    { BREVO_API_KEY: "" }, { UPSTASH_REDIS_REST_TOKEN: "" }, { UPSTASH_REDIS_REST_URL: "https://fixture.upstash.io.evil.org" },
    { NEXT_PUBLIC_SITE_URL: "https://example.com" }, { KROINOS_NEWSLETTER_REDIRECT_URL: "https://unrelated.site/newsletter" },
    { KROINOS_NEWSLETTER_REDIRECT_URL: "https://kroinos.example.org/article/test" },
    { KROINOS_NEWSLETTER_REDIRECT_URL: "https://kroinos.example.org/newsletter?token=x" }
  ]) assert.equal(brevoConfig({ ...env, ...extra }), null, JSON.stringify(extra));
  assert.equal(newsletterSiteOrigin({ RENDER_EXTERNAL_URL: "https://kroinos.onrender.com" }), "https://kroinos.onrender.com");
  assert.equal(signupConfig({ ...env, NEWSLETTER_WEBHOOK_URL: "https://hook.example.org" }), null);
  const old = signupConfig({ NODE_ENV: "production", NEWSLETTER_WEBHOOK_URL: "https://hook.example.org/submit?secret=x" });
  assert.equal(old.mode, "webhook");
  assert.equal(signupConfig({ NODE_ENV: "production", IS_PULL_REQUEST: "true", NEWSLETTER_WEBHOOK_URL: "https://hook.example.org" }), null);
});

test("literal email HTML, required unsubscribe, unicode paragraphs, strict no template interpolation or unsafe URL", () => {
  const values = parseLetter({ ...baseLetter, headline: '<img src=x onerror="alert(1)"> & title', body: "<script>alert(1)</script>\n\nA & B" }, config.origin);
  const html = renderLetter(values);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /href="\{\{ unsubscribe \}\}"/);
  assert.ok(!html.includes("<script>") && !html.includes("<img "));
  for (const partial of [
    { body: "{{contact.EMAIL}}" }, { subject: "{% if true %}" }, { headline: "[DEFAULT_HEADER]" },
    { subject: "a\nInjected" }, { subject: "" }, { body: "x".repeat(16001) },
    { ctaUrl: "javascript:alert(1)" }, { ctaUrl: "https://evil.example.org/article/test" },
    { ctaUrl: "https://kroinos.example.org@evil.site/article/test" },
    { ctaUrl: "https://kroinos.example.org/article/test?utm_id=1" },
    { ctaUrl: "https://kroinos.example.org/api/admin" }, { ctaUrl: "" }, { extra: "field" }
  ]) assert.throws(() => parseLetter({ ...baseLetter, ...partial }, config.origin), status(400), JSON.stringify(partial).slice(0, 100));
  assert.deepEqual(parseSendConfirmation(confirm), { subject: letter.subject, listId: 12 });
  assert.throws(() => parseSendConfirmation({ ...confirm, confirm: false }), status(400));
  assert.throws(() => parseSendConfirmation({ ...confirm, listId: "12" }), status(400));
});

test("affirmative signup consent, bounded body and strict same-origin JSON", async () => {
  assert.deepEqual(parseSignup({ email: "Alice@Example.org", consent: true, company: "" }), { email: "alice@example.org" });
  assert.deepEqual(parseSignup({ email: "bot@example.org", consent: false, company: "bot" }), { honeypot: true });
  assert.throws(() => parseSignup({ email: "reader@example.org", consent: false, company: "" }), status(400));
  assert.throws(() => parseSignup({ email: "reader@example.org\nBCC:foo", consent: true, company: "" }), status(400));
  const req = (body, extra = {}) => new Request("https://kroinos.example.org/api/newsletter", {
    method: "POST", headers: { Host: "kroinos.example.org", Origin: "https://kroinos.example.org", "Content-Type": "application/json", ...extra }, body
  });
  assert.deepEqual(await readNewsletterJson(req('{"ok":true}'), 64), { ok: true });
  await assert.rejects(() => readNewsletterJson(req("{}", { Origin: "https://evil.site" })), status(403));
  await assert.rejects(() => readNewsletterJson(req("{}", { "Sec-Fetch-Site": "cross-site" })), status(403));
  await assert.rejects(() => readNewsletterJson(req("{}", { "Content-Type": "text/plain" })), status(415));
  await assert.rejects(() => readNewsletterJson(req("x".repeat(65), { "Content-Length": "1" }), 64), status(413));
});

function fixture() {
  const data = new Map(), index = [], campaigns = new Map(), calls = [];
  let nextId = 100;
  const state = {
    sender: { id: 26, active: true, email: "sender@example.org", name: "Kroinos" },
    list: { id: 12, name: "Lettere confermate", totalSubscribers: 9, totalBlacklisted: 2, uniqueSubscribers: 11, dynamicList: false },
    doi: { id: 33, isActive: true, doiTemplate: true, sender: { id: "26" }, htmlContent: '<a href="{{ params.DOIurl }}">Conferma</a>' },
    fail: null, mutateOnLock: null, redisFail: false,
    sendCount: 0, signupCount: 0, createCount: 0
  };
  const send = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method: options.method, body });
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    if (url.startsWith(config.redis.url)) {
      assert.equal(options.headers.Authorization, "Bearer " + config.redis.token);
      if (state.redisFail) return Response.json({ error: "fixture unavailable" }, { status: 500 });
      const [op, k, v, ...flags] = body;
      if (op === "PING") return Response.json({ result: "PONG" });
      if (op === "GET") return Response.json({ result: data.get(k) ?? null });
      if (op === "LRANGE") return Response.json({ result: index.slice(0, 12) });
      if (op === "SET") {
        if (flags.includes("NX") && data.has(k) || flags.includes("XX") && !data.has(k)) return Response.json({ result: null });
        data.set(k, v);
        if (flags.includes("NX") && state.mutateOnLock) state.mutateOnLock();
        return Response.json({ result: "OK" });
      }
      if (op === "EVAL") {
        const [script, nkeys, key1, key2, arg1, arg2, arg3] = body.slice(1);
        assert.equal(nkeys, 2);
        if (script.includes("LPUSH")) {
          if (data.has(key1)) return Response.json({ result: 0 });
          data.set(key1, arg1); index.unshift(arg2); index.splice(arg3 + 1);
          return Response.json({ result: 1 });
        }
        assert.match(script, /EXPIRE/);
        if (data.get(key1) === "accepted") return Response.json({ result: 0 });
        if (data.has(key1)) return Response.json({ result: -2 });
        if ((data.get(key2) || 0) >= arg2) return Response.json({ result: -1 });
        data.set(key1, "locked"); data.set(key2, (data.get(key2) || 0) + 1);
        return Response.json({ result: 1 });
      }
      assert.fail("Unexpected Redis operation");
    }
    assert.ok(url.startsWith("https://api.brevo.com/v3/"));
    assert.equal(options.headers["api-key"], config.apiKey);
    if (path === "/v3/senders") return Response.json({ senders: [state.sender] });
    if (path === "/v3/contacts/lists/12") return Response.json(state.list);
    if (path === "/v3/smtp/templates/33") return Response.json(state.doi);
    if (path === "/v3/contacts/doubleOptinConfirmation") {
      state.signupCount++;
      assert.deepEqual(body.includeListIds, [12]);
      assert.equal(body.templateId, 33);
      assert.equal(body.redirectionUrl, config.redirectUrl);
      assert.equal(body.contactPixelTrackingConsent, false);
      if (state.fail === "signup") return Response.json({ message: "private address" }, { status: 400 });
      return Response.json({}, { status: 201 });
    }
    if (path === "/v3/emailCampaigns" && options.method === "POST") {
      state.createCount++;
      assert.deepEqual(body.sender, { id: 26 });
      assert.deepEqual(body.recipients, { listIds: [12] });
      assert.ok(!Object.hasOwn(body, "scheduledAt") && !Object.hasOwn(body, "segmentIds"));
      assert.match(body.htmlContent, /\{\{ unsubscribe \}\}/);
      if (state.fail === "create") throw new Error("network timeout");
      const id = nextId++;
      campaigns.set(id, { id, name: body.name, subject: body.subject, previewText: body.previewText, htmlContent: body.htmlContent,
        sender: { id: 26, email: state.sender.email, name: state.sender.name }, recipients: { lists: [12], exclusionLists: [] },
        type: "classic", status: "draft", modifiedAt: "2026-12-23T12:00:00Z", createdAt: "2026-12-23T12:00:00Z",
        header: "", footer: "", scheduledAt: "", abTesting: false, sendAtBestTime: false, mirrorActive: false,
        inlineImageActivation: false, replyTo: state.sender.email, testSent: false });
      return Response.json({ id }, { status: 201 });
    }
    const match = path.match(/^\/v3\/emailCampaigns\/(\d+)(\/sendNow)?$/);
    if (match) {
      const row = campaigns.get(Number(match[1]));
      if (!row) return Response.json({}, { status: 404 });
      if (match[2]) {
        state.sendCount++;
        if (state.fail === "send-timeout") throw new Error("timeout after dispatch");
        if (state.fail === "send-reject") return Response.json({ message: "secret provider detail" }, { status: 402 });
        row.status = "queued";
        return noContent(204);
      }
      return Response.json(row);
    }
    assert.fail("Unexpected provider operation: " + path);
  };
  return { send, state, campaigns, data, calls };
}

test("unconfigured status no calls; only app-created reviewed draft and selected count exposed", async () => {
  const f = fixture();
  assert.deepEqual(await newsletterStatus(null, f.send), { configured: false });
  assert.equal(f.calls.length, 0);
  const draft = await createNewsletterCampaign(config, letter, f.send);
  assert.deepEqual(draft, { id: 100, status: "draft", subject: letter.subject, audience: { name: "Lettere confermate", listId: 12, subscribers: 9 } });
  assert.equal(f.state.sendCount, 0);
  f.campaigns.set(999, { id: 999, name: "Unrelated campaign", status: "draft" });
  const result = await newsletterStatus(config, f.send);
  assert.deepEqual(result.campaigns.map(({ id, status }) => ({ id, status })), [{ id: 100, status: "draft" }]);
  assert.ok(!JSON.stringify(result).includes("sender@example.org"));
});

test("exact confirmation + one-shot concurrent send with durable receipt", async () => {
  const f = fixture();
  const draft = await createNewsletterCampaign(config, letter, f.send);
  await assert.rejects(() => sendNewsletterCampaign(config, draft.id, { ...confirm, subject: "tampered" }, f.send), status(409));
  await assert.rejects(() => sendNewsletterCampaign(config, 999, confirm, f.send), status(409));
  const outcomes = await Promise.allSettled([
    sendNewsletterCampaign(config, draft.id, confirm, f.send),
    sendNewsletterCampaign(config, draft.id, confirm, f.send)
  ]);
  assert.equal(f.state.sendCount, 1);
  assert.ok(outcomes.some((outcome) => outcome.status === "fulfilled" && outcome.value.status === "accepted"));
  assert.deepEqual(await sendNewsletterCampaign(config, draft.id, confirm, f.send), { status: "already_submitted", id: draft.id });
  assert.equal(f.state.sendCount, 1);
});

test("changed recipient, sender, content, status, UTM, scheduledAt, empty or unknown audience all block send", async () => {
  const changes = [
    (f, row) => { row.recipients.lists.push(99); },
    (f, row) => { row.recipients.segments = [7]; },
    (f, row) => { row.sender.id = 99; },
    (f, row) => { row.htmlContent += "<img src=tracking>"; },
    (f, row) => { row.modifiedAt = "2026-12-23T12:01:00Z"; },
    (f, row) => { row.utmSource = "brevo"; },
    (f, row) => { row.scheduledAt = "2026-12-24T12:00:00Z"; },
    (f, row) => { row.status = "archive"; },
    (f) => { f.state.list.totalSubscribers = 0; },
    (f) => { delete f.state.list.totalBlacklisted; },
    (f) => { f.state.sender.active = false; }
  ];
  for (const change of changes) {
    const f = fixture();
    const draft = await createNewsletterCampaign(config, letter, f.send);
    change(f, f.campaigns.get(draft.id));
    await assert.rejects(() => sendNewsletterCampaign(config, draft.id, confirm, f.send), status(409));
    assert.equal(f.state.sendCount, 0);
  }
  const f = fixture();
  const draft = await createNewsletterCampaign(config, letter, f.send);
  f.state.mutateOnLock = () => { f.campaigns.get(draft.id).recipients.lists.push(6); };
  await assert.rejects(() => sendNewsletterCampaign(config, draft.id, confirm, f.send), status(409));
  assert.equal(f.state.sendCount, 0);
});

test("uncertain or rejected provider mutation never retried; Redis failure prevents sending", async () => {
  for (const failure of ["send-timeout", "send-reject"]) {
    const f = fixture();
    const draft = await createNewsletterCampaign(config, letter, f.send);
    f.state.fail = failure;
    const expected = failure === "send-timeout" ? 502 : 409;
    await assert.rejects(() => sendNewsletterCampaign(config, draft.id, confirm, f.send), status(expected));
    await assert.rejects(() => sendNewsletterCampaign(config, draft.id, confirm, f.send), status(expected));
    assert.equal(f.state.sendCount, 1);
    const result = await newsletterStatus(config, f.send);
    assert.equal(result.campaigns[0].status, failure === "send-timeout" ? "uncertain" : "rejected");
  }
  const f = fixture();
  const draft = await createNewsletterCampaign(config, letter, f.send);
  f.state.redisFail = true;
  await assert.rejects(() => sendNewsletterCampaign(config, draft.id, confirm, f.send), status(503));
  assert.equal(f.state.sendCount, 0);
});

test("DOI only + cooldown + no unknown addresses persisted; invalid template prevents contact insertion", async () => {
  const f = fixture();
  await subscribeWithDoi(config, "reader@example.org", f.send);
  await subscribeWithDoi(config, "reader@example.org", f.send);
  assert.equal(f.state.signupCount, 1);
  assert.ok(!JSON.stringify([...f.data]).includes("reader@example.org"));
  assert.ok(!f.calls.some(({ url }) => url.endsWith("/contacts")));
  f.state.doi.doiTemplate = false;
  await assert.rejects(() => subscribeWithDoi(config, "other@example.org", f.send), status(409));
  assert.equal(f.state.signupCount, 1);
});

test("failed DOI result not reported as confirmation and legacy webhook does not send campaign", async () => {
  const f = fixture();
  f.state.fail = "signup";
  await assert.rejects(() => subscribeWithDoi(config, "reader@example.org", f.send), status(502));
  await assert.rejects(() => subscribeWithDoi(config, "reader@example.org", f.send), status(429));
  assert.equal(f.state.signupCount, 1);
  await subscribeWithWebhook({ url: "https://hook.example.org/submit", token: "" }, "reader@example.org", async (url, options) => {
    assert.equal(url, "https://hook.example.org/submit");
    assert.equal(JSON.parse(options.body).source, "kroinos.newsletter");
    assert.equal(options.redirect, "error");
    return noContent(204);
  });
});
