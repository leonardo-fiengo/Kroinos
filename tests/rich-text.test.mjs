import { test } from "node:test";
import assert from "node:assert/strict";
import { inlineStyle, mergeRuns, richPatch, textRuns, headingLevel } from "../lib/rich-text.mjs";

test("legacy text and marks remain readable", () => {
  assert.deepEqual(textRuns({text:"Legacy paragraph",bold:true,italic:true}), [{text:"Legacy paragraph",bold:true,italic:true}]);
  assert.deepEqual(textRuns({text:"Legacy paragraph"}), [{text:"Legacy paragraph"}]);
});
test("rich selected runs preserve plain text, whitespace and approved styles", () => {
  const block = {text:" alpha beta\n\n gamma ",runs:[{text:" alpha "},{text:"beta",bold:true,italic:true,font:"arial",size:24},{text:"\n\n gamma "}]};
  assert.deepEqual(richPatch(block,{trim:true}), {text:"alpha beta\n\n gamma",bold:false,italic:false,runs:[{text:"alpha "},{text:"beta",bold:true,italic:true,font:"arial",size:24},{text:"\n\n gamma"}]});
  assert.deepEqual(richPatch(block,{trim:true,maxLength:8}).runs,[{text:"alpha "},{text:"be",bold:true,italic:true,font:"arial",size:24}]);
});
test("untrusted formatting tokens and malformed runs are inert", () => {
  const text = "<img onerror=alert(1)>";
  assert.deepEqual(textRuns({text,runs:[{text,bold:"true",italic:false,font:"url(https://attacker.invalid)",size:999,html:"<script>",href:"javascript:alert(1)"}]}), [{text}]);
  assert.deepEqual(textRuns({text,runs:[{text:"mismatch",bold:true}]}),[{text}]);
  assert.deepEqual(inlineStyle({font:"constructor",size:900}),{});
});
test("adjacent matching marks coalesce and heading levels normalize", () => {
  assert.deepEqual(mergeRuns([{text:"a",bold:true},{text:"b",bold:true},{text:"c"}]),[{text:"ab",bold:true},{text:"c"}]);
  assert.equal(headingLevel({level:1}),1); assert.equal(headingLevel({level:99}),2);
});
