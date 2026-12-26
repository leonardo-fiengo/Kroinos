/** Rich text is stored as data, never HTML. Plain text remains the canonical
 * search/reading-time/old-client representation. Only fixed typography tokens
 * are accepted; malformed or mismatched runs fall back to the original text. */
export const FONT_FAMILIES = {
  georgia: "Georgia, serif",
  times: '"Times New Roman", Times, serif',
  arial: "Arial, Helvetica, sans-serif",
  verdana: "Verdana, sans-serif",
  courier: '"Courier New", Courier, monospace'
};
export const FONT_SIZES = [10, 13, 16, 18, 24, 32, 48];
const MAX_RUNS = 2000;

function marks(value) {
  return {
    ...(value?.bold === true ? { bold: true } : {}),
    ...(value?.italic === true ? { italic: true } : {}),
    ...(value?.underline === true ? { underline: true } : {}),
    ...(typeof value?.font === "string" && Object.hasOwn(FONT_FAMILIES, value.font) ? { font: value.font } : {}),
    ...(FONT_SIZES.includes(value?.size) ? { size: value.size } : {})
  };
}

export function mergeRuns(values) {
  const clean = [];
  for (const value of values) {
    if (typeof value?.text !== "string" || !value.text) continue;
    const run = { text: value.text, ...marks(value) };
    const previous = clean.at(-1);
    if (previous && JSON.stringify(marks(previous)) === JSON.stringify(marks(run))) previous.text += run.text;
    else clean.push(run);
  }
  return clean;
}

export function textRuns(block, { trim = false, maxLength = Infinity } = {}) {
  const text = typeof block?.text === "string" ? block.text : "";
  let runs = [];
  if (Array.isArray(block?.runs) && block.runs.length <= MAX_RUNS) {
    runs = mergeRuns(block.runs);
  }
  if (runs.map(run => run.text).join("") !== text) {
    runs = text ? [{ text, ...marks(block) }] : [];
  }
  const start = trim ? text.length - text.trimStart().length : 0;
  const end = Math.min(trim ? text.trimEnd().length : text.length, start + maxLength);
  let offset = 0;
  return mergeRuns(runs.map(run => {
    const from = Math.max(start - offset, 0);
    const to = Math.max(0, Math.min(run.text.length, end - offset));
    offset += run.text.length;
    return { ...run, text: run.text.slice(from, Math.max(from, to)) };
  }));
}

export function richPatch(block, options) {
  const runs = textRuns(block, options);
  return { text: runs.map(run => run.text).join(""), runs, bold: false, italic: false };
}

export function inlineStyle(run) {
  const style = {};
  if (run.bold) style.fontWeight = 700;
  if (run.italic) style.fontStyle = "italic";
  if (run.underline) style.textDecoration = "underline";
  if (typeof run.font === "string" && Object.hasOwn(FONT_FAMILIES, run.font)) style.fontFamily = FONT_FAMILIES[run.font];
  if (FONT_SIZES.includes(run.size)) style.fontSize = `${run.size}px`;
  return style;
}

export function headingLevel(block) {
  return [1, 2, 3].includes(Number(block?.level)) ? Number(block.level) : 2;
}

export function headingClass(block) {
  if (block?.titleStyle === true) return "text-5xl md:text-6xl";
  if (headingLevel(block) === 1) return "text-[2.8rem] md:text-[3.5rem]";
  if (headingLevel(block) === 3) return "text-3xl md:text-4xl";
  return "text-4xl md:text-5xl";
}
