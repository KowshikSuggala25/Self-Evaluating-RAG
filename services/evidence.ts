import type { DocumentChunk } from "../types";

const ignored = new Set(
  "what where when which who whom whose why how is are was were do does did the a an of for to in on at from by about he she they it his her their i my we can could would should please tell me give explain describe happened happen be been being must may you this that and or with s".split(
    " ",
  ),
);
const roots: Record<string, string> = {
  funded: "fund",
  funds: "fund",
  funding: "fund",
  studying: "study",
  studies: "study",
  operating: "operate",
  operates: "operate",
  used: "use",
  uses: "use",
  using: "use",
  cooling: "cool",
  coolant: "cool",
  temperature: "temp",
  temperatures: "temp",
  maximum: "limit",
  allowed: "allow",
  location: "locate",
  located: "locate",
  failed: "fail",
  failure: "fail",
  fails: "fail",
  caused: "cause",
  causes: "cause",
};

function terms(text: string) {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*%?/gu) ?? [];
  return new Set(
    words
      .filter((w) => !ignored.has(w))
      .map((w) => (Object.hasOwn(roots, w) ? roots[w] : w)),
  );
}

export function retrieve(query: string, documents: DocumentChunk[], limit = 8) {
  const focus = [...terms(query)];
  const docs = documents.map((doc) => ({
    doc,
    body: terms(doc.content),
    title: terms(doc.source.replace(/\.[a-z]{2,5}$/i, "").replace(/_/g, " ")),
  }));
  const weights = focus.map((term) => ({
    term,
    weight:
      1 +
      Math.log(
        (docs.length + 1) /
          (1 +
            docs.filter((d) => d.body.has(term) || d.title.has(term)).length),
      ),
  }));
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  return docs
    .map(({ doc, body, title }) => {
      const matches = weights.filter(
        (w) => body.has(w.term) || title.has(w.term),
      );
      const score = matches.reduce(
        (sum, w) => sum + w.weight * (body.has(w.term) ? 1 : 0.85),
        0,
      );
      return {
        ...doc,
        similarityScore: total ? score / total : 0,
        isRelevant: matches.length > 0 && matches.length === focus.length,
        relevanceReasoning: `Matched ${matches.length} of ${focus.length} query terms in the text and source name.`,
      };
    })
    .filter((d) => d.similarityScore > 0)
    .sort(
      (a, b) =>
        b.similarityScore - a.similarityScore || a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}

export function splitText(text: string) {
  return text
    .trim()
    .split(/\n+|(?<!\bDr\.)(?<!\bMr\.)(?<!\bMs\.)(?<!\bMrs\.)(?<=[.!?])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function passages(docs: DocumentChunk[]) {
  return docs.flatMap((doc) =>
    splitText(doc.content).map((text) => ({
      source: doc.source,
      id: doc.id,
      text,
    })),
  );
}

export type Passage = ReturnType<typeof passages>[number];

export function numbersSupported(answer: string, evidence: Passage[]) {
  const numbers = (s: string) => s.match(/[-+]?\d+(?:[.,]\d+)*%?/g) ?? [];
  const supported = new Set(evidence.flatMap((p) => numbers(p.text)));
  return numbers(answer).every((n) => supported.has(n));
}
