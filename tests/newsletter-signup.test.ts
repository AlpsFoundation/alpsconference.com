import { describe, expect, it } from "vitest";
import {
  createMethodNotAllowedResponse,
  createOptionsResponse,
  handleNewsletterSubscribe,
  type NewsletterRuntimeEnv,
  type RateLimiter,
} from "../src/lib/newsletterSignup";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const ENDPOINT = "https://alpsconference.com/api/newsletter-subscribe";

const baseEnv: NewsletterRuntimeEnv = {
  INFOMANIAK_TOKEN: "token",
  INFOMANIAK_NEWSLETTER_DOMAIN: "123",
  TURNSTILE_SECRET_KEY: "turnstile-secret",
};

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

type Call = { url: string; init?: RequestInit };

/** A fetch double: siteverify answers `turnstile`, Infomaniak answers `infomaniak`. */
function fakeFetch(
  calls: Call[],
  {
    turnstile = { success: true } as unknown,
    infomaniak = new Response(JSON.stringify({ result: "success" }), { status: 201 }),
  }: { turnstile?: unknown; infomaniak?: Response } = {}
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === SITEVERIFY) {
      if (turnstile instanceof Error) throw turnstile;
      return new Response(JSON.stringify(turnstile), { status: 200 });
    }
    return infomaniak;
  }) as typeof fetch;
}

const infomaniakCalls = (calls: Call[]) => calls.filter((c) => c.url !== SITEVERIFY);

describe("newsletter signup handler", () => {
  it("returns 204 for OPTIONS requests", async () => {
    const response = createOptionsResponse();

    expect(response.status).toBe(204);
  });

  it("returns 405 for unsupported methods", async () => {
    const response = createMethodNotAllowedResponse("GET");
    const payload = (await response.json()) as { ok: boolean; error: string };

    expect(response.status).toBe(405);
    expect(payload).toEqual({
      ok: false,
      error: "Method not allowed",
    });
  });

  it("refuses every signup while the configuration is incomplete (fails closed)", async () => {
    for (const env of [
      {},
      { ...baseEnv, INFOMANIAK_NEWSLETTER_DOMAIN: "" },
      { ...baseEnv, TURNSTILE_SECRET_KEY: undefined },
    ]) {
      const calls: Call[] = [];
      const response = await handleNewsletterSubscribe({
        request: post({ email: "person@example.com", turnstileToken: "t" }),
        env,
        fetchImpl: fakeFetch(calls),
      });
      const payload = (await response.json()) as { ok: boolean; code: string };

      expect(response.status).toBe(503);
      expect(payload.code).toBe("unavailable");
      expect(calls).toHaveLength(0);
    }
  });

  it("refuses browser posts from another site", async () => {
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post(
        { email: "person@example.com", turnstileToken: "t" },
        { Origin: "https://evil.example" }
      ),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });

    expect(response.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("accepts posts from the site's own hostnames", async () => {
    for (const origin of ["https://alpsconference.com", "https://www.alpsconference.com"]) {
      const calls: Call[] = [];
      const response = await handleNewsletterSubscribe({
        request: post({ email: "person@example.com", turnstileToken: "t" }, { Origin: origin }),
        env: baseEnv,
        fetchImpl: fakeFetch(calls),
      });
      expect(response.status).toBe(200);
    }
  });

  it("validates malformed request bodies", async () => {
    const response = await handleNewsletterSubscribe({
      request: post("{invalid"),
      env: baseEnv,
    });

    const payload = (await response.json()) as { ok: boolean; error: string };

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Invalid JSON body");
  });

  it("answers a filled honeypot as if it worked and sends nothing anywhere", async () => {
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post({ email: "bot@example.com", website: "https://spam.example" }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
  });

  it("validates email addresses before calling Turnstile or Infomaniak", async () => {
    const calls: Call[] = [];

    const response = await handleNewsletterSubscribe({
      request: post({ email: "not-an-email", turnstileToken: "t" }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });

    const payload = (await response.json()) as { ok: boolean; error: string };

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Please enter a valid email address");
    expect(calls).toHaveLength(0);
  });

  it("refuses a missing Turnstile token without calling Infomaniak", async () => {
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com" }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(400);
    expect(payload.code).toBe("verification");
    expect(calls).toHaveLength(0);
  });

  it("refuses a token siteverify rejects without calling Infomaniak", async () => {
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com", turnstileToken: "bad" }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls, {
        turnstile: { success: false, "error-codes": ["invalid-input-response"] },
      }),
    });

    expect(response.status).toBe(400);
    expect(calls.map((c) => c.url)).toEqual([SITEVERIFY]);
  });

  it("fails closed when siteverify cannot be reached", async () => {
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com", turnstileToken: "t" }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls, { turnstile: new Error("network down") }),
    });

    expect(response.status).toBe(503);
    expect(infomaniakCalls(calls)).toHaveLength(0);
  });

  it("sends the secret, token and visitor IP to siteverify", async () => {
    const calls: Call[] = [];
    await handleNewsletterSubscribe({
      request: post(
        { email: "person@example.com", turnstileToken: "good-token" },
        { "CF-Connecting-IP": "203.0.113.9" }
      ),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });

    const form = calls[0].init?.body as FormData;
    expect(calls[0].url).toBe(SITEVERIFY);
    expect(form.get("secret")).toBe("turnstile-secret");
    expect(form.get("response")).toBe("good-token");
    expect(form.get("remoteip")).toBe("203.0.113.9");
  });

  it("rate-limits per IP before calling Turnstile or Infomaniak", async () => {
    const keys: string[] = [];
    const limiter: RateLimiter = {
      async limit({ key }) {
        keys.push(key);
        return { success: false };
      },
    };
    const calls: Call[] = [];
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com", turnstileToken: "t" }),
      env: { ...baseEnv, NEWSLETTER_RATE: limiter },
      clientAddress: "198.51.100.7",
      fetchImpl: fakeFetch(calls),
    });
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(429);
    expect(payload.code).toBe("rate");
    expect(keys).toEqual(["198.51.100.7"]);
    expect(calls).toHaveLength(0);
  });

  it("returns success for accepted Infomaniak responses", async () => {
    const calls: Call[] = [];

    const response = await handleNewsletterSubscribe({
      request: post({ email: "Person@Example.com", turnstileToken: "t" }),
      env: { ...baseEnv, INFOMANIAK_NEWSLETTER_GROUPS: "456,Researchers" },
      fetchImpl: fakeFetch(calls),
    });

    const payload = (await response.json()) as { ok: boolean };
    const [upstream] = infomaniakCalls(calls);

    expect(response.status).toBe(200);
    expect(payload).toEqual({ ok: true });
    expect(upstream.url).toBe("https://api.infomaniak.com/1/newsletters/123/subscribers");
    expect((upstream.init?.headers as Record<string, string>).Authorization).toBe("Bearer token");
    expect(JSON.parse(String(upstream.init?.body))).toEqual({
      email: "person@example.com",
      fields: { source: "conference-website" },
      groups: [456, "Researchers"],
    });
  });

  it("sends name and surname as Infomaniak first and last name", async () => {
    const calls: Call[] = [];

    await handleNewsletterSubscribe({
      request: post({
        name: "  Anna Maria  von Berg ",
        email: "person@example.com",
        turnstileToken: "t",
      }),
      env: baseEnv,
      fetchImpl: fakeFetch(calls),
    });

    expect(JSON.parse(String(infomaniakCalls(calls)[0].init?.body))).toEqual({
      email: "person@example.com",
      fields: { source: "conference-website", firstname: "Anna", lastname: "Maria von Berg" },
    });
  });

  it("surfaces upstream API errors", async () => {
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com", turnstileToken: "t" }),
      env: { ...baseEnv, NEWSLETTER_DEBUG: "1" },
      fetchImpl: fakeFetch([], {
        infomaniak: new Response(JSON.stringify({ error: { description: "Already subscribed" } }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      }),
    });

    const payload = (await response.json()) as {
      ok: boolean;
      error: string;
      debug?: { reason?: string };
    };

    expect(response.status).toBe(409);
    expect(payload.error).toBe("Already subscribed");
    expect(payload.debug?.reason).toBe("infomaniak_api_error");
  });

  it("turns a refused API token into a generic 502, never a 401 for the browser", async () => {
    const response = await handleNewsletterSubscribe({
      request: post({ email: "person@example.com", turnstileToken: "t" }),
      env: baseEnv,
      fetchImpl: fakeFetch([], {
        infomaniak: new Response(
          JSON.stringify({ result: "error", error: { code: "not_authorized", description: "Not authorized." } }),
          { status: 401 }
        ),
      }),
    });
    const payload = (await response.json()) as { error: string };

    expect(response.status).toBe(502);
    expect(payload.error).toBe("Subscription could not be completed. Please try again later.");
  });
});
