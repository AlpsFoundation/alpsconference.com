import { useEffect, useRef, useState } from "react";
import { animate } from "animejs";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { withBase } from "../lib/withBase";
import { turnstileSiteKey } from "../lib/turnstile";
import { getTurnstileToken, warmTurnstile } from "../scripts/turnstile";

type FormStatus = "idle" | "loading" | "success" | "error";

const apiUrl = withBase("api/newsletter-subscribe");

const messages: Record<string, string> = {
  email: "Please enter a valid email address.",
  verification: "We couldn’t verify that you’re human. Please try again.",
  rate: "Too many attempts. Please wait a minute and try again.",
  unavailable: "Newsletter signup is temporarily unavailable. Please try again later.",
};

export default function Newsletter() {
  const sectionRef = useRef<HTMLElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          animate(el.querySelectorAll("[data-fade-up]"), {
            opacity: [0, 1],
            translateY: [30, 0],
            delay: (_: unknown, i: number) => i * 120,
            duration: 800,
            easing: "easeOutCubic",
          });
        }
      },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load the Turnstile script the first time someone reaches the form (it remounts after
  // "Subscribe another address").
  const formShown = status !== "success";
  useEffect(() => {
    if (formShown && formRef.current) warmTurnstile(formRef.current);
  }, [formShown]);

  useEffect(() => {
    if (status !== "success") return;
    const el = successRef.current;
    if (!el) return;
    animate(el, {
      opacity: [0, 1],
      translateY: [20, 0],
      duration: 500,
      easing: "easeOutCubic",
    });
  }, [status]);

  return (
    <section ref={sectionRef} id="newsletter" className="newsletter-band">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8 lg:gap-16">
        <div data-fade-up className="opacity-0 text-center lg:text-left">
          <p className="section-eyebrow">
            Stay in touch
          </p>
          <h2 className="section-title mb-4">
            See you in Fall 2027
          </h2>
          <p className="text-white/90 text-base sm:text-lg">
            Sign up to be the first to hear about ALPS Conference VII.
          </p>
        </div>

        <div className="w-full max-w-xl mx-auto lg:mx-0 lg:max-w-lg">
          {status === "success" ? (
            <div
              ref={successRef}
              className="flex flex-col items-center gap-4 py-6 px-5 rounded-sm border border-support/40 bg-support/10 text-center opacity-0"
              role="status"
            >
              <CheckCircle2
                className="w-12 h-12 text-support-light shrink-0"
                aria-hidden
              />
              <div>
                <p className="text-white font-medium text-lg mb-1">
                  You&apos;re on the list
                </p>
                <p className="text-white/80 text-sm">
                  We&apos;ll email you as soon as there&apos;s news about ALPS Conference VII.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatus("idle");
                  setName("");
                  setEmail("");
                }}
                className="text-support-light hover:text-white text-sm font-medium underline underline-offset-4 transition-colors"
              >
                Subscribe another address
              </button>
            </div>
          ) : (
            <form
              ref={formRef}
              data-fade-up
              className="opacity-0 flex flex-col gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (status === "loading") return;

                setStatus("loading");
                setErrorMessage("");

                // Bots that fill the hidden field skip the check; the server answers them as if it worked.
                const website = String(
                  new FormData(e.currentTarget).get("website") ?? ""
                ).trim();
                let turnstileToken = "";
                if (!website) {
                  try {
                    if (!turnstileRef.current) throw new Error("Turnstile box missing");
                    turnstileToken = await getTurnstileToken(turnstileRef.current);
                  } catch {
                    setErrorMessage(messages.verification);
                    setStatus("error");
                    return;
                  }
                }

                try {
                  const res = await fetch(apiUrl, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      name: name.trim(),
                      email: email.trim(),
                      website,
                      turnstileToken,
                    }),
                  });

                  const payload = (await res.json().catch(() => null)) as
                    | { ok?: boolean; code?: string; error?: string }
                    | null;

                  if (!res.ok || !payload?.ok) {
                    setErrorMessage(
                      (payload?.code && messages[payload.code]) ||
                        payload?.error?.trim() ||
                        "Something went wrong. Please try again."
                    );
                    setStatus("error");
                    return;
                  }

                  setName("");
                  setEmail("");
                  setStatus("success");
                } catch {
                  setErrorMessage(
                    "Network error. Check your connection and try again."
                  );
                  setStatus("error");
                }
              }}
              aria-busy={status === "loading"}
            >
              <input
                type="text"
                name="name"
                autoComplete="name"
                maxLength={200}
                aria-label="Name and surname"
                disabled={status === "loading"}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (status === "error") {
                    setStatus("idle");
                    setErrorMessage("");
                  }
                }}
                placeholder="Name and surname"
                className="w-full px-5 py-3.5 bg-white/[0.05] border border-white/10 rounded-sm text-white placeholder:text-white/60 focus:outline-none focus:border-support/50 focus:ring-1 focus:ring-support/30 transition-all text-base disabled:opacity-50 disabled:cursor-not-allowed"
              />
              {/* Honeypot: hidden from people and screen readers; bots that fill it are dropped. */}
              <div
                aria-hidden="true"
                style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}
              >
                <label htmlFor="newsletter-website">Website</label>
                <input id="newsletter-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  aria-label="Email"
                  required
                  disabled={status === "loading"}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (status === "error") {
                      setStatus("idle");
                      setErrorMessage("");
                    }
                  }}
                  placeholder="your@email.com"
                  className="flex-1 px-5 py-3.5 bg-white/[0.05] border border-white/10 rounded-sm text-white placeholder:text-white/60 focus:outline-none focus:border-support/50 focus:ring-1 focus:ring-support/30 transition-all text-base disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={status === "loading"}
                  className="flex items-center justify-center gap-2 px-6 py-3.5 bg-support hover:bg-support-light disabled:hover:bg-support text-white font-medium rounded-sm transition-all duration-300 hover:shadow-lg hover:shadow-support/20 cursor-pointer text-base disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none min-w-[140px]"
                >
                  {status === "loading" ? (
                    <>
                      <Loader2
                        className="w-5 h-5 animate-spin"
                        aria-hidden
                      />
                      <span>Sending…</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5" aria-hidden />
                      Subscribe
                    </>
                  )}
                </button>
              </div>

              <p className="text-sm text-white/75 text-center lg:text-left">
                You will get the ALPS newsletter; unsubscribe any time.{" "}
                <a
                  href={withBase("/privacy/")}
                  className="whitespace-nowrap text-white underline underline-offset-4 decoration-white/45 hover:decoration-current"
                >
                  Privacy notice
                </a>
              </p>

              {status === "error" && errorMessage && (
                <div
                  className="flex items-start gap-2 text-left text-sm text-red-300/95 bg-red-500/10 border border-red-400/25 rounded-sm px-4 py-3"
                  role="alert"
                >
                  <AlertCircle
                    className="w-5 h-5 shrink-0 mt-0.5 text-red-300"
                    aria-hidden
                  />
                  <span>{errorMessage}</span>
                </div>
              )}
              {/* Cloudflare Turnstile: invisible unless Cloudflare asks the visitor to click. */}
              <div
                ref={turnstileRef}
                data-sitekey={turnstileSiteKey}
                data-theme="dark"
                className="empty:hidden"
              />
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
