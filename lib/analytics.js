import "server-only";
import { getArticles } from "@/lib/article-store";
import { regions } from "@/lib/data";
import { analyticsConfig, parseAnalyticsEvent, readAnalyticsReport, recordAnalyticsEvent } from "@/lib/analytics-core.mjs";

const regionIds = new Set(regions.map((region) => region.id));
const ARTICLE_CACHE_MS = 15000;
let slugCache = null;
let loadingSlugs = null;

// The public ingestion endpoint does not fetch the editorial store on every scroll/view.
async function currentArticleSlugs() {
  const now = Date.now();
  if (slugCache && now < slugCache.expires) return slugCache.slugs;
  if (!loadingSlugs) {
    loadingSlugs = getArticles()
      .then((articles) => {
        const slugs = new Set(articles.map((article) => article.slug));
        slugCache = { slugs, expires: Date.now() + ARTICLE_CACHE_MS };
        return slugs;
      })
      .finally(() => { loadingSlugs = null; });
  }
  return loadingSlugs;
}

/** A coarse worker-wide guard, not a fingerprint or per-user limit. */
let currentMinute = -1;
let attemptsThisMinute = 0;
export function allowAnalyticsRequest() {
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== currentMinute) {
    currentMinute = minute;
    attemptsThisMinute = 0;
  }
  if (attemptsThisMinute >= 300) return false;
  attemptsThisMinute += 1;
  return true;
}

export function analyticsEnabled() {
  return Boolean(analyticsConfig());
}

export function classifyEvent(payload) {
  return parseAnalyticsEvent(payload, regionIds);
}

export async function acceptAnalyticsEvent(event) {
  const config = analyticsConfig();
  if (!config) return "disabled";
  if (event.kind === "article" && !(await currentArticleSlugs()).has(event.slug)) return "unknown";
  return await recordAnalyticsEvent(config, event) ? "accepted" : "limit";
}

export async function analyticsReport(days) {
  const config = analyticsConfig();
  const slugs = config ? (await getArticles()).map((article) => article.slug) : [];
  return readAnalyticsReport(config, days, slugs);
}
