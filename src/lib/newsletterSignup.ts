// Newsletter signup for the "See you in Fall 2027" form (src/components/Newsletter.tsx).
// Subscribers go to the ALPS newsletter in Infomaniak: domain and group are the non-secret
// vars INFOMANIAK_NEWSLETTER_DOMAIN and INFOMANIAK_NEWSLETTER_GROUPS in wrangler.jsonc, the API
// token is the secret INFOMANIAK_TOKEN.
//
// Bot defences, the same as alps.foundation's footer form (Dec 2026, after ~730 bot signups there):
// 1. browser posts from another site (Origin header) are refused;
// 2. a honeypot field (`website`) a person never sees: if filled, answer as if it worked and send
//    nothing to Infomaniak;
// 3. a per-IP rate limit (NEWSLETTER_RATE binding, wrangler.jsonc → ratelimits);
// 4. a Cloudflare Turnstile token, checked with siteverify BEFORE Infomaniak is called. It fails
//    closed: without TURNSTILE_SECRET_KEY, or when siteverify cannot be reached, nobody is added.

export type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

export type NewsletterRuntimeEnv = {
  INFOMANIAK_TOKEN?: string;
  INFOMANIAK_NEWSLETTER_DOMAIN?: string;
  INFOMANIAK_NEWSLETTER_GROUPS?: string;
  TURNSTILE_SECRET_KEY?: string;
  NEWSLETTER_RATE?: RateLimiter;
  NEWSLETTER_DEBUG?: string;
};

type JsonResponse = {
  ok: boolean;
  code?: string;
  error?: string;
  debug?: Record<string, unknown>;
};

type HandleNewsletterSubscribeParams = {
  request: Pick<Request, "text" | "method" | "headers" | "url">;
  env: NewsletterRuntimeEnv;
  /** The visitor's IP (Astro's clientAddress); CF-Connecting-IP wins when present. */
  clientAddress?: string;
  fetchImpl?: typeof fetch;
};

/** Infomaniak custom field telling this site's signups apart from alps.foundation's ("website"). */
export const SIGNUP_SOURCE = "conference-website";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_BODY_BYTES = 4096;
const MAX_EMAIL_LENGTH = 254;
const MAX_TOKEN_LENGTH = 2048;

// Browser posts must come from this site: the same host as the request (which also covers
// localhost and the Worker's preview URLs) or one of the site's own hostnames. A request without
// an Origin header (not a browser) goes on to the Turnstile check, which it cannot pass without a token.
const ALLOWED_ORIGIN_HOSTS = new Set(["alpsconference.com", "www.alpsconference.com"]);

export function createOptionsResponse() {
  return new Response(null, {
    status: 204,
    headers: defaultHeaders(),
  });
}

export function createMethodNotAllowedResponse(method: string) {
  return jsonResponse(
    405,
    { ok: false, error: "Method not allowed" },
    {
      reason: "method_not_allowed",
      method,
    },
    {}
  );
}

export async function handleNewsletterSubscribe({
  request,
  env,
  clientAddress,
  fetchImpl = fetch,
}: HandleNewsletterSubscribeParams) {
  if (!originAllowed(request.headers.get("origin"), request.url)) {
    return jsonResponse(
      403,
      { ok: false, code: "origin", error: "Please sign up from alpsconference.com." },
      { reason: "origin_refused" },
      env
    );
  }

  const token = env.INFOMANIAK_TOKEN?.trim() ?? "";
  const domain = env.INFOMANIAK_NEWSLETTER_DOMAIN?.trim() ?? "";
  const groupsRaw = env.INFOMANIAK_NEWSLETTER_GROUPS?.trim() ?? "";
  const turnstileSecret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";

  if (!token || !domain || !turnstileSecret) {
    const missing = {
      has_token: Boolean(token),
      has_domain: Boolean(domain),
      has_turnstile_secret: Boolean(turnstileSecret),
    };
    console.error("Newsletter signup is not configured", missing);
    return jsonResponse(
      503,
      {
        ok: false,
        code: "unavailable",
        error: "Newsletter signup is temporarily unavailable. Please try again later.",
      },
      { reason: "missing_env", ...missing },
      env
    );
  }

  if (!/^\d+$/.test(domain)) {
    return jsonResponse(
      500,
      { ok: false, error: "Invalid newsletter domain configuration" },
      {
        reason: "invalid_domain_format",
      },
      env
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  const body =
    Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES ? null : await request.text();
  if (body === null || body.length > MAX_BODY_BYTES) {
    return jsonResponse(
      413,
      { ok: false, code: "invalid", error: "Request is too large." },
      { reason: "too_large" },
      env
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(body);
  } catch {
    return jsonResponse(
      400,
      { ok: false, error: "Invalid JSON body" },
      {
        reason: "invalid_json",
        body_length: body.length,
      },
      env
    );
  }

  // Honeypot: a person never sees this field. Answer as if it worked and send nothing.
  if (getStringField(data, "website")) {
    return jsonResponse(200, { ok: true }, undefined, env);
  }

  const remoteip = request.headers.get("cf-connecting-ip") ?? clientAddress ?? undefined;

  const limiter = env.NEWSLETTER_RATE;
  if (limiter) {
    try {
      const { success } = await limiter.limit({ key: remoteip || "unknown" });
      if (!success) {
        return jsonResponse(
          429,
          { ok: false, code: "rate", error: "Too many attempts. Please wait a minute and try again." },
          { reason: "rate_limited" },
          env
        );
      }
    } catch (error) {
      console.error("Newsletter rate limit check failed", error);
    }
  }

  const email = getStringField(data, "email").toLowerCase();

  if (email.length > MAX_EMAIL_LENGTH || !isValidEmail(email)) {
    return jsonResponse(
      400,
      { ok: false, code: "email", error: "Please enter a valid email address" },
      {
        reason: "invalid_email",
      },
      env
    );
  }

  const verdict = await verifyTurnstile(
    fetchImpl,
    turnstileSecret,
    getStringField(data, "turnstileToken"),
    remoteip
  );
  if (verdict !== "ok") {
    return jsonResponse(
      verdict === "unavailable" ? 503 : 400,
      {
        ok: false,
        code: "verification",
        error: "We couldn’t verify that you’re human. Please try again.",
      },
      { reason: `turnstile_${verdict}` },
      env
    );
  }

  const payload: {
    email: string;
    fields: { source: string; firstname?: string; lastname?: string };
    groups?: Array<number | string>;
  } = {
    email,
    fields: {
      source: SIGNUP_SOURCE,
      ...splitName(getStringField(data, "name").slice(0, 200)),
    },
  };
  const groups = parseGroups(groupsRaw);

  if (groups.length > 0) {
    payload.groups = groups;
  }

  let upstreamResponse: Response;

  try {
    upstreamResponse = await fetchImpl(
      `https://api.infomaniak.com/1/newsletters/${encodeURIComponent(domain)}/subscribers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      }
    );
  } catch (error) {
    return jsonResponse(
      502,
      {
        ok: false,
        error: "Could not reach newsletter service. Try again later.",
      },
      {
        reason: "fetch_failed",
        message: error instanceof Error ? error.message : "Unknown fetch error",
      },
      env
    );
  }

  const responseText = await upstreamResponse.text();
  const decoded = parseJson(responseText);
  const result =
    decoded && typeof decoded === "object" && "result" in decoded
      ? String(decoded.result)
      : "";

  const infomaniakOk =
    decoded &&
    typeof decoded === "object" &&
    (result === "success" || result === "asynchronous") &&
    (upstreamResponse.status === 200 || upstreamResponse.status === 201);

  if (infomaniakOk) {
    return jsonResponse(200, { ok: true }, undefined, env);
  }

  console.error("Infomaniak newsletter signup failed", {
    status: upstreamResponse.status,
    result: result || null,
    response_snippet: truncate(responseText, 300),
  });

  // Only errors about the visitor's input (e.g. an address Infomaniak refuses or already has)
  // are passed on; anything else (our token refused, Infomaniak down) is a 502 with a generic
  // message, so a 401 meant for our API token never reaches the browser.
  const passOn = [400, 409, 422].includes(upstreamResponse.status);
  const message =
    (passOn && extractErrorMessage(decoded)) ||
    "Subscription could not be completed. Please try again later.";
  const outStatus = passOn ? upstreamResponse.status : 502;

  return jsonResponse(
    outStatus,
    { ok: false, error: message },
    {
      reason: "infomaniak_api_error",
      http_status: upstreamResponse.status,
      api_result: result || null,
      response_snippet: truncate(responseText, 800),
    },
    env
  );
}

function originAllowed(origin: string | null, requestUrl: string) {
  if (!origin) return true;
  let host: string;
  try {
    host = new URL(origin).hostname;
  } catch {
    return false;
  }
  return host === new URL(requestUrl).hostname || ALLOWED_ORIGIN_HOSTS.has(host);
}

// "ok" | "failed" (token missing, invalid, expired or reused) | "unavailable" (siteverify down)
async function verifyTurnstile(
  fetchImpl: typeof fetch,
  secret: string,
  token: string,
  remoteip: string | undefined
) {
  if (!token || token.length > MAX_TOKEN_LENGTH) return "failed" as const;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (remoteip) form.append("remoteip", remoteip);
  try {
    const response = await fetchImpl(SITEVERIFY_URL, { method: "POST", body: form });
    const outcome = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
    if (outcome.success === true) return "ok" as const;
    console.warn("Turnstile rejected a newsletter signup", outcome["error-codes"]);
    return "failed" as const;
  } catch (error) {
    console.error("Turnstile siteverify request failed", error);
    return "unavailable" as const;
  }
}

function defaultHeaders() {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
}

function getStringField(data: unknown, key: string) {
  if (typeof data === "object" && data !== null && !Array.isArray(data)) {
    const value = (data as Record<string, unknown>)[key];
    if (typeof value === "string") return value.trim();
  }

  return "";
}

// One "Name and surname" field, split like alps.foundation's signup: the first
// word is the first name, the rest the last name (Infomaniak's standard fields).
function splitName(name: string): { firstname?: string; lastname?: string } {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { firstname: parts[0] };
  return { firstname: parts[0], lastname: parts.slice(1).join(" ") };
}

function parseGroups(groupsRaw: string): Array<number | string> {
  return groupsRaw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => (/^\d+$/.test(value) ? Number(value) : value));
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function extractErrorMessage(decoded: unknown): string | null {
  if (!decoded || typeof decoded !== "object") {
    return null;
  }

  if (
    "error" in decoded &&
    decoded.error &&
    typeof decoded.error === "object" &&
    "description" in decoded.error &&
    typeof decoded.error.description === "string"
  ) {
    return decoded.error.description;
  }

  if ("message" in decoded && typeof decoded.message === "string") {
    return decoded.message;
  }

  return null;
}

function truncate(value: string, max: number) {
  if (value.length <= max) {
    return value;
  }

  return `${value.slice(0, max)}…`;
}

function debugEnabled(env: NewsletterRuntimeEnv) {
  const value = env.NEWSLETTER_DEBUG?.trim().toLowerCase() ?? "";
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

function jsonResponse(
  status: number,
  data: JsonResponse,
  debug: Record<string, unknown> | undefined,
  env: NewsletterRuntimeEnv
) {
  const payload =
    debug && debugEnabled(env)
      ? {
          ...data,
          debug,
        }
      : data;

  return new Response(JSON.stringify(payload), {
    status,
    headers: defaultHeaders(),
  });
}
