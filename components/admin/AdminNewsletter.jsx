"use client";

import { ArrowUpRight, CheckCircle2, CircleAlert, Eye, FileText, Mail, Monitor, Plus, RefreshCw, Save, Send, Smartphone, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./AdminNewsletter.module.css";

const STORAGE_KEY = "kroinos-lettere-draft-v1";
const FIELDS = { subject: 140, preheader: 180, headline: 140, body: 16000, ctaLabel: 80, ctaUrl: 1000 };
const EMPTY_DRAFT = Object.fromEntries(Object.keys(FIELDS).map((field) => [field, ""]));
const ALLOWED_PENDING = new Set(["draft", "submitting", "accepted", "already_submitted", "uncertain", "blocked"]);

function cleanDraft(value) {
  return Object.fromEntries(Object.entries(FIELDS).map(([field, limit]) => [field, typeof value?.[field] === "string" ? value[field].slice(0, limit) : ""]));
}

function snapshotOf(draft) {
  return JSON.stringify(Object.fromEntries(Object.keys(FIELDS).map((field) => [field, draft[field].trim()])));
}

function validAudience(value) {
  return value && typeof value.name === "string" && value.name.trim() && Number.isSafeInteger(value.listId) && value.listId > 0
    && (value.subscribers === null || (Number.isSafeInteger(value.subscribers) && value.subscribers >= 0));
}

function validPending(value) {
  return value && Number.isSafeInteger(value.id) && value.id > 0 && typeof value.subject === "string" && validAudience(value.audience)
    && typeof value.snapshot === "string" && value.snapshot.length <= 120000 && ALLOWED_PENDING.has(value.status);
}

function readLocal() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { draft: { ...EMPTY_DRAFT }, pending: null, status: "Bozza privata" };
    const value = JSON.parse(raw);
    const pending = validPending(value?.pending) ? { ...value.pending, status: value.pending.status === "submitting" ? "uncertain" : value.pending.status } : null;
    return { draft: cleanDraft(value?.draft), pending, status: "Bozza recuperata da questo browser" };
  } catch {
    return { draft: { ...EMPTY_DRAFT }, pending: null, status: "Archivio locale non disponibile" };
  }
}

function writeLocal(draft, pending) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ draft: cleanDraft(draft), pending }));
    return true;
  } catch { return false; }
}

function draftProblem(draft) {
  if (!draft.subject.trim() || !draft.headline.trim() || !draft.body.trim()) return "Inserisci oggetto, titolo e testo della lettera.";
  if (Boolean(draft.ctaLabel.trim()) !== Boolean(draft.ctaUrl.trim())) return "Per il pulsante, indica sia il testo sia il collegamento.";
  if (draft.ctaUrl.trim()) {
    try {
      const url = new URL(draft.ctaUrl.trim());
      if (url.protocol !== "https:" || url.username || url.password) return "Il collegamento deve essere HTTPS sul sito di Kroinos.";
    } catch { return "Inserisci un collegamento HTTPS valido."; }
  }
  return "";
}

function previewDocument(html) {
  // The server produces escaped email HTML. The preview is additionally isolated and
  // intentionally has no live links, external requests, scripts or form submission.
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  content.querySelectorAll("script,iframe,frame,frameset,object,embed,base,link,meta[http-equiv],form,svg,math").forEach((node) => node.remove());
  for (const element of content.querySelectorAll("*")) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on") || ["href", "xlink:href", "src", "srcset", "action", "formaction", "target", "ping", "download", "poster", "data", "background"].includes(name)) {
        if (element.tagName === "IMG" && name === "src" && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(attribute.value)) continue;
        element.removeAttribute(attribute.name);
      }
    }
  }
  const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; navigate-to 'none'";
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"></head><body style="margin:0">${template.innerHTML}</body></html>`;
}

async function parseResponse(response) {
  if (response.status === 401) {
    // Existing admin session has ended. A pending send is never retried automatically.
    window.location.reload();
    throw new Error("Sessione terminata.");
  }
  return response.json().catch(() => ({}));
}

function providerMessage(result, fallback) {
  return typeof result?.error === "string" && result.error.length < 400 ? result.error : fallback;
}

function formatCount(subscribers) {
  return subscribers === null ? "Numero non disponibile" : `${new Intl.NumberFormat("it-IT").format(subscribers)} ${subscribers === 1 ? "iscritto" : "iscritti"}`;
}

function statusLabel(status) {
  const values = { draft: "Bozza", sent: "Inviata dal provider", queued: "In coda", inprocess: "In elaborazione", scheduled: "Programmata", suspended: "Sospesa", archived: "Archiviata", accepted: "Invio richiesto", rejected: "Rifiutata", review_required: "Da rivedere", uncertain: "Esito non verificato", unavailable: "Stato non disponibile" };
  return values[String(status).toLowerCase()] || (typeof status === "string" ? status : "Stato non disponibile");
}

function Field({ name, label, value, onChange, hint, placeholder, type = "text", required = false, multiline = false, disabled = false, className = "" }) {
  const id = `lettere-${name}`;
  const common = { id, value, onChange: (event) => onChange(name, event.target.value), maxLength: FIELDS[name], placeholder, required, disabled, "aria-label": label, "aria-describedby": hint ? `${id}-hint` : undefined };
  return <div className={`${styles.field} ${className}`}><label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>{multiline ? <textarea {...common} rows={name === "body" ? 11 : 2}/> : <input {...common} type={type}/>}<div className={styles.fieldHint}>{hint && <span id={`${id}-hint`}>{hint}</span>}<span>{value.length}/{FIELDS[name]}</span></div></div>;
}

function ProviderBanner({ status, report, onRefresh }) {
  const ready = status === "ready" && report?.configured && validAudience(report.audience);
  return <section className={`${styles.provider} ${ready ? styles.providerReady : ""}`} aria-live="polite">
    <div className={styles.providerIcon}>{ready ? <Users size={20} strokeWidth={1.6}/> : status === "loading" ? <RefreshCw size={19}/> : <CircleAlert size={20} strokeWidth={1.6}/>}</div>
    <div className={styles.providerText}>
      <strong>{ready ? report.audience.name : status === "loading" ? "Verifica degli iscritti…" : status === "unconfigured" ? "Invio non configurato" : "Servizio newsletter non disponibile"}</strong>
      <p>{ready ? `${formatCount(report.audience.subscribers)} · Lista autorizzata per le lettere` : status === "loading" ? "Controllo lo stato del servizio." : status === "unconfigured" ? "Puoi scrivere e vedere l’anteprima. Configura Brevo sul server prima di poter inviare." : "Non risultano dati verificati. Riprovare il controllo non avvia alcun invio."}</p>
    </div>
    <button className={styles.refreshButton} type="button" onClick={onRefresh} disabled={status === "loading"} aria-label="Aggiorna stato newsletter" title="Aggiorna stato"><RefreshCw size={16}/></button>
  </section>;
}

export default function AdminNewsletter() {
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT });
  const [pending, setPending] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [localStatus, setLocalStatus] = useState("Bozza privata");
  const [provider, setProvider] = useState({ state: "loading", report: null });
  const [preview, setPreview] = useState(null);
  const [viewport, setViewport] = useState("desktop");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const [freshCampaignId, setFreshCampaignId] = useState(null);
  const [review, setReview] = useState(false);
  const [newLetter, setNewLetter] = useState(false);
  const operation = useRef("");
  const reviewRef = useRef(null);
  const refreshSequence = useRef(0);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const value = readLocal();
      setDraft(value.draft); setPending(value.pending); setLocalStatus(value.status); setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function initialLoad() {
      try {
        const response = await fetch("/api/admin/newsletter", { cache: "no-store", signal: controller.signal });
        const result = await parseResponse(response);
        if (!response.ok || typeof result.configured !== "boolean" || (result.configured && !validAudience(result.audience))) throw new Error("unavailable");
        if (active) setProvider({ state: result.configured ? "ready" : "unconfigured", report: result });
      } catch (error) { if (active && error.name !== "AbortError") setProvider({ state: "error", report: null }); }
    }
    initialLoad();
    return () => { active = false; controller.abort(); };
  }, []);

  const dialogOpen = review || newLetter;
  useEffect(() => {
    if (!dialogOpen) return undefined;
    const dialog = reviewRef.current;
    const previous = document.activeElement;
    const focusable = () => [...(dialog?.querySelectorAll("button:not(:disabled)") || [])];
    focusable()[0]?.focus();
    function keydown(event) {
      if (event.key === "Escape" && operation.current !== "send") { setReview(false); setNewLetter(false); return; }
      if (event.key !== "Tab") return;
      const available = focusable();
      if (!available.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === available[0]) { event.preventDefault(); available.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === available.at(-1)) { event.preventDefault(); available[0]?.focus(); }
    }
    dialog?.addEventListener("keydown", keydown);
    return () => { dialog?.removeEventListener("keydown", keydown); previous?.focus?.(); };
  }, [dialogOpen]);

  function persist(nextDraft, nextPending) {
    const saved = writeLocal(nextDraft, nextPending);
    setLocalStatus(saved ? "Bozza salvata in questo browser" : "Bozza non salvata sul dispositivo");
    return saved;
  }

  function changeField(name, value) {
    const next = { ...draft, [name]: value.slice(0, FIELDS[name]) };
    setDraft(next); persist(next, pending);
  }

  function save() {
    const saved = persist(draft, pending);
    setNotice({ type: saved ? "info" : "error", text: saved ? "Bozza salvata qui. Non è stata creata né inviata alcuna campagna." : "Impossibile salvare sul dispositivo. Verifica lo spazio disponibile e non chiudere la pagina." });
  }

  async function refreshProvider() {
    const sequence = ++refreshSequence.current;
    setProvider({ state: "loading", report: null });
    try {
      const response = await fetch("/api/admin/newsletter", { cache: "no-store" });
      const result = await parseResponse(response);
      if (!response.ok || typeof result.configured !== "boolean" || (result.configured && !validAudience(result.audience))) throw new Error("unavailable");
      if (sequence === refreshSequence.current) setProvider({ state: result.configured ? "ready" : "unconfigured", report: result });
    } catch { if (sequence === refreshSequence.current) setProvider({ state: "error", report: null }); }
  }

  function begin(kind) {
    if (operation.current) return false;
    operation.current = kind; setBusy(kind); setNotice(null); return true;
  }
  function finish() { operation.current = ""; setBusy(""); }

  const snapshot = snapshotOf(draft);
  const problem = draftProblem(draft);
  const latestPreview = Boolean(preview && preview.snapshot === snapshot);
  const ready = provider.state === "ready" && provider.report?.configured && validAudience(provider.report.audience);
  const audience = ready ? provider.report.audience : null;
  const campaigns = Array.isArray(provider.report?.campaigns) ? provider.report.campaigns : null;
  const exactHistoryCampaign = campaigns?.find((item) => pending && item.id === pending.id && item.subject === pending.subject);
  const matchingAudience = Boolean(audience && pending && audience.listId === pending.audience.listId && audience.name === pending.audience.name);
  const sameCampaignContent = pending?.snapshot === snapshot;
  const verifiedDraft = pending?.status === "draft" && (exactHistoryCampaign ? String(exactHistoryCampaign.status).toLowerCase() === "draft" : freshCampaignId === pending.id);
  const tooLate = pending?.status === "uncertain" || pending?.status === "submitting";
  const providerConfirmsSubmitted = tooLate && ["sent", "queued", "inprocess", "scheduled", "accepted"].includes(String(exactHistoryCampaign?.status).toLowerCase());
  const unresolvedSend = tooLate && !providerConfirmsSubmitted;
  const canPrepare = hydrated && ready && audience.subscribers !== 0 && !problem && latestPreview && !busy && !unresolvedSend && !(sameCampaignContent && pending && ["draft","accepted","already_submitted","submitting","uncertain"].includes(pending.status));
  const canReview = hydrated && ready && Number.isSafeInteger(audience.subscribers) && audience.subscribers > 0 && !busy && latestPreview && sameCampaignContent && verifiedDraft && matchingAudience;

  async function generatePreview() {
    if (problem || !hydrated || !begin("preview")) return;
    try {
      const response = await fetch("/api/admin/newsletter/preview", { method:"POST", headers:{ "Content-Type":"application/json" }, body:snapshot });
      const result = await parseResponse(response);
      if (!response.ok || typeof result.html !== "string" || result.html.length > 200000) throw new Error(providerMessage(result, "Anteprima non disponibile."));
      setPreview({ snapshot, html: previewDocument(result.html) });
      setNotice({type:"info",text:"Anteprima generata. Nessuna campagna è stata creata o inviata."});
    } catch (error) { setNotice({type:"error",text:error.message || "Non è stato possibile generare l’anteprima."}); }
    finally { finish(); }
  }

  async function prepareCampaign() {
    if (!canPrepare || !begin("create")) return;
    try {
      const response = await fetch("/api/admin/newsletter/campaigns", { method:"POST", headers:{ "Content-Type":"application/json" }, body:snapshot });
      const result = await parseResponse(response);
      if (!response.ok || result.status !== "draft" || !Number.isSafeInteger(result.id) || result.id <= 0 || !validAudience(result.audience) || result.subject !== draft.subject.trim() || result.audience.listId !== audience.listId || result.audience.name !== audience.name) throw new Error(providerMessage(result, "Creazione non verificata. Aggiorna la cronologia prima di riprovare."));
      const next = { id:result.id, subject:result.subject, audience:result.audience, snapshot, status:"draft" };
      setPending(next); setFreshCampaignId(next.id); persist(draft,next);
      setNotice({type:"info",text:"Campagna preparata come bozza. Non è stata inviata."});
      await refreshProvider();
    } catch (error) { setNotice({type:"error",text:error.message || "Creazione non verificata. Controlla la cronologia, senza ripetere automaticamente la richiesta."}); }
    finally { finish(); }
  }

  async function sendCampaign() {
    if (!review || !canReview || !begin("send")) return;
    const attempt = { ...pending, status: "submitting" };
    if (!persist(draft, attempt)) {
      setNotice({type:"error",text:"Impossibile registrare il tentativo nel browser. Nessuna richiesta di invio è partita."});
      setReview(false); finish(); return;
    }
    setPending(attempt);
    try {
      const response = await fetch(`/api/admin/newsletter/campaigns/${pending.id}/send`, { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({confirm:true,subject:pending.subject,listId:pending.audience.listId}) });
      const result = await parseResponse(response);
      if (response.ok && ["accepted","already_submitted"].includes(result.status) && result.id === pending.id) {
        const next = { ...pending,status:result.status };
        setPending(next); persist(draft,next);
        setNotice({type:"info",text:result.status === "accepted" ? "Richiesta di invio accettata dal provider. Questo non conferma la consegna ai destinatari." : "Richiesta già registrata. Non è stato avviato un secondo invio."});
      } else {
        const definitive = response.status === 409 && !result.uncertain;
        const next = { ...pending,status:definitive ? "blocked" : "uncertain" };
        setPending(next); persist(draft,next);
        setNotice({type:"error",text:definitive ? providerMessage(result,"Invio bloccato: verifica di nuovo lista e campagna.") : "Esito dell’invio non verificato. Non ripetere la richiesta. Controlla lo stato in Brevo prima di procedere."});
      }
    } catch {
      const next = { ...pending,status:"uncertain" };
      setPending(next); persist(draft,next);
      setNotice({type:"error",text:"Esito dell’invio non verificato. Non ripetere la richiesta. Controlla lo stato in Brevo prima di procedere."});
    } finally { setReview(false); finish(); await refreshProvider(); }
  }

  function startNew() {
    if (unresolvedSend || busy) return;
    const next = { ...EMPTY_DRAFT };
    if (!persist(next,null)) { setNotice({type:"error",text:"Impossibile salvare una nuova bozza sul dispositivo."}); setNewLetter(false); return; }
    setDraft(next);setPending(null);setPreview(null);setFreshCampaignId(null);setNewLetter(false);setNotice(null);
  }

  return <section className={styles.workspace}>
    <div className={styles.hero}><div><p className={styles.eyebrow}>Workspace / Lettere</p><h1>Le tue lettere.</h1><p>Scrivi una lettera dalla redazione e condividila con gli iscritti.</p></div><div className={styles.heroActions}><span className={styles.localStatus}><i className={localStatus.includes("non") ? styles.localError : ""}/>{localStatus}</span><button type="button" className={styles.secondary} onClick={() => setNewLetter(true)} disabled={!hydrated || Boolean(busy) || unresolvedSend}><Plus size={16}/> Nuova lettera</button><button type="button" className={styles.primary} onClick={save} disabled={!hydrated || Boolean(busy)}><Save size={16}/> Salva bozza</button></div></div>
    <ProviderBanner status={provider.state} report={provider.report} onRefresh={refreshProvider}/>
    {notice && <div role={notice.type === "error" ? "alert" : "status"} className={`${styles.notice} ${notice.type === "error" ? styles.error : ""}`}>{notice.text}<button type="button" aria-label="Chiudi avviso" onClick={() => setNotice(null)}><X size={15}/></button></div>}
    <div className={styles.layout}>
      <section className={styles.compose}>
        <div className={styles.cardHead}><div className={styles.sectionIcon}><FileText size={18} strokeWidth={1.7}/></div><div><h2>Composizione</h2><p>Bozza privata, non pubblicata.</p></div></div>
        <div className={styles.fields}>
          <div className={styles.inboxFields}>
            <Field name="subject" label="Oggetto" value={draft.subject} onChange={changeField} required placeholder="Il titolo che appare nella posta" disabled={!hydrated || Boolean(busy) || dialogOpen}/>
            <Field name="preheader" label="Preheader" value={draft.preheader} onChange={changeField} hint="Breve testo mostrato accanto all’oggetto." placeholder="Un’anticipazione della lettera" disabled={!hydrated || Boolean(busy) || dialogOpen}/>
          </div>
          <div className={styles.manuscript}>
            <div className={styles.manuscriptMark}><span/> TESTO DELLA LETTERA</div>
            <Field name="headline" label="Titolo" value={draft.headline} onChange={changeField} required disabled={!hydrated || Boolean(busy) || dialogOpen} placeholder="Una storia da raccontare…" className={styles.headlineField}/>
            <Field name="body" label="Testo" value={draft.body} onChange={changeField} required multiline disabled={!hydrated || Boolean(busy) || dialogOpen} hint="Scrivi i paragrafi su righe separate. Il modello impaginerà il testo." placeholder={"Caro lettore,\n\nInizia qui la tua lettera…"} className={styles.bodyField}/>
          </div>
          <details className={styles.cta}><summary>Collegamento all’articolo <span>Facoltativo</span></summary><div className={styles.ctaFields}><Field name="ctaLabel" label="Testo del pulsante" value={draft.ctaLabel} onChange={changeField} placeholder="Leggi la storia" disabled={!hydrated || Boolean(busy) || dialogOpen}/><Field name="ctaUrl" label="Collegamento" value={draft.ctaUrl} onChange={changeField} type="url" hint="Solo indirizzi HTTPS del sito Kroinos." placeholder="https://…/article/…" disabled={!hydrated || Boolean(busy) || dialogOpen}/></div></details>
        </div>
      </section>
      <aside className={styles.previewColumn}>
        <section className={styles.previewCard}>
          <div className={styles.previewHead}><div><h2>Anteprima</h2><p>Il modello effettivo della lettera.</p></div><div className={styles.viewSwitch} role="group" aria-label="Formato anteprima"><button type="button" aria-label="Anteprima desktop" aria-pressed={viewport==="desktop"} onClick={() => setViewport("desktop")}><Monitor size={17}/></button><button type="button" aria-label="Anteprima telefono" aria-pressed={viewport==="mobile"} onClick={() => setViewport("mobile")}><Smartphone size={17}/></button></div></div>
          {preview && <div className={styles.previewInbox}><span>OGGETTO</span><strong>{JSON.parse(preview.snapshot).subject}</strong><p>{JSON.parse(preview.snapshot).preheader || "Nessun preheader"}</p></div>}
          {preview && !latestPreview && <p className={styles.previewStale}>La bozza è cambiata. Aggiorna l’anteprima prima di preparare la campagna.</p>}
          <div className={styles.previewStage}>
            {preview ? <div className={`${styles.frameShell} ${viewport==="mobile" ? styles.frameMobile : ""}`}><iframe title="Anteprima isolata della lettera" sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html}/></div> : <div className={styles.previewEmpty}><div><Mail size={28} strokeWidth={1.5}/></div><h3>La lettera, come la riceveranno.</h3><p>Compila oggetto, titolo e testo, poi genera l’anteprima. Non sarà inviato nulla.</p></div>}
          </div>
          <div className={styles.previewFooter}><span>{problem || (latestPreview ? "Anteprima aggiornata" : "Pronta per l’anteprima")}</span><button type="button" className={styles.secondary} onClick={generatePreview} disabled={!hydrated || Boolean(problem) || Boolean(busy)}><Eye size={16}/>{busy==="preview" ? "Genero…" : preview ? "Aggiorna anteprima" : "Genera anteprima"}</button></div>
        </section>

        <section className={styles.sendCard}>
          <div className={styles.cardHead}><div className={styles.sectionIcon}><Send size={18} strokeWidth={1.7}/></div><div><h2>Pubblicazione</h2><p>Prima una bozza su Brevo. Poi l’invio, solo dopo conferma.</p></div></div>
          <div className={styles.sendBody}>
            {pending && <div className={styles.receipt} role="status"><strong>Campagna #{pending.id} · {pending.status === "draft" ? "Bozza preparata" : providerConfirmsSubmitted ? statusLabel(exactHistoryCampaign.status) : pending.status === "accepted" ? "Invio richiesto" : pending.status === "already_submitted" ? "Richiesta già registrata" : pending.status === "blocked" ? "Invio bloccato" : "Esito da verificare"}</strong><p>{pending.subject}</p>{!sameCampaignContent && pending.status === "draft" && <small>Il testo è cambiato: questa campagna conserva la versione precedente.</small>}{sameCampaignContent && pending.status === "draft" && !verifiedDraft && <small>Aggiorna lo stato per verificare la bozza prima dell’invio.</small>}{unresolvedSend && <small>Non inviare di nuovo. Verifica lo stato in Brevo; nessun tentativo automatico.</small>}</div>}
            {ready && audience.subscribers === 0 && <p className={styles.sendHint}>La lista degli iscritti è vuota: invio disabilitato.</p>}
            {ready && audience.subscribers === null && <p className={styles.sendHint}>Il numero degli iscritti attivi non è verificabile: invio disabilitato.</p>}
            {!latestPreview && <p className={styles.sendHint}>Genera un’anteprima aggiornata per iniziare.</p>}
            <div className={styles.sendActions}><button type="button" className={styles.secondary} onClick={prepareCampaign} disabled={!canPrepare}>{busy==="create" ? "Preparo…" : "Prepara campagna"}<ArrowUpRight size={15}/></button><button type="button" className={styles.primary} onClick={() => setReview(true)} disabled={!canReview}><Send size={15}/> Rivedi invio</button></div>
          </div>
        </section>
      </aside>
    </div>
    <section className={styles.history}><div className={styles.historyHead}><div><h2>Cronologia campagne</h2><p>Stati restituiti dal provider, non consegne individuali.</p></div><button type="button" className={styles.secondary} disabled={provider.state === "loading"} onClick={refreshProvider}><RefreshCw size={15}/> Aggiorna</button></div>
      {ready && campaigns ? campaigns.length ? <div className={styles.tableWrap}><table><thead><tr><th>Oggetto</th><th>Stato</th><th>Creazione</th></tr></thead><tbody>{campaigns.map((campaign) => <tr key={campaign.id}><td><strong>{campaign.subject || campaign.name || `Campagna #${campaign.id}`}</strong><span>#{campaign.id}</span></td><td>{statusLabel(campaign.status)}</td><td>{campaign.createdAt && Number.isFinite(Date.parse(campaign.createdAt)) ? new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeZone:"Europe/Rome"}).format(new Date(campaign.createdAt)) : "—"}</td></tr>)}</tbody></table></div> : <p className={styles.historyEmpty}>Non ci sono ancora campagne nella cronologia.</p> : <p className={styles.historyEmpty}>{provider.state === "loading" ? "Caricamento…" : "Cronologia non disponibile."}</p>}
      <p className={styles.privacyNote}>La bozza è salvata in questo browser. L’anteprima elabora il testo sul server Kroinos, senza creare o inviare campagne. Gli indirizzi degli iscritti non vengono mostrati in redazione.</p>
    </section>
    {dialogOpen && <div className={styles.dialogBackdrop}><section className={styles.dialog} ref={reviewRef} role="dialog" aria-modal="true" aria-labelledby="lettere-dialog-title">
      <div className={styles.dialogIcon}>{review ? <Send size={22} strokeWidth={1.7}/> : <Plus size={22}/>}</div>
      <p className={styles.eyebrow}>{review ? "CONFERMA INVIO" : "NUOVA BOZZA"}</p>
      <h2 id="lettere-dialog-title">{review ? "Inviare questa lettera?" : "Iniziare una nuova lettera?"}</h2>
      {review ? <><div className={styles.reviewFacts}><div><span>Oggetto</span><strong>{pending?.subject}</strong></div><div><span>Destinatari</span><strong>{pending?.audience.name}</strong><small>{audience ? formatCount(audience.subscribers) : "Numero non disponibile"}</small></div><div><span>Campagna</span><strong>#{pending?.id}</strong></div></div><p>La conferma richiede al provider l’invio della campagna alla lista indicata. Non è un’anteprima né un test. Non puoi annullarla da questa schermata dopo la richiesta.</p></> : <p>La bozza locale attuale verrà sostituita da una nuova. Le campagne già preparate su Brevo non vengono eliminate.</p>}
      <div className={styles.dialogActions}><button className={styles.secondary} type="button" disabled={busy==="send"} onClick={() => {setReview(false);setNewLetter(false);}}>Annulla</button>{review ? <button className={styles.primary} type="button" disabled={!canReview} onClick={sendCampaign}><CheckCircle2 size={16}/>{busy==="send" ? "Invio…" : "Conferma invio"}</button> : <button className={styles.primary} type="button" disabled={unresolvedSend || Boolean(busy)} onClick={startNew}>Inizia nuova lettera</button>}</div>
    </section></div>}
  </section>;
}
