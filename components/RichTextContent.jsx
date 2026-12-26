import { inlineStyle, textRuns } from "@/lib/rich-text.mjs";

export default function RichTextContent({ block }) {
  // React escapes every text node; no stored HTML is ever interpreted.
  if (!Array.isArray(block.runs)) return <span className={`${block.bold ? "font-semibold" : ""} ${block.italic ? "italic" : ""}`}>{block.text}</span>;
  return textRuns(block).map((run, index) => <span key={index} style={inlineStyle(run)}>{run.text}</span>);
}
