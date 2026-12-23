import "server-only";
import { hasAdminSession } from "@/lib/admin-auth";
import { NewsletterError, brevoConfig, signupConfig, unavailable, newsletterSiteOrigin, parseLetter, renderLetter, readNewsletterJson, SIGNUP_BODY_LIMIT, parseSignup } from "@/lib/newsletter-core.mjs";
import { createNewsletterCampaign, newsletterStatus, sendNewsletterCampaign, subscribeWithDoi, subscribeWithWebhook } from "@/lib/newsletter-provider.mjs";
import { sameOriginAnalyticsRequest } from "@/lib/analytics-core.mjs";

export { parseLetter, renderLetter, readNewsletterJson, newsletterSiteOrigin, NewsletterError, createNewsletterCampaign, newsletterStatus, sendNewsletterCampaign };

export function newsletterSignupAvailable() {
  return Boolean(signupConfig());
}

export function requireNewsletterConfig() {
  const config = brevoConfig();
  if (!config) throw unavailable();
  return config;
}

export function newsletterConfig() {
  return brevoConfig();
}

export function newsletterReply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

export function newsletterErrorReply(error) {
  const safe = error instanceof NewsletterError ? error : unavailable();
  return newsletterReply({ error: safe.message, message: safe.message, ...(safe.uncertain ? { uncertain: true } : {}) }, safe.status);
}

export async function requireNewsletterAdmin(request, mutation = false) {
  if (!await hasAdminSession()) throw new NewsletterError(401, "La sessione è scaduta. Accedi di nuovo.");
  if (!mutation) {
    const site = request.headers.get("sec-fetch-site");
    if ((site && site !== "same-origin" && site !== "none")
        || (request.headers.has("origin") && !sameOriginAnalyticsRequest(request))) {
      throw new NewsletterError(403, "Origine della richiesta non valida.");
    }
  }
}

let minute = -1;
let attempts = 0;
function allowSignup() {
  const window = Math.floor(Date.now() / 60000);
  if (minute !== window) { minute = window; attempts = 0; }
  if (attempts >= 30) return false;
  attempts += 1;
  return true;
}

export async function handleSignup(request) {
  const payload = await readNewsletterJson(request, SIGNUP_BODY_LIMIT);
  const input = parseSignup(payload);
  const config = signupConfig();
  if (!config) throw new NewsletterError(503, "Le iscrizioni sono in preparazione. Riprova presto.");
  if (input.honeypot) return { ok: true, confirmationRequired: false, message: "Richiesta ricevuta." };
  if (!allowSignup()) throw new NewsletterError(429, "Troppi tentativi. Riprova più tardi.");
  if (config.mode === "brevo") {
    await subscribeWithDoi(config.config, input.email);
    return { ok: true, confirmationRequired: true, message: "Controlla la tua casella di posta e conferma l’iscrizione." };
  }
  await subscribeWithWebhook(config, input.email);
  return { ok: true, confirmationRequired: false, message: "Richiesta ricevuta." };
}
