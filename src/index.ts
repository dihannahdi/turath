/**
 * turath-mcp — remote MCP server over Streamable HTTP.
 *
 * Exposes `turath_search` and `get_ibaroh`, both thin wrappers around the
 * Sahifah HTTP API (https://sahifah.online), so any MCP-speaking agent can
 * fetch cited ibaroh (raw passages) from the classical-text corpus.
 *
 * --- Operational note: run as a non-root user ---
 * This process should NOT run as root/Administrator in production. On the
 * Linux host, create a dedicated unprivileged user (e.g. `turath`), chown
 * this directory to it, and run PM2 (see ecosystem.config.cjs) under that
 * user — `pm2 start ecosystem.config.cjs` executed as `turath`, not root.
 * Bind to the unprivileged port 8799 (already the default here) so no
 * capability to bind low ports is ever required. Put Apache in front for
 * TLS + the public hostname (see README.md), and never expose 8799 itself
 * outside localhost.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config as loadEnv } from "dotenv";
import express, { type NextFunction, type Request, type Response } from "express";

import { extractApiKey } from "./auth.js";
import { buildServer } from "./server.js";

// Load ./.env if present. Variables already set in the real environment (shell,
// PM2) take precedence. Must run before any process.env read below.
loadEnv({ quiet: true });

const PORT = Number(process.env.PORT) || 8799;

// Hosts allowed by the transport's DNS-rebinding protection. Localhost (any
// form) is always allowed; add your public hostname(s) via MCP_ALLOWED_HOSTS
// (comma-separated), e.g. MCP_ALLOWED_HOSTS=example.com,www.example.com
const ALLOWED_HOSTS = (() => {
  const base = ["localhost", "127.0.0.1", `localhost:${PORT}`, `127.0.0.1:${PORT}`];
  const extra = (process.env.MCP_ALLOWED_HOSTS || "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  return [...base, ...extra];
})();

const app = express();

// Behind a local Apache reverse proxy — trust only the loopback hop so that
// req.ip reflects the real client (from X-Forwarded-For) for rate limiting.
app.set("trust proxy", "loopback");

// Cap request bodies — JSON-RPC tool-call payloads for this server are
// small; there is no legitimate reason for a large body.
app.use(express.json({ limit: "256kb" }));

// Minimal access log. Deliberately logs only method/path/status/duration —
// never headers or bodies, so an API key can never end up in a log line.
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(`${req.method} ${req.path} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

// Lightweight per-IP fixed-window rate limit for the public MCP endpoint —
// blunts unauthenticated request floods before the heavier MCP handshake and
// JSON parsing run. Generous default; override with MCP_RATE_LIMIT_PER_MIN.
const RL_WINDOW_MS = 60_000;
const RL_MAX = Number(process.env.MCP_RATE_LIMIT_PER_MIN) || 120;
const rlBuckets = new Map<string, { count: number; reset: number }>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const b = rlBuckets.get(ip);
  if (!b || now > b.reset) {
    rlBuckets.set(ip, { count: 1, reset: now + RL_WINDOW_MS });
    return false;
  }
  b.count += 1;
  return b.count > RL_MAX;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rlBuckets) {
    if (now > v.reset) rlBuckets.delete(k);
  }
}, RL_WINDOW_MS).unref();

app.get("/healthz", (_req: Request, res: Response) => {
  res.status(200).json({ status: "ok", service: "turath-mcp" });
});

function methodNotAllowed(res: Response) {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed. This server is stateless: POST /mcp only." },
    id: null,
  });
}

// This server always mounts stateless, per-request MCP sessions: no
// session id is issued (sessionIdGenerator: undefined), so GET (open an SSE
// stream for an existing session) and DELETE (terminate a session) have
// nothing to act on. Respond 405 rather than a bare 404 so clients get a
// JSON-RPC-shaped, self-explanatory answer instead of silence.
app.get("/mcp", (_req: Request, res: Response) => methodNotAllowed(res));
app.delete("/mcp", (_req: Request, res: Response) => methodNotAllowed(res));

app.post("/mcp", async (req: Request, res: Response) => {
  const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
  if (rateLimited(ip)) {
    res.status(429).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Rate limit exceeded; slow down." },
      id: null,
    });
    return;
  }
  try {
    const auth = extractApiKey(req as unknown as IncomingMessage);
    const server = buildServer(auth);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      // Defense-in-depth against DNS-rebinding. See ALLOWED_HOSTS above:
      // localhost is always allowed; public hostnames come from
      // MCP_ALLOWED_HOSTS (e.g. what Apache forwards via ProxyPreserveHost).
      enableDnsRebindingProtection: true,
      allowedHosts: ALLOWED_HOSTS,
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
      req.body,
    );
  } catch (err) {
    console.error("Error handling /mcp request:", (err as Error).message ?? err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

// Fixed upstream, fixed routes only — this server never proxies an
// arbitrary URL supplied by a caller (see sahifahClient.ts: the base URL
// comes only from SAHIFAH_API_BASE / a hardcoded default, never from
// request input).
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "not_found" });
});

const httpServer = app.listen(PORT, "127.0.0.1", () => {
  console.log(`turath-mcp listening on http://127.0.0.1:${PORT} (mount: /mcp, health: /healthz)`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down turath-mcp...`);
  httpServer.close(() => process.exit(0));
  // Force-exit if connections don't drain in time.
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Belt-and-suspenders: never let an uncaught error dump request context
// (which could include headers/keys) to stdout/stderr by default.
process.on("uncaughtException", (err) => {
  console.error("uncaughtException:", err.message);
});
process.on("unhandledRejection", (reason) => {
  console.error("unhandledRejection:", reason instanceof Error ? reason.message : reason);
});
