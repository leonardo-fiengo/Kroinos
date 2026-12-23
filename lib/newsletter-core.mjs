import { AnalyticsBodyTooLarge, readBoundedAnalyticsJson, sameOriginAnalyticsRequest } from "./analytics-core.mjs";

export const NEWSLETTER_FIELDS = Object.freeze({ subject: 140, preheader: 180, headline: 140, body: 16000, ctaLabel: 80, ctaUrl: 1000 });
export const NEWSLETTER_BODY_LIMIT = 80000;
export const SIGNUP_BODY_LIMIT = 4096;
export const UNSUBSCRIBE = "{{ unsubscribe }}";

export class NewsletterError extends Error {
  constructor(status, message, uncertain = false) {
    super(message);
    this.name = "NewsletterError";
    this.status = status;
    this.uncertain = uncertain;
  }
}

export const invalid = (message = "Dati della lettera non validi.") => new NewsletterError(400, message);
export const unavailable = () => new NewsletterError(503, "Il servizio Lettere non è disponibile al momento.");
export const conflict = (message) => new NewsletterError(409, message);
export const uncertain = (message) => new NewsletterError(502, message, true);

const text = (value) => typeof value === "string" ? value.trim() : "";
const ID_PATTERN = /^[1-9][0-9]{0,14}$/;
export function positiveId(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (!ID_PATTERN.test(String(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function production(env) {
  return env.NODE_ENV === "production" && env.IS_PULL_REQUEST !== "true" && (!env.VERCEL_ENV || env.VERCEL_ENV === "production");
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** No guessed redirect domain. Require actual configured public HTTPS origin. */
export function newsletterSiteOrigin(env = process.env) {
  const configured = text(env.NEXT_PUBLIC_SITE_URL) || text(env.RENDER_EXTERNAL_URL)
    || (text(env.VERCEL_PROJECT_PRODUCTION_URL) ? "https://" + text(env.VERCEL_PROJECT_PRODUCTION_URL) : "");
  const url = httpsUrl(configured);
  if (!url || url.pathname !== "/" || url.search || url.hash || url.port
      || !url.hostname.includes(".") || /^(localhost|example\.(com|org|net))$/.test(url.hostname)
      || /\.(example|invalid|test|localhost)$/.test(url.hostname) || /^[\d.]+$/.test(url.hostname)) return null;
  return url.origin;
}

function redisConfig(env) {
  const primaryUrl = text(env.UPSTASH_REDIS_REST_URL);
  const primaryToken = text(env.UPSTASH_REDIS_REST_TOKEN);
  const [urlValue, token] = primaryUrl || primaryToken
    ? [primaryUrl, primaryToken] : [text(env.KV_REST_API_URL), text(env.KV_REST_API_TOKEN)];
  const url = httpsUrl(urlValue);
  const namespace = text(env.KROINOS_NEWSLETTER_REDIS_NAMESPACE) || "kroinos:letters:v1";
  if (!url || !url.hostname.endsWith(".upstash.io") || url.port || url.pathname !== "/"
      || url.search || url.hash || !token || token.length > 4096 || !/^[a-z0-9][a-z0-9:_-]{0,62}$/.test(namespace)) return null;
  return { url: url.origin, token, namespace };
}

/** A complete production-only Brevo configuration; ambiguous migration fails closed. */
export function brevoConfig(env = process.env) {
  if (!production(env) || env.KROINOS_NEWSLETTER_ENABLED !== "1" || env.KROINOS_NEWSLETTER_PRIVACY_READY !== "1"
      || text(env.NEWSLETTER_WEBHOOK_URL) || text(env.NEWSLETTER_WEBHOOK_TOKEN)) return null;
  const apiKey = text(env.BREVO_API_KEY);
  const listId = positiveId(env.BREVO_LIST_ID);
  const senderId = positiveId(env.BREVO_SENDER_ID);
  const templateId = positiveId(env.BREVO_DOI_TEMPLATE_ID);
  const origin = newsletterSiteOrigin(env);
  const redirect = httpsUrl(text(env.KROINOS_NEWSLETTER_REDIRECT_URL));
  const redis = redisConfig(env);
  if (!apiKey || apiKey.length > 4096 || !listId || !senderId || !templateId || !origin || !redis
      || !redirect || redirect.origin !== origin || redirect.pathname !== "/newsletter" || redirect.search || redirect.hash) return null;
  return { apiKey, listId, senderId, templateId, origin, redirectUrl: redirect.toString(), redis };
}

export function signupConfig(env = process.env) {
  const brevo = brevoConfig(env);
  if (brevo) return { mode: "brevo", config: brevo };
  // No fallback during a partial/ambiguous Brevo migration; webhook remains legacy-only.
  if (!production(env) || env.KROINOS_NEWSLETTER_ENABLED === "1") return null;
  const url = httpsUrl(text(env.NEWSLETTER_WEBHOOK_URL));
  if (!url || url.hash || url.port || !url.hostname.includes(".")) return null;
  return { mode: "webhook", url: url.toString(), token: text(env.NEWSLETTER_WEBHOOK_TOKEN) };
}

function exactKeys(value, keys) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)));
}

const templateSyntax = /[{}]|\[[A-Z_]{2,}\]/;
const control = /[\x00-\x1f\x7f]/;
const bodyControl = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

export function parseLetter(payload, origin) {
  const keys = Object.keys(NEWSLETTER_FIELDS);
  if (!exactKeys(payload, keys)) throw invalid();
  const result = {};
  for (const [key, max] of Object.entries(NEWSLETTER_FIELDS)) {
    const raw = payload[key];
    if (typeof raw !== "string" || raw.length > max || templateSyntax.test(raw)
        || (key === "body" ? bodyControl.test(raw) : control.test(raw))) {
      throw invalid("Controlla lunghezza e caratteri della lettera. I codici dei modelli non sono supportati.");
    }
    result[key] = raw.replace(/\r\n?/g, "\n").trim();
  }
  if (!result.subject || !result.headline || !result.body) throw invalid("Oggetto, titolo e testo sono obbligatori.");
  if (Boolean(result.ctaLabel) !== Boolean(result.ctaUrl)) throw invalid("Compila entrambi i campi del collegamento o lasciali vuoti.");
  if (result.ctaUrl) {
    const url = httpsUrl(result.ctaUrl);
    const allowedPath = /^(?:\/|\/(?:about|articles|canteen|newsletter|privacy|regions)|\/(?:article|regions)\/[a-z0-9]+(?:-[a-z0-9]+)*)$/;
    if (!origin || !url || url.origin !== origin || url.search || url.hash || !allowedPath.test(url.pathname)
        || !result.ctaUrl.startsWith(origin + "/")) {
      throw invalid("Usa un collegamento HTTPS a una pagina pubblica di Kroinos, senza parametri di tracciamento.");
    }
    result.ctaUrl = url.toString();
  }
  return result;
}

export function parseSendConfirmation(payload) {
  if (!exactKeys(payload, ["confirm", "subject", "listId"]) || payload.confirm !== true
      || typeof payload.subject !== "string" || !payload.subject || payload.subject.length > NEWSLETTER_FIELDS.subject
      || control.test(payload.subject) || templateSyntax.test(payload.subject)
      || typeof payload.listId !== "number" || positiveId(payload.listId) !== payload.listId) {
    throw invalid("Conferma esplicitamente l’oggetto e la lista destinatari.");
  }
  return { subject: payload.subject, listId: payload.listId };
}

export function escapeEmailHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

/** Identical HTML for the preview and provider draft; editor fields are literal text only. */
export function renderLetter(letter) {
  const e = escapeEmailHtml;
  const paragraphs = letter.body.split(/\n\s*\n/).map((paragraph) => '<p style="font:16px/1.75 Georgia,serif;color:#403b36;margin:0 0 24px">' + e(paragraph).replace(/\n/g, "<br>") + "</p>").join("");
  const cta = letter.ctaLabel ? '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:30px 0"><tr><td bgcolor="#742f3c" style="border-radius:8px;"><a href="' + e(letter.ctaUrl) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:15px 25px;color:#ffffff;text-decoration:none;font:bold 14px Arial,sans-serif;">' + e(letter.ctaLabel) + ' &nbsp; →</a></td></tr></table>' : "";
  return '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + e(letter.subject) + '</title></head>'
    + '<body style="margin:0;padding:0;background:#f4f2ee;color:#2d2925"><div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">' + e(letter.preheader) + '</div>'
    + '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f2ee;padding:24px 12px;"><tr><td align="center">'
    + '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#fffdf9;border:1px solid #e8e1d8;"><tr><td style="padding:30px 32px 26px;border-bottom:1px solid #e8e1d8;text-align:center;">'
    + '<div style="font:36px Georgia,serif;letter-spacing:-1px;color:#25211e">Kroinos<span style="color:#742f3c">.</span></div><div style="font:10px/1.6 Arial,sans-serif;letter-spacing:3px;color:#742f3c;text-transform:uppercase;margin-top:8px">Le lettere</div></td></tr>'
    + '<tr><td style="padding:40px 32px 26px;"><h1 style="font:normal 36px/1.15 Georgia,serif;letter-spacing:-.7px;color:#25211e;margin:0 0 30px">' + e(letter.headline) + '</h1>' + paragraphs + cta + '</td></tr>'
    + '<tr><td style="padding:24px 32px;border-top:1px solid #e8e1d8;font:12px/1.7 Arial,sans-serif;color:#77716a;">Ricevi questa lettera perché hai scelto di ricevere le notizie di Kroinos.<br>'
    + '<a href="' + UNSUBSCRIBE + '" target="_blank" rel="noopener noreferrer" style="color:#742f3c;text-decoration:underline">Annulla l’iscrizione</a></td></tr></table></td></tr></table></body></html>';
}

export function parseSignup(payload) {
  if (!exactKeys(payload, ["email", "consent", "company"]) || typeof payload.email !== "string"
      || typeof payload.company !== "string" || payload.company.length > 254 || payload.email.length > 254) throw invalid("Richiesta non valida.");
  if (payload.company.trim()) return { honeypot: true };
  const email = payload.email.trim().toLowerCase();
  if (payload.consent !== true || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || control.test(email) || email.includes("<") || email.includes(">") || email.includes(",") || email.includes(";")) {
    throw invalid("Controlla l’indirizzo email e il consenso privacy.");
  }
  return { email };
}

export async function readNewsletterJson(request, maxBytes = NEWSLETTER_BODY_LIMIT) {
  if (!sameOriginAnalyticsRequest(request)) throw new NewsletterError(403, "Origine della richiesta non valida.");
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(request.headers.get("content-type") || "")) {
    throw new NewsletterError(415, "Formato della richiesta non valido.");
  }
  try {
    return await readBoundedAnalyticsJson(request, maxBytes);
  } catch (error) {
    if (error instanceof AnalyticsBodyTooLarge) throw new NewsletterError(413, "La richiesta è troppo grande.");
    throw invalid("Richiesta non valida.");
  }
}
