/**
 * Wire types for the Sahifah HTTP API (https://sahifah.online).
 * Kept intentionally permissive (most fields optional) because this server
 * must degrade gracefully if the upstream adds/omits fields rather than
 * throwing on a shape it doesn't recognize verbatim.
 */

export interface SahifahSearchRequest {
  query: string;
  max_results?: number;
  include_ai?: boolean;
  mutabar_only?: boolean;
}

export interface SahifahSearchResult {
  book_id: number;
  toc_id: number;
  title?: string;
  content_snippet?: string;
  page?: number | string;
  part?: number | string;
  score?: number;
  hierarchy?: string[];
  book_name?: string;
  author_name?: string;
  citation?: string;
  mazhab?: string;
  book_era?: string;
  source_type?: string;
}

export interface SahifahSearchResponse {
  query: string;
  results: SahifahSearchResult[];
  ai_answer?: string | null;
  result_count: number;
  detected_language?: string;
  detected_domain?: string;
  translated_terms?: string[];
}

export interface SahifahPassageRequest {
  book_id: number;
  toc_id: number;
}

export interface SahifahPassageResponse {
  book_id: number;
  toc_id: number;
  book_name?: string;
  author_name?: string;
  title?: string;
  hierarchy?: string[];
  page?: number | string;
  part?: number | string;
  text: string;
  citation?: string;
  mazhab?: string;
  book_era?: string;
  source_type?: string;
}
