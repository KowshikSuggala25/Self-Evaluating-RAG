import type { DocumentChunk } from "../types";

const header = /\b(?:s\.?\s*no|sl\.?\s*no|serial\s*(?:no|number))\.?\s+(?:roll|student|member|employee|registration)\s*(?:no|number|id)\.?\s+name\b/i;
const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

// A total is an aggregate over the entire table, not a fact in a top-k passage.
export function rosterTotal(query: string, docs: DocumentChunk[]) {
  if (!/\b(?:how many|count|total(?:ly)?|number of)\b/i.test(query)) return null;
  const people = /^(?:members?|students?|people|persons?|employees?|candidates?|participants?)$/;
  const tokens = words(query);
  if (!tokens.some(t => people.test(t))) return null;
  const generic = new Set(words("how many count total totally number of the all are is in on present listed there what give me please tell file pdf list document this overall"));
  const qualifiers = tokens.filter(t => !people.test(t) && !generic.has(t));
  const groups = new Map<string, DocumentChunk[]>();
  for (const doc of docs) {
    if (!groups.has(doc.source)) groups.set(doc.source, []);
    groups.get(doc.source)!.push(doc);
  }
  const tables = [...groups].filter(([source, parts]) => {
    const title = words(source);
    return qualifiers.every(t => title.includes(t)) &&
      parts.some(p => header.test(p.content)) &&
      !parts.some(p => /\b(?:attendance|absent)\b/i.test(p.content));
  });
  if (!tables.length) return null;
  if (tables.length > 1)
    return {error: "Several rosters match. Include a filename in the question."};

  const [source, parts] = tables[0];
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
  return {source, parts, count, rows: rows.size,
    evidence: {id:first.id, source, text:heading}};
}
