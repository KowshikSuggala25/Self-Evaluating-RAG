import { passages, retrieve } from "./evidence";
import type { DocumentChunk } from "../types";

export type Reader = (query: string, context: string) => Promise<{answer: string; score: number}>;

async function loadRuntime() {
  const root = "/assets/reader-c41ae84-3.8.1/";
  const { env, pipeline } = await import(/* @vite-ignore */ root + "transformers.min.js");
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = root;
  env.backends.onnx.wasm.wasmPaths = new URL(root, location.origin).href;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  return pipeline;
}
export type Generate = (prompt: string) => Promise<string>;
let generator: Promise<Generate> | undefined;
export async function generateLocal(prompt: string) {
  generator ??= loadRuntime().then(async pipeline => {
    const model = await pipeline("text2text-generation", "t5", {device: "wasm", dtype: "q8"});
    return async (input: string) => (await model(input, {max_new_tokens: 48, do_sample: false}))[0].generated_text;
  }).catch(error => {
    generator = undefined;
    throw error;
  });
  return (await generator)(prompt);
}
async function loadReader(): Promise<Reader> {
  const pipeline = await loadRuntime();
  return pipeline("question-answering", "qa", {device: "wasm", dtype: "q8"});
}
let pending: Promise<Reader> | undefined;
export function browserReader() {
  return pending ??= loadReader().catch(error => {
    pending = undefined;
    throw error;
  });
}

// Rank sentences separately so a long paragraph cannot bury a short answer.
// The model sees filename metadata, never a suggested answer or example.
export async function readDocuments(query: string, docs: DocumentChunk[], read: Reader,
  threshold: number, active: () => boolean) {
  const units = passages(docs).map(p => ({id:p.id, source:p.source, content:p.text}));
  const contexts = [...retrieve(query, units), ...docs.slice(0, 3)];
  const results = [];
  const seen = new Set<string>();
  for (const {id, source, content} of contexts) {
    if (!active()) return null;
    const key = JSON.stringify([source, content]);
    if (seen.has(key)) continue;
    seen.add(key);
    const title = source.replace(/\.[a-z]{2,5}$/i, "").split(/\s+[-–—|]\s+/)[0].trim();
    const context = "The title is " + title + ". " + content;
    const prediction = await read(query, context);
    const answer = prediction.answer.trim();
    if (!answer || !Number.isFinite(prediction.score) || prediction.score < 0.12) continue;
    const inBody = content.includes(answer);
    if (!inBody && !source.includes(answer)) continue;
    const parent = docs.find(doc => doc.id === id)!;
    // For diffuse span scores, only quote the whole supporting context when
    // every query term matches. Filename answers always need a strong span.
    const quote = prediction.score < threshold;
    if (quote && (!inBody || !parent.isRelevant || (parent.similarityScore ?? 0) < threshold)) continue;
    results.push({answer, quote, parent, context, score: prediction.score, fromTitle: !inBody,
      evidence: {id, source, text: content}});
  }
  results.sort((a, b) => b.score - a.score);
  const best = results[0];
  if (!best || results.some(r => r.answer !== best.answer && (r.evidence.source !== best.evidence.source || best.score - r.score < 0.05) &&
    !r.answer.includes(best.answer) && !best.answer.includes(r.answer))) return null;
  if (best.quote) {
    const text = best.parent.content;
    return { ...best, answer: text, evidence: { ...best.evidence, text } };
  }
  return best;
}
