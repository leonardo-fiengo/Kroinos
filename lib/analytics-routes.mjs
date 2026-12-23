/** Canonical public HTML routes; no query, fragment, legacy alias, admin or 404. */
export const PUBLIC_STATIC_PATHS = new Set([
  "/", "/about", "/articles", "/canteen", "/newsletter", "/privacy", "/regions"
]);

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validArticleSlug(slug) {
  return typeof slug === "string" && slug.length > 0 && slug.length <= 90 && SLUG.test(slug);
}

export function classifyAnalyticsPath(path, regionIds) {
  if (typeof path !== "string" || path.length > 100) return null;
  if (PUBLIC_STATIC_PATHS.has(path)) return { kind: "page" };
  if (path.startsWith("/article/")) {
    const slug = path.slice("/article/".length);
    return validArticleSlug(slug) ? { kind: "article", slug } : null;
  }
  if (path.startsWith("/regions/") && regionIds.has(path.slice("/regions/".length))) {
    return { kind: "page" };
  }
  return null;
}
