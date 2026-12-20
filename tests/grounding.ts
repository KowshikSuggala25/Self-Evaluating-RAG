import assert from "node:assert/strict";
import { runRAGPipeline } from "../services/ragEngine";
import { INITIAL_SUGGESTIONS, KNOWLEDGE_BASE } from "../constants";
import { PipelineState, PipelineStatus } from "../types";
import { requestBody } from "../functions/geminiRequest.mjs";

const agent = { temperature: 0 };
const config = {
  minConsistencyScore: 0.8,
  relevanceAgent: agent,
  generatorAgent: agent,
  factCheckAgent: agent,
};
const docs = KNOWLEDGE_BASE.documents;
const calls: any[] = [];
let responses: any[] = [];
globalThis.fetch = async (_, init) => {
  calls.push(JSON.parse(String(init?.body)));
  const next = responses.shift();
  if (next === undefined)
    return Response.json(
      { error: "Gemini proxy request failed" },
      { status: 404 },
    );
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }],
  });
};
let count = 0;
async function run(query: string, expected: RegExp, documents = docs) {
  const state = {} as PipelineState;
  await runRAGPipeline(
    query,
    documents,
    config,
    (partial) => {
      if (partial.generatedAnswer)
        assert.equal(partial.status, PipelineStatus.COMPLETE);
      Object.assign(state, partial);
    },
    () => {},
  );
  assert.equal(state.status, PipelineStatus.COMPLETE);
  assert.match(
    state.generatedAnswer,
    expected,
    query + " => " + state.generatedAnswer,
  );
  for (const p of state.evidence ?? [])
    assert.ok(
      documents.some((d) => d.id === p.id && d.content.includes(p.text)),
    );
  count++;
  return state;
}
const no = /couldn’t confirm/;
const expected = [
  /^Operating temperature must be maintained below 3 Kelvin\./,
  /Global Science Directorate/,
  /coffee back into beans/,
  /liquid helium, not water/,
  no,
];
for (const [i, q] of INITIAL_SUGGESTIONS.entries()) await run(q, expected[i]);
await run("What is the price of the Chronos Core?", no);
await run("What happened in Incident 7-B?", no);
await run("Where does Ravi study?", no, [
  { id: "r", source: "resume", content: "Ravi works at IARE." },
]);
await run("What is the field variance?", /0\.04%/);
await run("Who funds Project Chronos?", no, [
  docs[3],
  {
    id: "other",
    source: "Funding",
    content: "Project Chronos is funded by Delta under grant 35.",
  },
]);
await run("What is the password?", no, []);
await run(
  "Who funds Project Chronos?",
  /Global Science Directorate/,
  [...docs].reverse(),
);
const q = INITIAL_SUGGESTIONS[0];
await run("What is the temperature of the Chronos Core?", expected[0]);
await run("What is the CGPA?", /8.50/, [
  { id: "a", source: "grade", content: "CGPA: 8.50/10" },
]);
await run("What is the pressure?", no, [
  { id: "a", source: "log", content: "Pressure is 3 psi. Pressure is 7 psi." },
]);
await run("What is the field variance?", /0\.04%/, [
  { id: "v", source: "table", content: "Field variance: 0.04%\nOwner: Lena" },
]);
const relevant = { isRelevant: true, reasoning: "matches" };
const draft = { answer: "Below 3 Kelvin.", citations: [2] };
const ok = {
  score: 0.95,
  reasoning: "supported",
  hallucinationDetected: false,
};
responses = [relevant, { ...relevant, isRelevant: false }, draft, ok];
assert.equal(
  (await run(q, /^Below 3 Kelvin\./)).verificationStatus,
  "verified",
);
assert.equal(JSON.parse(calls.at(-1).contents).query, q);
for (const invalid of [
  { ...draft, answer: "Below 30 Kelvin." },
  { ...draft, citations: [98] },
  { ...draft, citations: [] },
]) {
  responses = [relevant, { ...relevant, isRelevant: false }, invalid];
  await run(q, no);
}
for (const verdict of [
  { ...ok, score: 0.65 },
  { ...ok, hallucinationDetected: true },
]) {
  responses = [relevant, { ...relevant, isRelevant: false }, draft, verdict];
  await run(q, no);
}
for (const verdict of [{ score: 1 }, undefined]) {
  responses = [
    relevant,
    { ...relevant, isRelevant: false },
    { ...draft, answer: "Above 3 Kelvin." },
    verdict,
  ];
  assert.equal((await run(q, expected[0])).verificationStatus, "heuristic");
}
assert.deepEqual(
  requestBody("abc", { systemInstruction: "test", temperature: 0 }),
  {
    contents: [{ parts: [{ text: "abc" }] }],
    systemInstruction: { parts: [{ text: "test" }] },
    generationConfig: { temperature: 0 },
  },
);
console.log(count, "pipeline cases passed");
