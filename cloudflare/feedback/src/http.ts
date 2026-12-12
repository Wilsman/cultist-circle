// Request and response helpers shared by the Worker's endpoints.

export const ALLOWED_ORIGINS = new Set([
  "https://cultistcircle.com",
  "https://beta.cultistcircle.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const MAX_BODY_BYTES = 8 * 1024;

export type JsonRecord = Record<string, unknown>;

export function jsonResponse(
  body: JsonRecord,
  status = 200,
  headers?: HeadersInit,
  origin?: string,
) {
  const responseHeaders = new Headers(headers);
  if (!responseHeaders.has("Cache-Control")) {
    responseHeaders.set("Cache-Control", "no-store");
  }
  if (origin) {
    responseHeaders.set("Access-Control-Allow-Origin", origin);
    // Lets our own pages send the lab login cookie.
    responseHeaders.set("Access-Control-Allow-Credentials", "true");
    responseHeaders.set("Vary", "Origin");
  }

  return Response.json(body, {
    status,
    headers: responseHeaders,
  });
}

export function getAllowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin && ALLOWED_ORIGINS.has(origin) ? origin : null;
}

/**
 * The visitor's address. Requests from api.cultistcircle.com all come from
 * Cloudflare, so its Worker sends the real one along with a shared key, set
 * with `wrangler secret put FORWARDER_KEY`.
 */
export function getRateLimitKey(
  request: Request,
  env: Partial<Env> & { FORWARDER_KEY?: string },
) {
  if (
    env.FORWARDER_KEY &&
    request.headers.get("x-forwarder-key") === env.FORWARDER_KEY
  ) {
    return request.headers.get("x-visitor-ip") || "unknown-client";
  }
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown-client"
  );
}

/** The request's text, or null when it is too large. */
export async function readBoundedBody(
  request: Request,
): Promise<string | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    return null;
  }

  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let bytesRead = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      bytesRead += value.byteLength;
      if (bytesRead > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }

      body += decoder.decode(value, { stream: true });
    }

    body += decoder.decode();
    return body;
  } finally {
    reader.releaseLock();
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
