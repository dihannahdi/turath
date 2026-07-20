import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { NO_API_KEY_MESSAGE, type ResolvedAuth } from "./auth.js";
import { formatPassage, formatSearchResults } from "./format.js";
import { SahifahApiError, getPassage, searchPassages } from "./sahifahClient.js";

/** Input length / range caps — defensive, independent of whatever the
 * upstream API itself enforces. */
const MAX_QUERY_LENGTH = 1000;
const MAX_RESULTS_MIN = 1;
const MAX_RESULTS_MAX = 50;
const MAX_ID_VALUE = 1_000_000_000;

function toolError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

/**
 * Builds a fresh McpServer instance for a single request, with the two
 * turath tools registered against the given resolved auth. Building a new
 * server per request (paired with a stateless transport) keeps API keys
 * scoped to exactly the request that supplied them — nothing is cached or
 * shared across callers.
 */
export function buildServer(auth: ResolvedAuth): McpServer {
  const server = new McpServer({
    name: "turath-mcp",
    version: "0.1.0",
  });

  server.registerTool(
    "turath_search",
    {
      title: "Search classical Islamic texts (turath)",
      description:
        "Search the Sahifah corpus of classical Islamic books (kitab turats — fiqh, usul, hadith commentary, " +
        "etc.) and return cited passages (ibaroh) relevant to the query. Each result carries its citation, " +
        "book and author, table-of-contents path, page/juz, madhhab, era, and relevance score, so quotes can " +
        "be attributed responsibly. Use get_ibaroh afterwards to fetch the full passage text for a specific " +
        "book_id/toc_id pair returned here.",
      inputSchema: {
        query: z
          .string()
          .min(1, "query must not be empty")
          .max(MAX_QUERY_LENGTH, `query must be at most ${MAX_QUERY_LENGTH} characters`)
          .describe("Free-text research question or fiqh topic to search for, in Arabic, Indonesian, or English."),
        max_results: z
          .number()
          .int()
          .min(MAX_RESULTS_MIN)
          .max(MAX_RESULTS_MAX)
          .optional()
          .describe(`Maximum number of passages to return (${MAX_RESULTS_MIN}-${MAX_RESULTS_MAX}, default 10).`),
        include_ai: z
          .boolean()
          .optional()
          .describe(
            "If true, also request the upstream AI-synthesized answer alongside the raw passages. " +
              "Defaults to false — turath_search favors raw cited ibaroh over synthesized text.",
          ),
        mutabar_only: z
          .boolean()
          .optional()
          .describe(
            "If true, restrict results to mu'tabar (authoritative/canonical) kitab — the Sahifah backend " +
              "drops books curated as non-mu'tabar. Central to the bahtsul-masail adab of citing only " +
              "mu'tabar sources. Defaults to false.",
          ),
      },
    },
    async ({ query, max_results, include_ai, mutabar_only }) => {
      if (!auth.apiKey) {
        return toolError(NO_API_KEY_MESSAGE);
      }
      try {
        const resp = await searchPassages(auth.apiKey, {
          query,
          max_results,
          include_ai: include_ai ?? false,
          mutabar_only: mutabar_only ?? false,
        });
        return {
          content: [
            {
              type: "text" as const,
              text: formatSearchResults(resp, { mutabarOnly: mutabar_only, includeAi: include_ai }),
            },
          ],
        };
      } catch (err) {
        if (err instanceof SahifahApiError) {
          return toolError(err.message);
        }
        return toolError(`Unexpected error calling turath_search: ${(err as Error).message ?? String(err)}`);
      }
    },
  );

  server.registerTool(
    "get_ibaroh",
    {
      title: "Fetch a full ibaroh passage",
      description:
        "Fetch the full passage text (ibaroh) and complete citation for a specific book_id/toc_id pair, as " +
        "returned by turath_search. Use this before quoting a passage at length — turath_search only returns " +
        "a short snippet.",
      inputSchema: {
        book_id: z
          .number()
          .int()
          .positive()
          .max(MAX_ID_VALUE)
          .describe("Book identifier, as returned by turath_search."),
        toc_id: z
          .number()
          .int()
          .positive()
          .max(MAX_ID_VALUE)
          .describe("Table-of-contents (section) identifier within the book, as returned by turath_search."),
      },
    },
    async ({ book_id, toc_id }) => {
      if (!auth.apiKey) {
        return toolError(NO_API_KEY_MESSAGE);
      }
      try {
        const resp = await getPassage(auth.apiKey, { book_id, toc_id });
        return {
          content: [{ type: "text" as const, text: formatPassage(resp) }],
        };
      } catch (err) {
        if (err instanceof SahifahApiError) {
          return toolError(err.message);
        }
        return toolError(`Unexpected error calling get_ibaroh: ${(err as Error).message ?? String(err)}`);
      }
    },
  );

  return server;
}
