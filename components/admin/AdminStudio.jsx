"use client";

import Link from "next/link";
import { ArrowUpRight, BarChart3, ChevronRight, LayoutGrid, Library, List, LogOut, Mail, MoreHorizontal, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import CanvasArticleEditor from "@/components/admin/CanvasArticleEditor";
import AdminAnalytics from "@/components/admin/AdminAnalytics";
import AdminNewsletter from "@/components/admin/AdminNewsletter";
import styles from "./AdminStudio.module.css";

function readLocalDraft(slug) {
  try {
    const raw = window.localStorage.getItem(`kroinos-article-draft-${slug}`);
    const draft = raw && JSON.parse(raw);
    if (!draft || typeof draft !== "object" || !Array.isArray(draft.blocks)) return null;
    return {
      title: typeof draft.title === "string" ? draft.title : "",
      category: typeof draft.category === "string" ? draft.category : "",
      region: typeof draft.region === "string" ? draft.region : "",
      author: typeof draft.author === "string" ? draft.author : "",
      publishedAt: typeof draft.publishedAt === "string" ? draft.publishedAt : "",
      image: typeof draft.coverImageData === "string" && draft.coverImageData.startsWith("data:image/") ? draft.coverImageData : typeof draft.image === "string" ? draft.image : ""
    };
  } catch {
    return null;
  }
}

function LibraryCard({ article, layout, onCreate, onEdit, onDelete, onAnalytics }) {
  const menuRef = useRef(null);
  const closeMenu = () => { if (menuRef.current) menuRef.current.open = false; };
  useEffect(() => {
    function closeOutside(event) { if (!menuRef.current?.contains(event.target)) closeMenu(); }
    function closeOnEscape(event) { if (event.key === "Escape") closeMenu(); }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOutside); document.removeEventListener("keydown", closeOnEscape); };
  }, []);
  const localOnly = article.localOnly;
  const title = article.title || "Articolo senza titolo";
  const edit = () => localOnly ? onCreate() : onEdit(article.original || article);

  return (
    <article className={`${styles.card} ${layout === "list" ? styles.rowCard : ""}`}>
      <div className={styles.cardImage}>
        {article.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={article.image} alt="" loading="lazy" />
        ) : <div className={styles.noImage}><Library size={26} strokeWidth={1.3} /></div>}
        <span className={styles.categoryBadge}>{article.category || "Senza categoria"}</span>
      </div>
      {!localOnly && <details ref={menuRef} className={styles.cardMenu}>
        <summary aria-label={`Azioni per ${title}`} title="Altre azioni"><MoreHorizontal size={20} /></summary>
        <div className={styles.menuPopup}>
          <Link href={`/article/${article.slug}`} target="_blank" rel="noreferrer" onClick={closeMenu}><ArrowUpRight size={16}/> Apri sul sito</Link>
          <button type="button" onClick={() => { closeMenu(); onAnalytics(article.slug); }}><BarChart3 size={16}/> Metriche articolo</button>
          <button type="button" className={styles.dangerAction} onClick={() => { closeMenu(); onDelete(article.original || article); }} aria-label={`Elimina ${title}`}><Trash2 size={16}/> Elimina</button>
        </div>
      </details>}
      <div className={styles.cardContent}>
        <div className={styles.cardMeta}>{article.region || "Territorio"}<span>·</span>{article.date || (article.publishedAt ? new Date(article.publishedAt + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "Da pubblicare")}</div>
        <h2>{title}</h2>
      </div>
      <div className={styles.cardFooter}>
        <span className={`${styles.cardStatus} ${article.localDraft ? styles.draftStatus : ""}`} title={article.localDraft ? "Bozza privata salvata in questo browser, non pubblicata" : "Articolo pubblicato"}><i />{localOnly ? "Bozza locale" : article.localDraft ? "Modifiche locali" : "Pubblicato"}</span>
        <div className={styles.cardActions}>
          {!localOnly && <button type="button" onClick={() => onAnalytics(article.slug)} aria-label={`Metriche di ${title}`} title="Metriche"><BarChart3 size={17} /></button>}
          <button type="button" onClick={edit} className={styles.editAction}>{article.localDraft ? "Riprendi" : "Modifica"}<ChevronRight size={15}/></button>
        </div>
      </div>
    </article>
  );
}

function ArticleLibrary({ articles, drafts, storeStatus, onCreate, onEdit, onDelete, onAnalytics }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("recent");
  const [layout, setLayout] = useState("grid");
  const searchRef = useRef(null);
  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const entries = useMemo(() => {
    const list = articles.map((article) => ({...article, original: article, localDraft: Boolean(drafts[article.slug])}));
    if (drafts.new && !articles.some((item) => item.slug === "new")) list.unshift({...drafts.new, slug: "__local-new__", localOnly: true, localDraft: true});
    return list;
  }, [articles, drafts]);
  const categories = [...new Set(entries.map((article) => status === "drafts" && !article.localOnly ? drafts[article.slug]?.category : article.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, "it"));
  const countDrafts = entries.filter((entry) => entry.localDraft).length;
  const filtered = entries.filter((entry) => {
    const item = status === "drafts" && !entry.localOnly && drafts[entry.slug] ? {...entry, ...drafts[entry.slug]} : entry;
    return (status === "all" || (status === "drafts" ? entry.localDraft : !entry.localOnly))
      && (!category || item.category === category)
      && [item.title,item.category,item.region,item.author].join(" ").toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it"));
  }).map((entry) => status === "drafts" && !entry.localOnly && drafts[entry.slug] ? {...entry, ...drafts[entry.slug], date: ""} : entry)
    .sort((a,b) => {
      if (a.localOnly !== b.localOnly && sort === "recent") return a.localOnly ? -1 : b.localOnly ? 1 : 0;
      if (sort === "title") return (a.title || "").localeCompare(b.title || "", "it");
      return sort === "oldest" ? String(a.publishedAt || "").localeCompare(String(b.publishedAt || "")) : String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
    });

  return (
    <section className={styles.workspace}>
      <div className={styles.hero}>
        <div><p className={styles.eyebrow}>Workspace / Redazione</p><h1>La tua redazione.</h1><p>Scrivi, organizza e pubblica le storie di Kroinos.</p></div>
        <button type="button" onClick={onCreate} className={styles.primary}><Plus size={19}/>{drafts.new ? "Riprendi bozza" : "Nuovo articolo"}</button>
      </div>
      {!storeStatus.ready && <div className={styles.warning} role="status">Configura l’archivio GitHub prima di pubblicare dal sito online.</div>}
      {storeStatus.warning && <div className={styles.warning} role="status">{storeStatus.warning}</div>}
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="group" aria-label="Stato articoli">
          {[["all","Tutti gli articoli",entries.length],["drafts","Bozze locali",countDrafts],["published","Pubblicati",articles.length]].map(([key,label,count]) => <button key={key} type="button" onClick={() => setStatus(key)} aria-pressed={status === key}>{label}<span>{count}</span></button>)}
        </div>
        <div className={styles.filters}>
          <label className={styles.search}><Search size={16}/><input ref={searchRef} aria-label="Cerca articoli" placeholder="Cerca articolo…" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label>
          <select aria-label="Filtra categoria" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Categorie</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
          <select aria-label="Ordina articoli" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Più recenti</option><option value="oldest">Meno recenti</option><option value="title">Titolo A–Z</option></select>
          <div className={styles.layoutToggle} role="group" aria-label="Visualizzazione articoli"><button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")} aria-label="Vista griglia"><LayoutGrid size={17}/></button><button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")} aria-label="Vista elenco"><List size={18}/></button></div>
        </div>
      </div>
      {status === "drafts" && <p className={styles.draftExplanation}>Le bozze sono salvate solo in questo browser. Le modifiche locali a un articolo pubblicato non aggiornano il sito finché non confermi la pubblicazione.</p>}
      <div className={styles.resultMeta}><span>{filtered.length} {filtered.length === 1 ? "articolo" : "articoli"}</span><span>{storeStatus.mode === "github" ? "GitHub collegato" : "Archivio locale"}</span></div>
      {filtered.length ? <div className={layout === "list" ? styles.cardList : styles.cardGrid}>{filtered.map((article) => <LibraryCard key={article.slug} article={article} layout={layout} onCreate={onCreate} onEdit={onEdit} onDelete={onDelete} onAnalytics={onAnalytics}/>)}</div> :
        <div className={styles.empty}><Library size={30} strokeWidth={1.3}/><h2>{status === "drafts" && !query && !category ? "Nessuna bozza locale" : query || category ? "Nessun articolo trovato" : "Inizia dal primo articolo"}</h2><p>{status === "drafts" ? "Le bozze salvate su questo dispositivo appariranno qui." : query || category ? "Prova a cambiare la ricerca o la categoria." : "Crea una storia e guardala in anteprima prima di pubblicarla."}</p><button className={styles.secondary} onClick={query || category ? () => { setQuery(""); setCategory(""); } : onCreate}>{query || category ? "Rimuovi filtri" : drafts.new ? "Riprendi bozza" : "Nuovo articolo"}</button></div>}
    </section>
  );
}

function DeleteDialog({ article, busy, error, onCancel, onConfirm }) {
  if (!article) return null;
  return (
    <div className={styles.dialogBackdrop} role="dialog" aria-modal="true" aria-labelledby="delete-title">
      <div className={styles.dialog}>
        <div className={styles.deleteMark}><Trash2 size={20}/></div>
        <h2 id="delete-title">Eliminare l’articolo?</h2>
        <p>“{article.title}” non sarà più visibile sul sito. Questa azione viene salvata nell’archivio editoriale.</p>
        {error && <p className={styles.errorNotice} role="alert">{error}</p>}
        <div className={styles.dialogActions}>
          <button type="button" onClick={onCancel} disabled={busy} className={styles.secondary}>Annulla</button>
          <button type="button" onClick={onConfirm} disabled={busy} className={styles.dangerButton}>{busy ? "Elimino…" : "Sì, elimina"}</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminStudio({ initialArticles, storeStatus }) {
  const [articles, setArticles] = useState(initialArticles);
  const [view, setView] = useState("library");
  const [editingArticle, setEditingArticle] = useState(null);
  const [editorKey, setEditorKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [drafts, setDrafts] = useState(() => Object.create(null));
  const [analyticsSlug, setAnalyticsSlug] = useState(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);

  useEffect(() => {
    if (view !== "library") return undefined;
    function refreshDrafts() {
      const storage = Object.create(null);
      for (const slug of ["new", ...articles.map((item) => item.slug)]) {
        const draft = readLocalDraft(slug);
        if (draft) storage[slug] = draft;
      }
      setDrafts(storage);
    }
    refreshDrafts();
    window.addEventListener("storage", refreshDrafts);
    window.addEventListener("focus", refreshDrafts);
    return () => { window.removeEventListener("storage", refreshDrafts); window.removeEventListener("focus", refreshDrafts); };
  }, [articles, view]);

  function createArticle() { setEditingArticle(null); setEditorKey((value) => value + 1); setView("editor"); }
  function editArticle(article) { setEditingArticle(article); setEditorKey((value) => value + 1); setView("editor"); }
  function showAnalytics(slug = null) { setAnalyticsSlug(slug); setView("analytics"); }

  function handleSaved(article, previousSlug) {
    setArticles((current) => [article, ...current.filter((item) => item.slug !== previousSlug && item.slug !== article.slug)]);
    setEditingArticle(article);
  }

  async function deleteArticle() {
    setDeleteError("");
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/articles/${encodeURIComponent(deleteTarget.slug)}`, { method: "DELETE" });
      const result = await response.json();
      if (response.status === 401) return window.location.reload();
      if (!response.ok) throw new Error(result.error || "Non è stato possibile eliminare l’articolo.");
      setArticles((current) => current.filter((article) => article.slug !== deleteTarget.slug));
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(error.message);
    } finally { setDeleting(false); }
  }

  async function logout() { await fetch("/api/admin/logout", { method: "POST" }); window.location.reload(); }

  if (view === "editor") return <CanvasArticleEditor key={editorKey} article={editingArticle} storeStatus={storeStatus} onBack={() => setView("library")} onSaved={handleSaved}/>;

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>Kroinos<span>.</span><small>Studio</small></div>
        <nav className={styles.nav} aria-label="Redazione">
          <button type="button" onClick={() => setView("library")} aria-current={view === "library" ? "page" : undefined}><Library size={17}/> Articoli</button>
          <button type="button" onClick={() => showAnalytics()} aria-current={view === "analytics" ? "page" : undefined}><BarChart3 size={17}/> Analytics</button>
          <button type="button" onClick={() => setView("newsletter")} aria-current={view === "newsletter" ? "page" : undefined}><Mail size={17}/> Lettere</button>
          <Link href="/" target="_blank" rel="noreferrer" className={styles.siteLink}><ArrowUpRight size={17}/> <span>Vai al sito</span></Link>
        </nav>
        <div className={styles.account}><span>Area redazione</span><button type="button" onClick={logout} aria-label="Esci"><LogOut size={15}/><span>Esci</span></button></div>
      </header>
      <div className={styles.scroll}>
        {view === "library" ? <ArticleLibrary articles={articles} drafts={drafts} storeStatus={storeStatus} onCreate={createArticle} onEdit={editArticle} onDelete={setDeleteTarget} onAnalytics={showAnalytics}/> :
          view === "analytics" ? <AdminAnalytics articles={articles} slug={analyticsSlug} onSelect={setAnalyticsSlug} days={analyticsDays} onDays={setAnalyticsDays}/> : <AdminNewsletter/>}
      </div>
      <DeleteDialog article={deleteTarget} busy={deleting} error={deleteError} onCancel={() => { setDeleteTarget(null); setDeleteError(""); }} onConfirm={deleteArticle}/>
    </main>
  );
}
