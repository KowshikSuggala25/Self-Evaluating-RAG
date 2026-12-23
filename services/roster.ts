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
  // Learn the identifier width from intact rows before repairing PDF line breaks.
  const widths = new Map<number, number>();
  for (const m of text.matchAll(/(?:^| )(\d{1,6}) ([A-Z0-9]{5,24})\b/gi)) {
    if (!/\d/.test(m[2])) continue;
    widths.set(m[2].length, (widths.get(m[2].length) ?? 0) + 1);
  }
  const width = [...widths].sort((a,b) => b[1] - a[1])[0]?.[0];
  const error = "The roster has gaps or conflicting identifiers. A complete total could not be verified.";
  if (!width) return {error};
  const rows = new Map<number,string>();
  const pattern = new RegExp('(?:^| )(\\d{1,6}) ((?:[A-Z0-9] ?){' + (width - 1) + '}[A-Z0-9])\\b', 'gi');
  for (const m of text.matchAll(pattern)) {
    const id = m[2].replace(/ /g, "").toUpperCase();
    if (!/\d/.test(id)) continue;
    const serial = Number(m[1]);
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
