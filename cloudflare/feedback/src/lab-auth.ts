// Discord login for the Base Value Lab. It only proves which account sent a
// test: the Worker asks for the basic profile, keeps the id, name and
// picture, and throws Discord's token away.

import {
  ALLOWED_ORIGINS,
  getAllowedOrigin,
  getRateLimitKey,
  jsonResponse,
  sha256Hex,
} from "./http";

const LOGIN_PATH = "/auth/discord/login";
const CALLBACK_PATH = "/auth/discord/callback";
const ME_PATH = "/auth/me";
const LOGOUT_PATH = "/auth/logout";

const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const DISCORD_API = "https://discord.com/api/v10";
const DISCORD_TIMEOUT_MS = 10_000;

const DEFAULT_RETURN = "https://cultistcircle.com/base-value-lab/test";
const LOGIN_SECONDS = 10 * 60;
const SESSION_SECONDS = 90 * 24 * 60 * 60;
const TOKEN = /^[\w-]{43}$/;
// Animated ones start with a_.
const AVATAR = /^(?:a_)?[0-9a-f]{32}$/;

// Discord accepts PKCE without the app's secret. If that ever changes, set it
// with `wrangler secret put DISCORD_CLIENT_SECRET`.
type AuthEnv = Env & { DISCORD_CLIENT_SECRET?: string };

// The one account that may read the feedback, set with `wrangler secret put
// OWNER_DISCORD_ID` because this repo is public. Without it, nobody may.
type OwnerEnv = Env & { OWNER_DISCORD_ID?: string };

export interface LabUser {
  discordId: string;
  /** Unique on Discord, unlike the display name. */
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Set while this account is a trusted tester. */
  tester: { id: string; name: string } | null;
  /** A trusted tester who may also review other people's tests. */
  canReview: boolean;
  /** The site owner, who may read the feedback people send. */
  isOwner: boolean;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

const isHttps = (env: Env) => env.AUTH_ORIGIN.startsWith("https:");

// Browsers refuse a __Host- cookie unless it is Secure and tied to this host.
const cookieName = (env: Env, name: "lab_login" | "lab_session") =>
  isHttps(env) ? `__Host-${name}` : name;

function cookie(
  env: Env,
  name: "lab_login" | "lab_session",
  value: string,
  maxAge: number,
) {
  return [
    `${cookieName(env, name)}=${value}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    // Lax, because the callback is a link back from Discord.
    "SameSite=Lax",
    ...(isHttps(env) ? ["Secure"] : []),
  ].join("; ");
}

function readCookie(
  request: Request,
  env: Env,
  name: "lab_login" | "lab_session",
): string | null {
  const prefix = `${cookieName(env, name)}=`;
  const found = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

/** Only ever sends people back to one of our own sites. */
function safeReturn(value: string | null): URL {
  try {
    const url = new URL(value ?? "");
    if (ALLOWED_ORIGINS.has(url.origin)) return url;
  } catch {
    // Falls through to the Test page.
  }
  return new URL(DEFAULT_RETURN);
}

function redirect(to: URL | string, cookies: string[] = []): Response {
  const headers = new Headers({
    Location: String(to),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
}

async function startLogin(request: Request, env: Env): Promise<Response> {
  const state = randomToken();
  const verifier = randomToken();
  const challenge = base64Url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  const back = safeReturn(new URL(request.url).searchParams.get("return"));

  const url = new URL(DISCORD_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    response_type: "code",
    redirect_uri: `${env.AUTH_ORIGIN}${CALLBACK_PATH}`,
    scope: "identify",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    // Someone who approved before goes straight through.
    prompt: "none",
  }).toString();
  const pending = [state, verifier, encodeURIComponent(back.href)].join("|");
  return redirect(url, [cookie(env, "lab_login", pending, LOGIN_SECONDS)]);
}

/** Swaps Discord's one-time code for the profile of whoever approved it. */
async function fetchProfile(env: AuthEnv, code: string, verifier: string) {
  const userAgent = "DiscordBot (https://cultistcircle.com, 1.0)";
  const tokenResponse = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: { "User-Agent": userAgent },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      ...(env.DISCORD_CLIENT_SECRET
        ? { client_secret: env.DISCORD_CLIENT_SECRET }
        : {}),
      grant_type: "authorization_code",
      code,
      redirect_uri: `${env.AUTH_ORIGIN}${CALLBACK_PATH}`,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
  if (!tokenResponse.ok)
    throw new Error(`Discord token request failed: ${tokenResponse.status}`);
  const { access_token: token } = (await tokenResponse.json()) as {
    access_token?: unknown;
  };

  const profileResponse = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${token}`, "User-Agent": userAgent },
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
  if (!profileResponse.ok)
    throw new Error(
      `Discord profile request failed: ${profileResponse.status}`,
    );
  const profile = (await profileResponse.json()) as {
    id?: unknown;
    username?: unknown;
    global_name?: unknown;
    avatar?: unknown;
  };
  if (
    typeof profile.id !== "string" ||
    !/^\d{15,22}$/.test(profile.id) ||
    typeof profile.username !== "string" ||
    !profile.username
  )
    throw new Error("Discord sent an unexpected profile");
  return {
    id: profile.id,
    username: profile.username.slice(0, 40),
    displayName:
      typeof profile.global_name === "string"
        ? profile.global_name.slice(0, 40)
        : null,
    avatar:
      typeof profile.avatar === "string" && AVATAR.test(profile.avatar)
        ? profile.avatar
        : null,
  };
}

async function finishLogin(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const [state, verifier, encodedBack] = (
    readCookie(request, env, "lab_login") ?? ""
  ).split("|");
  let back = safeReturn(null);
  try {
    back = safeReturn(decodeURIComponent(encodedBack ?? ""));
  } catch {
    // A mangled cookie: keep the Test page.
  }
  // The site reads the result, then takes it out of the address.
  const done = (
    result: "ok" | "failed" | "cancelled",
    cookies: string[] = [],
  ) => {
    back.searchParams.set("login", result);
    return redirect(back, [cookie(env, "lab_login", "", 0), ...cookies]);
  };

  // The state ties this callback to the browser that started the login.
  if (!state || !verifier || params.get("state") !== state)
    return done("failed");
  const code = params.get("code");
  if (!code)
    return done(
      params.get("error") === "access_denied" ? "cancelled" : "failed",
    );
  const rateLimit = await env.FEEDBACK_RATE_LIMITER.limit({
    key: `login:${getRateLimitKey(request, env)}`,
  });
  if (!rateLimit.success) return done("failed");

  try {
    const profile = await fetchProfile(env, code, verifier);
    const token = randomToken();
    const now = new Date();
    const expires = new Date(now.getTime() + SESSION_SECONDS * 1000);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO lab_users
           (discord_id, username, display_name, avatar, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(discord_id) DO UPDATE SET
           username = excluded.username,
           display_name = excluded.display_name,
           avatar = excluded.avatar,
           last_login_at = excluded.last_login_at`,
      ).bind(
        profile.id,
        profile.username,
        profile.displayName,
        profile.avatar,
        now.toISOString(),
        now.toISOString(),
      ),
      env.DB.prepare(
        `INSERT INTO lab_sessions (token_hash, discord_id, expires_at)
         VALUES (?, ?, ?)`,
      ).bind(await sha256Hex(token), profile.id, expires.toISOString()),
      env.DB.prepare(`DELETE FROM lab_sessions WHERE expires_at < ?`).bind(
        now.toISOString(),
      ),
    ]);
    return done("ok", [cookie(env, "lab_session", token, SESSION_SECONDS)]);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "lab_login_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return done("failed");
  }
}

/** Who sent this request, or null when they aren't logged in. */
export async function getLabUser(
  request: Request,
  env: OwnerEnv,
): Promise<LabUser | null> {
  const token = readCookie(request, env, "lab_session");
  if (!token || !TOKEN.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT u.discord_id, u.username, u.display_name, u.avatar,
            t.id AS tester_id, t.name AS tester_name, t.can_review
     FROM lab_sessions s
     JOIN lab_users u ON u.discord_id = s.discord_id
     LEFT JOIN base_value_testers t
       ON t.discord_id = u.discord_id AND t.revoked = 0
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256Hex(token), new Date().toISOString())
    .first<{
      discord_id: string;
      username: string;
      display_name: string | null;
      avatar: string | null;
      tester_id: string | null;
      tester_name: string | null;
      can_review: number | null;
    }>();
  if (!row) return null;
  return {
    discordId: row.discord_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar
      ? `https://cdn.discordapp.com/avatars/${row.discord_id}/${row.avatar}.webp?size=128`
      : null,
    tester:
      row.tester_id && row.tester_name
        ? { id: row.tester_id, name: row.tester_name }
        : null,
    canReview: row.can_review === 1,
    // By ID, because Discord usernames can change hands.
    isOwner: row.discord_id === env.OWNER_DISCORD_ID?.trim(),
  };
}

/** Handles /auth/*, or returns null for every other path. */
export async function handleLabAuth(
  request: Request,
  env: Env,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (request.method === "GET" && pathname === LOGIN_PATH)
    return startLogin(request, env);
  if (request.method === "GET" && pathname === CALLBACK_PATH)
    return finishLogin(request, env);

  if (request.method === "GET" && pathname === ME_PATH) {
    const origin = getAllowedOrigin(request);
    if (request.headers.has("origin") && !origin)
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    const user = await getLabUser(request, env);
    return jsonResponse(
      {
        success: true,
        data: user && {
          username: user.username,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          trusted: user.tester !== null,
          canReview: user.canReview,
          isOwner: user.isOwner,
        },
      },
      200,
      undefined,
      origin ?? undefined,
    );
  }

  if (request.method === "POST" && pathname === LOGOUT_PATH) {
    const origin = getAllowedOrigin(request);
    if (!origin)
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    const token = readCookie(request, env, "lab_session");
    if (token)
      await env.DB.prepare(`DELETE FROM lab_sessions WHERE token_hash = ?`)
        .bind(await sha256Hex(token))
        .run();
    return jsonResponse(
      { success: true },
      200,
      { "Set-Cookie": cookie(env, "lab_session", "", 0) },
      origin,
    );
  }
  return null;
}
