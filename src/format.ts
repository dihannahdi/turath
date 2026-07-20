import type { SahifahPassageResponse, SahifahSearchResponse } from "./types.js";

const ADAB_REMINDER =
  "Verify each quotation against the primary source (kitab/page/juz) before final reliance — adab of naql.";

function formatHierarchy(hierarchy?: string[]): string | undefined {
  if (!hierarchy || hierarchy.length === 0) return undefined;
  return hierarchy.join(" > ");
}

function formatLocation(page?: number | string, part?: number | string): string | undefined {
  const parts: string[] = [];
  if (part !== undefined && part !== null && part !== "") parts.push(`juz/part ${part}`);
  if (page !== undefined && page !== null && page !== "") parts.push(`p. ${page}`);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

export function formatSearchResults(
  resp: SahifahSearchResponse,
  opts: { mutabarOnly?: boolean; includeAi?: boolean },
): string {
  const results = resp.results ?? [];
  let mutabarNote = "";

  if (opts.mutabarOnly) {
    // The backend performs the mu'tabar filter authoritatively (it drops books
    // curated as non-mu'tabar), so the results here are already restricted.
    mutabarNote = "\n(Restricted to mu'tabar/authoritative kitab, server-side.)";
  }

  const lines: string[] = [];
  lines.push(`Search: "${resp.query}" — ${results.length} of ${resp.result_count} result(s) shown.` + mutabarNote);
  if (resp.detected_language || resp.detected_domain) {
    const meta = [
      resp.detected_language ? `language: ${resp.detected_language}` : undefined,
      resp.detected_domain ? `domain: ${resp.detected_domain}` : undefined,
    ]
      .filter(Boolean)
      .join(", ");
    lines.push(`(${meta})`);
  }
  if (resp.translated_terms && resp.translated_terms.length > 0) {
    lines.push(`Translated terms considered: ${resp.translated_terms.join(", ")}`);
  }
  lines.push("");

  if (results.length === 0) {
    lines.push("No passages matched.");
  }

  results.forEach((r, i) => {
    const bookLine = [r.book_name, r.author_name ? `— ${r.author_name}` : undefined]
      .filter(Boolean)
      .join(" ");
    const hierarchy = formatHierarchy(r.hierarchy);
    const location = formatLocation(r.page, r.part);
    const tags = [
      r.mazhab ? `mazhab: ${r.mazhab}` : undefined,
      r.book_era ? `era: ${r.book_era}` : undefined,
      r.source_type ? `source_type: ${r.source_type}` : undefined,
      r.score !== undefined ? `score: ${r.score.toFixed(3)}` : undefined,
    ]
      .filter(Boolean)
      .join(" | ");

    lines.push(`${i + 1}. ${r.title ?? "(untitled section)"}  [book_id=${r.book_id}, toc_id=${r.toc_id}]`);
    if (bookLine) lines.push(`   Book: ${bookLine}`);
    if (hierarchy) lines.push(`   TOC: ${hierarchy}`);
    if (location) lines.push(`   Location: ${location}`);
    if (tags) lines.push(`   ${tags}`);
    if (r.citation) lines.push(`   Citation: ${r.citation}`);
    if (r.content_snippet) lines.push(`   Ibaroh: ${r.content_snippet}`);
    lines.push(`   -> Use get_ibaroh(book_id=${r.book_id}, toc_id=${r.toc_id}) for the full passage.`);
    lines.push("");
  });

  if (opts.includeAi && resp.ai_answer) {
    lines.push("--- AI answer (synthesized; not itself an ibaroh — trace every claim back to a passage above) ---");
    lines.push(resp.ai_answer);
    lines.push("");
  }

  lines.push(ADAB_REMINDER);
  return lines.join("\n");
}

export function formatPassage(resp: SahifahPassageResponse): string {
  const bookLine = [resp.book_name, resp.author_name ? `— ${resp.author_name}` : undefined]
    .filter(Boolean)
    .join(" ");
  const hierarchy = formatHierarchy(resp.hierarchy);
  const location = formatLocation(resp.page, resp.part);
  const tags = [
    resp.mazhab ? `mazhab: ${resp.mazhab}` : undefined,
    resp.book_era ? `era: ${resp.book_era}` : undefined,
    resp.source_type ? `source_type: ${resp.source_type}` : undefined,
  ]
    .filter(Boolean)
    .join(" | ");

  const lines: string[] = [];
  lines.push(`${resp.title ?? "(untitled section)"}  [book_id=${resp.book_id}, toc_id=${resp.toc_id}]`);
  if (bookLine) lines.push(`Book: ${bookLine}`);
  if (hierarchy) lines.push(`TOC: ${hierarchy}`);
  if (location) lines.push(`Location: ${location}`);
  if (tags) lines.push(tags);
  lines.push("");
  lines.push(resp.text);
  lines.push("");
  if (resp.citation) lines.push(`Citation: ${resp.citation}`);
  lines.push("");
  lines.push(ADAB_REMINDER);
  return lines.join("\n");
}
