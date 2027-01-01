import { ForensicRingBuffer } from "./forensics.js";
export * from "./forensics.js";

export interface OpenFeedbackDomAnchor {
  cssSelector?: string;
  xpath?: string;
  textExcerpt?: string;
  urlPath?: string;
  viewport?: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
  computedStyles?: {
    display?: string;
    position?: string;
    visibility?: string;
    opacity?: string;
    zIndex?: string;
    overflow?: string;
  };
}

const MASK_ATTR = "data-feedback-mask";

function isSensitiveElement(el: Element): boolean {
  if (el.closest(`[${MASK_ATTR}]`)) return true;
  if (el instanceof HTMLInputElement) {
    const t = el.type.toLowerCase();
    if (["password", "email", "tel", "hidden"].includes(t)) return true;
  }
  return false;
}

function getCssSelector(el: Element): string {
  if (el.id) return `#${el.id}`;
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.nodeType === 1 && parts.length < 4) {
    let sel = cur.tagName.toLowerCase();
    if (cur.className && typeof cur.className === "string") {
      const cls = cur.className.trim().split(/\s+/).slice(0, 2).join(".");
      if (cls) sel += `.${cls}`;
    }
    parts.unshift(sel);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

function getXPath(el: Element): string {
  if (el.id) return `//*[@id="${el.id}"]`;
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.nodeType === 1 && parts.length < 6) {
    let idx = 1;
    let sib = cur.previousElementSibling;
    while (sib) {
      if (sib.tagName === cur.tagName) idx += 1;
      sib = sib.previousElementSibling;
    }
    parts.unshift(`${cur.tagName.toLowerCase()}[${idx}]`);
    cur = cur.parentElement;
  }
  return "/" + parts.join("/");
}

export class OpenFeedbackWidget extends HTMLElement {
  private root: ShadowRoot;
  private isOpen = false;
  private picking = false;
  private anchor: OpenFeedbackDomAnchor | undefined;
  private forensics: ForensicRingBuffer;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.forensics = new ForensicRingBuffer(
      this.getAttribute("endpoint") ?? "http://localhost:8787/v1/feedback"
    );
  }

  connectedCallback() {
    this.forensics.install();
    this.render();
  }

  private startElementPicker() {
    this.picking = true;
    this.isOpen = false;
    this.render();

    const onClick = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const target = ev.target as Element | null;
      if (target && !this.contains(target)) {
        const sensitive = isSensitiveElement(target);
        const rect = target.getBoundingClientRect();
        const cs = window.getComputedStyle(target);
        this.anchor = {
          cssSelector: getCssSelector(target),
          xpath: getXPath(target),
          textExcerpt: sensitive
            ? "[MASKED_ELEMENT]"
            : (target.textContent ?? "").trim().slice(0, 120),
          urlPath: window.location.pathname,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          boundingBox: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          computedStyles: {
            display: cs.display,
            position: cs.position,
            visibility: cs.visibility,
            opacity: cs.opacity,
            zIndex: cs.zIndex,
            overflow: cs.overflow,
          },
        };
      }
      this.picking = false;
      this.isOpen = true;
      document.removeEventListener("click", onClick, true);
      this.render();
    };

    document.addEventListener("click", onClick, true);
  }

  private async submit(form: HTMLFormElement) {
    const endpoint =
      this.getAttribute("endpoint") ?? "http://localhost:8787/v1/feedback";
    const projectKey = this.getAttribute("project-key");
    const data = new FormData(form);
    const summary = String(data.get("summary") ?? "").trim();
    if (summary.length < 3) return;

    const snap = this.forensics.snapshot();
    const payload = {
      summary,
      category: String(data.get("category") ?? "ux_friction"),
      severity: String(data.get("severity") ?? "medium"),
      channel: "web_widget",
      routeOrFeature: window.location.pathname,
      domAnchor: this.anchor ?? {
        urlPath: window.location.pathname,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
      },
      consoleErrors: snap.consoleErrors,
      networkTraces: snap.networkTraces,
      breadcrumbs: snap.breadcrumbs,
      optInFollowup: data.get("optIn") === "on",
      followupChannel: data.get("optIn") === "on" ? "whatsapp" : "none",
    };

    const statusEl = this.root.querySelector<HTMLElement>("[data-status]");
    if (statusEl) statusEl.textContent = "Enviando...";

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (projectKey) headers["X-OpenFeedback-Key"] = projectKey;
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (statusEl) statusEl.textContent = "Feedback registrado!";
      form.reset();
      this.anchor = undefined;
    } catch {
      if (statusEl) statusEl.textContent = "Erro ao enviar. Tente novamente.";
    }
  }

  private render() {
    this.root.innerHTML = `
      <style>
        :host { all: initial; font-family: Consolas, ui-monospace, monospace; position: fixed; right: 20px; bottom: 20px; z-index: 999999; }
        .btn { background: #0B0A0E; color: #F5F2F7; border: 2px solid #FF1476; padding: 10px 14px; cursor: pointer; font: 700 12px/1 Consolas, monospace; letter-spacing: 1px; box-shadow: 4px 4px 0 #3D0522; }
        .btn:hover { background: #FF1476; color: #0B0A0E; }
        .panel { width: 320px; background: #141219; color: #F5F2F7; border: 2px solid #FF1476; outline: 1px solid #9E0B52; outline-offset: 2px; padding: 14px; box-shadow: 6px 6px 0 #3D0522; }
        .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 12px; color: #18E2F5; }
        textarea, select { width: 100%; box-sizing: border-box; background: #0B0A0E; color: #F5F2F7; border: 1px solid #312B3D; padding: 8px; font: 12px/1.4 Consolas, monospace; margin-bottom: 8px; }
        .row { display: flex; gap: 8px; }
        .pick { background: #1E1B26; color: #18E2F5; border: 1px solid #18E2F5; padding: 6px 8px; cursor: pointer; font: 700 11px Consolas, monospace; margin-bottom: 8px; width: 100%; }
        .meta { font-size: 11px; color: #00E676; margin-bottom: 8px; word-break: break-all; }
        label.chk { display: flex; gap: 6px; align-items: center; font-size: 11px; color: #968FA3; margin-bottom: 10px; }
        .status { font-size: 11px; color: #00E676; margin-top: 8px; min-height: 14px; }
      </style>
      ${
        this.picking
          ? `<div class="btn">Clique no elemento da tela...</div>`
          : !this.isOpen
          ? `<button class="btn" data-open>[ FEEDBACK ]</button>`
          : `<div class="panel">
              <div class="head">
                <span>[ OPENFEEDBACK // MCP ]</span>
                <button class="btn" style="padding:4px 8px" data-close>X</button>
              </div>
              <button type="button" class="pick" data-pick>${
                this.anchor ? `Elemento: ${this.anchor.cssSelector}` : "Marcar elemento na tela (DOM/XPath)"
              }</button>
              <form data-form>
                <div class="row">
                  <select name="category">
                    <option value="ux_friction">Atrito UX</option>
                    <option value="bug">Bug</option>
                    <option value="feature_request">Sugestão</option>
                    <option value="praise">Elogio</option>
                  </select>
                  <select name="severity">
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                    <option value="critical">Crítica</option>
                    <option value="low">Baixa</option>
                  </select>
                </div>
                <textarea name="summary" rows="3" placeholder="O que aconteceu? (dados sensíveis são mascarados)" required></textarea>
                <label class="chk">
                  <input type="checkbox" name="optIn" />
                  Aceito ser avisado quando resolverem (LGPD)
                </label>
                <button type="submit" class="btn" style="width:100%">ENVIAR FEEDBACK</button>
                <div class="status" data-status></div>
              </form>
            </div>`
      }
    `;

    this.root.querySelector("[data-open]")?.addEventListener("click", () => {
      this.isOpen = true;
      this.render();
    });
    this.root.querySelector("[data-close]")?.addEventListener("click", () => {
      this.isOpen = false;
      this.render();
    });
    this.root.querySelector("[data-pick]")?.addEventListener("click", () => {
      this.startElementPicker();
    });
    this.root.querySelector<HTMLFormElement>("[data-form]")?.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.submit(e.currentTarget as HTMLFormElement);
    });
  }
}

export function defineOpenFeedbackWidget(tagName = "open-feedback") {
  if (typeof customElements !== "undefined" && !customElements.get(tagName)) {
    customElements.define(tagName, OpenFeedbackWidget);
  }
}
