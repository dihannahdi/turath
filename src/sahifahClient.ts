import type {
  SahifahPassageRequest,
  SahifahPassageResponse,
  SahifahSearchRequest,
  SahifahSearchResponse,
} from "./types.js";

const DEFAULT_BASE_URL = "https://sahifah.online";
const FETCH_TIMEOUT_MS = 15_000;

/** Fixed upstream base — resolved once, never taken from request input. */
function getBaseUrl(): string {
  const configured = process.env.SAHIFAH_API_BASE?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_BASE_URL;
  return base.replace(/\/+$/, "");
}

export class SahifahApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "SahifahApiError";
  }
}

/**
 * Turns an HTTP status from the Sahifah API into a clear, agent-readable
 * message. Deliberately never includes the API key or raw headers.
 */
function describeStatus(status: number, bodyMessage?: string): string {
  switch (status) {
    case 400:
      return `Bad request${bodyMessage ? `: ${bodyMessage}` : " (empty or invalid query)."}`;
    case 401:
      return "Unauthorized: the Sahifah API key is missing or invalid. Configure a valid researcher key (bm_...).";
    case 403:
      return "Forbidden: this API key does not have permission for this endpoint.";
    case 429:
      return "Rate limited by the Sahifah API. Wait a moment before retrying.";
    default:
      if (status >= 500) {
        return `Sahifah API server error (HTTP ${status}). Try again shortly.`;
      }
      return `Sahifah API request failed (HTTP ${status})${bodyMessage ? `: ${bodyMessage}` : "."}`;
  }
}

async function postJson<TResponse>(
  path: string,
  apiKey: string,
  body: unknown,
): Promise<TResponse> {
  const url = `${getBaseUrl()}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new SahifahApiError(
        `Sahifah API request to ${path} timed out after ${FETCH_TIMEOUT_MS / 1000}s.`,
      );
    }
    throw new SahifahApiError(
      `Could not reach the Sahifah API (${(err as Error).message ?? "network error"}).`,
    );
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // Non-JSON body (e.g. an HTML error page from a proxy) — ignore, fall
      // back to the status-code message below.
    }
  }

  if (!response.ok) {
    const bodyMessage =
      parsed && typeof parsed === "object" && parsed !== null && "message" in parsed
        ? String((parsed as { message?: unknown }).message)
        : undefined;
    throw new SahifahApiError(describeStatus(response.status, bodyMessage), response.status);
  }

  return parsed as TResponse;
}

export async function searchPassages(
  apiKey: string,
  request: SahifahSearchRequest,
): Promise<SahifahSearchResponse> {
  return postJson<SahifahSearchResponse>("/api/v1/search", apiKey, request);
}

export async function getPassage(
  apiKey: string,
  request: SahifahPassageRequest,
): Promise<SahifahPassageResponse> {
  return postJson<SahifahPassageResponse>("/api/v1/passage", apiKey, request);
}
