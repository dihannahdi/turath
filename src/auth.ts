import type { IncomingMessage } from "node:http";

/**
 * Resolves the Sahifah API key to use for a single MCP request.
 *
 * Security note: this module reads a secret out of request headers and env.
 * It must NEVER log, echo, or persist the key. Every call site that touches
 * a header value here treats it as write-only past this function boundary.
 *
 * Two supported per-request/per-session sources (mode "a" in the spec):
 *   1. `Authorization: Bearer <key>` — the conventional MCP client credential
 *      slot (most MCP connector UIs, incl. Claude's, let you set this).
 *   2. `X-Sahifah-Api-Key: <key>` (alias: `X-Api-Key`) — a plain custom
 *      header for MCP clients that only support setting arbitrary headers,
 *      not an Authorization/Bearer flow.
 *
 * Fallback (mode "b"): env `SAHIFAH_API_KEY`, for a single-tenant self-host
 * where the operator is comfortable with one shared key server-side.
 */

export type ApiKeySource = "header-bearer" | "header-custom" | "env" | "none";

export interface ResolvedAuth {
  apiKey: string | undefined;
  source: ApiKeySource;
}

function readHeader(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export function extractApiKey(req: IncomingMessage): ResolvedAuth {
  const authHeader = readHeader(req, "authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match && match[1].trim().length > 0) {
      return { apiKey: match[1].trim(), source: "header-bearer" };
    }
  }

  const customHeader =
    readHeader(req, "x-sahifah-api-key") ?? readHeader(req, "x-api-key");
  if (customHeader && customHeader.trim().length > 0) {
    return { apiKey: customHeader.trim(), source: "header-custom" };
  }

  const envKey = process.env.SAHIFAH_API_KEY;
  if (envKey && envKey.trim().length > 0) {
    return { apiKey: envKey.trim(), source: "env" };
  }

  return { apiKey: undefined, source: "none" };
}

/** Message shown to the calling agent when no key could be resolved. */
export const NO_API_KEY_MESSAGE =
  "No Sahifah API key is configured for this request. Configure your " +
  "researcher key (bm_...) either as the MCP connector's Authorization " +
  "Bearer token / X-Sahifah-Api-Key header, or (self-host only) as the " +
  "server's SAHIFAH_API_KEY environment variable. This server never " +
  "stores or hardcodes keys itself.";
