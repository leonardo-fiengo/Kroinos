"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { PUBLIC_STATIC_PATHS } from "@/lib/analytics-routes.mjs";

function optedOut() {
  const values = [navigator.doNotTrack, navigator.msDoNotTrack, window.doNotTrack];
  return navigator.globalPrivacyControl === true || values.some((value) => value === "1" || value === "yes");
}

function visible() {
  return document.visibilityState === "visible" && !document.prerendering;
}

async function sendEvent(type, path) {
  try {
    const response = await fetch("/api/analytics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Existing admin-auth cookie, if present, lets the server exclude admin traffic.
      // No new cookie, visitor identifier or session is created.
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      keepalive: true,
      body: JSON.stringify({ type, path })
    });
    return response.status === 202;
  } catch {
    // Metrics never interrupt reading and are not retried.
    return false;
  }
}

/**
 * No DOM output, no storage, no user identifiers. Static routes are observed from
 * the layout; dynamic routes mount this component only after a real page resolved.
 */
export default function PublicAnalytics({ path = null, article = false }) {
  const pathname = usePathname();
  const canonicalPath = path
    ? (pathname === path ? path : null)
    : (PUBLIC_STATIC_PATHS.has(pathname) ? pathname : null);
  const current = useRef(null);

  useEffect(() => {
    if (!canonicalPath) {
      current.current = null;
      return;
    }
    if (current.current?.path !== canonicalPath) {
      current.current = { path: canonicalPath, viewPromise: null, accepted: false, midpoint: false, engagedSent: false };
    }
    const state = current.current;
    let active = true;
    const valid = () => active && current.current === state && !optedOut() && visible();

    const sendEngagement = () => {
      if (!article || !valid() || !state.midpoint || !state.accepted || state.engagedSent) return;
      state.engagedSent = true;
      void sendEvent("engaged", canonicalPath);
    };

    let observingPromise = false;
    const sendView = () => {
      if (!valid()) return;
      if (!state.viewPromise) state.viewPromise = sendEvent("view", canonicalPath);
      if (!observingPromise) {
        observingPromise = true;
        // A stored promise survives React Strict Mode's effect setup/cleanup cycle.
        state.viewPromise.then((accepted) => {
          if (!active || current.current !== state) return;
          state.accepted = accepted;
          sendEngagement();
        });
      }
      sendEngagement();
    };

    const evaluateScroll = () => {
      if (!article || !valid() || state.midpoint || window.scrollY <= 0) return;
      const body = document.querySelector("[data-kroinos-article-body]");
      if (!body) return;
      const rect = body.getBoundingClientRect();
      // Require a scroll event, a substantial content body and its midpoint having
      // entered the viewport. This is a coarse engagement signal, not proof of reading.
      if (rect.height < window.innerHeight / 2 || rect.bottom <= 0
        || rect.top >= window.innerHeight || rect.top + rect.height / 2 > window.innerHeight) return;
      state.midpoint = true;
      sendEngagement();
    };

    sendView();
    document.addEventListener("visibilitychange", sendView);
    document.addEventListener("prerenderingchange", sendView);
    window.addEventListener("pageshow", sendView);
    if (article) window.addEventListener("scroll", evaluateScroll, { passive: true });

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", sendView);
      document.removeEventListener("prerenderingchange", sendView);
      window.removeEventListener("pageshow", sendView);
      if (article) window.removeEventListener("scroll", evaluateScroll);
    };
  }, [canonicalPath, article]);

  return null;
}
