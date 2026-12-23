"use client";

import { ArrowLeft, BarChart3, BookOpen, ChevronRight, CircleAlert, Eye, MousePointer2, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./AdminStudio.module.css";

const formatCount = (n) => new Intl.NumberFormat("it-IT").format(n);
const formatDate = (date) => new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
const safeDate = (date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isValidReport = (report) => {
  if (!report || typeof report.configured !== "boolean") return false;
  if (!report.configured) return true;
  return [7,30,90].includes(report.days) && safeDate(report.since) && safeDate(report.through)
    && report.totals && ["pageViews","articleViews","engagedReads"].every((key) => validCount(report.totals[key]))
    && Array.isArray(report.daily) && report.daily.every((day) => safeDate(day.date) && ["pageViews","articleViews","engagedReads"].every((key) => validCount(day[key])))
    && Array.isArray(report.articles) && report.articles.every((article) => typeof article.slug === "string" && validCount(article.views) && validCount(article.engagedReads) && Array.isArray(article.daily)
      && article.daily.every((day) => safeDate(day.date) && validCount(day.views) && validCount(day.engagedReads)));
};

function MetricCard({ Icon, label, value, note }) {
  return <section className={styles.metricCard}><div className={styles.metricLabel}><Icon size={18} strokeWidth={1.7}/>{label}</div><strong>{formatCount(value)}</strong><p>{note}</p></section>;
}

function TrafficChart({ daily, options, metric, onMetric, since, through }) {
  const option = options.find((item) => item.key === metric) || options[0];
  const points = daily.map((day) => ({ date: day.date, value: day[option.key] ?? 0 }));
  const maxValue = Math.max(0, ...points.map((point) => point.value));
  const top = Math.max(4, Math.ceil(maxValue / 4) * 4);
  const chartRef = useRef(null);
  const [chartWidth, setChartWidth] = useState(720);
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return undefined;
    function measure() { setChartWidth(Math.max(280, Math.round(element.clientWidth))); }
    measure();
    if (!window.ResizeObserver) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [maxValue]);
  const width = chartWidth, height = 220, left = 44, right = 18, topPad = 14, bottom = 32;
  const x = (index) => points.length === 1 ? (width + left - right) / 2 : left + index / Math.max(1, points.length - 1) * (width - left - right);
  const y = (value) => topPad + (height - topPad - bottom) * (1 - value / top);
  const line = points.map((point,index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(point.value)}`).join(" ");
  const area = points.length > 1 ? `${line} L ${x(points.length-1)} ${y(0)} L ${x(0)} ${y(0)} Z` : "";
  const tickIndexes = new Set(points.length ? (width < 460 ? [0, Math.round((points.length-1)/2), points.length-1] : [0, ...[1,2,3].map((n) => Math.round((points.length-1)*n/4)), points.length-1]) : []);
  return <section className={styles.chartCard}>
    <div className={styles.chartHeader}><div><h2>Andamento giornaliero</h2><p>{formatDate(since)} – {formatDate(through)} · UTC</p></div><div className={styles.chartToggle} role="group" aria-label="Metrica del grafico">{options.map((item) => <button key={item.key} type="button" aria-pressed={option.key === item.key} onClick={() => onMetric(item.key)}>{item.label}</button>)}</div></div>
    {!maxValue ? <div className={styles.chartEmpty}><BarChart3 size={28} strokeWidth={1.4}/><p>Nessun dato per questa metrica nel periodo selezionato.</p></div> :
      <div ref={chartRef} className={styles.chartWrap}><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${option.label}: ${formatCount(points.reduce((sum,point) => sum + point.value,0))} nel periodo selezionato`}>
        <defs><linearGradient id="kroinos-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#829781" stopOpacity=".24"/><stop offset="100%" stopColor="#829781" stopOpacity=".02"/></linearGradient></defs>
        {[0,1,2,3,4].map((i) => {const value=top*i/4; return <g key={i}><line x1={left} x2={width-right} y1={y(value)} y2={y(value)} stroke="#e4e6e2" strokeDasharray={i ? "3 4" : undefined}/><text x={left-9} y={y(value)+4} textAnchor="end" fill="#777d73" fontSize="11">{formatCount(value)}</text></g>;})}
        {area && <path d={area} fill="url(#kroinos-chart-fill)"/>}<path d={line} fill="none" stroke="#58775c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
        {points.map((point,index) => <g key={point.date}><circle cx={x(index)} cy={y(point.value)} r={points.length > 35 ? 2 : 3.2} fill="#58775c"><title>{formatDate(point.date)}: {formatCount(point.value)}</title></circle>{tickIndexes.has(index) && <text x={x(index)} y={height-8} fill="#777d73" fontSize="11" textAnchor={index === 0 ? "start" : index === points.length-1 ? "end" : "middle"}>{formatDate(point.date)}</text>}</g>)}
      </svg></div>}
    {points.length > 0 && <details className={styles.chartTable}><summary>Mostra valori giornalieri</summary><table><thead><tr><th>Data</th><th>{option.label}</th></tr></thead><tbody>{points.map((point) => <tr key={point.date}><td>{formatDate(point.date)}</td><td>{formatCount(point.value)}</td></tr>)}</tbody></table></details>}
  </section>;
}

export default function AdminAnalytics({ articles, slug, onSelect, days, onDays }) {
  const [report, setReport] = useState(null);
  const [state, setState] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [metric, setMetric] = useState("pageViews");
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState("loading");
    setReport(null);
    async function load() {
      try {
        const response = await fetch(`/api/admin/analytics?days=${days}`, { signal: controller.signal, cache: "no-store" });
        if (response.status === 401) { window.location.reload(); return; }
        if (!response.ok) throw new Error("not available");
        const result = await response.json();
        if (!isValidReport(result) || (result.configured && result.days !== days)) throw new Error("invalid report");
        if (!active) return;
        setReport(result);
        setState(result.configured ? "ready" : "unconfigured");
      } catch (error) {
        if (active && error.name !== "AbortError") setState("error");
      }
    }
    load();
    return () => { active = false; controller.abort(); };
  }, [days, retry]);

  const articleMap = useMemo(() => new Map(articles.map((article) => [article.slug,article])), [articles]);
  const statsMap = useMemo(() => new Map((report?.articles || []).map((article) => [article.slug,article])), [report]);
  const article = slug && articleMap.get(slug);
  const articleStats = slug && statsMap.get(slug);
  const allRows = useMemo(() => {
    if (!report?.configured) return [];
    const known = articles.map((item) => ({ slug: item.slug, title: item.title, category: item.category, image: item.image, views: statsMap.get(item.slug)?.views || 0, engagedReads: statsMap.get(item.slug)?.engagedReads || 0 }));
    const historic = report.articles.filter((item) => !articleMap.has(item.slug)).map((item) => ({slug:item.slug,title:item.slug,category:"Non nell’archivio corrente",views:item.views,engagedReads:item.engagedReads}));
    return [...known,...historic].sort((a,b) => b.views-a.views || a.title.localeCompare(b.title,"it"));
  }, [report, articles, articleMap, statsMap]);
  const tracking = state === "ready" && report?.configured;
  const options = slug ? [{key:"views",label:"Visualizzazioni"},{key:"engagedReads",label:"Scorrimenti al 50%"}] : [{key:"pageViews",label:"Pagine"},{key:"articleViews",label:"Articoli"},{key:"engagedReads",label:"Scorrimenti al 50%"}];
  const graphDaily = tracking ? slug ? report.daily.map((day) => {
    const item = articleStats?.daily.find((entry) => entry.date === day.date);
    return {date:day.date, views:item?.views || 0, engagedReads:item?.engagedReads || 0};
  }) : report.daily : [];
  const weekTitle = slug ? article?.title || slug : "Come va Kroinos.";
  const pageViews = report?.totals?.pageViews ?? 0;
  const articleViews = slug ? articleStats?.views || 0 : report?.totals?.articleViews || 0;
  const engagedReads = slug ? articleStats?.engagedReads || 0 : report?.totals?.engagedReads || 0;

  return <section className={styles.workspace}>
    <div className={styles.hero}>
      <div>{slug && <button type="button" className={styles.backLink} onClick={() => { setMetric("pageViews"); onSelect(null); }}><ArrowLeft size={15}/> Tutte le metriche</button>}<p className={styles.eyebrow}>Workspace / Analytics</p><h1>{weekTitle}</h1><p>{slug ? "Visualizzazioni della storia e scorrimenti oltre il 50% del corpo dell’articolo." : "Segui le visite al sito e scopri quali storie vengono lette."}</p></div>
      <div className={styles.range} role="group" aria-label="Periodo analytics">{[7,30,90].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => onDays(n)}>{n} giorni</button>)}</div>
    </div>
    {state === "loading" && <section className={styles.analyticsState} role="status"><div className={styles.stateIcon}><RefreshCw size={22} strokeWidth={1.5}/></div><h2>Caricamento metriche…</h2><p>Recupero i dati del periodo selezionato.</p></section>}
    {state === "unconfigured" && <section className={styles.analyticsState} role="status"><div className={styles.stateIcon}><CircleAlert size={25} strokeWidth={1.5}/></div><h2>Analytics non configurato</h2><p>Il database delle metriche del sito non è ancora collegato. Configuralo sul server per iniziare a raccogliere i dati: non ci sono numeri stimati o storici da mostrare.</p></section>}
    {state === "error" && <section className={styles.analyticsState} role="alert"><div className={styles.stateIcon}><CircleAlert size={25} strokeWidth={1.5}/></div><h2>Metriche non disponibili</h2><p>Non è stato possibile recuperare i dati. Non mostriamo zeri al posto di un errore.</p><button type="button" className={styles.secondary} onClick={() => setRetry((value) => value+1)}><RefreshCw size={16}/> Riprova</button></section>}
    {tracking && <>
      <div className={`${styles.metricGrid} ${slug ? styles.articleMetrics : ""}`}>
        {!slug && <MetricCard Icon={Eye} label="Visualizzazioni pagine" value={pageViews} note="Tutte le pagine del sito"/>}
        <MetricCard Icon={BookOpen} label={slug ? "Visualizzazioni articolo" : "Visualizzazioni articoli"} value={articleViews} note={slug ? "Aperture di questa storia" : "Aperture delle storie"}/>
        <MetricCard Icon={MousePointer2} label="Scorrimenti al 50%" value={engagedReads} note="Raggiunta almeno metà del corpo della storia"/>
      </div>
      {(slug ? !articleViews && !engagedReads : !pageViews && !articleViews && !engagedReads) && <p className={styles.noData} role="status">Nessun dato ancora raccolto nel periodo selezionato.</p>}
      <TrafficChart daily={graphDaily} options={options} metric={metric} onMetric={setMetric} since={report.since} through={report.through}/>
      {!slug && <section className={styles.ranking}><div className={styles.rankingHeader}><div><h2>Prestazioni per articolo</h2><p>Seleziona una storia per approfondire i dati giornalieri.</p></div><span>Ordine per visualizzazioni</span></div>
        <div className={styles.tableScroll}><table><thead><tr><th>Articolo</th><th>Visualizzazioni</th><th>Scorrimenti al 50%</th><th><span className={styles.srOnly}>Dettagli</span></th></tr></thead><tbody>
          {allRows.map((row) => <tr key={row.slug}><td><button type="button" className={styles.rankedArticle} onClick={() => { setMetric("views"); onSelect(row.slug); }}>{row.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={row.image} alt="" loading="lazy"/>
          ) : <span className={styles.rankPlaceholder}><BookOpen size={17}/></span>}<span><strong>{row.title}</strong><small>{row.category}</small></span></button></td><td>{formatCount(row.views)}</td><td>{formatCount(row.engagedReads)}</td><td><button type="button" className={styles.rowMetricButton} aria-label={`Apri metriche di ${row.title}`} onClick={() => { setMetric("views"); onSelect(row.slug); }}><ChevronRight size={19}/></button></td></tr>)}
        </tbody></table>{!allRows.length && <p className={styles.noData}>Non ci sono ancora articoli.</p>}</div>
      </section>}
    </>}
    <p className={styles.analyticsNote}>Metriche aggregate per giorno UTC, non visitatori unici. Lo scorrimento indica che è stata raggiunta metà del corpo della storia, non la lettura effettiva. Alcune visite potrebbero non essere registrate.</p>
  </section>;
}
