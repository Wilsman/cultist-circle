import { afterEach, describe, expect, test, vi } from "vitest";
import { handleRequest } from "@/cloudflare/feedback/src/index";

const API = "https://api.cultistcircle.com";
const TEST_PAGE = "https://cultistcircle.com/base-value-lab/test";
const DISCORD_ID = "100000000000000001";
const AVATAR = `a_${"0".repeat(32)}`;

function createEnv({ limited = false, user = null as object | null } = {}) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const prepare = vi.fn((sql: string) => ({
    bind: (...values: unknown[]) => {
      const statement = {
        sql,
        values,
        first: vi.fn().mockResolvedValue(user),
        run: vi.fn().mockResolvedValue({ success: true }),
      };
      statements.push(statement);
      return statement;
    },
  }));
  const batch = vi.fn().mockResolvedValue([]);
  const env = {
    DB: { prepare, batch },
    FEEDBACK_RATE_LIMITER: {
      limit: vi.fn().mockResolvedValue({ success: !limited }),
    },
    AUTH_ORIGIN: API,
    DISCORD_CLIENT_ID: "client-1",
  } as unknown as Env;
  return { env, statements, batch, prepare };
}

const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`${API}${path}`, { headers });

function mockDiscord(profile: object = {}, tokenStatus = 200) {
  const fetchMock = vi.fn(async (input: string, _init?: RequestInit) =>
    input.endsWith("/oauth2/token")
      ? Response.json(
          { access_token: "discord-token" },
          { status: tokenStatus },
        )
      : Response.json({
          id: DISCORD_ID,
          username: "sender",
          global_name: "Sender",
          avatar: AVATAR,
          ...profile,
        }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function startLogin(env: Env, back = TEST_PAGE) {
  const response = await handleRequest(
    get(`/auth/discord/login?return=${encodeURIComponent(back)}`),
    env,
  );
  const url = new URL(response.headers.get("location")!);
  return {
    response,
    url,
    state: url.searchParams.get("state")!,
    cookie: response.headers.getSetCookie()[0].split(";")[0],
  };
}

const finish = (env: Env, query: string, cookie: string) =>
  handleRequest(
    get(`/auth/discord/callback?${query}`, { Cookie: cookie }),
    env,
  );

afterEach(() => vi.unstubAllGlobals());

describe("Base Value Lab Discord login", () => {
  test("asks Discord for the basic profile only, with PKCE and a state", async () => {
    const { response, url, state } = await startLogin(createEnv().env);
    expect(response.status).toBe(302);
    expect(url.origin + url.pathname).toBe(
      "https://discord.com/oauth2/authorize",
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "client-1",
      scope: "identify",
      redirect_uri: `${API}/auth/discord/callback`,
      code_challenge_method: "S256",
    });
    expect(state).toMatch(/^[\w-]{43}$/);
    const cookie = response.headers.getSetCookie()[0];
    expect(cookie).toMatch(
      /^__Host-lab_login=.*HttpOnly.*SameSite=Lax.*Secure/,
    );
  });

  test("logs in, keeps only a hash of the session and returns to the page", async () => {
    const { env, statements, batch } = createEnv();
    const back = `${TEST_PAGE}?repeat=abc`;
    const { url, state, cookie } = await startLogin(env, back);
    const discord = mockDiscord();
    const response = await finish(env, `code=abc&state=${state}`, cookie);

    expect(response.headers.get("location")).toBe(`${back}&login=ok`);
    const session = response.headers
      .getSetCookie()
      .find((value) => value.startsWith("__Host-lab_session="))!;
    expect(session).toMatch(/HttpOnly.*SameSite=Lax.*Secure/);
    const token = session.slice(session.indexOf("=") + 1, session.indexOf(";"));
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(batch).toHaveBeenCalledOnce();
    expect(statements[0].values).toEqual(
      expect.arrayContaining([DISCORD_ID, "sender", "Sender", AVATAR]),
    );
    expect(JSON.stringify(statements)).not.toContain(token);
    expect(JSON.stringify(statements)).not.toContain("discord-token");

    // The verifier sent to Discord matches the challenge from the start.
    const body = discord.mock.calls[0][1]!.body as URLSearchParams;
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(body.get("code_verifier")!),
    );
    expect(Buffer.from(digest).toString("base64url")).toBe(
      url.searchParams.get("code_challenge"),
    );
  });

  test("refuses a callback that this browser didn't start", async () => {
    const { env, batch } = createEnv();
    const { state, cookie } = await startLogin(env);
    const discord = mockDiscord();
    for (const [query, sent] of [
      ["code=abc&state=other", cookie],
      [`code=abc&state=${state}`, ""],
      ["code=abc", "__Host-lab_login="],
    ]) {
      const response = await finish(env, query, sent);
      expect(response.headers.get("location")).toContain("login=failed");
    }
    expect(discord).not.toHaveBeenCalled();
    expect(batch).not.toHaveBeenCalled();
  });

  test.each([
    ["Discord refuses the code", {}, 400],
    ["the profile has no usable id", { id: "1; DROP" }, 200],
  ])("doesn't log in when %s", async (_, profile, status) => {
    const { env, batch } = createEnv();
    const { state, cookie } = await startLogin(env);
    mockDiscord(profile, status);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await finish(env, `code=abc&state=${state}`, cookie);
    log.mockRestore();
    expect(response.headers.get("location")).toBe(`${TEST_PAGE}?login=failed`);
    expect(batch).not.toHaveBeenCalled();
  });

  test("says when someone cancelled, and limits attempts", async () => {
    const { env } = createEnv();
    const { state, cookie } = await startLogin(env);
    const cancelled = await finish(
      env,
      `error=access_denied&state=${state}`,
      cookie,
    );
    expect(cancelled.headers.get("location")).toContain("login=cancelled");
    const discord = mockDiscord();
    await finish(
      createEnv({ limited: true }).env,
      `code=abc&state=${state}`,
      cookie,
    );
    expect(discord).not.toHaveBeenCalled();
  });

  test.each([
    "https://evil.example/base-value-lab/test",
    "https://cultistcircle.com.evil.example/base-value-lab",
    "https://evil.example@evil.example/",
    "//evil.example/base-value-lab",
    "javascript:alert(1)",
  ])("never sends people back to %s", async (back) => {
    const { env } = createEnv();
    const { state, cookie } = await startLogin(env, back);
    mockDiscord();
    const response = await finish(env, `code=abc&state=${state}`, cookie);
    expect(response.headers.get("location")).toBe(`${TEST_PAGE}?login=ok`);
  });

  test.each([null, "../../evil", "0".repeat(31)])(
    "logs in without a picture when Discord sends %s",
    async (avatar) => {
      const { env, statements } = createEnv();
      const { state, cookie } = await startLogin(env);
      mockDiscord({ avatar });
      const response = await finish(env, `code=abc&state=${state}`, cookie);
      expect(response.headers.get("location")).toBe(`${TEST_PAGE}?login=ok`);
      expect(statements[0].values.slice(0, 4)).toEqual([
        DISCORD_ID,
        "sender",
        "Sender",
        null,
      ]);
    },
  );

  test("says who is logged in, with their own picture", async () => {
    const { env, prepare } = createEnv({
      user: {
        discord_id: DISCORD_ID,
        username: "sender",
        display_name: "Sender",
        avatar: AVATAR,
        tester_id: null,
        tester_name: null,
      },
    });
    const origin = { Origin: "https://cultistcircle.com" };
    const out = await handleRequest(get("/auth/me", origin), env);
    expect(await out.json()).toEqual({ success: true, data: null });
    expect(prepare).not.toHaveBeenCalled();

    const response = await handleRequest(
      get("/auth/me", {
        ...origin,
        Cookie: `__Host-lab_session=${"a".repeat(43)}`,
      }),
      env,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-credentials")).toBe(
      "true",
    );
    expect(await response.json()).toEqual({
      success: true,
      data: {
        username: "sender",
        displayName: "Sender",
        avatarUrl: `https://cdn.discordapp.com/avatars/${DISCORD_ID}/${AVATAR}.webp?size=128`,
        trusted: false,
        canReview: false,
        isOwner: false,
      },
    });
    const evil = await handleRequest(
      get("/auth/me", { Origin: "https://evil.example" }),
      env,
    );
    expect(evil.status).toBe(403);
  });

  test("logs out from our own pages only", async () => {
    const { env, statements } = createEnv();
    const logout = (origin: string) =>
      handleRequest(
        new Request(`${API}/auth/logout`, {
          method: "POST",
          headers: {
            Origin: origin,
            Cookie: `__Host-lab_session=${"a".repeat(43)}`,
          },
        }),
        env,
      );
    expect((await logout("https://evil.example")).status).toBe(403);
    expect(statements).toHaveLength(0);
    const response = await logout("https://cultistcircle.com");
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(statements[0].sql).toContain("DELETE FROM lab_sessions");
  });
});
