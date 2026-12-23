import { createHash, createHmac, randomUUID } from "node:crypto";
import { readBoundedAnalyticsJson } from "./analytics-core.mjs";
import { NewsletterError, conflict, unavailable, uncertain, positiveId, renderLetter } from "./newsletter-core.mjs";

const BREVO_URL = "https://api.brevo.com/v3";
const CAMPAIGN_PREFIX = "Kroinos Lettere ";
const CAMPAIGN_TAG = "kroinos-lettere";
const HISTORY_LIMIT = 12;
const SIGNUP_COOLDOWN = 900;
const SIGNUP_HOUR_LIMIT = 60;
const SEND_STATUSES = new Set(["sent", "archive", "queued", "in_process", "in_review", "cancelling", "cancelled", "suspended"]);
const ALL_STATUSES = new Set(["draft", ...SEND_STATUSES]);
const SUBMITTED_STATUSES = new Set(["sent", "queued", "in_process", "in_review"]);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const empty = (value) => value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
const string = (value) => typeof value === "string" ? value : "";

class ProviderFailure extends Error {
  constructor(status = null) {
    super("Provider request failed.");
    this.status = status;
  }
}

async function brevo(config, path, { method = "GET", data, expected = 200, json = true } = {}, send = fetch) {
  let response;
  try {
    response = await send(BREVO_URL + path, {
      method,
      headers: { "api-key": config.apiKey, Accept: "application/json", ...(data ? { "Content-Type": "application/json" } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000)
    });
  } catch {
    // No provider body/credentials/addresses recorded; a timed out mutation is uncertain.
    throw new ProviderFailure();
  }
  if (response.status !== expected) {
    await response.body?.cancel().catch(() => {});
    throw new ProviderFailure(response.status);
  }
  if (!json) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  try {
    return await readBoundedAnalyticsJson(response, 2 * 1024 * 1024);
  } catch {
    throw new ProviderFailure();
  }
}

async function redis(config, command, send = fetch) {
  try {
    const response = await send(config.redis.url, {
      method: "POST",
      headers: { Authorization: "Bearer " + config.redis.token, "Content-Type": "application/json" },
      body: JSON.stringify(command), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw unavailable();
    const parsed = await readBoundedAnalyticsJson(response, 256 * 1024);
    if (!parsed || parsed.error || !Object.hasOwn(parsed, "result")) throw unavailable();
    return parsed.result;
  } catch {
    throw unavailable();
  }
}

const redisKey = (config, suffix) => config.redis.namespace + ":" + suffix;
const draftKey = (config, id) => redisKey(config, "draft:" + id);
const lockKey = (config, id) => redisKey(config, "send:" + id);
const logKey = (config) => redisKey(config, "history");

const RECORD_DRAFT = [
  "if redis.call('EXISTS', KEYS[1]) ~= 0 then return 0 end",
  "redis.call('SET', KEYS[1], ARGV[1])",
  "redis.call('LPUSH', KEYS[2], ARGV[2])",
  "redis.call('LTRIM', KEYS[2], 0, ARGV[3])",
  "return 1"
].join("\n");

async function saveReceipt(config, receipt, send) {
  const result = await redis(config, [
    "EVAL", RECORD_DRAFT, 2, draftKey(config, receipt.id), logKey(config),
    JSON.stringify(receipt), String(receipt.id), HISTORY_LIMIT - 1
  ], send);
  if (result !== 1) throw unavailable();
}

async function receiptFor(config, id, send) {
  const result = await redis(config, ["GET", draftKey(config, id)], send);
  if (result === null) return null;
  try {
    const receipt = JSON.parse(result);
    if (receipt.id !== id || !string(receipt.name).startsWith(CAMPAIGN_PREFIX)
        || !string(receipt.subject) || !/^[a-f0-9]{64}$/.test(receipt.htmlDigest)
        || !/^[a-f0-9]{64}$/.test(receipt.senderDigest)
        || !string(receipt.modifiedAt) || !positiveId(receipt.listId) || !positiveId(receipt.senderId)
        || typeof receipt.preheader !== "string" || typeof receipt.createdAt !== "string") throw unavailable();
    return receipt;
  } catch {
    throw unavailable();
  }
}

async function receiptLock(config, id, send) {
  const result = await redis(config, ["GET", lockKey(config, id)], send);
  if (result !== null && !["locked", "accepted", "rejected", "blocked"].includes(result)) throw unavailable();
  return result;
}

async function markLock(config, id, state, send) {
  // Lock is permanent. If recording an outcome fails, "locked" still prevents replay.
  try {
    await redis(config, ["SET", lockKey(config, id), state, "XX"], send);
  } catch {
    // The existing one-shot lock is never deleted, even after an uncertain failure.
  }
}

function sameRecipients(recipients, listId) {
  return recipients && Array.isArray(recipients.lists)
    && recipients.lists.length === 1 && recipients.lists[0] === listId
    && Array.isArray(recipients.exclusionLists) && recipients.exclusionLists.length === 0
    && empty(recipients.segments) && empty(recipients.excludedSegments)
    && empty(recipients.segmentIds) && empty(recipients.exclusionSegmentIds)
    && empty(recipients.listIds) && empty(recipients.exclusionListIds);
}

function safeIdentity(campaign, receipt, config) {
  return Boolean(campaign && campaign.id === receipt.id && campaign.name === receipt.name
    && campaign.subject === receipt.subject && campaign.type === "classic"
    && campaign.sender?.id === receipt.senderId && receipt.senderId === config.senderId
    && receipt.listId === config.listId && sameRecipients(campaign.recipients, receipt.listId)
    && sha(string(campaign.sender.email).toLowerCase()) === receipt.senderDigest
    && ALL_STATUSES.has(campaign.status));
}

function exactDraft(campaign, receipt, config) {
  return safeIdentity(campaign, receipt, config) && campaign.status === "draft"
    && string(campaign.modifiedAt) === receipt.modifiedAt
    && sha(string(campaign.htmlContent)) === receipt.htmlDigest
    && string(campaign.previewText) === receipt.preheader
    && campaign.abTesting !== true && campaign.sendAtBestTime !== true
    && campaign.recurring !== true && campaign.testSent !== true
    && campaign.mirrorActive !== true && campaign.inlineImageActivation !== true
    && empty(campaign.scheduledAt) && empty(campaign.attachmentFile) && empty(campaign.attachmentUrl)
    && empty(campaign.header) && empty(campaign.footer) && empty(campaign.toField)
    && empty(campaign.subjectA) && empty(campaign.subjectB)
    && (empty(campaign.replyTo) || sha(string(campaign.replyTo).toLowerCase()) === receipt.senderDigest)
    && Object.keys(campaign).every((key) => !/^utm/i.test(key) || empty(campaign[key]));
}

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

async function audience(config, send) {
  const data = await brevo(config, "/contacts/lists/" + config.listId, {}, send);
  if (data?.id !== config.listId || !string(data.name).trim() || data.dynamicList === true) {
    throw conflict("La lista destinatari non è la lista statica autorizzata.");
  }
  const eligible = nonnegative(data.totalSubscribers) && nonnegative(data.totalBlacklisted) && nonnegative(data.uniqueSubscribers)
    && data.uniqueSubscribers >= data.totalBlacklisted
    ? Math.min(data.totalSubscribers, data.uniqueSubscribers - data.totalBlacklisted) : null;
  return { name: data.name.trim().slice(0, 180), listId: config.listId, subscribers: eligible };
}

async function activeSender(config, send) {
  const data = await brevo(config, "/senders", {}, send);
  const sender = Array.isArray(data?.senders) && data.senders.find((entry) => entry.id === config.senderId && entry.active === true);
  if (!sender || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(string(sender.email))) throw conflict("Il mittente configurato non è verificato.");
  return sender;
}

async function activeDoiTemplate(config, send) {
  const data = await brevo(config, "/smtp/templates/" + config.templateId, {}, send);
  if (data?.id !== config.templateId || data.isActive !== true || data.doiTemplate !== true
      || positiveId(data.sender?.id) !== config.senderId
      || !/\{\{\s*params\.DOIurl\s*\}\}/.test(string(data.htmlContent))) throw conflict("Modello di conferma non verificabile.");
}

async function campaignDetails(config, id, send, includeHtml = true) {
  return brevo(config, "/emailCampaigns/" + id + "?excludeHtmlContent=" + (includeHtml ? "false" : "true"), {}, send);
}

async function mustReadProvider(operation) {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof NewsletterError) throw error;
    throw unavailable();
  }
}

/** App-owned draft is created only on an explicit action; no send/schedule fields. */
export async function createNewsletterCampaign(config, letter, send = fetch) {
  const [list, sender, ping] = await mustReadProvider(Promise.all([audience(config, send), activeSender(config, send), redis(config, ["PING"], send), activeDoiTemplate(config, send)]));
  if (ping !== "PONG") throw unavailable();
  const html = renderLetter(letter);
  const now = new Date().toISOString();
  const name = CAMPAIGN_PREFIX + now.slice(0, 10) + " " + randomUUID();
  let created;
  try {
    created = await brevo(config, "/emailCampaigns", {
      method: "POST", expected: 201,
      data: {
        name, sender: { id: config.senderId }, recipients: { listIds: [config.listId] },
        subject: letter.subject, previewText: letter.preheader, htmlContent: html,
        tag: CAMPAIGN_TAG, header: "", footer: "", abTesting: false,
        sendAtBestTime: false, inlineImageActivation: false, mirrorActive: false
      }
    }, send);
  } catch (error) {
    if (error instanceof ProviderFailure && error.status >= 400 && error.status < 500) {
      throw conflict("Brevo ha rifiutato la creazione della bozza. Verifica la configurazione.");
    }
    throw uncertain("Esito della creazione non verificabile. Controlla Brevo prima di creare un’altra bozza.");
  }
  const id = positiveId(created?.id);
  if (!id) throw uncertain("Bozza non verificabile. Controlla Brevo prima di crearne un’altra.");
  try {
    const campaign = await campaignDetails(config, id, send);
    const receipt = {
      id, name, subject: letter.subject, preheader: letter.preheader,
      listId: config.listId, senderId: config.senderId, htmlDigest: sha(html),
      senderDigest: sha(sender.email.toLowerCase()), modifiedAt: string(campaign?.modifiedAt),
      createdAt: now
    };
    if (!receipt.modifiedAt || !exactDraft(campaign, receipt, config)) {
      throw conflict("La bozza su Brevo non coincide con l’anteprima. Non sarà inviabile da Kroinos.");
    }
    await saveReceipt(config, receipt, send);
  } catch (error) {
    if (error instanceof NewsletterError && error.status === 409) throw error;
    throw uncertain("Bozza forse creata, ma non registrata in modo sicuro. Controlla Brevo; nessun invio è stato richiesto.");
  }
  return { id, status: "draft", subject: letter.subject, audience: list };
}

function historyEntry(receipt, status) {
  return { id: receipt.id, name: receipt.name, subject: receipt.subject, status, createdAt: receipt.createdAt };
}

/** Retrieve only IDs created by this installation, never list contacts or unrelated campaigns. */
export async function newsletterStatus(config, send = fetch) {
  if (!config) return { configured: false };
  const [list, ids] = await mustReadProvider(Promise.all([audience(config, send), redis(config, ["LRANGE", logKey(config), 0, HISTORY_LIMIT - 1], send), activeSender(config, send), activeDoiTemplate(config, send)]));
  if (!Array.isArray(ids) || ids.length > HISTORY_LIMIT) throw unavailable();
  const result = [];
  for (let offset = 0; offset < ids.length; offset += 4) {
    const entries = await Promise.all(ids.slice(offset, offset + 4).map(async (raw) => {
      const id = positiveId(raw);
      if (!id) throw unavailable();
      const [receipt, lock] = await Promise.all([receiptFor(config, id, send), receiptLock(config, id, send)]);
      if (!receipt || receipt.listId !== config.listId || receipt.senderId !== config.senderId) return null;
      let campaign;
      try {
        campaign = await campaignDetails(config, id, send, true);
      } catch (error) {
        if (error instanceof ProviderFailure && error.status === 404) return historyEntry(receipt, "unavailable");
        // Preserve the receipt and clearly indicate unknown provider status.
        return historyEntry(receipt, lock === "accepted" ? "accepted" : lock === "locked" ? "uncertain" : "unavailable");
      }
      if (!safeIdentity(campaign, receipt, config)) return historyEntry(receipt, "review_required");
      if (campaign.status !== "draft") return historyEntry(receipt, campaign.status);
      if (lock) return historyEntry(receipt, ({ locked: "uncertain", accepted: "accepted", rejected: "rejected", blocked: "review_required" })[lock]);
      return historyEntry(receipt, exactDraft(campaign, receipt, config) ? "draft" : "review_required");
    }));
    result.push(...entries.filter(Boolean));
  }
  return { configured: true, audience: list, campaigns: result };
}

/** Atomic durable one-shot lock. No retry or lock deletion after uncertain provider response. */
export async function sendNewsletterCampaign(config, id, confirmation, send = fetch) {
  const receipt = await receiptFor(config, id, send);
  if (!receipt || receipt.listId !== config.listId || receipt.senderId !== config.senderId
      || confirmation.listId !== config.listId || confirmation.subject !== receipt.subject) {
    throw conflict("Bozza, oggetto o lista non corrispondono alla lettera confermata.");
  }
  const prior = await receiptLock(config, id, send);
  if (prior === "accepted") return { status: "already_submitted", id };
  if (prior === "locked") {
    // Read-only reconciliation; never repeat the provider mutation.
    const current = await campaignDetails(config, id, send).catch(() => null);
    if (safeIdentity(current, receipt, config) && SUBMITTED_STATUSES.has(current.status)) return { status: "already_submitted", id };
    throw uncertain("Esito dell’invio non verificabile. Controlla lo stato su Brevo; non ripetere l’invio.");
  }
  if (prior) throw conflict("Questa bozza non è più inviabile. Verifica lo stato prima di crearne un’altra.");

  const [list, sender, initial] = await mustReadProvider(Promise.all([
    audience(config, send), activeSender(config, send), campaignDetails(config, id, send), activeDoiTemplate(config, send)
  ]));
  if (safeIdentity(initial, receipt, config) && SUBMITTED_STATUSES.has(initial.status)) return { status: "already_submitted", id };
  if (!exactDraft(initial, receipt, config) || sha(sender.email.toLowerCase()) !== receipt.senderDigest) {
    throw conflict("La bozza su Brevo è cambiata. Non verrà inviata.");
  }
  if (!list.subscribers || list.subscribers < 1) throw conflict("La lista è vuota o non è possibile verificare gli iscritti attivi.");

  let lock;
  try {
    lock = await redis(config, ["SET", lockKey(config, id), "locked", "NX"], send);
  } catch {
    throw uncertain("Blocco di sicurezza non verificabile. Nessun invio richiesto; non ripetere questa operazione senza verificare.");
  }
  if (lock !== "OK") {
    const other = await receiptLock(config, id, send);
    if (other === "accepted") return { status: "already_submitted", id };
    if (other === "rejected" || other === "blocked") throw conflict("Questa bozza non è più inviabile.");
    throw uncertain("Un invio è già in corso o non verificabile. Non ripetere.");
  }
  // Re-read after acquiring the lock: no campaign send if content or recipients changed.
  let finalDraft, finalAudience;
  try {
    const final = await Promise.all([campaignDetails(config, id, send), audience(config, send), activeSender(config, send)]);
    [finalDraft, finalAudience] = final;
    if (!exactDraft(finalDraft, receipt, config) || sha(final[2].email.toLowerCase()) !== receipt.senderDigest || !finalAudience.subscribers || finalAudience.subscribers < 1) throw conflict("La bozza o la lista è cambiata. Nessun invio richiesto.");
  } catch {
    await markLock(config, id, "blocked", send);
    throw conflict("Non è stato possibile riconfermare la bozza e la lista. Nessun invio richiesto; non riutilizzare questa bozza.");
  }
  try {
    await brevo(config, "/emailCampaigns/" + id + "/sendNow", { method: "POST", expected: 204, json: false }, send);
    await markLock(config, id, "accepted", send);
    return { status: "accepted", id };
  } catch (error) {
    if (error instanceof ProviderFailure && error.status >= 400 && error.status < 500) {
      await markLock(config, id, "rejected", send);
      throw conflict("Brevo non ha accettato questa richiesta di invio. Controlla lo stato e i crediti prima di procedere; non ripetere.");
    }
    throw uncertain("Esito dell’invio non verificabile. Controlla lo stato su Brevo; non ripetere l’invio.");
  }
}

const SIGNUP_GUARD = [
  "local prior = redis.call('GET', KEYS[1])",
  "if prior == 'accepted' then return 0 end",
  "if prior then return -2 end",
  "local count = tonumber(redis.call('GET', KEYS[2]) or '0')",
  "if count >= tonumber(ARGV[2]) then return -1 end",
  "redis.call('SET', KEYS[1], 'locked', 'EX', ARGV[1])",
  "redis.call('INCR', KEYS[2])",
  "redis.call('EXPIRE', KEYS[2], 3600)",
  "return 1"
].join("\n");

export async function subscribeWithDoi(config, email, send = fetch) {
  // Short-lived keyed anti-abuse digest, not a mailing list or analytics identifier.
  const digest = createHmac("sha256", config.apiKey).update(email).digest("hex");
  const hour = String(Math.floor(Date.now() / 3600000));
  const guardKey = redisKey(config, "signup:" + digest);
  const guard = await redis(config, [
    "EVAL", SIGNUP_GUARD, 2, guardKey, redisKey(config, "signup-hour:" + hour),
    SIGNUP_COOLDOWN, SIGNUP_HOUR_LIMIT
  ], send);
  if (guard === 0) return; // Generic success, no extra confirmation sent or address existence disclosed.
  if (guard === -1 || guard === -2) throw new NewsletterError(429, "Richiesta già ricevuta o troppi tentativi. Riprova più tardi.");
  if (guard !== 1) throw unavailable();
  // Verify selected static list, active sender and actual DOI template before contacting the reader.
  await mustReadProvider(Promise.all([audience(config, send), activeSender(config, send), activeDoiTemplate(config, send)]));
  try {
    await brevo(config, "/contacts/doubleOptinConfirmation", {
      method: "POST", expected: 201, json: false,
      data: { email, includeListIds: [config.listId], templateId: config.templateId,
        redirectionUrl: config.redirectUrl, contactPixelTrackingConsent: false }
    }, send);
    // Keep the 15-minute TTL. Failure leaves the existing cooldown locked.
    await redis(config, ["SET", guardKey, "accepted", "XX", "KEEPTTL"], send).catch(() => {});
  } catch {
    // Do not leak provider's contact lookup responses, and never retry automatically.
    throw new NewsletterError(502, "Non siamo riusciti a richiedere la conferma. Riprova più tardi.");
  }
}

export async function subscribeWithWebhook(config, email, send = fetch) {
  try {
    const response = await send(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(config.token ? { Authorization: "Bearer " + config.token } : {}) },
      body: JSON.stringify({ email, source: "kroinos.newsletter", consentAt: new Date().toISOString() }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000)
    });
    await response.body?.cancel().catch(() => {});
    if (!response.ok && response.status !== 409) throw new Error();
  } catch {
    throw new NewsletterError(502, "Non siamo riusciti a inoltrare la richiesta. Riprova più tardi.");
  }
}
