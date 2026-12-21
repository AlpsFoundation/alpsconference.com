/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Public Turnstile site key; overrides TURNSTILE_SITE_KEY in src/lib/turnstile.ts (dev/test keys). */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}

interface Env {
  INFOMANIAK_TOKEN: string;
  INFOMANIAK_NEWSLETTER_DOMAIN: string;
  INFOMANIAK_NEWSLETTER_GROUPS?: string;
  /** Cloudflare Turnstile secret for the newsletter form; without it every signup is refused. */
  TURNSTILE_SECRET_KEY?: string;
  /** Rate limit for the newsletter form (wrangler.jsonc → ratelimits). */
  NEWSLETTER_RATE?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  NEWSLETTER_DEBUG?: string;
  DB: D1Database;
  /** Gmail account the booking emails are sent as (notifications@alps.foundation), and its app password. */
  SMTP_USER?: string;
  GOOGLE_APPS_PASSWORD?: string;
  /** Defaults to smtp.gmail.com and 465. */
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  /** Defaults to SMTP_USER; Gmail only sends as the account or a verified alias. */
  BOOKING_FROM_EMAIL?: string;
  BOOKING_FROM_NAME?: string;
}
