// Cloudflare Turnstile for the newsletter form (src/components/Newsletter.tsx), the same loader as
// alps.foundation's footer form. The script is loaded once per page, the first time
// someone reaches a form, and each `[data-turnstile]` container gets one widget in "execute" mode:
// the check runs when the form is submitted, and stays invisible unless Cloudflare needs the
// visitor to click (appearance "interaction-only"). A token is used once, so the widget is reset
// after every submission.

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_TIMEOUT_MS = 120_000;

type RenderOptions = {
  sitekey: string;
  action?: string;
  theme?: "auto" | "light" | "dark";
  size?: "normal" | "flexible" | "compact";
  appearance?: "always" | "execute" | "interaction-only";
  execution?: "render" | "execute";
  "refresh-expired"?: "auto" | "manual" | "never";
  callback?: (token: string) => void;
  "error-callback"?: (code: string) => boolean | void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
  "unsupported-callback"?: () => void;
};

type TurnstileApi = {
  render(container: HTMLElement, options: RenderOptions): string | undefined;
  execute(container: HTMLElement | string): void;
  reset(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type Waiter = { resolve: (token: string) => void; reject: (error: Error) => void };
type Widget = { id: string; waiter?: Waiter };

let loading: Promise<TurnstileApi> | undefined;
const widgets = new WeakMap<HTMLElement, Widget>();

export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not load"));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile could not be loaded"));
    };
    document.head.append(script);
  });
  return loading;
}

function settle(widget: Widget, outcome: { token: string } | { error: Error }) {
  const waiter = widget.waiter;
  widget.waiter = undefined;
  if (!waiter) return;
  if ("token" in outcome) waiter.resolve(outcome.token);
  else waiter.reject(outcome.error);
}

/** Runs the Turnstile check for this container and resolves with a single-use token. */
export async function getTurnstileToken(container: HTMLElement): Promise<string> {
  const sitekey = container.dataset.sitekey?.trim();
  if (!sitekey) throw new Error("Turnstile site key is missing");
  const turnstile = await loadTurnstile();

  let widget = widgets.get(container);
  if (!widget) {
    const created: Widget = { id: "" };
    const id = turnstile.render(container, {
      sitekey,
      action: "newsletter",
      // The conference site's newsletter band is dark; a container can say so with data-theme.
      theme: container.dataset.theme === "light" || container.dataset.theme === "dark" ? container.dataset.theme : "auto",
      size: "flexible",
      appearance: "interaction-only",
      execution: "execute",
      "refresh-expired": "manual",
      callback: (token) => settle(created, { token }),
      "error-callback": (code) => {
        settle(created, { error: new Error(`Turnstile error ${code}`) });
        return true;
      },
      "expired-callback": () => settle(created, { error: new Error("Turnstile token expired") }),
      "timeout-callback": () => settle(created, { error: new Error("Turnstile challenge timed out") }),
      "unsupported-callback": () => settle(created, { error: new Error("Browser not supported") }),
    });
    if (!id) throw new Error("Turnstile widget could not be rendered");
    created.id = id;
    widget = created;
    widgets.set(container, widget);
  } else {
    turnstile.reset(widget.id);
  }

  const current = widget;
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(
      () => settle(current, { error: new Error("Turnstile took too long") }),
      TOKEN_TIMEOUT_MS,
    );
    current.waiter = {
      resolve: (token) => {
        window.clearTimeout(timer);
        resolve(token);
      },
      reject: (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    };
    turnstile.execute(container);
  });
}

/** Loads the script ahead of time, the first time someone reaches the form. */
export function warmTurnstile(form: HTMLElement) {
  const warm = () => {
    loadTurnstile().catch(() => {
      /* retried on submit */
    });
  };
  form.addEventListener("focusin", warm, { once: true });
  form.addEventListener("pointerenter", warm, { once: true });
}
