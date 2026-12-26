"use client";

import { Bold, Italic, Underline, Eraser } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FONT_SIZES, inlineStyle, mergeRuns, textRuns, headingLevel } from "@/lib/rich-text.mjs";

const FONT_NAMES = { georgia: "Georgia", times: "Times New Roman", arial: "Arial", verdana: "Verdana", courier: "Courier New" };

function fontToken(value) {
  const first = String(value || "").split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  return Object.keys(FONT_NAMES).find(key => FONT_NAMES[key].toLowerCase() === first) || "";
}

function readRuns(root) {
  const runs = [];
  function newline(mark) { runs.push({ text: "\n", ...mark }); }
  function visit(node, inherited) {
    if (node.nodeType === Node.TEXT_NODE) {
      runs.push({ text: node.textContent, ...inherited });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "IMG"].includes(tag)) return;
    const mark = { ...inherited };
    const style = node.style;
    if (/^(B|STRONG)$/.test(tag)) mark.bold = true;
    if (/^(I|EM)$/.test(tag)) mark.italic = true;
    if (tag === "U") mark.underline = true;
    if (style.fontWeight) mark.bold = style.fontWeight === "bold" || Number(style.fontWeight) >= 600;
    if (style.fontStyle) mark.italic = style.fontStyle === "italic" || style.fontStyle === "oblique";
    if (style.textDecoration || style.textDecorationLine) mark.underline = (style.textDecoration || style.textDecorationLine).includes("underline");
    if (style.fontFamily || node.getAttribute("face")) mark.font = fontToken(style.fontFamily || node.getAttribute("face"));
    if (style.fontSize || node.getAttribute("size")) {
      const cssSize = {"x-small":10,"small":13,"medium":16,"large":18,"x-large":24,"xx-large":32,"xxx-large":48,"-webkit-xxx-large":48}[style.fontSize];
      const px = cssSize || parseFloat(style.fontSize);
      const legacy = Number(node.getAttribute("size"));
      mark.size = FONT_SIZES.includes(px) ? px : FONT_SIZES[legacy - 1];
    }
    if (tag === "BR") { newline(mark); return; }
    // A single BR in an empty line is the browser’s caret placeholder.
    if (["DIV", "P"].includes(tag) && node.childNodes.length === 1 && node.firstChild.tagName === "BR") return;
    visitChildren(node, mark);
  }
  function visitChildren(parent, mark) {
    let previous = null;
    for (const child of parent.childNodes) {
      const block = node => node && ["DIV", "P"].includes(node.tagName);
      if (previous && (block(previous) || block(child))) newline(mark);
      visit(child, mark);
      previous = child;
    }
  }
  if (root.childNodes.length === 1 && root.firstChild.tagName === "BR") return [];
  visitChildren(root, {});
  return mergeRuns(runs);
}

function writeRuns(root, runs) {
  root.replaceChildren();
  runs.forEach(run => {
    const span = document.createElement("span");
    Object.assign(span.style, inlineStyle(run));
    span.textContent = run.text;
    root.append(span);
  });
}

function selectionIn(root) {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return root.contains(range.startContainer) && root.contains(range.endContainer) ? range.cloneRange() : null;
}

function ToolbarButton({ label, pressed, action, children }) {
  return <button type="button" className="studio-rich-button" aria-label={label} aria-pressed={pressed} title={label} onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()} onClick={action}>{children}</button>;
}

function RichToolbar({ block, format, onFormat, onType, remember }) {
  const styleValue = block.type === "heading" ? (block.titleStyle ? "title" : "h" + headingLevel(block)) : block.type;
  return <div className="studio-rich-toolbar" role="toolbar" aria-label="Formattazione del testo" onClick={event => event.stopPropagation()}>
    <select aria-label="Stile paragrafo" title="Stile paragrafo" value={styleValue} onPointerDown={remember} onFocus={remember} onChange={event => onType(event.target.value)}>
      <option value="paragraph">Paragrafo</option><option value="title">Titolo</option><option value="h1">Intestazione 1</option><option value="h2">Intestazione 2</option><option value="h3">Intestazione 3</option><option value="quote">Citazione</option>
    </select>
    <span className="studio-rich-divider" />
    <select aria-label="Carattere" title="Carattere" value={format.font || ""} onPointerDown={remember} onFocus={remember} onChange={event => onFormat("fontName", event.target.value)}>
      <option value="" disabled>Predefinito</option>{Object.entries(FONT_NAMES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
    <select aria-label="Dimensione carattere" title="Dimensione carattere" value={format.size || ""} onPointerDown={remember} onFocus={remember} onChange={event => onFormat("fontSize", event.target.value)}>
      <option value="" disabled>Auto</option>{FONT_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
    </select>
    <span className="studio-rich-divider" />
    <ToolbarButton label="Grassetto" pressed={format.bold} action={() => onFormat("bold")}><Bold size={16}/></ToolbarButton>
    <ToolbarButton label="Corsivo" pressed={format.italic} action={() => onFormat("italic")}><Italic size={16}/></ToolbarButton>
    <ToolbarButton label="Sottolineato" pressed={format.underline} action={() => onFormat("underline")}><Underline size={16}/></ToolbarButton>
    <ToolbarButton label="Rimuovi formattazione" action={() => onFormat("removeFormat")}><Eraser size={16}/></ToolbarButton>
  </div>;
}

export default function RichTextEditor({ block, selected, onUpdate, onFocus, label, placeholder, className }) {
  const ref = useRef(null);
  const bookmark = useRef(null);
  const live = useRef("");
  const formatting = useRef(false);
  const [format, setFormat] = useState({});

  function sync(history = "typing") {
    const root = ref.current;
    if (!root) return;
    const runs = readRuns(root);
    const text = runs.map(run => run.text).join("");
    const next = JSON.stringify(runs);
    if (next === live.current) return;
    live.current = next;
    onUpdate({ text, runs, bold: false, italic: false }, history);
  }
  function remember() {
    if (!ref.current) return;
    const range = selectionIn(ref.current);
    if (!range) return;
    bookmark.current = range;
    const el = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
    const span = el?.closest("span, font");
    const directSize = {"x-small":10,"small":13,"medium":16,"large":18,"x-large":24,"xx-large":32,"xxx-large":48,"-webkit-xxx-large":48}[span?.style.fontSize] || parseFloat(span?.style.fontSize || "");
    const queriedSize = Number(document.queryCommandValue("fontSize"));
    setFormat({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      font: fontToken(span?.style.fontFamily || span?.getAttribute("face")),
      size: FONT_SIZES.includes(directSize) ? directSize : (span?.hasAttribute("size") ? FONT_SIZES[queriedSize - 1] : "")
    });
  }

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const runs = textRuns(block);
    const encoded = JSON.stringify(runs);
    if (encoded !== live.current) {
      writeRuns(root, runs);
      live.current = encoded;
      bookmark.current = null;
    }
  }, [block.text, block.runs, block.bold, block.italic]); // stable DOM preserves typing and range
  useEffect(() => {
    if (!selected) return;
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, [selected]);

  function restore() {
    const root = ref.current;
    if (!root) return false;
    const remembered = bookmark.current;
    root.focus({ preventScroll: true });
    if (remembered && root.contains(remembered.startContainer) && root.contains(remembered.endContainer)) {
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(remembered);
    }
    return Boolean(selectionIn(root));
  }

  function command(name, value) {
    if (!restore()) return;
    formatting.current = true;
    document.execCommand("styleWithCSS", false, true);
    if (name === "fontName") {
      // Fixed safe font names only. Reset font by removing font formatting on
      // the selected runs, never by injecting a CSS string.
      if (Object.hasOwn(FONT_NAMES, value)) document.execCommand(name, false, FONT_NAMES[value]);
    } else if (name === "fontSize") {
      if (FONT_SIZES.includes(Number(value))) document.execCommand(name, false, String(FONT_SIZES.indexOf(Number(value)) + 1));
    } else document.execCommand(name, false);
    sync("format");
    formatting.current = false;
    remember();
  }

  function changeType(type) {
    const container = ref.current?.closest("[data-block-id]");
    if (type === "paragraph" || type === "quote") onUpdate({ type, titleStyle: false }, "format");
    else onUpdate({ type: "heading", level: type === "title" ? 1 : Number(type.slice(1)), titleStyle: type === "title" }, "format");
    restore();
    window.requestAnimationFrame(() => {
      const target = container?.querySelector("[data-rich-text]");
      if (target && target !== ref.current) target.focus({preventScroll:true});
    });
  }

  return <>
    {selected && <RichToolbar block={block} format={format} onFormat={command} onType={changeType} remember={remember} />}
    <div
      ref={ref}
      role="textbox"
      aria-label={label}
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      className={`studio-rich-input ${className || ""}`}
      data-placeholder={placeholder}
      data-rich-text
      onFocus={() => { onFocus(); remember(); }}
      onClick={event => { event.stopPropagation(); remember(); }}
      onInput={() => { sync(formatting.current ? "format" : "typing"); remember(); }}
      onBlur={remember}
      onPaste={event => { event.preventDefault(); document.execCommand("insertText", false, event.clipboardData.getData("text/plain")); sync(); }}
      onDrop={event => { event.preventDefault(); }}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && ["b","i","u"].includes(event.key.toLowerCase())) {
          event.preventDefault();
          remember();
          command({b:"bold",i:"italic",u:"underline"}[event.key.toLowerCase()]);
        }
      }}
    />
  </>;
}
