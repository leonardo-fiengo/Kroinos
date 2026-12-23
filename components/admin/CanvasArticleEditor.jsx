"use client";

import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Image as ImageIcon,
  Eye,
  Layers3,
  PanelRight,
  PenLine,
  MoreHorizontal,
  Check,
  Italic,
  Link2,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Plus,
  Quote,
  Redo2,
  Save,
  Settings,
  Smartphone,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  X
} from "lucide-react";
import { Children, cloneElement, isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import ArticlePreview from "@/components/admin/ArticlePreview";

const inputClass = "mt-2 min-h-11 w-full border border-black/18 bg-white px-3 py-2.5 text-[15px] text-black/82 outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-black/42 focus:border-wine focus:ring-1 focus:ring-wine/25";
const labelClass = "text-[13px] font-medium text-black/68";
const iconButtonClass = "studio-icon";

const blockLibrary = [
  { type: "heading", label: "Titolo", icon: Type },
  { type: "paragraph", label: "Paragrafo", icon: AlignLeft },
  { type: "image", label: "Immagine", icon: ImageIcon },
  { type: "button", label: "Pulsante", icon: Square },
  { type: "quote", label: "Citazione", icon: Quote },
  { type: "divider", label: "Separatore", icon: Minus }
];

function blockId() {
  return `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createBlock(type) {
  if (type === "image") return { id: blockId(), type, src: "", alt: "", caption: "", imageData: "", preview: "" };
  if (type === "button") return { id: blockId(), type, label: "Scopri di più", href: "/articles" };
  if (type === "divider") return { id: blockId(), type };
  return {
    id: blockId(),
    type,
    text: "",
    align: "left",
    bold: false,
    italic: false,
    href: "",
    ...(type === "heading" ? { level: 2 } : {})
  };
}

function normalizeBlock(block) {
  const normalized = { ...block, id: block.id || blockId() };
  if (["heading", "paragraph", "quote"].includes(normalized.type)) {
    return {
      ...normalized,
      align: ["left", "center", "right"].includes(normalized.align) ? normalized.align : "left",
      bold: Boolean(normalized.bold),
      italic: Boolean(normalized.italic),
      href: normalized.href || "",
      ...(normalized.type === "heading" ? { level: Number(normalized.level) === 3 ? 3 : 2 } : {})
    };
  }
  if (normalized.type === "image") return { ...normalized, imageData: normalized.imageData || "", preview: normalized.imageData || "" };
  return normalized;
}

function createDraft(article = null) {
  if (article) {
    return {
      ...article,
      tags: article.tags || [],
      coverImageData: article.coverImageData || "",
      coverPreview: article.coverImageData || "",
      notes: article.notes || { acidity: 50, body: 50, tannins: 30, sweetness: 10, finish: 60 },
      blocks: (article.blocks || []).map(normalizeBlock)
    };
  }

  return {
    title: "",
    subtitle: "",
    slug: "",
    author: "Carmen Buongiovanni",
    category: "Vino",
    region: "Italia",
    difficulty: "Accessibile",
    publishedAt: new Date().toISOString().slice(0, 10),
    image: "",
    imageAlt: "",
    coverImageData: "",
    coverPreview: "",
    pullQuote: "",
    sourceUrl: "",
    sourceLabel: "",
    bottle: "",
    tags: [],
    featured: false,
    notes: { acidity: 50, body: 50, tannins: 30, sweetness: 10, finish: 60 },
    blocks: [
      { ...createBlock("heading"), text: "Titolo della prima sezione" },
      { ...createBlock("paragraph"), text: "Inizia qui a scrivere il tuo articolo." }
    ]
  };
}

function slugify(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
}

function countWords(blocks) {
  return blocks.reduce((total, block) => total + (block.text?.trim().split(/\s+/).filter(Boolean).length || 0), 0);
}

function blockName(type) {
  return blockLibrary.find((item) => item.type === type)?.label || "Blocco";
}

function blockSummary(block) {
  if (block.type === "image") return block.alt || block.src || "Immagine da scegliere";
  if (block.type === "button") return block.label || "Pulsante";
  if (block.type === "divider") return "Separatore";
  return block.text || `${blockName(block.type)} vuoto`;
}

function draftForLocalStorage(draft) {
  const { coverImageData: _coverData, coverPreview: _coverPreview, ...safeDraft } = draft;
  return { ...safeDraft, coverImageData: draft.coverImageData || "", coverPreview: draft.coverImageData || "", blocks: draft.blocks.map(({ preview, ...block }) => ({ ...block, preview: block.imageData || "" })) };
}

function draftForPublishing(draft) {
  const { coverPreview: _coverPreview, ...payload } = draft;
  return {
    ...payload,
    blocks: payload.blocks.map(({ preview: _preview, ...block }) => block)
  };
}

function Field({ label, hint, children, className = "" }) {
  const nameId = useId();
  const hintId = `${nameId}-hint`;
  function labelControls(nodes) {
    return Children.map(nodes, (node) => {
      if (!isValidElement(node)) return node;
      if (["input", "select", "textarea"].includes(node.type)) return cloneElement(node, { "aria-labelledby": nameId, ...(hint ? { "aria-describedby": hintId } : {}) });
      if (node.props.children) return cloneElement(node, {}, labelControls(node.props.children));
      return node;
    });
  }
  return (
    <label className={`block ${className}`}>
      <span className={labelClass} id={nameId}>{label}</span>
      {hint && <span id={hintId} className="ml-2 text-[12px] text-black/48">{hint}</span>}
      {labelControls(children)}
    </label>
  );
}

function BlockPalette({ onAdd }) {
  return (
    <section className="shrink-0 border-b border-black/10 p-4">
      <h2 className="mb-3 text-[15px] font-semibold">Aggiungi un blocco</h2>
      <div className="grid grid-cols-2 gap-1 min-[1180px]:grid-cols-1">
        {blockLibrary.map(({ type, label, icon: Icon }) => (
          <button key={type} type="button" onClick={() => onAdd(type)} className="group flex min-h-12 items-center gap-3 px-3 text-left text-[14px] transition-[background-color,transform] duration-150 hover:bg-black/[.04] active:scale-[.98]">
            <Icon size={18} strokeWidth={1.7} />
            <span>{label}</span>
            <Plus size={16} strokeWidth={1.7} className="ml-auto text-black/50 group-hover:text-black" />
          </button>
        ))}
      </div>
    </section>
  );
}

function LayersPanel({ blocks, selectedId, dragIndex, dragOverIndex, onSelect, onDragStart, onDragOver, onDrop, onDragEnd, onMove, pointerHandlers }) {
  return (
    <section className="flex min-h-0 flex-1 flex-col p-4">
      <h2 className="mb-3 text-[13px] font-semibold text-black/62">Struttura dell’articolo</h2>
      <button onClick={() => onSelect("article")} className={`mb-2 flex min-h-11 items-center gap-3 border-l-2 px-3 text-left text-[14px] ${selectedId === "article" ? "border-wine bg-wine/[.07] text-wine" : "border-transparent hover:bg-black/[.035]"}`}>
        <Settings size={16} strokeWidth={1.7} /> Testata e pubblicazione
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {blocks.map((block, index) => (
          <div
            key={block.id}
            data-layer-index={index}
            onDragOver={(event) => { event.preventDefault(); onDragOver(index); }}
            onDrop={(event) => { event.preventDefault(); onDrop(index); }}
            className={`group grid min-h-14 grid-cols-[36px_minmax(0,1fr)_auto] items-center border-l-2 border-t px-1 transition-[background-color,border-color,opacity] duration-150 ${dragIndex === index ? "opacity-45" : ""} ${dragOverIndex === index && dragIndex !== index ? "border-t-wine" : "border-t-black/8"} ${selectedId === block.id ? "border-l-wine bg-wine/[.07]" : "border-l-transparent hover:bg-black/[.035]"}`}
          >
            <span
              draggable
              onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); onDragStart(index); }}
              onDragEnd={onDragEnd}
              onPointerDown={(event) => pointerHandlers.start(event, index)}
              onPointerMove={pointerHandlers.move}
              onPointerUp={pointerHandlers.end}
              onPointerCancel={pointerHandlers.cancel}
              className="grid h-11 w-9 touch-none cursor-grab place-items-center text-black/48 active:cursor-grabbing"
              title="Trascina per spostare"
            >
              <GripVertical size={17} strokeWidth={1.7} />
            </span>
            <button onClick={() => onSelect(block.id)} className="min-w-0 py-2 text-left">
              <span className="block text-[12px] font-medium text-black/55">{blockName(block.type)}</span>
              <span className="mt-0.5 block truncate text-[13px] text-black/78">{blockSummary(block)}</span>
            </button>
            <div className={`flex ${selectedId === block.id ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
              <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} className="grid h-10 w-8 place-items-center text-black/55 hover:text-black disabled:opacity-20" aria-label={`Sposta ${blockName(block.type)} in alto`}><ChevronUp size={15} /></button>
              <button type="button" onClick={() => onMove(index, 1)} disabled={index === blocks.length - 1} className="grid h-10 w-8 place-items-center text-black/55 hover:text-black disabled:opacity-20" aria-label={`Sposta ${blockName(block.type)} in basso`}><ChevronDown size={15} /></button>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12px] leading-5 text-black/55">Trascina la maniglia oppure usa le frecce per cambiare l’ordine.</p>
    </section>
  );
}

function ArticleInspector({ draft, setField, fileInput, onCover }) {
  return (
    <div className="space-y-6 p-5">
      <p className="text-[13px] leading-5 text-black/55">Organizza i dettagli della storia. Il titolo e l’introduzione restano direttamente modificabili nel manoscritto.</p>
      <details open className="">
        <summary className="cursor-pointer text-[14px] font-medium">Pubblicazione</summary>
        <div className="mt-4 grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoria"><select value={draft.category} onChange={(event) => setField("category", event.target.value)} className={inputClass}>{["Vino", "Sake", "Olio", "Clima", "Cultura"].map((item) => <option key={item}>{item}</option>)}</select></Field>
            <Field label="Livello"><select value={draft.difficulty} onChange={(event) => setField("difficulty", event.target.value)} className={inputClass}>{["Accessibile", "Curioso", "Intermedio", "Tecnico"].map((item) => <option key={item}>{item}</option>)}</select></Field>
          </div>
          <Field label="Regione"><input value={draft.region} onChange={(event) => setField("region", event.target.value)} className={inputClass} /></Field>
          <Field label="Autore"><input value={draft.author} onChange={(event) => setField("author", event.target.value)} className={inputClass} /></Field>
          <Field label="Data"><input type="date" value={draft.publishedAt} onChange={(event) => setField("publishedAt", event.target.value)} className={inputClass} /></Field>
          <Field label="Etichette" hint="separate da virgole"><input value={draft.tags.join(", ")} onChange={(event) => setField("tags", event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} className={inputClass} placeholder="vino, langhe" /></Field>
          <label className="flex min-h-12 items-center gap-3 border border-black/12 bg-black/[.025] p-3 text-[14px]"><input type="checkbox" checked={draft.featured} onChange={(event) => setField("featured", event.target.checked)} className="h-5 w-5 accent-wine" /> Metti in evidenza</label>
        </div>
      </details>

      <div>
        <p className={labelClass}>Immagine di copertina</p>
        <button type="button" onClick={() => fileInput.current?.click()} className="relative mt-2 grid aspect-[16/10] w-full place-items-center overflow-hidden border border-dashed border-black/25 bg-black/[.025] transition-[border-color,transform] duration-150 hover:border-wine active:scale-[.99]">
          {(draft.coverPreview || draft.image) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.coverPreview || draft.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : <span className="flex items-center gap-2 text-[14px] text-black/62"><Upload size={18} /> Scegli un’immagine</span>}
          {(draft.coverPreview || draft.image) && <span className="relative bg-black/78 px-3 py-2 text-[12px] text-white">Cambia immagine</span>}
        </button>
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onCover} className="sr-only" />
      </div>
      <Field label="Descrizione dell’immagine" hint="necessaria per l’accessibilità"><input value={draft.imageAlt} onChange={(event) => setField("imageAlt", event.target.value)} className={inputClass} /></Field>

      <details className="border-t border-black/10 pt-5">
        <summary className="cursor-pointer text-[14px] font-medium">Usa un indirizzo immagine</summary>
        <Field label="URL della copertina" className="mt-4"><input value={draft.image} onChange={(event) => setField("image", event.target.value, { clearUpload: true })} className={inputClass} placeholder="https://…" /></Field>
      </details>

      <details className="border-t border-black/10 pt-5">
        <summary className="cursor-pointer text-[14px] font-medium">SEO e opzioni avanzate</summary>
        <div className="mt-4 grid gap-4">
          <Field label="Indirizzo dell’articolo">
        <div className="mt-2 flex border border-black/18 bg-white focus-within:border-wine focus-within:ring-1 focus-within:ring-wine/25">
          <span className="flex items-center border-r border-black/10 bg-black/[.025] px-2 text-[12px] text-black/58">/article/</span>
          <input value={draft.slug} onChange={(event) => setField("slug", slugify(event.target.value), { manualSlug: true })} className="min-w-0 flex-1 px-2 py-3 text-[13px] outline-none" />
        </div>
      </Field>
          <Field label="Citazione iniziale"><textarea value={draft.pullQuote} onChange={(event) => setField("pullQuote", event.target.value)} rows={3} className={`${inputClass} resize-y`} /></Field>
          <Field label="URL della fonte"><input value={draft.sourceUrl} onChange={(event) => setField("sourceUrl", event.target.value)} className={inputClass} /></Field>
          <Field label="Nome della fonte"><input value={draft.sourceLabel} onChange={(event) => setField("sourceLabel", event.target.value)} className={inputClass} /></Field>
          <Field label="Mappa editoriale"><input value={draft.bottle} onChange={(event) => setField("bottle", event.target.value)} className={inputClass} /></Field>
        </div>
      </details>
    </div>
  );
}

function FormatButton({ active, label, onClick, children }) {
  return <button type="button" onClick={onClick} aria-label={label} aria-pressed={active} title={label} className={`grid h-11 min-w-11 place-items-center border transition-[color,background-color,border-color,transform] duration-150 active:scale-[.98] ${active ? "border-wine bg-wine text-white" : "border-black/12 text-black/62 hover:border-black hover:text-black"}`}>{children}</button>;
}

function BlockInspector({ block, index, total, onChange, onMove, onDelete, onImage }) {
  const blockImageInput = useRef(null);
  if (!block) return <div className="grid h-full place-items-center p-8 text-center text-[14px] leading-6 text-black/58">Seleziona un blocco nell’anteprima<br />oppure nella struttura a sinistra.</div>;
  const isText = ["heading", "paragraph", "quote"].includes(block.type);

  return (
    <div className="p-5">
      <div className="flex items-start justify-between gap-3 border-b border-black/10 pb-5">
        <div><p className="text-[13px] font-medium text-wine">Blocco selezionato</p><h2 className="mt-1 text-xl font-semibold">{blockName(block.type)}</h2></div>
        <button onClick={onDelete} className="flex min-h-11 items-center gap-2 border border-black/12 px-3 text-[13px] text-red-700 hover:border-red-700" aria-label={`Elimina ${blockName(block.type)}`}><Trash2 size={16} /> Elimina</button>
      </div>

      {isText && (
        <div className="mt-5">
          <p className="text-[13px] leading-5 text-black/58">Scrivi direttamente nell’anteprima. Qui puoi cambiare l’aspetto del testo.</p>
          <div className="mt-4 flex flex-wrap gap-1" role="toolbar" aria-label="Formattazione del testo">
            <FormatButton active={block.bold} label="Grassetto" onClick={() => onChange({ bold: !block.bold })}><Bold size={17} /></FormatButton>
            <FormatButton active={block.italic} label="Corsivo" onClick={() => onChange({ italic: !block.italic })}><Italic size={17} /></FormatButton>
            <span className="mx-1 w-px bg-black/10" />
            <FormatButton active={block.align === "left"} label="Allinea a sinistra" onClick={() => onChange({ align: "left" })}><AlignLeft size={17} /></FormatButton>
            <FormatButton active={block.align === "center"} label="Centra" onClick={() => onChange({ align: "center" })}><AlignCenter size={17} /></FormatButton>
            <FormatButton active={block.align === "right"} label="Allinea a destra" onClick={() => onChange({ align: "right" })}><AlignRight size={17} /></FormatButton>
          </div>
          {block.type === "heading" && <Field label="Dimensione del titolo" className="mt-5"><select value={block.level || 2} onChange={(event) => onChange({ level: Number(event.target.value) })} className={inputClass}><option value={2}>Titolo principale della sezione</option><option value={3}>Sottotitolo</option></select></Field>}
          <Field label="Collegamento" hint="facoltativo" className="mt-5"><div className="relative"><Link2 size={16} className="absolute left-3 top-1/2 mt-1 -translate-y-1/2 text-black/42" /><input value={block.href || ""} onChange={(event) => onChange({ href: event.target.value })} className={`${inputClass} pl-10`} placeholder="/article/... oppure https://…" /></div></Field>
        </div>
      )}

      {block.type === "image" && (
        <div className="mt-5 grid gap-4">
          <button type="button" onClick={() => blockImageInput.current?.click()} className="grid min-h-28 place-items-center border border-dashed border-black/25 bg-black/[.025] p-4 text-center text-[14px] text-black/62 hover:border-wine hover:text-wine">
            <span><Upload size={20} className="mx-auto mb-2" />{block.preview || block.src ? "Cambia immagine" : "Scegli un’immagine"}</span>
          </button>
          <input ref={blockImageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onImage} className="sr-only" />
          <Field label="Descrizione" hint="necessaria"><input value={block.alt} onChange={(event) => onChange({ alt: event.target.value })} className={inputClass} /></Field>
          <Field label="Didascalia" hint="facoltativa"><input value={block.caption} onChange={(event) => onChange({ caption: event.target.value })} className={inputClass} /></Field>
          <details className="border-t border-black/10 pt-4"><summary className="cursor-pointer text-[13px] font-medium">Usa un indirizzo immagine</summary><Field label="URL immagine" className="mt-4"><input value={block.src} onChange={(event) => onChange({ src: event.target.value, imageData: "", preview: "" })} className={inputClass} placeholder="https://…" /></Field></details>
        </div>
      )}

      {block.type === "button" && <div className="mt-5 grid gap-4"><Field label="Testo del pulsante"><input value={block.label} onChange={(event) => onChange({ label: event.target.value })} className={inputClass} /></Field><Field label="Collegamento"><input value={block.href} onChange={(event) => onChange({ href: event.target.value })} className={inputClass} placeholder="/articles oppure https://…" /></Field></div>}
      {block.type === "divider" && <p className="mt-5 text-[14px] leading-6 text-black/58">Il separatore crea una pausa visiva tra due sezioni.</p>}

      <div className="mt-7 border-t border-black/10 pt-5">
        <p className={labelClass}>Posizione {index + 1} di {total}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => onMove(index, -1)} disabled={index === 0} className="flex min-h-11 items-center justify-center gap-2 border border-black/14 text-[13px] hover:border-black disabled:opacity-25"><ChevronUp size={16} /> Sposta su</button>
          <button onClick={() => onMove(index, 1)} disabled={index === total - 1} className="flex min-h-11 items-center justify-center gap-2 border border-black/14 text-[13px] hover:border-black disabled:opacity-25"><ChevronDown size={16} /> Sposta giù</button>
        </div>
      </div>
    </div>
  );
}

export default function CanvasArticleEditor({ article, storeStatus, onBack, onSaved }) {
  const [draft, setDraft] = useState(() => createDraft(article));
  const [originalSlug, setOriginalSlug] = useState(article?.slug || "");
  const [autoSlug, setAutoSlug] = useState(!article);
  const [selectedId, setSelectedId] = useState("");
  const [viewport, setViewport] = useState("desktop");
  const [canvasOnly, setCanvasOnly] = useState(false);
  const [mobilePanel, setMobilePanel] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const confirmDialogRef = useRef(null);
  const [localError, setLocalError] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [localStatus, setLocalStatus] = useState(article ? "Pubblicato" : "Bozza pronta");
  const [message, setMessage] = useState(null);
  const [deletedBlock, setDeletedBlock] = useState(null);
  const fileInput = useRef(null);
  const past = useRef([]);
  const future = useRef([]);
  const historyGroup = useRef({ key: "", time: 0 });
  const shortcutActions = useRef({});
  const touchDrag = useRef(null);
  const skipNextLoad = useRef(false);
  const publishInFlight = useRef(false);
  const words = useMemo(() => countWords(draft.blocks), [draft.blocks]);
  const readTime = Math.max(1, Math.ceil(words / 210));
  const selectedIndex = draft.blocks.findIndex((block) => block.id === selectedId);
  const selectedBlock = selectedIndex >= 0 ? draft.blocks[selectedIndex] : null;
  const draftKey = `kroinos-article-draft-${originalSlug || "new"}`;

  function commitDraft(updater, groupKey = "action") {
    setDirty(true);
    setLocalStatus("Salvataggio locale…");
    setDraft((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      if (next === current) return current;
      const now = Date.now();
      if (!groupKey.startsWith("article-") && !groupKey.startsWith("block-") || historyGroup.current.key !== groupKey || now - historyGroup.current.time > 700) {
        past.current = [...past.current.slice(-39), current];
        future.current = [];
      }
      historyGroup.current = { key: groupKey, time: now };
      return next;
    });
  }

  function undo() {
    const previous = past.current.at(-1);
    if (!previous) return;
    setDraft((current) => {
      future.current = [...future.current, current];
      return previous;
    });
    past.current = past.current.slice(0, -1);
    historyGroup.current = { key: "", time: 0 };
    setDirty(true);
    setLocalStatus("Modifica annullata");
  }

  function redo() {
    const next = future.current.at(-1);
    if (!next) return;
    setDraft((current) => {
      past.current = [...past.current, current];
      return next;
    });
    future.current = future.current.slice(0, -1);
    historyGroup.current = { key: "", time: 0 };
    setDirty(true);
    setLocalStatus("Modifica ripristinata");
  }

  useEffect(() => {
    if (skipNextLoad.current) {
      skipNextLoad.current = false;
      return;
    }
    try {
      const saved = window.localStorage.getItem(draftKey);
      if (saved) {
        setDraft((current) => createDraft({ ...current, ...JSON.parse(saved) }));
        setDirty(true);
        setLocalStatus("Bozza locale recuperata");
      }
    } catch {
      // Ignore malformed local drafts.
    }
  }, [draftKey]);

  useEffect(() => {
    if (!dirty) return undefined;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(draftForLocalStorage(draft)));
        setLocalError(false);
        setLocalStatus("Bozza salvata sul dispositivo");
      } catch {
        setLocalError(true);
        setLocalStatus("Bozza non salvata");
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, draftKey]);

  useEffect(() => {
    if (!dirty) return undefined;
    function protectDraft(event) {
      try { window.localStorage.setItem(draftKey, JSON.stringify(draftForLocalStorage(draft))); }
      catch { event.preventDefault(); event.returnValue = ""; }
    }
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [dirty, draft, draftKey]);

  useEffect(() => {
    if (!deletedBlock) return undefined;
    const timer = window.setTimeout(() => setDeletedBlock(null), 7000);
    return () => window.clearTimeout(timer);
  }, [deletedBlock]);

  useEffect(() => {
    if (message?.type !== "info") return undefined;
    const timer = window.setTimeout(() => setMessage(null), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    function onKeyDown(event) {
      if (!(event.ctrlKey || event.metaKey)) {
        if (event.key === "Escape") { setMobilePanel(""); if (!publishInFlight.current) setConfirmPublish(false); }
        return;
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        shortcutActions.current.save?.();
      }
      if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) shortcutActions.current.redo?.();
        else shortcutActions.current.undo?.();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!confirmPublish) return undefined;
    const dialog = confirmDialogRef.current;
    const previous = document.activeElement;
    const buttons = () => [...dialog?.querySelectorAll("button:not(:disabled)") || []];
    buttons()[0]?.focus();
    function trap(event) {
      if (event.key !== "Tab") return;
      const available = buttons();
      if (!available.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === available[0]) { event.preventDefault(); available.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === available.at(-1)) { event.preventDefault(); available[0]?.focus(); }
    }
    dialog?.addEventListener("keydown", trap);
    return () => { dialog?.removeEventListener("keydown", trap); previous?.focus?.(); };
  }, [confirmPublish]);

  function setField(field, value, options = {}) {
    commitDraft((current) => ({
      ...current,
      [field]: value,
      ...(field === "title" && autoSlug ? { slug: slugify(value) } : {}),
      ...(options.clearUpload ? { coverImageData: "", coverPreview: "" } : {})
    }), `article-${field}`);
    if (options.manualSlug) setAutoSlug(false);
  }

  function addBlock(type, requestedIndex = null) {
    const block = createBlock(type);
    const index = requestedIndex ?? (selectedIndex >= 0 ? selectedIndex + 1 : draft.blocks.length);
    commitDraft((current) => {
      const blocks = [...current.blocks];
      blocks.splice(Math.max(0, Math.min(index, blocks.length)), 0, block);
      return { ...current, blocks };
    }, "add-block");
    setSelectedId(block.id);
    setMobilePanel(type === "image" || type === "button" ? "inspector" : "");
    window.requestAnimationFrame(() => {
      const target = document.querySelector(`[data-block-id="${block.id}"] textarea`);
      if (target) { target.scrollIntoView({ block: "nearest" }); target.focus(); }
    });
  }

  function updateBlock(id, patch) {
    commitDraft((current) => ({ ...current, blocks: current.blocks.map((block) => block.id === id ? { ...block, ...patch } : block) }), `block-${id}-${Object.keys(patch).join("-")}`);
  }

  function deleteSelectedBlock() {
    if (!selectedBlock) return;
    setMessage(null);
    setDeletedBlock({ block: selectedBlock, index: selectedIndex });
    commitDraft((current) => ({ ...current, blocks: current.blocks.filter((block) => block.id !== selectedId) }), "delete-block");
    const next = draft.blocks[selectedIndex + 1] || draft.blocks[selectedIndex - 1];
    setSelectedId(next?.id || "article");
  }

  function restoreDeletedBlock() {
    if (!deletedBlock) return;
    commitDraft((current) => {
      const blocks = [...current.blocks];
      blocks.splice(Math.min(deletedBlock.index, blocks.length), 0, deletedBlock.block);
      return { ...current, blocks };
    }, "restore-block");
    setSelectedId(deletedBlock.block.id);
    setDeletedBlock(null);
  }

  function moveBlock(index, direction) {
    const target = index + direction;
    if (index < 0 || target < 0 || target >= draft.blocks.length) return;
    commitDraft((current) => {
      const blocks = [...current.blocks];
      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
      return { ...current, blocks };
    }, "move-block");
    setMessage({ type: "info", text: `Blocco spostato in posizione ${target + 1}.` });
  }

  function dropBlock(targetIndex, requestedSource = dragIndex) {
    if (requestedSource === null || requestedSource === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const movedName = blockName(draft.blocks[requestedSource]?.type);
    commitDraft((current) => {
      const blocks = [...current.blocks];
      const [moved] = blocks.splice(requestedSource, 1);
      blocks.splice(targetIndex, 0, moved);
      return { ...current, blocks };
    }, "drag-block");
    setMessage({ type: "info", text: `${movedName} spostato in posizione ${targetIndex + 1}.` });
    setDragIndex(null);
    setDragOverIndex(null);
  }

  const pointerHandlers = {
    start(event, index) {
      if (event.pointerType === "mouse") return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      touchDrag.current = { source: index, target: index };
      setDragIndex(index);
      setDragOverIndex(index);
    },
    move(event) {
      if (!touchDrag.current) return;
      const target = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element.dataset?.layerIndex !== undefined);
      if (target) {
        touchDrag.current.target = Number(target.dataset.layerIndex);
        setDragOverIndex(touchDrag.current.target);
      }
    },
    end() {
      if (!touchDrag.current) return;
      const { source, target } = touchDrag.current;
      touchDrag.current = null;
      dropBlock(target, source);
    },
    cancel() {
      touchDrag.current = null;
      setDragIndex(null);
      setDragOverIndex(null);
    }
  };

  function readImage(event, onReady) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
      setMessage({ type: "error", text: "Scegli un’immagine PNG, JPEG, WebP o GIF più piccola di 8 MB." });
      return;
    }
    if (file.type === "image/gif") {
      const reader = new FileReader();
      reader.onload = () => onReady(reader.result);
      reader.readAsDataURL(file);
      event.target.value = "";
      return;
    }

    const source = URL.createObjectURL(file);
    const image = new window.Image();
    image.onload = () => {
      const maximumSide = 1800;
      const initialScale = Math.min(1, maximumSide / Math.max(image.width, image.height));
      let width = Math.max(1, Math.round(image.width * initialScale));
      let height = Math.max(1, Math.round(image.height * initialScale));
      let result = "";

      for (let attempt = 0; attempt < 4; attempt += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(image, 0, 0, width, height);
        result = canvas.toDataURL("image/webp", Math.max(0.58, 0.84 - attempt * 0.08));
        if (result.length <= 2.2 * 1024 * 1024) break;
        width = Math.max(800, Math.round(width * 0.82));
        height = Math.max(500, Math.round(height * 0.82));
      }

      URL.revokeObjectURL(source);
      onReady(result);
    };
    image.onerror = () => {
      URL.revokeObjectURL(source);
      setMessage({ type: "error", text: "Non è stato possibile leggere questa immagine." });
    };
    image.src = source;
    event.target.value = "";
  }

  function handleCover(event) {
    readImage(event, (result) => commitDraft((current) => ({ ...current, coverImageData: result, coverPreview: result, image: "" }), "cover-image"));
  }

  function handleBlockImage(event) {
    const id = selectedId;
    readImage(event, (result) => updateBlock(id, { imageData: result, preview: result, src: "" }));
  }

  async function saveArticle() {
    if (publishInFlight.current || saving || !storeStatus.ready || !confirmPublish) return;
    publishInFlight.current = true;
    setMessage(null);
    setSaving(true);
    setLocalStatus(originalSlug ? "Aggiornamento…" : "Pubblicazione…");
    try {
      const editing = Boolean(originalSlug);
      const response = await fetch(editing ? `/api/admin/articles/${encodeURIComponent(originalSlug)}` : "/api/admin/articles", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draftForPublishing(draft))
      });
      const result = await response.json();
      if (response.status === 401) return window.location.reload();
      if (!response.ok) throw new Error(result.error || "Non è stato possibile salvare l’articolo.");

      try { window.localStorage.removeItem(draftKey); } catch { /* Publication has already succeeded. */ }
      const savedArticle = createDraft({ ...draft, ...result.article, coverImageData: "", coverPreview: "", blocks: (result.article.blocks || []).map((block) => ({ ...block, imageData: "", preview: "" })) });
      const previousSlug = originalSlug;
      skipNextLoad.current = true;
      setOriginalSlug(result.article.slug);
      setDraft(savedArticle);
      setDirty(false);
      setLocalError(false);
      setConfirmPublish(false);
      setLocalStatus(editing ? "Articolo aggiornato" : "Articolo pubblicato");
      past.current = [];
      future.current = [];
      historyGroup.current = { key: "", time: 0 };
      onSaved(savedArticle, previousSlug);
    } catch (error) {
      setMessage({ type: "error", text: error.message });
      setLocalStatus("Salvataggio non riuscito");
    } finally {
      publishInFlight.current = false;
      setSaving(false);
    }
  }

  function saveLocalDraft(notify = true) {
    if (!dirty) {
      if (notify) setMessage({ type: "info", text: "Non ci sono modifiche da salvare." });
      return true;
    }
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(draftForLocalStorage(draft)));
      setLocalError(false);
      setLocalStatus("Bozza salvata sul dispositivo");
      if (notify) setMessage({ type: "info", text: "Bozza salvata qui. Il sito pubblico non è stato modificato." });
      return true;
    } catch {
      setLocalError(true);
      setLocalStatus("Bozza non salvata");
      if (notify) setMessage({ type: "error", text: "Impossibile salvare la bozza sul dispositivo. Verifica lo spazio disponibile; non chiudere questa pagina." });
      return false;
    }
  }

  shortcutActions.current = { save: saveLocalDraft, undo, redo };
  const closeMobilePanel = () => setMobilePanel("");
  const leaveEditor = () => {
    if (dirty && !saveLocalDraft(false)) {
      setMessage({ type: "error", text: "La bozza non è salvata. Riduci le immagini o libera spazio prima di uscire." });
      return;
    }
    onBack();
  };
  const openPanel = (panel) => setMobilePanel((current) => current === panel ? "" : panel);
  const openArticleSettings = () => { setSelectedId("article"); setMobilePanel("inspector"); };
  const selectBlock = (id) => {
    setSelectedId(id);
    const block = draft.blocks.find((item) => item.id === id);
    if (block?.type === "image" || block?.type === "button") setMobilePanel("inspector");
  };
  const selectViewport = (next) => {
    setMobilePanel("");
    setViewport(next);
    setCanvasOnly(true);
  };
  const toggleWriting = () => { setCanvasOnly(false); setMobilePanel(""); };
  const isTextBlock = selectedBlock && ["heading", "paragraph", "quote"].includes(selectedBlock.type);

  return (
    <div className="admin-editor studio-shell fixed inset-0 z-[100] flex min-h-0 flex-col">
      <header className="studio-top">
        <div className="studio-brand-group">
          <button onClick={leaveEditor} className={iconButtonClass} aria-label="Torna agli articoli" title="Torna agli articoli"><ArrowLeft size={17} /></button>
          <div className="studio-wordmark">Kroinos<span>.</span><small>Studio</small></div>
          <span className="studio-top-divider" />
          <div className="studio-title-meta">
            <span className="studio-crumb-title">{draft.title || "Nuovo articolo"}</span>
            <span className={`studio-status ${localError ? "is-error" : ""}`} aria-live="polite"><i className={dirty && !localStatus.includes("salvata") ? "is-pending" : ""} />{localStatus}</span>
          </div>
        </div>

        <div className="studio-mode-switch" role="group" aria-label="Modalità di lavoro">
          <button type="button" onClick={toggleWriting} aria-pressed={!canvasOnly}><PenLine size={15} /><span>Scrivi</span></button>
          <button type="button" onClick={() => selectViewport(viewport)} aria-pressed={canvasOnly}><Eye size={16} /><span>Anteprima</span></button>
        </div>

        <div className="studio-actions">
          <button type="button" onClick={() => saveLocalDraft()} disabled={saving} className="studio-secondary" aria-label="Salva bozza" title="Salva bozza (Ctrl+S)"><Save size={16} /><span>Salva bozza</span></button>
          <button type="button" onClick={() => setConfirmPublish(true)} disabled={saving || !storeStatus.ready} title={!storeStatus.ready ? "Configura l’archivio GitHub per pubblicare online" : undefined} className="studio-publish">
            <span>{saving ? "Salvataggio…" : originalSlug ? "Aggiorna" : "Pubblica"}</span><Check size={16} />
          </button>
        </div>
      </header>

      <div className="studio-commandbar">
        <div className="studio-tools">
          {!canvasOnly && <><button type="button" onClick={() => openPanel("blocks")} aria-expanded={mobilePanel === "blocks"} className="studio-tool" aria-label="Blocchi e struttura" title="Blocchi e struttura"><Layers3 size={17} /><span>Struttura</span></button>
            <span className="studio-top-divider" />
            <button type="button" onClick={undo} disabled={past.current.length === 0} className={iconButtonClass} aria-label="Annulla" title="Annulla (Ctrl+Z)"><Undo2 size={17} /></button>
            <button type="button" onClick={redo} disabled={future.current.length === 0} className={iconButtonClass} aria-label="Ripristina" title="Ripristina (Ctrl+Maiusc+Z)"><Redo2 size={17} /></button></>}
          {canvasOnly && <><button type="button" onClick={() => selectViewport("desktop")} aria-pressed={viewport === "desktop"} className="studio-tool" aria-label="Anteprima desktop"><Monitor size={17} /><span>Desktop</span></button>
            <button type="button" onClick={() => selectViewport("mobile")} aria-pressed={viewport === "mobile"} className="studio-tool" aria-label="Anteprima telefono"><Smartphone size={17} /><span>Telefono</span></button></>}
        </div>
        {!canvasOnly && !focusMode && <div className="studio-insert-toolbar" role="toolbar" aria-label="Aggiungi contenuto">{blockLibrary.map(({ type, label, icon: Icon }) => <button key={type} type="button" onClick={() => addBlock(type)} className={iconButtonClass} aria-label={`Inserisci ${label.toLowerCase()}`} title={label}><Icon size={17} /></button>)}</div>}
        <div className="studio-tools studio-tools-right">
          {!canvasOnly && <><button type="button" onClick={() => { setFocusMode(!focusMode); closeMobilePanel(); }} aria-pressed={focusMode} className="studio-tool" aria-label={focusMode ? "Esci da focus" : "Modalità concentrazione"} title="Modalità concentrazione">{focusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}<span>{focusMode ? "Esci da focus" : "Focus"}</span></button>
            <button type="button" onClick={openArticleSettings} aria-expanded={mobilePanel === "inspector" && selectedId === "article"} className="studio-tool" aria-label="Impostazioni articolo" title="Impostazioni articolo"><Settings size={17} /><span>Articolo</span></button>
            {selectedBlock && <button type="button" onClick={() => openPanel("inspector")} aria-expanded={mobilePanel === "inspector"} className="studio-tool" aria-label="Impostazioni blocco" title="Impostazioni blocco"><PanelRight size={17} /><span>Blocco</span></button>}</>}
          {canvasOnly && <button type="button" onClick={toggleWriting} className="studio-tool" aria-label="Torna all’editor"><PenLine size={17} /><span>Torna all’editor</span></button>}
        </div>
      </div>

      {(message || deletedBlock || !storeStatus.ready || localError) && (
        <div className={`studio-alert ${message?.type === "error" || !storeStatus.ready || localError ? "is-error" : ""}`} role="status" aria-live="polite">
          <span>{message?.text || (deletedBlock ? `${blockName(deletedBlock.block.type)} eliminato.` : localError ? "Bozza non salvata: verifica lo spazio sul dispositivo." : "Configura l’archivio GitHub prima di pubblicare dal sito online.")}</span>
          <div className="flex items-center gap-2">{deletedBlock && <button onClick={restoreDeletedBlock} className="studio-secondary">Annulla</button>}{message && <button onClick={() => setMessage(null)} className={iconButtonClass} aria-label="Chiudi messaggio"><X size={16} /></button>}</div>
        </div>
      )}

      <div className="studio-workspace">
        {!canvasOnly && mobilePanel === "blocks" && (
          <aside className="studio-drawer studio-drawer-left admin-drawer-left" aria-label="Blocchi e struttura">
            <div className="studio-drawer-header"><div><p>ORGANIZZA</p><h2>Struttura</h2></div><button onClick={closeMobilePanel} className={iconButtonClass} aria-label="Chiudi struttura"><X size={18} /></button></div>
            <BlockPalette onAdd={addBlock} />
            <LayersPanel blocks={draft.blocks} selectedId={selectedId} dragIndex={dragIndex} dragOverIndex={dragOverIndex} onSelect={(id) => { setSelectedId(id); closeMobilePanel(); const target = id === "article" ? document.querySelector("[data-manuscript-header]") : document.querySelector(`[data-block-id="${id}"]`); target?.scrollIntoView({ block: "nearest" }); }} onDragStart={(index) => { setDragIndex(index); setDragOverIndex(index); }} onDragOver={setDragOverIndex} onDrop={dropBlock} onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }} onMove={moveBlock} pointerHandlers={pointerHandlers} />
          </aside>
        )}
        <main className={`studio-scroll ${focusMode && !canvasOnly ? "is-focus" : ""}`}>
          {!canvasOnly && <div className="studio-page-caption"><span><span className="studio-caption-dot" /> MANOSCRITTO</span><span>{draft.category} <b>·</b> {draft.blocks.length} blocchi</span></div>}
          {!canvasOnly && selectedBlock && !focusMode && <div className="studio-context" role="toolbar" aria-label="Strumenti del blocco"><span>{blockName(selectedBlock.type)}</span>{isTextBlock && <>
            <button type="button" onClick={() => updateBlock(selectedId, { bold: !selectedBlock.bold })} aria-pressed={selectedBlock.bold} className={iconButtonClass} aria-label="Grassetto"><Bold size={16} /></button>
            <button type="button" onClick={() => updateBlock(selectedId, { italic: !selectedBlock.italic })} aria-pressed={selectedBlock.italic} className={iconButtonClass} aria-label="Corsivo"><Italic size={16} /></button></>}
            <button type="button" onClick={() => moveBlock(selectedIndex, -1)} disabled={selectedIndex <= 0} className={iconButtonClass} aria-label="Sposta blocco in alto"><ChevronUp size={17} /></button>
            <button type="button" onClick={() => moveBlock(selectedIndex, 1)} disabled={selectedIndex === draft.blocks.length - 1} className={iconButtonClass} aria-label="Sposta blocco in basso"><ChevronDown size={17} /></button>
            <button type="button" onClick={() => setMobilePanel("inspector")} className={iconButtonClass} aria-label="Altre opzioni blocco"><MoreHorizontal size={17} /></button>
            <button type="button" onClick={deleteSelectedBlock} className={iconButtonClass} aria-label="Elimina blocco selezionato"><Trash2 size={16} /></button>
          </div>}
          <ArticlePreview
            draft={draft}
            readTime={readTime}
            viewport={canvasOnly ? viewport : "desktop"}
            selectedBlockId={canvasOnly ? "" : selectedId}
            dragOverIndex={dragOverIndex}
            readOnly={canvasOnly}
            manuscript={!canvasOnly}
            onSelectArticle={() => setSelectedId("article")}
            onOpenArticleSettings={openArticleSettings}
            onSelectBlock={selectBlock}
            onUpdateArticle={setField}
            onUpdateBlock={updateBlock}
            onInsertBlock={addBlock}
            onMoveBlock={moveBlock}
            onDragStart={(index) => { setDragIndex(index); setDragOverIndex(index); }}
            onDragOver={setDragOverIndex}
            onDrop={dropBlock}
            onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
          />
          {!canvasOnly && <div className="studio-page-end">Fine del manoscritto <span>·</span> Kroinos Studio</div>}
        </main>

        {!canvasOnly && mobilePanel === "inspector" && (
          <aside className="studio-drawer studio-drawer-right admin-drawer-right" aria-label="Impostazioni">
            <div className="studio-drawer-header"><div><p>DETTAGLI</p><h2>{selectedId === "article" ? "Articolo" : "Blocco"}</h2></div><button onClick={closeMobilePanel} className={iconButtonClass} aria-label="Chiudi impostazioni"><X size={18} /></button></div>
            <div className="studio-drawer-content">
              {selectedId === "article" ? <ArticleInspector draft={draft} setField={setField} fileInput={fileInput} onCover={handleCover} /> : <BlockInspector block={selectedBlock} index={selectedIndex} total={draft.blocks.length} onChange={(patch) => updateBlock(selectedId, patch)} onMove={moveBlock} onDelete={deleteSelectedBlock} onImage={handleBlockImage} />}
            </div>
          </aside>
        )}
        {mobilePanel && <button onClick={closeMobilePanel} className="studio-drawer-backdrop" aria-label="Chiudi pannello" />}
      </div>
      <footer className="studio-footer">
        <span><i className={localError ? "is-error" : ""} /> {canvasOnly ? "Anteprima non pubblicata" : localStatus}</span>
        <span>{words} parole <b>·</b> {readTime} min di lettura</span>
      </footer>

      {confirmPublish && <div className="studio-confirm-backdrop" role="presentation" onClick={() => !saving && setConfirmPublish(false)}>
        <section ref={confirmDialogRef} className="studio-confirm" role="dialog" aria-modal="true" aria-labelledby="publication-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-confirm-mark"><Check size={24} /></div>
          <p>ULTIMO PASSAGGIO</p>
          <h2 id="publication-title">{originalSlug ? "Aggiornare l’articolo?" : "Pubblicare l’articolo?"}</h2>
          <p className="studio-confirm-copy">Le modifiche a “{draft.title || "Nuovo articolo"}” saranno visibili sul sito pubblico. Salvare la bozza non pubblica nulla.</p>
          <div className="studio-confirm-actions"><button type="button" onClick={() => setConfirmPublish(false)} disabled={saving} className="studio-secondary">Annulla</button><button type="button" onClick={saveArticle} disabled={saving || !storeStatus.ready} className="studio-publish">{saving ? "Salvataggio…" : originalSlug ? "Sì, aggiorna" : "Sì, pubblica"}</button></div>
          {message?.type === "error" && <p className="studio-confirm-error" role="alert">{message.text}</p>}
        </section>
      </div>}
    </div>
  );
}
