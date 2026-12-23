import assert from "node:assert/strict";
import { runRAGPipeline } from "../services/ragEngine";
import { INITIAL_SUGGESTIONS, KNOWLEDGE_BASE } from "../constants";
import { PipelineState, PipelineStatus } from "../types";
import { requestBody } from "../functions/geminiRequest.mjs";

import { pipeline } from "@huggingface/transformers";
const reader = await pipeline("question-answering", "./public/assets/reader-c41ae84-3.8.1/qa", {
  dtype: "q8", local_files_only: true, session_options: { intraOpNumThreads: 2 },
});
const generator = await pipeline("text2text-generation", "./public/assets/reader-c41ae84-3.8.1/t5", {
  dtype: "q8", local_files_only: true, session_options: { intraOpNumThreads: 2 },
});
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
    () => true,
    async () => async (q, c) => await reader(q, c) as {answer: string; score: number},
    async (prompt) => {
      const output = await generator(prompt, {max_new_tokens: 48, do_sample: false});
      return (output[0] as {generated_text:string}).generated_text;
    },
  );
  assert.equal(state.status, PipelineStatus.COMPLETE);
  assert.match(state.generatedAnswer, expected, query + " => " + state.generatedAnswer);
  for (const p of state.evidence ?? [])
    assert.ok(
      documents.some((d) => d.id === p.id && d.content.includes(p.text)),
    );
  count++;
  return state;
}
const no = /couldn’t confirm/;
const grades = [
  {id:"a", source:"Grades.pdf", content:"S No Roll No Name of the Student Branch B.Tech CGPA 1 12345A0001 Example One CSE 9.12"},
  {id:"b", source:"Grades.pdf", content:"2 12345A000B Example Two CSE 7.64 3 12345A000C Example Three CSE 8.91"},
  {id:"c", source:"Form.pdf", content:"Rollno 12345A000B Branch CSE"},
];
const gradeQuery = "what is cgpa of roll number 12345A000B";
const result = await run(gradeQuery, /^7\.64$/, grades);
assert.equal(result.evidence![0].text, "2 12345A000B Example Two CSE 7.64");
await run("CGPA for 12345a000c?", /^8\.91$/, grades);
await run("CGPA for 12345A0001", /^9\.12$/, grades);
await run("CGPA of 12345A000", no, grades);
await run(gradeQuery,no,[grades[0],{...grades[1],content:grades[1].content.replace("7.64 ","")}]);
await run(gradeQuery,no,[...grades,{...grades[1],id:"d",content:"2 12345A000B Example Two CSE 9.11"}]);
await run(gradeQuery,/^7\.64$/,[grades[0],{...grades[1],content:"2 12345A"},{id:"e",source:"Grades.pdf",content:"000B Example Two CSE 7.64"}]);
const records = [
  {id:"r1",source:"North_List of Students.pdf",content:"S No Roll No Name Branch CGPA 1 12345A0001 Example A CS 7.42 2 12345A"},
  {id:"r2",source:"North_List of Students.pdf",content:"0002 Example B CS 7.421 3 12345A0003 Example C IT 7"},
  {id:"r3",source:"North_List of Students.pdf",content:".42 4 12345A0004 Example D CS 7.4"},
];
const lookup = "Which roll numbers have 7.420 CGPA in North eligible list?";
const many = await run(lookup,/^12345A0001\n12345A0003$/, [...records,...grades]);
assert.equal(many.evidence!.length,3);
assert.match(many.verificationMessage!,/4 checked/);
await run("CGPA = 7.4, show roll nos",/^12345A0004$/,records);
await run("Serial numbers with CGPA 7.42",/^1\n3$/,records);
await run("roll numbers with CGPA 7.42",no,[...records,...grades]);
await run("roll numbers with CGPA above 7.42",no,records);
await run("roll numbers with CGPA 7.43",no,records);
await run("roll numbers with CGPA 7.42 from East",no,records);
await run(lookup,no,[records[0],records[2]]);
const staff = [{id:"staff",source:"team.pdf",content:"Serial Number Employee ID Name Score 1 AB001 One 12 2 AB002 Two 19 3 AB003 Three 12"}];
await run("Give employee IDs where score equals 12",/^AB001\nAB003$/,staff);
await run("Score of AB002",/^19$/,staff);
const file = {
  id: "example",
  source: "Product Support Engineer - JD.PDF",
  content: "Juspay is in the centre of this growth with its API backend & SDK on mobile which process more than 40 lakh transactions per day in more than 150M phones.",
};
const question = "What is the role of juspay is hiring";
const countQuestion = "how many members are present totally";
const roster = Array.from({length:12}, (_,i) => ({
  source: "Campus List of Students.pdf", id: "row-" + i,
  content: (i === 0 ? "S No Roll No Name of the Student Branch " : "") +
    (i+1) + " 12345A" + String(i).padStart(4,"0") + " Example Student 8.5",
}));
const split = roster.map(d=>({...d}));
split[3].content = "4 1234";
split[4].content = "5A0003 Example Student 8.5 " + split[4].content;
const counted = await run(countQuestion, /^12 people listed/, [...split, roster[5], file]);
const companyQuestion = "what the company list that has 500 students";
function makeList(source:string, size:number) {
  return Array.from({length:size},(_,i) => ({
    id:source + i, source,
    content:(i===0?"S No Roll No Name of the Student Branch ":"")+
      (i+1)+" 12345A"+String(i).padStart(4,"0")+" Example Student 8.5",
  }));
}
const large = makeList("2027_LTM_List of Students.pdf",500);
const smaller = makeList("2026_North Star_List of Students.pdf",23);
const companyAnswer = await run(companyQuestion,/^LTM$/, [file,...smaller,...large,large[7]]);
assert.match(companyAnswer.verificationMessage!,/500 distinct/);
assert.equal(companyAnswer.evidence![0].source,large[0].source);
await run("Which company has 23 students?",/^North Star$/, [...large,...smaller]);
await run(companyQuestion,no,large.slice(0,499));
await run(companyQuestion,no,[...large,...makeList("Other List of Students.pdf",500)]);
await run("Which company list has 12 students?",no,roster);
await run("Which company has 500 students?",no,large.filter((_,i)=>i!==167));
await run("Which company hired 500 students?",no,large);
await run(companyQuestion,/^NewCo$/,makeList("2027_NewCo_List of Students.pdf",500));
assert.equal(counted.verificationStatus, "counted");
await run("How many students are there?", /^9 people listed/, roster.slice(0,9));
await run(countQuestion, no, roster.filter((_,i)=>i!==4));
await run(countQuestion, no, [...roster, {...roster[0],source:"Other.pdf"}]);
await run(countQuestion, /^11 people listed/, [...roster.slice(0,11), {...roster[11],content:"12 12345A0001 Example Student"}]);
assert.equal((await run(question, /^Product Support Engineer$/, [file])).verificationStatus, "grounded");
await run(question, /^Data Analyst$/, [{...file, source: "Data Analyst - JD.PDF"}]);
await run("What is the salary of Juspay?", no, [file]);
await run(question, no, docs);
const expected = [
  /below 3 Kelvin/i,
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
