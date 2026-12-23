"use client";

import Link from "next/link";
import { ArrowRight, Check, Mail } from "lucide-react";
import { useState } from "react";

export default function NewsletterForm({ available = true }) {
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const loading = status === "loading";
  const disabled = !available || loading;

  const submit = async (event) => {
    event.preventDefault();
    if (disabled) return;
    const form = event.currentTarget;
    setStatus("loading");
    setMessage("");
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          consent: formData.get("consent") === "on",
          company: formData.get("company")
        })
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.message || "Iscrizione non riuscita.");

      setStatus("success");
      setMessage(result.confirmationRequired === true
        ? "Controlla la tua casella di posta e conferma l’iscrizione."
        : "Richiesta ricevuta.");
      form.reset();
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error && error.message !== "Failed to fetch" ? error.message : "Non siamo riusciti a inviare la richiesta. Riprova tra poco.");
    }
  };

  return (
    <form onSubmit={submit} className="relative mt-5 min-w-0 text-left" aria-busy={loading}>
      <label htmlFor="newsletter-email" className="block text-xs font-medium text-charcoal/80">Il tuo indirizzo email</label>
      <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row md:flex-col lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <Mail size={18} strokeWidth={1.6} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-charcoal/45" />
          <input
            id="newsletter-email"
            name="email"
            required
            type="email"
            autoComplete="email"
            inputMode="email"
            maxLength={254}
            placeholder="nome@esempio.it"
            disabled={disabled}
            aria-describedby="newsletter-status"
            className="min-h-[54px] w-full min-w-0 rounded-lg border border-[#d1c5ba] bg-[#fbf8f2] pl-11 pr-4 text-sm text-charcoal shadow-sm transition-colors placeholder:text-charcoal/45 focus:border-wine disabled:opacity-65"
          />
        </div>
        <button
          type="submit"
          disabled={disabled}
          className="inline-flex min-h-[54px] shrink-0 items-center justify-center gap-3 rounded-lg bg-burgundy px-5 text-sm font-medium text-cream transition-colors hover:bg-wine disabled:cursor-not-allowed disabled:opacity-55"
        >
          {loading ? "Invio…" : "Iscriviti"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="pointer-events-none absolute left-0 top-0 h-px w-px overflow-hidden opacity-0" aria-hidden="true">
        <label htmlFor="newsletter-company">Azienda</label>
        <input id="newsletter-company" name="company" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-[1.65] text-charcoal/70">
        <input name="consent" required type="checkbox" disabled={disabled} className="mt-0.5 h-[17px] w-[17px] shrink-0 accent-burgundy disabled:cursor-not-allowed" />
        <span>
          Accetto di ricevere le lettere di Kroinos e ho letto l’{" "}
          <Link href="/privacy" className="font-medium text-burgundy underline decoration-burgundy/50 underline-offset-2">informativa privacy</Link>.
        </span>
      </label>

      <div id="newsletter-status" aria-live="polite" className="mt-3 min-h-5">
        {!available ? (
          <p className="flex items-center gap-2 text-xs font-medium leading-5 text-burgundy"><span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-burgundy" />Le iscrizioni sono in preparazione. Torna presto.</p>
        ) : message ? (
          <p className={`flex items-start gap-2 text-xs leading-5 ${status === "success" ? "text-charcoal/80" : "text-burgundy"}`}>
            {status === "success" && <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
            {message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
