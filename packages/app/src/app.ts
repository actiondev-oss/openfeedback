interface AuthStatus {
  initialized: boolean;
  magicLinkEnabled: boolean;
  authenticated: boolean;
  user?: {
    id: string;
    email: string;
    name: string;
    tenantId: string;
    role: string;
    complianceClearance: boolean;
  };
}

interface MetricsOverview {
  totalFeedback: number;
  totalClusters: number;
  openClusters: number;
  inSprintClusters: number;
  resolvedClusters: number;
  wontFixClusters: number;
  resolutionRate: number;
  avgResolutionHours: number | null;
  piiRedactedTotal: number;
  quarantinedCount: number;
  optInCount: number;
  byChannel: Record<string, number>;
  bySeverity: Record<string, number>;
  byCategory: Record<string, number>;
}

interface TimeseriesPoint {
  date: string;
  reports: number;
  resolved: number;
  piiRedactions: number;
  quarantined: number;
}

interface ClusterRow {
  id: string;
  title: string;
  routeOrFeature: string;
  category: string;
  severity: string;
  sensitivity: string;
  status: string;
  reportCount: number;
  optInCount: number;
  channels: string[];
  lastSeenAt: string;
  prOrCommitUrl?: string;
  notes?: string;
}

interface ProjectRow {
  id: string;
  tenantId: string;
  name: string;
  allowedOrigins: string[];
  publicWidgetKey: string;
  feedbackCount: number;
  clusterCount: number;
  publicSlug?: string;
  publicDiscoveryEnabled?: boolean;
  publicIntakeMcpEnabled?: boolean;
  publicDescription?: string;
  websiteUrl?: string;
  indexNowEnabled?: boolean;
  indexNowKey?: string;
  indexNowLastSubmittedAt?: string;
}

interface VersionInfo {
  version: string;
  buildId: string;
  releasedAt: string | null;
  latestHighlightsCount: number;
}

interface ChangelogRelease {
  version: string;
  date?: string;
  releaseUrl?: string;
  sections: Array<{
    title: string;
    items: Array<{
      scope?: string;
      text: string;
      prNumber?: string;
      prUrl?: string;
    }>;
  }>;
}

interface ChangelogResponse {
  currentVersion: string;
  buildId: string;
  releases: ChangelogRelease[];
  rawMarkdown: string;
}

const ICONS = {
  logo: `<svg width="22" height="22" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="#1E1B26" stroke="#312B3D"/><circle cx="16" cy="16" r="7" stroke="#FF1476" stroke-width="2.6"/><circle cx="16" cy="16" r="2.6" fill="#18E2F5"/></svg>`,
  metrics: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
  clusters: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
  onboarding: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/><circle cx="12" cy="12" r="3"/></svg>`,
  settings: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  bolt: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  changelog: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/></svg>`,
};

const root = document.getElementById("root")!;
let authState: AuthStatus = { initialized: true, magicLinkEnabled: false, authenticated: false };
let currentVersionInfo: VersionInfo | null = null;
let updateToastShownFor: string | null = null;
let showRawChangelog = false;
let selectedClusterId: string | null = null;
let selectedProjectId: string | null = null;
let onboardingProjectId: string | null = null;
let widgetTab: "html" | "pnpm" = "html";
let mcpTab: "ide" | "cli" | "personal" = "ide";
let complianceMode = false;
let windowDays = 14;

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg: string): void {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function showNewVersionToast(next: VersionInfo, isLiveDeploy: boolean): void {
  const key = `${next.version}:${next.buildId}`;
  if (updateToastShownFor === key) return;
  updateToastShownFor = key;

  const container = document.getElementById("toast-container");
  if (!container) return;
  container.querySelector(".toast-update")?.remove();

  const el = document.createElement("div");
  el.className = "toast-update";
  el.innerHTML = `
    <div class="toast-update-head">
      <span class="toast-update-title">${ICONS.bolt} <span>${
        isLiveDeploy ? `New version available (v${esc(next.version)})` : `Updated to v${esc(next.version)}`
      }</span></span>
      <button class="toast-close" aria-label="Dismiss">✕</button>
    </div>
    <div class="toast-update-body">
      ${
        isLiveDeploy
          ? "A new Release Please build is live on this server. Reload to apply the latest assets or inspect the technical changelog."
          : "OpenFeedback was updated since your last visit. Check what changed in the technical changelog."
      }
    </div>
    <div class="toast-update-actions">
      <button class="btn btn-primary btn-sm" data-act="changelog">View Changelog →</button>
      ${isLiveDeploy ? `<button class="btn btn-sm" data-act="reload">Reload now</button>` : ""}
    </div>
  `;
  el.querySelector(".toast-close")?.addEventListener("click", () => el.remove());
  el.querySelector('[data-act="changelog"]')?.addEventListener("click", () => {
    el.remove();
    navigate("/changelog");
  });
  el.querySelector('[data-act="reload"]')?.addEventListener("click", () => {
    window.location.reload();
  });
  container.appendChild(el);
}

async function checkServerVersion(): Promise<void> {
  const res = await api<VersionInfo>("/v1/version");
  if (!res.ok || !res.data?.version) return;

  if (!currentVersionInfo) {
    currentVersionInfo = res.data;
    try {
      const seen = window.localStorage.getItem("of_seen_version");
      if (seen && seen !== res.data.version) {
        showNewVersionToast(res.data, false);
      }
      window.localStorage.setItem("of_seen_version", res.data.version);
    } catch {
      // ignore storage errors
    }
    return;
  }

  if (
    res.data.version !== currentVersionInfo.version ||
    res.data.buildId !== currentVersionInfo.buildId
  ) {
    showNewVersionToast(res.data, true);
  }
}

function startVersionWatcher(): void {
  void checkServerVersion();
  window.setInterval(() => void checkServerVersion(), 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkServerVersion();
  });
}

function copyText(text: string, label = "Copied to clipboard"): void {
  void navigator.clipboard.writeText(text);
  toast(label);
}

async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

function navigate(path: string): void {
  if (window.location.pathname + window.location.search !== path) {
    window.history.pushState({}, "", path);
  }
  void render();
}

window.addEventListener("popstate", () => void render());

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "OF"
  );
}

function renderShell(activePath: string, contentHtml: string): string {
  const user = authState.user;
  const nav = [
    { path: "/", label: "Metrics Overview", icon: ICONS.metrics },
    { path: "/clusters", label: "Clusters & Triage", icon: ICONS.clusters },
    { path: "/onboarding", label: "Onboarding & MCP", icon: ICONS.onboarding },
    { path: "/settings", label: "Settings & Keys", icon: ICONS.settings },
    {
      path: "/changelog",
      label: "Changelog",
      icon: ICONS.changelog,
      pill: currentVersionInfo ? `v${currentVersionInfo.version}` : undefined,
    },
  ];
  return `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-left">
            ${ICONS.logo}
            <span>OpenFeedback</span>
          </div>
          <span class="brand-tag"><span class="brand-tag-dot"></span>LIVE</span>
        </div>

        <div class="nav-section-label">Workspace</div>
        ${nav
          .map(
            (n) =>
              `<button class="nav-btn ${activePath === n.path ? "active" : ""}" data-nav="${n.path}">${n.icon}<span>${n.label}</span>${n.pill ? `<span class="version-pill">${esc(n.pill)}</span>` : ""}</button>`
          )
          .join("")}

        <div class="nav-section-label" style="margin-top:8px;">Agent Discovery</div>
        <a class="nav-ext" href="/mcp" target="_blank"><span>/mcp</span><span>↗</span></a>
        <a class="nav-ext" href="/setup.md" target="_blank"><span>/setup.md</span><span>↗</span></a>
        <a class="nav-ext" href="/llms.txt" target="_blank"><span>/llms.txt</span><span>↗</span></a>

        <div class="sidebar-footer">
          ${
            user
              ? `<div class="user-pill">
                   <div class="user-avatar">${esc(initials(user.name))}</div>
                   <div class="user-meta">
                     <div class="user-name">${esc(user.name)}</div>
                     <div class="user-email">${esc(user.email)}</div>
                   </div>
                 </div>
                 <button class="btn btn-sm" style="width:100%;" id="btn-logout">Sign out</button>`
              : `<div class="subtitle" style="padding:4px 8px;">Local dev mode</div>`
          }
        </div>
      </aside>
      <main class="main">${contentHtml}</main>
    </div>
  `;
}

function wireShellEvents(): void {
  root.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.nav || "/"));
  });
  root.querySelector("#btn-logout")?.addEventListener("click", async () => {
    await api("/v1/auth/logout", { method: "POST" });
    authState = { ...authState, authenticated: false, user: undefined };
    navigate("/login");
  });
}

function renderSetup(): void {
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand-left" style="margin-bottom:10px;">
          ${ICONS.logo}
          <span>OpenFeedback — First-Boot Setup</span>
        </div>
        <p class="subtitle" style="margin-bottom:20px;">
          Create the initial Admin account and default workspace. Persisted locally in SQLite WAL.
        </p>
        <div id="setup-err"></div>
        <form id="setup-form">
          <div class="form-group">
            <label for="s-name">Your Name</label>
            <input id="s-name" class="input" name="name" autocomplete="name" required placeholder="Lucas Argate" />
          </div>
          <div class="form-group">
            <label for="s-email">Admin Email</label>
            <input id="s-email" class="input" name="email" type="email" autocomplete="email" required placeholder="admin@company.com" />
          </div>
          <div class="form-group">
            <label for="s-pass">Password (min 8 chars)</label>
            <input id="s-pass" class="input" name="password" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <div class="form-group">
            <label for="s-org">Organization Name</label>
            <input id="s-org" class="input" name="orgName" autocomplete="organization" required placeholder="ActionDev" />
          </div>
          <div class="form-group">
            <label for="s-proj">First Project Name</label>
            <input id="s-proj" class="input" name="projectName" required placeholder="Main Web App" />
          </div>
          <div class="form-group">
            <label for="s-orig">Allowed Site Origin</label>
            <input id="s-orig" class="input" name="siteOrigin" type="url" required value="${esc(window.location.origin)}" />
          </div>
          <button class="btn btn-primary" style="width:100%;" type="submit">Create Admin & Launch Panel</button>
        </form>
      </div>
    </div>
  `;
  root.querySelector<HTMLFormElement>("#setup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const res = await api<{ error?: string }>("/v1/auth/setup", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(fd.entries())),
    });
    if (!res.ok) {
      root.querySelector("#setup-err")!.innerHTML = `<div class="alert alert-error">${esc(res.data.error ?? "Setup failed")}</div>`;
      return;
    }
    toast("Workspace created!");
    navigate("/");
  });
}

function renderLogin(): void {
  const nextUrl = new URLSearchParams(window.location.search).get("next") || "/";
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand-left" style="margin-bottom:10px;">
          ${ICONS.logo}
          <span>OpenFeedback — Sign In</span>
        </div>
        <p class="subtitle" style="margin-bottom:20px;">Sign in to access metrics, clusters, and OAuth consent.</p>
        <div id="login-err"></div>
        <form id="login-form">
          <div class="form-group">
            <label for="l-email">Email</label>
            <input id="l-email" class="input" name="email" type="email" autocomplete="email" required />
          </div>
          <div class="form-group">
            <label for="l-pass">Password</label>
            <input id="l-pass" class="input" name="password" type="password" autocomplete="current-password" required />
          </div>
          <button class="btn btn-primary" style="width:100%;" type="submit">Sign In</button>
        </form>
      </div>
    </div>
  `;
  root.querySelector<HTMLFormElement>("#login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const res = await api<{ error?: string }>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(fd.entries())),
    });
    if (!res.ok) {
      root.querySelector("#login-err")!.innerHTML = `<div class="alert alert-error">${esc(res.data.error ?? "Invalid credentials")}</div>`;
      return;
    }
    navigate(nextUrl);
  });
}

function renderChartSvg(points: TimeseriesPoint[]): string {
  if (!points.length) return `<p class="subtitle">No data in window.</p>`;
  const w = 720;
  const h = 175;
  const pad = 26;
  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.reports, p.resolved)));
  const slot = (w - pad * 2) / points.length;
  const barW = Math.max(6, Math.min(28, Math.floor(slot) - 5));
  const bars = points
    .map((p, i) => {
      const x = pad + i * slot + (slot - barW) / 2;
      const barH = Math.round((p.reports / maxVal) * (h - pad * 2));
      const resH = Math.round((p.resolved / maxVal) * (h - pad * 2));
      return `
        <g>
          <title>${p.date}: ${p.reports} reports · ${p.resolved} resolved · ${p.piiRedactions} PII redacted</title>
          <rect x="${x.toFixed(1)}" y="${h - pad - barH}" width="${barW}" height="${Math.max(2, barH)}" rx="3" fill="#FF1476" opacity="${p.reports > 0 ? "0.9" : "0.18"}" />
          ${resH > 0 ? `<rect x="${x.toFixed(1)}" y="${h - pad - resH}" width="${barW}" height="${resH}" rx="3" fill="#18E2F5" opacity="0.92" />` : ""}
        </g>`;
    })
    .join("");
  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:180px;display:block;">
      <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="#312B3D" stroke-dasharray="3 4" />
      <line x1="${pad}" y1="${h / 2}" x2="${w - pad}" y2="${h / 2}" stroke="#312B3D" stroke-dasharray="3 4" />
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#4A4259" />
      ${bars}
    </svg>
    <div class="row subtitle" style="margin-top:8px;font-family:var(--f-mono);font-size:11.5px;">
      <span><span style="color:var(--pink-shock);">■</span> Feedback Reports</span>
      <span><span style="color:var(--signal-cyan);">■</span> Resolved Clusters</span>
      <span style="margin-left:auto;">${esc(points[0]?.date)} → ${esc(points[points.length - 1]?.date)}</span>
    </div>
  `;
}

async function renderOverview(): Promise<void> {
  const [ovRes, tsRes] = await Promise.all([
    api<MetricsOverview>("/v1/metrics/overview"),
    api<{ points: TimeseriesPoint[] }>(`/v1/metrics/timeseries?days=${windowDays}`),
  ]);
  const ov = ovRes.data;
  const pts = tsRes.data.points ?? [];

  const breakdownHtml = (title: string, map: Record<string, number>) => {
    const entries = Object.entries(map ?? {}).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, v]) => sum + v, 0) || 1;
    return `
      <div class="card" style="margin:0;">
        <div class="kpi-label" style="margin-bottom:14px;">${title}</div>
        ${
          entries.length
            ? entries
                .map(([k, v]) => {
                  const pct = Math.round((v / total) * 100);
                  return `
                    <div class="bar-row">
                      <div class="bar-row-head">
                        <span>${esc(k)}</span>
                        <strong style="font-family:var(--f-mono);color:var(--ink-primary);">${v} <span style="color:var(--ink-muted);font-weight:400;">(${pct}%)</span></strong>
                      </div>
                      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
                    </div>`;
                })
                .join("")
            : `<div class="subtitle">No events recorded yet. Run a smoke test in Onboarding & MCP.</div>`
        }
      </div>
    `;
  };

  root.innerHTML = renderShell(
    "/",
    `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Telemetry & Privacy</div>
          <h1>Metrics Overview</h1>
          <p class="subtitle">Product UX, Privacy/Security (OWASP MCP06 + PII), and Channels in real time.</p>
        </div>
        <div class="tabs">
          <button class="tab-btn ${windowDays === 7 ? "active" : ""}" data-days="7">7d</button>
          <button class="tab-btn ${windowDays === 14 ? "active" : ""}" data-days="14">14d</button>
          <button class="tab-btn ${windowDays === 30 ? "active" : ""}" data-days="30">30d</button>
        </div>
      </div>

      <div class="grid-kpi">
        <div class="card kpi-card"><div class="kpi-label">Total Feedback</div><div class="kpi-value">${ov.totalFeedback ?? 0}</div><div class="kpi-sub">${ov.optInCount ?? 0} opted-in for loop closure</div></div>
        <div class="card kpi-card kpi-cyan"><div class="kpi-label">Open Clusters</div><div class="kpi-value">${ov.openClusters ?? 0}</div><div class="kpi-sub">${ov.inSprintClusters ?? 0} in sprint</div></div>
        <div class="card kpi-card kpi-green"><div class="kpi-label">Resolution Rate</div><div class="kpi-value">${ov.resolutionRate ?? 0}%</div><div class="kpi-sub">${ov.resolvedClusters ?? 0} resolved clusters</div></div>
        <div class="card kpi-card kpi-amber"><div class="kpi-label">PII Redacted</div><div class="kpi-value">${ov.piiRedactedTotal ?? 0}</div><div class="kpi-sub">${ov.quarantinedCount ?? 0} MCP06 quarantined</div></div>
      </div>

      <div class="card">
        <div class="kpi-label" style="margin-bottom:10px;">Daily Volume (Last ${windowDays} Days)</div>
        ${renderChartSvg(pts)}
      </div>

      <div class="grid-kpi">
        ${breakdownHtml("By Channel", ov.byChannel)}
        ${breakdownHtml("By Severity", ov.bySeverity)}
        ${breakdownHtml("By Category", ov.byCategory)}
      </div>
    `
  );
  wireShellEvents();
  root.querySelectorAll<HTMLButtonElement>("[data-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      windowDays = Number(btn.dataset.days ?? 14);
      void renderOverview();
    });
  });
}

async function renderClusters(): Promise<void> {
  const qs = complianceMode ? "?includeCompliance=true&limit=100" : "?limit=100";
  const res = await api<{ clusters: ClusterRow[] }>(`/v1/clusters${qs}`);
  const clusters = res.data.clusters ?? [];

  let detailHtml = "";
  if (selectedClusterId) {
    const det = await api<{
      cluster?: ClusterRow;
      trustedTelemetry?: Array<Record<string, unknown>>;
      untrustedUserReports?: Array<{ feedbackId: string; summary: string; quarantined?: boolean; channel: string }>;
    }>(`/v1/clusters/${encodeURIComponent(selectedClusterId)}${complianceMode ? "?includeCompliance=true" : ""}`);

    if (det.ok && det.data.cluster) {
      const c = det.data.cluster;
      detailHtml = `
        <div class="card card-highlight">
          <div class="page-header" style="margin-bottom:14px;">
            <div>
              <div class="page-eyebrow">${esc(c.sensitivity)} · ${esc(c.routeOrFeature)}</div>
              <h2 style="margin:0;font-size:18px;color:var(--ink-primary);">${esc(c.title)}</h2>
            </div>
            <button class="btn btn-sm" id="btn-close-detail">Close</button>
          </div>
          <form id="patch-cluster-form" class="row" style="margin-bottom:18px;">
            <select class="select" name="status" style="max-width:165px;">
              ${["open", "in_sprint", "resolved", "wont_fix"]
                .map((s) => `<option value="${s}" ${c.status === s ? "selected" : ""}>${s}</option>`)
                .join("")}
            </select>
            <input class="input" name="prOrCommitUrl" placeholder="https://github.com/.../pull/12" value="${esc(c.prOrCommitUrl ?? "")}" style="flex:1;min-width:220px;" />
            <input class="input" name="notes" placeholder="Resolution / triage notes" value="${esc(c.notes ?? "")}" style="flex:1;min-width:220px;" />
            <button class="btn btn-primary" type="submit">Save Status</button>
          </form>
          <div class="grid-2">
            <div>
              <div class="kpi-label" style="margin-bottom:8px;">Untrusted User Reports (OWASP MCP06 Separated)</div>
              ${(det.data.untrustedUserReports ?? [])
                .map(
                  (r) =>
                    `<div class="alert">${r.quarantined ? `<span class="badge badge-critical">QUARANTINED</span> ` : ""}<span class="badge">${esc(r.channel)}</span><div style="margin-top:6px;">${esc(r.summary)}</div></div>`
                )
                .join("")}
            </div>
            <div>
              <div class="kpi-label" style="margin-bottom:8px;">Trusted Technical Telemetry</div>
              <div class="code-shell">
                <div class="code-bar"><span>forensics.json</span></div>
                <pre class="code-block">${esc(JSON.stringify(det.data.trustedTelemetry ?? [], null, 2))}</pre>
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }

  root.innerHTML = renderShell(
    "/clusters",
    `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Deduplicated Friction</div>
          <h1>Clusters & Triage</h1>
          <p class="subtitle">Inspect grouped feedback, forensic traces, and link PR resolutions.</p>
        </div>
        <div class="tabs">
          <button class="tab-btn ${!complianceMode ? "active" : ""}" id="tab-standard">Standard Queue</button>
          ${
            authState.user?.complianceClearance !== false
              ? `<button class="tab-btn ${complianceMode ? "active" : ""}" id="tab-compliance">Include Compliance</button>`
              : ""
          }
        </div>
      </div>
      ${detailHtml}
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cluster</th>
                <th>Route</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Reports</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${
                clusters.length
                  ? clusters
                      .map(
                        (c) => `
                          <tr>
                            <td><strong style="color:var(--ink-primary);">${esc(c.title)}</strong></td>
                            <td style="font-family:var(--f-mono);font-size:12px;">${esc(c.routeOrFeature)}</td>
                            <td><span class="badge badge-${esc(c.severity)}">${esc(c.severity)}</span></td>
                            <td><span class="badge badge-${esc(c.status)}">${esc(c.status)}</span></td>
                            <td style="font-family:var(--f-mono);">${c.reportCount}</td>
                            <td><button class="btn btn-sm" data-inspect="${esc(c.id)}">Inspect</button></td>
                          </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="6" class="subtitle" style="padding:24px 12px;">No clusters recorded yet. Use <strong>Onboarding & MCP</strong> to send a live smoke-test event.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `
  );
  wireShellEvents();
  root.querySelector("#tab-standard")?.addEventListener("click", () => {
    complianceMode = false;
    selectedClusterId = null;
    void renderClusters();
  });
  root.querySelector("#tab-compliance")?.addEventListener("click", () => {
    complianceMode = true;
    selectedClusterId = null;
    void renderClusters();
  });
  root.querySelector("#btn-close-detail")?.addEventListener("click", () => {
    selectedClusterId = null;
    void renderClusters();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-inspect]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedClusterId = btn.dataset.inspect ?? null;
      void renderClusters();
    });
  });
  root.querySelector<HTMLFormElement>("#patch-cluster-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!selectedClusterId) return;
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const payload: Record<string, string> = { status: String(fd.get("status") ?? "open") };
    const pr = String(fd.get("prOrCommitUrl") ?? "").trim();
    const notes = String(fd.get("notes") ?? "").trim();
    if (pr) payload.prOrCommitUrl = pr;
    if (notes) payload.notes = notes;
    await api(`/v1/clusters/${encodeURIComponent(selectedClusterId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    toast("Cluster updated!");
    void renderClusters();
  });
}

async function renderOnboarding(): Promise<void> {
  const projRes = await api<{ projects: ProjectRow[] }>("/v1/projects");
  const projects = projRes.data.projects ?? [];
  const activeProj =
    projects.find((p) => p.id === onboardingProjectId) ?? projects[0] ?? null;
  if (activeProj) onboardingProjectId = activeProj.id;

  const origin = window.location.origin;
  const widgetKey = activeProj?.publicWidgetKey ?? "of_pub_your_project_key";

  const agentPrompt = `Read ${origin}/setup.md and set up OpenFeedback in this project using project key ${widgetKey}.`;

  const widgetHtmlSnippet = `<script type="module" src="${origin}/widget.js"></script>\n<open-feedback\n  endpoint="${origin}/v1/feedback"\n  project-key="${widgetKey}"\n></open-feedback>`;
  const widgetPnpmSnippet = `pnpm add @openfeedback/widget\n\n// Optional headless forensic capture (custom UI / Mesh)\nimport { ForensicRingBuffer } from "@openfeedback/widget/headless";`;

  const mcpIdeSnippet = JSON.stringify(
    {
      mcpServers: {
        openfeedback: {
          url: `${origin}/mcp`,
          transport: "streamable-http",
        },
      },
    },
    null,
    2
  );
  const mcpCliSnippet = `# Claude Code / Gemini CLI / Codex MCP Streamable HTTP\nMCP_URL="${origin}/mcp"\n\n# Inspect Server Card\ncurl -s -H "Accept: application/json" "${origin}/mcp" | jq .`;
  const mcpPersonalSnippet = `Server URL: ${origin}/mcp\nServer Card: ${origin}/.well-known/mcp/server-card.json\nOnboarding Bootstrap: ${origin}/mcp/onboarding\nSetup Playbook: ${origin}/setup.md`;

  const activeWidgetCode = widgetTab === "html" ? widgetHtmlSnippet : widgetPnpmSnippet;
  const activeMcpCode =
    mcpTab === "ide" ? mcpIdeSnippet : mcpTab === "cli" ? mcpCliSnippet : mcpPersonalSnippet;

  root.innerHTML = renderShell(
    "/onboarding",
    `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Quickstart & Integration</div>
          <h1>Onboarding & MCP Setup</h1>
          <p class="subtitle">Connect any AI agent in 1 prompt, embed the Shadow DOM widget, and run a live smoke test.</p>
        </div>
        ${
          projects.length > 1
            ? `<select class="select" id="onb-proj-select" style="max-width:240px;">
                 ${projects
                   .map(
                     (p) =>
                       `<option value="${esc(p.id)}" ${p.id === activeProj?.id ? "selected" : ""}>${esc(p.name)}</option>`
                   )
                   .join("")}
               </select>`
            : activeProj
              ? `<span class="badge badge-medium">Project: ${esc(activeProj.name)}</span>`
              : ""
        }
      </div>

      <div class="card card-highlight">
        <div class="step-header">
          <div class="step-title"><span class="step-num">1</span><span>Zero-Friction Agent Setup (1-Click Prompt)</span></div>
          <div class="row">
            <a class="btn btn-xs" href="/setup.md" target="_blank">View /setup.md ↗</a>
            <a class="btn btn-xs" href="/mcp" target="_blank">View /mcp Card ↗</a>
          </div>
        </div>
        <p class="subtitle" style="margin-bottom:12px;">Paste this into Antigravity, Claude Code, Codex, Cursor, Windsurf, or Gemini CLI to install & verify everything automatically:</p>
        <div class="code-shell">
          <div class="code-bar">
            <span>prompt.txt</span>
            <button class="btn btn-xs btn-cyan" data-copy-text="${esc(agentPrompt)}">${ICONS.copy} Copy Prompt</button>
          </div>
          <pre class="code-block">${esc(agentPrompt)}</pre>
        </div>
      </div>

      <div class="card">
        <div class="step-header">
          <div class="step-title"><span class="step-num">2</span><span>Embed the Same-Origin Web Widget</span></div>
          <div class="tabs">
            <button class="tab-btn ${widgetTab === "html" ? "active" : ""}" data-wtab="html">HTML / Script</button>
            <button class="tab-btn ${widgetTab === "pnpm" ? "active" : ""}" data-wtab="pnpm">pnpm / Headless</button>
          </div>
        </div>
        <div class="code-shell">
          <div class="code-bar">
            <span>${widgetTab === "html" ? "index.html · Shadow DOM · Zero Deps" : "terminal · @openfeedback/widget"}</span>
            <button class="btn btn-xs" data-copy-text="${esc(activeWidgetCode)}">${ICONS.copy} Copy</button>
          </div>
          <pre class="code-block">${esc(activeWidgetCode)}</pre>
        </div>
      </div>

      <div class="card">
        <div class="step-header">
          <div class="step-title"><span class="step-num">3</span><span>Connect Any Coding or Personal Agent (MCP)</span></div>
          <div class="tabs">
            <button class="tab-btn ${mcpTab === "ide" ? "active" : ""}" data-mtab="ide">IDE / Coding Agents</button>
            <button class="tab-btn ${mcpTab === "cli" ? "active" : ""}" data-mtab="cli">CLI / curl</button>
            <button class="tab-btn ${mcpTab === "personal" ? "active" : ""}" data-mtab="personal">ChatGPT / Meta Muse</button>
          </div>
        </div>
        <div class="code-shell">
          <div class="code-bar">
            <span>${mcpTab === "ide" ? "mcp.json · Streamable HTTP" : mcpTab === "cli" ? "shell" : "discovery endpoints"}</span>
            <button class="btn btn-xs" data-copy-text="${esc(activeMcpCode)}">${ICONS.copy} Copy</button>
          </div>
          <pre class="code-block">${esc(activeMcpCode)}</pre>
        </div>
      </div>

      <div class="card">
        <div class="step-header">
          <div class="step-title"><span class="step-num">4</span><span>Live Smoke Test</span></div>
          <span class="badge">${activeProj?.feedbackCount ?? 0} event(s) received</span>
        </div>
        <p class="subtitle" style="margin-bottom:14px;">Send a real test feedback event through PII Scrubbing, OWASP MCP06 Firewall, and SQLite WAL persistence right now.</p>
        <div class="row">
          <button class="btn btn-primary" id="btn-smoke-test">${ICONS.bolt} Send Test Feedback Event</button>
          <button class="btn" id="btn-go-clusters" style="display:none;">Inspect in Clusters →</button>
        </div>
        <div id="smoke-out" style="margin-top:12px;"></div>
      </div>
    `
  );
  wireShellEvents();

  root.querySelector<HTMLSelectElement>("#onb-proj-select")?.addEventListener("change", (e) => {
    onboardingProjectId = (e.currentTarget as HTMLSelectElement).value;
    void renderOnboarding();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-wtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      widgetTab = btn.dataset.wtab === "pnpm" ? "pnpm" : "html";
      void renderOnboarding();
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-mtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.mtab;
      mcpTab = v === "cli" ? "cli" : v === "personal" ? "personal" : "ide";
      void renderOnboarding();
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-copy-text]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.dataset.copyText ?? ""));
  });
  root.querySelector("#btn-go-clusters")?.addEventListener("click", () => navigate("/clusters"));
  root.querySelector("#btn-smoke-test")?.addEventListener("click", async () => {
    const res = await api<{ feedbackId?: string; clusterId?: string; piiRedactedCount?: number; protocolCode?: string; error?: string }>(
      "/v1/feedback",
      {
        method: "POST",
        headers: activeProj ? { "X-OpenFeedback-Key": activeProj.publicWidgetKey } : {},
        body: JSON.stringify({
          summary: "Smoke test from Onboarding Panel — checkout button lag (test@example.com scrubbed)",
          category: "ux_friction",
          severity: "medium",
          routeOrFeature: "/onboarding-smoke-test",
          identityMode: "pseudonymous",
        }),
      }
    );
    const out = root.querySelector("#smoke-out")!;
    if (!res.ok) {
      out.innerHTML = `<div class="alert alert-error">${esc(res.data.error ?? "Smoke test failed")}</div>`;
      return;
    }
    toast("Test feedback ingested & persisted!");
    out.innerHTML = `<div class="alert alert-ok">Ingested! <strong>feedbackId:</strong> ${esc(res.data.feedbackId)} · <strong>clusterId:</strong> ${esc(res.data.clusterId)} · <strong>PII redacted:</strong> ${res.data.piiRedactedCount ?? 0} · <strong>protocol:</strong> ${esc(res.data.protocolCode)}</div>`;
    const goBtn = root.querySelector<HTMLButtonElement>("#btn-go-clusters");
    if (goBtn) goBtn.style.display = "inline-flex";
  });
}

function renderOAuthAuthorize(): void {
  const q = new URLSearchParams(window.location.search);
  const clientId = q.get("client_id") ?? "";
  const redirectUri = q.get("redirect_uri") ?? "";
  const scope = q.get("scope") ?? "feedback:read feedback:write";
  const state = q.get("state") ?? "";
  const codeChallenge = q.get("code_challenge") ?? "";

  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand-left" style="margin-bottom:12px;">
          ${ICONS.logo}
          <span>Authorize MCP Agent (OAuth 2.1 PKCE)</span>
        </div>
        <p class="subtitle" style="margin-bottom:14px;">
          Client <strong style="color:var(--ink-primary);">${esc(clientId || "Unknown Client")}</strong> is requesting access to your OpenFeedback workspace.
        </p>
        <div class="card" style="padding:12px;">
          <div class="kpi-label">Requested Scopes</div>
          <div style="font-family:var(--f-mono);font-size:12px;margin-top:6px;color:var(--signal-cyan);">${esc(scope)}</div>
        </div>
        <div id="oauth-err"></div>
        <div class="row">
          <button class="btn btn-primary" style="flex:1;" id="btn-approve">Approve Agent Access</button>
          <button class="btn" id="btn-deny">Cancel</button>
        </div>
      </div>
    </div>
  `;

  root.querySelector("#btn-deny")?.addEventListener("click", () => navigate("/"));
  root.querySelector("#btn-approve")?.addEventListener("click", async () => {
    const res = await api<{ code?: string; redirectUrl?: string; error?: string }>(
      "/oauth/authorize/approve",
      {
        method: "POST",
        body: JSON.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          tenant_id: authState.user?.tenantId ?? "ten_default",
          project_id: "prj_default",
        }),
      }
    );
    if (!res.ok) {
      root.querySelector("#oauth-err")!.innerHTML = `<div class="alert alert-error">${esc(res.data.error ?? "Authorization failed")}</div>`;
      return;
    }
    if (res.data.redirectUrl) {
      window.location.href = res.data.redirectUrl;
    } else {
      root.querySelector("#oauth-err")!.innerHTML = `<div class="alert alert-ok">Approved! Code: ${esc(res.data.code)}</div>`;
    }
  });
}

async function renderSettings(): Promise<void> {
  const res = await api<{ projects: ProjectRow[] }>("/v1/projects");
  const projects = res.data.projects ?? [];
  const editing = selectedProjectId
    ? projects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  const discoveryCardHtml = editing
    ? `
      <div class="card card-highlight">
        <div class="page-header" style="margin-bottom:14px;">
          <div>
            <div class="page-eyebrow">RFC-0007 Opt-In Discovery</div>
            <h2 style="margin:0;font-size:18px;color:var(--ink-primary);">Agent Discovery & Auto-IndexNow — ${esc(editing.name)}</h2>
            <p class="subtitle">Expose /f/:slug, /llms.txt, JSON-LD, sitemap.xml, and push instant updates to IndexNow.org.</p>
          </div>
          <button class="btn btn-sm" id="btn-close-proj">Close</button>
        </div>
        <div id="disc-msg"></div>
        <form id="discovery-form">
          <div class="row" style="margin-bottom:12px;">
            <div class="form-group" style="flex:1;min-width:180px;margin:0;">
              <label for="d-slug">Public Slug (e.g. actiondev -> /f/actiondev)</label>
              <input id="d-slug" class="input" name="publicSlug" value="${esc(editing.publicSlug ?? "")}" placeholder="actiondev" />
            </div>
            <div class="form-group" style="flex:1;min-width:220px;margin:0;">
              <label for="d-web">Official Website URL</label>
              <input id="d-web" class="input" name="websiteUrl" type="url" value="${esc(editing.websiteUrl ?? "")}" placeholder="https://actiondev.com.br" />
            </div>
          </div>
          <div class="form-group">
            <label for="d-desc">Public Description (shown to Google, ChatGPT, Meta Muse & humans)</label>
            <textarea id="d-desc" class="textarea" name="publicDescription" rows="2" placeholder="Official product feedback & support channel...">${esc(editing.publicDescription ?? "")}</textarea>
          </div>
          <div class="row" style="margin-bottom:16px;gap:16px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="publicDiscoveryEnabled" ${editing.publicDiscoveryEnabled ? "checked" : ""} />
              Public Discovery (/f/:slug, /llms.txt, sitemap.xml)
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="publicIntakeMcpEnabled" ${editing.publicIntakeMcpEnabled ? "checked" : ""} />
              Public Intake MCP (/mcp/public)
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="indexNowEnabled" ${editing.indexNowEnabled ? "checked" : ""} />
              Auto-IndexNow.org (Bing / ChatGPT Search)
            </label>
          </div>
          <div class="row">
            <button class="btn btn-primary" type="submit">Save Discovery Settings</button>
            ${
              editing.publicDiscoveryEnabled && editing.indexNowEnabled && editing.publicSlug
                ? `<button class="btn btn-cyan" type="button" id="btn-ping-indexnow">Ping IndexNow.org Now</button>`
                : ""
            }
            ${
              editing.publicDiscoveryEnabled && editing.publicSlug
                ? `<a class="btn btn-sm" href="/f/${esc(editing.publicSlug)}" target="_blank">Open /f/${esc(editing.publicSlug)} ↗</a>`
                : ""
            }
          </div>
          ${
            editing.indexNowKey
              ? `<div class="subtitle" style="margin-top:12px;font-family:var(--f-mono);font-size:11.5px;">IndexNow Key File: <a href="/${esc(editing.indexNowKey)}.txt" target="_blank">/${esc(editing.indexNowKey)}.txt</a>${editing.indexNowLastSubmittedAt ? ` · Last ping: ${esc(editing.indexNowLastSubmittedAt)}` : ""}</div>`
              : ""
          }
        </form>
      </div>
    `
    : "";

  root.innerHTML = renderShell(
    "/settings",
    `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Projects & Governance</div>
          <h1>Settings & Keys</h1>
          <p class="subtitle">Manage projects, public widget keys, Agent Discovery, and Auto-IndexNow.</p>
        </div>
      </div>

      ${discoveryCardHtml}

      <div class="card">
        <div class="kpi-label" style="margin-bottom:12px;">Create New Project</div>
        <form id="create-project-form" class="row">
          <input class="input" name="name" required placeholder="Project Name (e.g. ActionDev Site)" style="flex:1;min-width:200px;" />
          <input class="input" name="origin" required placeholder="https://actiondev.com.br" style="flex:1;min-width:220px;" />
          <button class="btn btn-primary" type="submit">Add Project</button>
        </form>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Project</th>
                <th>Public Widget Key</th>
                <th>Discovery / IndexNow</th>
                <th>Feedback</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${
                projects.length
                  ? projects
                      .map(
                        (p) => `
                          <tr>
                            <td><strong style="color:var(--ink-primary);">${esc(p.name)}</strong><div class="subtitle" style="font-size:12px;">${esc(p.allowedOrigins.join(", "))}</div></td>
                            <td>
                              <div class="row" style="gap:6px;">
                                <code style="font-family:var(--f-mono);font-size:12px;color:var(--signal-cyan);">${esc(p.publicWidgetKey)}</code>
                                <button class="btn btn-xs" data-copy-key="${esc(p.publicWidgetKey)}">${ICONS.copy}</button>
                              </div>
                            </td>
                            <td>
                              ${p.publicDiscoveryEnabled ? `<span class="badge badge-resolved">Public /f/${esc(p.publicSlug)}</span>` : `<span class="badge">Private</span>`}
                              ${p.indexNowEnabled ? `<span class="badge badge-medium">IndexNow</span>` : ""}
                            </td>
                            <td style="font-family:var(--f-mono);">${p.feedbackCount}</td>
                            <td><button class="btn btn-sm" data-edit-proj="${esc(p.id)}">Discovery & IndexNow</button></td>
                          </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="5" class="subtitle">No projects yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `
  );
  wireShellEvents();
  root.querySelectorAll<HTMLButtonElement>("[data-copy-key]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.dataset.copyKey ?? "", "Widget key copied!"));
  });
  root.querySelector("#btn-close-proj")?.addEventListener("click", () => {
    selectedProjectId = null;
    void renderSettings();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-edit-proj]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedProjectId = btn.dataset.editProj ?? null;
      void renderSettings();
    });
  });
  root.querySelector<HTMLFormElement>("#discovery-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const slugVal = String(fd.get("publicSlug") ?? "").trim();
    const webVal = String(fd.get("websiteUrl") ?? "").trim();
    const descVal = String(fd.get("publicDescription") ?? "").trim();
    const patchRes = await api<{ error?: string }>(`/v1/projects/${encodeURIComponent(editing.id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        publicSlug: slugVal || null,
        websiteUrl: webVal || null,
        publicDescription: descVal || null,
        publicDiscoveryEnabled: fd.get("publicDiscoveryEnabled") === "on",
        publicIntakeMcpEnabled: fd.get("publicIntakeMcpEnabled") === "on",
        indexNowEnabled: fd.get("indexNowEnabled") === "on",
      }),
    });
    if (!patchRes.ok) {
      root.querySelector("#disc-msg")!.innerHTML = `<div class="alert alert-error">${esc(patchRes.data.error ?? "Failed to save")}</div>`;
      return;
    }
    toast("Discovery settings saved!");
    void renderSettings();
  });
  root.querySelector("#btn-ping-indexnow")?.addEventListener("click", async () => {
    if (!editing) return;
    const pingRes = await api<{ submitted?: boolean; status?: number; reason?: string; cooldownActive?: boolean }>(
      `/v1/projects/${encodeURIComponent(editing.id)}/indexnow/ping`,
      { method: "POST" }
    );
    const box = root.querySelector("#disc-msg")!;
    if (pingRes.ok && pingRes.data.submitted) {
      toast("IndexNow.org ping submitted!");
      box.innerHTML = `<div class="alert alert-ok">IndexNow.org ping submitted (HTTP ${pingRes.data.status ?? 200})!</div>`;
    } else {
      box.innerHTML = `<div class="alert alert-error">${esc(pingRes.data.reason ?? (pingRes.data.cooldownActive ? "Cooldown active (6h)" : "Ping failed"))}</div>`;
    }
  });
  root.querySelector<HTMLFormElement>("#create-project-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    await api("/v1/projects", {
      method: "POST",
      body: JSON.stringify({
        name: String(fd.get("name") ?? "").trim(),
        allowedOrigins: [String(fd.get("origin") ?? "").trim()],
      }),
    });
    toast("Project created!");
    void renderSettings();
  });
}

async function renderActivate(): Promise<void> {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  if (!token) {
    root.innerHTML = `<div class="auth-wrap"><div class="auth-card"><div class="alert alert-error">Missing activation token.</div><a class="btn" href="/login">Go to Sign In</a></div></div>`;
    return;
  }
  const check = await api<{ valid?: boolean; email?: string; orgName?: string; error?: string }>(
    `/v1/auth/activate/${encodeURIComponent(token)}`
  );
  if (!check.ok || !check.data.valid) {
    root.innerHTML = `<div class="auth-wrap"><div class="auth-card"><div class="alert alert-error">${esc(check.data.error ?? "Invalid or expired activation link.")}</div><a class="btn" href="/login">Go to Sign In</a></div></div>`;
    return;
  }

  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand-left" style="margin-bottom:10px;">
          ${ICONS.logo}
          <span>Activate Panel Account</span>
        </div>
        <p class="subtitle" style="margin-bottom:18px;">
          Your AI agent provisioned workspace <strong style="color:var(--ink-primary);">${esc(check.data.orgName)}</strong>. Set your password below to access the Web Panel (your agent never sees this password).
        </p>
        <div id="act-err"></div>
        <form id="act-form">
          <div class="form-group">
            <label for="a-email">Verified Email</label>
            <input id="a-email" class="input" value="${esc(check.data.email)}" disabled />
          </div>
          <div class="form-group">
            <label for="a-name">Your Name</label>
            <input id="a-name" class="input" name="name" autocomplete="name" required placeholder="Lucas Argate" />
          </div>
          <div class="form-group">
            <label for="a-pass">Choose Password (min 8 chars)</label>
            <input id="a-pass" class="input" name="password" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <button class="btn btn-primary" style="width:100%;" type="submit">Activate & Open Dashboard</button>
        </form>
      </div>
    </div>
  `;
  root.querySelector<HTMLFormElement>("#act-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const res = await api<{ error?: string }>("/v1/auth/activate", {
      method: "POST",
      body: JSON.stringify({
        token,
        name: String(fd.get("name") ?? "").trim(),
        password: String(fd.get("password") ?? ""),
      }),
    });
    if (!res.ok) {
      root.querySelector("#act-err")!.innerHTML = `<div class="alert alert-error">${esc(res.data.error ?? "Activation failed")}</div>`;
      return;
    }
    toast("Account activated!");
    navigate("/");
  });
}

async function renderChangelog(): Promise<void> {
  const res = await api<ChangelogResponse>("/v1/changelog");
  const data: ChangelogResponse = res.ok
    ? res.data
    : { currentVersion: currentVersionInfo?.version ?? "0.1.0", buildId: "dev", releases: [], rawMarkdown: "" };

  const releasesHtml =
    data.releases.length > 0
      ? data.releases
          .map(
            (rel, idx) => `
          <article class="changelog-release">
            <div class="changelog-release-head">
              <div class="row">
                <span class="badge badge-medium">v${esc(rel.version)}</span>
                ${idx === 0 ? `<span class="badge badge-resolved">Current</span>` : ""}
                ${rel.date ? `<span class="subtitle">${esc(rel.date)}</span>` : ""}
              </div>
              ${
                rel.releaseUrl
                  ? `<a class="changelog-pr" href="${esc(rel.releaseUrl)}" target="_blank" rel="noreferrer">GitHub Release ↗</a>`
                  : ""
              }
            </div>
            ${rel.sections
              .map(
                (sec) => `
              <div class="changelog-section">
                <div class="changelog-section-title">${esc(sec.title)}</div>
                <ul class="changelog-list">
                  ${sec.items
                    .map(
                      (item) => `
                    <li class="changelog-item">
                      ${item.scope ? `<span class="changelog-scope">${esc(item.scope)}</span>` : ""}
                      <span>${esc(item.text)}</span>
                      ${
                        item.prNumber
                          ? item.prUrl
                            ? `<a class="changelog-pr" href="${esc(item.prUrl)}" target="_blank" rel="noreferrer">${esc(item.prNumber)}</a>`
                            : `<span class="changelog-pr">${esc(item.prNumber)}</span>`
                          : ""
                      }
                    </li>`
                    )
                    .join("")}
                </ul>
              </div>`
              )
              .join("")}
          </article>`
          )
          .join("")
      : `<div class="card"><p class="subtitle">No Release Please entries found in CHANGELOG.md yet.</p></div>`;

  const content = `
    <div class="page-head">
      <div>
        <h1>Changelog & Releases</h1>
        <p class="subtitle">Powered by Google Release Please · Running <strong style="color:var(--ink-primary);">v${esc(data.currentVersion)}</strong> (build <code class="mono">${esc(data.buildId)}</code>)</p>
      </div>
      <div class="row">
        <button class="btn btn-sm" id="btn-toggle-raw">${showRawChangelog ? "Structured View" : "Raw CHANGELOG.md"}</button>
        <button class="btn btn-sm" id="btn-copy-changelog">${ICONS.copy} Copy MD</button>
      </div>
    </div>

    ${
      showRawChangelog
        ? `<div class="card"><pre class="code-box" style="white-space:pre-wrap;">${esc(data.rawMarkdown || "# Changelog\n(empty)")}</pre></div>`
        : releasesHtml
    }
  `;

  root.innerHTML = renderShell("/changelog", content);
  wireShellEvents();
  root.querySelector("#btn-toggle-raw")?.addEventListener("click", () => {
    showRawChangelog = !showRawChangelog;
    void renderChangelog();
  });
  root.querySelector("#btn-copy-changelog")?.addEventListener("click", () => {
    copyText(data.rawMarkdown || "", "CHANGELOG.md copied");
  });
}

async function render(): Promise<void> {
  const path = window.location.pathname;
  if (path === "/activate") return void (await renderActivate());

  const statusRes = await api<AuthStatus>("/v1/auth/status");
  if (statusRes.ok) authState = statusRes.data;

  if (!authState.initialized && path !== "/setup") {
    navigate("/setup");
    return;
  }
  if (authState.initialized && !authState.authenticated && path !== "/login") {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    navigate(`/login?next=${next}`);
    return;
  }

  if (path === "/setup") return renderSetup();
  if (path === "/login") return renderLogin();
  if (path === "/oauth/authorize") return renderOAuthAuthorize();
  if (path === "/clusters") return void (await renderClusters());
  if (path === "/onboarding") return void (await renderOnboarding());
  if (path === "/settings") return void (await renderSettings());
  if (path === "/changelog") return void (await renderChangelog());
  return void (await renderOverview());
}

startVersionWatcher();
void render();
