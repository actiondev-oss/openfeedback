export interface ForensicNetworkTrace {
  method: string;
  urlPath: string;
  status: number;
  durationMs: number;
  failed: boolean;
  timestamp: string;
}

export interface ForensicBreadcrumb {
  type: "click" | "navigation" | "visibility";
  target?: string;
  route?: string;
  timestamp: string;
}

export interface ForensicConsoleError {
  message: string;
  source?: string;
  timestamp: string;
}

const MASK_ATTR = "data-feedback-mask";

function sanitizePath(raw: string): string {
  try {
    const u = new URL(raw, window.location.origin);
    return u.pathname.slice(0, 300);
  } catch {
    return raw.split("?")[0]?.slice(0, 300) ?? "/";
  }
}

function safeTargetSelector(el: Element): string {
  if (el.closest(`[${MASK_ATTR}]`)) return "[MASKED_ELEMENT]";
  if (el.id) return `#${el.id}`;
  const tag = el.tagName.toLowerCase();
  const cls =
    typeof el.className === "string" && el.className.trim()
      ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".")
      : "";
  return `${tag}${cls}`.slice(0, 120);
}

/**
 * Lightweight zero-dependency circular ring buffer capturing the last ~30-60s
 * of sanitized network traces, console errors, and user breadcrumbs so coding
 * agents can reproduce bugs on the first try without leaking PII.
 */
export class ForensicRingBuffer {
  private readonly maxErrors = 10;
  private readonly maxNetwork = 15;
  private readonly maxBreadcrumbs = 20;

  private errors: ForensicConsoleError[] = [];
  private network: ForensicNetworkTrace[] = [];
  private breadcrumbs: ForensicBreadcrumb[] = [];
  private installed = false;

  constructor(private readonly ignoreEndpointUrl?: string) {}

  install() {
    if (this.installed || typeof window === "undefined") return;
    this.installed = true;

    // 1. Runtime & unhandled promise errors
    window.addEventListener("error", (ev) => {
      this.pushError(String(ev.message ?? "Runtime error"), ev.filename);
    });
    window.addEventListener("unhandledrejection", (ev) => {
      const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? "Unhandled rejection");
      this.pushError(reason, "unhandledrejection");
    });

    // 2. Sanitized fetch wrapper (never reads bodies or query strings)
    const origFetch = window.fetch?.bind(window);
    if (origFetch) {
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (this.ignoreEndpointUrl && rawUrl.startsWith(this.ignoreEndpointUrl)) {
          return origFetch(input, init);
        }
        const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET") ?? "GET").toUpperCase().slice(0, 12);
        const start = Date.now();
        try {
          const res = await origFetch(input, init);
          this.pushNetwork({
            method,
            urlPath: sanitizePath(rawUrl),
            status: res.status,
            durationMs: Date.now() - start,
            failed: !res.ok,
            timestamp: new Date().toISOString(),
          });
          return res;
        } catch (err) {
          this.pushNetwork({
            method,
            urlPath: sanitizePath(rawUrl),
            status: 0,
            durationMs: Date.now() - start,
            failed: true,
            timestamp: new Date().toISOString(),
          });
          throw err;
        }
      };
    }

    // 3. Interaction & navigation breadcrumbs (never logs input values)
    document.addEventListener(
      "click",
      (ev) => {
        const el = ev.target as Element | null;
        if (!el || el.closest("open-feedback")) return;
        this.pushBreadcrumb({
          type: "click",
          target: safeTargetSelector(el),
          route: window.location.pathname,
          timestamp: new Date().toISOString(),
        });
      },
      true
    );

    const recordNav = () => {
      this.pushBreadcrumb({
        type: "navigation",
        route: window.location.pathname,
        timestamp: new Date().toISOString(),
      });
    };
    window.addEventListener("popstate", recordNav);
    window.addEventListener("hashchange", recordNav);
  }

  private pushError(message: string, source?: string) {
    this.errors.push({
      message: message.slice(0, 400),
      source: source ? sanitizePath(source) : undefined,
      timestamp: new Date().toISOString(),
    });
    if (this.errors.length > this.maxErrors) this.errors.shift();
  }

  private pushNetwork(trace: ForensicNetworkTrace) {
    this.network.push(trace);
    if (this.network.length > this.maxNetwork) this.network.shift();
  }

  private pushBreadcrumb(crumb: ForensicBreadcrumb) {
    this.breadcrumbs.push(crumb);
    if (this.breadcrumbs.length > this.maxBreadcrumbs) this.breadcrumbs.shift();
  }

  snapshot() {
    return {
      consoleErrors: [...this.errors],
      networkTraces: [...this.network],
      breadcrumbs: [...this.breadcrumbs],
    };
  }
}
