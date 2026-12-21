// Cloudflare Turnstile site key for the newsletter form (src/components/Newsletter.tsx).
// A site key is public; the matching secret is the Worker secret TURNSTILE_SECRET_KEY.
//
// TURNSTILE_SITE_KEY is the production key of the widget "alps.foundation newsletter", shared with
// alps.foundation; its domains include alpsconference.com and
// www.alpsconference.com. PUBLIC_TURNSTILE_SITE_KEY (build time) overrides it, e.g. with a
// Cloudflare test key in development:
//   1x00000000000000000000AA  always passes      2x00000000000000000000AB  always blocks
//   3x00000000000000000000FF  forces a challenge
// While the key is empty, the form cannot get a token and every signup is refused.
const TURNSTILE_SITE_KEY = "0x4AAAAAAG63OoNjpztshb0o";

export const turnstileSiteKey: string =
  (import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? "").trim() || TURNSTILE_SITE_KEY;
