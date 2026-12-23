import type { DocumentChunk } from "../types";

const header = /\b(?:s\.?\s*no|sl\.?\s*no|serial\s*(?:no|number))\.?\s+(?:roll|student|member|employee|registration)\s*(?:no|number|id)\.?\s+name\b/i;
const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

// Keep file labels separate from their counts. A serial or year in a filename
// is never evidence for the number of people in the document.
function rosterLabel(source: string) {
  const title = source.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_–—-]+/g," ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ").replace(/\s+/g, " ").trim();
  const label = title.replace(/\b(?:list of (?:students|members|candidates|participants)|(?:student|candidate|member|participant)s? (?:list|roster)|roster)\b/i, "").trim();
  if (label === title || !/^[\p{L}][\p{L}\d&.' ]{1,70}$/u.test(label)) return null;
  if (/\b(?:campus|final|draft|copy|updated|new|old|all|selected|shortlisted|eligible|placement|training|batch|department|branch|college|section|group|class|sheet|list|roster|students?|candidates?)\b/i.test(label)) return null;
  return label;
}

const people = /^(?:members?|students?|people|persons?|employees?|candidates?|participants?)$/;
const generic = new Set(words("how many count total totally number of the all are is in on present listed there what give me please tell file pdf list document this overall"));
const lookup = new Set(words("which whose company organization organisation employer name roster has having that with contains containing have for belongs to does s show find identify from"));
export function rosterTotal(query: string, docs: DocumentChunk[]) {
  const tokens = words(query.replace(/(\d),(?=\d{3}\b)/g,"$1"));
  const company = (tokens.includes("list") || tokens.includes("roster") || tokens.some(t => /^\d+$/.test(t))) && tokens.some(t => /^(company|organization|organisation|employer)$/.test(t))
    && tokens.some(t => /^(what|which|whose|name|find|identify|tell|show)$/.test(t));
  if (!company && !/\b(?:how many|count|total(?:ly)?|number of)\b/i.test(query)) return null;
  if (!tokens.some(t => people.test(t)) && !(company && tokens.includes("list"))) return null;
  const quantities = tokens.filter(t => /^\d+$/.test(t));
  const qualifiers = tokens.filter(t => !people.test(t) && !generic.has(t) &&
    !(company && (lookup.has(t) || /^\d+$/.test(t))));
  const groups = new Map<string, DocumentChunk[]>();
  for (const doc of docs) {
    if (!groups.has(doc.source)) groups.set(doc.source, []);
    groups.get(doc.source)!.push(doc);
  }
  const tables = [...groups].filter(([source, parts]) => {
    const title = words(source);
    return (company || qualifiers.every(t => title.includes(t))) &&
      (!tokens.some(t => /^students?$/.test(t)) || /\bstudents?\b/i.test(title.join(" ") + " " + parts[0].content)) &&
      parts.some(p => header.test(p.content)) &&
      !parts.some(p => /\b(?:attendance|absent)\b/i.test(p.content));
  });
  if (!tables.length) return company && quantities.length
    ? {error: "No matching roster could be verified in the available files."} : null;
  if (company) {
    if (quantities.length > 1 || qualifiers.length || /\d[.]\d/.test(query))
      return {error: "I can verify a roster total, but the additional conditions could not be confirmed."};
    const results = tables.map(([source, parts]) => scanRoster(source, parts));
    const matches = results.filter(r => "count" in r &&
      (!quantities.length || r.count === Number(quantities[0])));
    if (matches.length > 1) return {error: "Several rosters match this total. Please narrow the search to one file."};
    if (!matches.length) return {error: "No verified roster matches the requested total."};
    const result = matches[0];
    const label = rosterLabel(result.source);
    if (!label) return {error: "The matching file does not clearly identify an organization."};
    return {...result, label};
  }
  if (tables.length > 1)
    return {error: "Several rosters match. Include a filename in the question."};

  return scanRoster(...tables[0]);
}

function scanRoster(source:string, parts:DocumentChunk[]) {
  const text = parts.map(p => p.content).join(" ").replace(/\s+/g, " ");
  const rows = new Map<number,string>();
  const error = "The roster has gaps or conflicting identifiers. A complete total could not be verified.";
  for (const {serial,id} of rowStarts(text)) {
    if (rows.has(serial) && rows.get(serial) !== id) return {error};
    rows.set(serial,id);
  }
  if (!rows.size || Array.from(rows.keys()).some(n => n < 1 || n > rows.size)) return {error};
  const count = new Set(rows.values()).size;
  const first = parts.find(p => header.test(p.content))!;
  const heading = first.content.match(header)![0];
  return {source, parts, count, rows: rows.size, label: null as string | null,
    evidence: {id:first.id, source, text:heading}};
}

function rowStarts(text:string) {
  // Learn the identifier width from intact rows before repairing PDF line breaks.
  const widths = new Map<number, number>();
  for (const m of text.matchAll(/(?:^|\s)(\d{1,6})\s+([A-Z0-9]{5,24})\b/gi)) {
    if (!/\d/.test(m[2])) continue;
    widths.set(m[2].length, (widths.get(m[2].length) ?? 0) + 1);
  }
  const width = [...widths].sort((a,b) => b[1] - a[1])[0]?.[0];
  if (!width) return [];
  const anchors = [];
  const pattern = new RegExp('(?:^|\\s)(\\d{1,6})\\s+((?:[A-Z0-9]\\s*){' + (width - 1) + '}[A-Z0-9])\\b', 'gi');
  for (const m of text.matchAll(pattern)) {
    const id = m[2].replace(/\s/g, "").toUpperCase();
    if (!/\d/.test(id)) continue;
    const serial = Number(m[1]);

    anchors.push({serial,id,start:m.index + m[0].search(/\d/), end:m.index + m[0].length});
  }
  return anchors;
}

// Flattened tables retain the first two fields and the final numeric column.
// Do not infer boundaries between adjacent free-text fields such as names.
const schema = new RegExp(header.source +
  "(?:\\s+of\\s+the\\s+student)?(?:\\s+branch)?(?:\\s+B\\.?\\s*Tech)?\\s+([a-z]+)\\b(?=\\s+\\d)", "i");
const connectors = new Set(words("what which who whose are is was were do does did a an the this of from in for at on with having has have had that where and show give me tell find return get display provide list all please students student members employees candidates eligible roster file pdf document exactly equal equals to matching"));
function normalize(s:string) {
  return s.toLowerCase().replace(/_/g," ").replace(/\bcumulative grade point average\b/g,"cgpa")
    .replace(/\b(roll|student|employee|member|registration|serial|sl|s)\s*(?:numbers?|nos?|ids?)\b/g,"$1id")
    .replace(/\b(?:serial|sl)id\b/g,"sid");
}

export function tableLookup(query:string, docs:DocumentChunk[]) {
  const q = normalize(query);
  const tokens: string[] = q.match(/[a-z0-9]+(?:\.\d+)?/g) ?? [];
  if (!tokens.some(t => /\d/.test(t))) return null;
  const groups = new Map<string,DocumentChunk[]>();
  for (const doc of docs) {
    if (!groups.has(doc.source)) groups.set(doc.source, []);
    groups.get(doc.source)!.push(doc);
  }
  const plans = [];
  let recognized = false;
  for (const [source,parts] of groups) {
    const text = parts.map(d=>d.content).join(" ");
    const heading = text.match(schema);
    if (!heading) continue;
    const key = normalize(heading[0]).split(/\s+/)[1].replace(/\./g,"");
    const metric = heading[1].toLowerCase();
    const fields = ["sid",key,metric];
    const named = fields.filter(f => tokens.includes(f));
    if (!named.includes(metric) && named.length < 2) continue;
    recognized = true;
    const title = words(normalize(source));
    const terms = tokens.filter(t=>!fields.includes(t) && !connectors.has(t) && !title.includes(t));
    if (terms.length !== 1 || /[<>!%±]|\-\s*\d/.test(q)) continue;
    const literal = terms[0].toUpperCase();
    if (!/\d/.test(literal)) continue;
    const anchors = rowStarts(text);
    const byKey = anchors.some(a=>a.id===literal);
    const filter = byKey ? key : named.includes("sid") && !literal.includes(".") && !named.includes(metric) ? "sid" : metric;
    if (!byKey && !/^\d+(?:\.\d+)?$/.test(literal)) continue;
    const output = named.filter(f=>f!==filter);
    if (!output.length) continue;
    plans.push({source,parts,text,heading:heading[0],anchors,key,metric,filter,literal,output});
  }
  if (!recognized) return null;
  if (plans.length !== 1) return {error:plans.length ?
    "More than one table fits. Specify the source file." :
    "The source, requested columns or filter could not be verified."};
  const {source,parts,text,heading,anchors,key,metric,filter,literal,output} = plans[0];
  let offset = 0;
  const spans = parts.map(doc=>{
    const start = offset;
    offset += doc.content.length + 1;
    return {doc,start,end:offset-1};
  });
  const rows = new Map<number,{cells:Record<string,string>,start:number,end:number}>();
  const values = new Map<string,string>();
  const error = "Missing or conflicting table cells prevent a verified result.";
  for (const [i,a] of anchors.entries()) {
    const tail = text.slice(a.end,anchors[i+1]?.start).split(/\[Page\b/i)[0];
    const cell = tail.match(/^\s+[\p{L} .,'’()&/\-\s]+?\s+(\d+(?:\s*\.\s*\d+)?)(?=\s|$)/u);
    if (!cell) {
      if (filter===key && a.id!==literal) continue;
      return {error};
    }
    const value = cell[1].replace(/\s/g,"");
    if (rows.has(a.serial) && rows.get(a.serial)!.cells[key]!==a.id ||
        values.has(a.id) && Number(values.get(a.id))!==Number(value)) return {error};
    values.set(a.id,value);
    rows.set(a.serial,{cells:{sid:String(a.serial),[key]:a.id,[metric]:value},
      start:a.start,end:a.end+cell[0].length});
  }
  if (filter!==key && [...rows.keys()].some(n=>n<1 || n>rows.size)) return {error};
  const matches = [...rows.values()].filter(({cells})=>filter===key ?
    cells[filter]===literal : Number(cells[filter])===Number(literal));
  if (!matches.length) return {error:"No exact match was found in " + source + "."};
  const evidence = matches.flatMap(({start,end})=>spans.filter(s=>s.start<end && s.end>start)
    .map(s=>({source,id:s.doc.id,text:text.slice(Math.max(start,s.start),Math.min(end,s.end)).trim()}))
    .filter(e=>e.text));
  const answers = [...new Set(matches.map(({cells})=>output.map(f=>cells[f]).join(" | ")))];
  const context = matches.map(({cells})=>Object.entries(cells).map(([k,v])=>k+"="+v).join(" ")).join("\n");
  return {source,heading,output,answers,evidence,context,filter,literal,checked:rows.size,matched:matches.length};
}
