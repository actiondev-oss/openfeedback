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

const root = document.getElementById("root")!;
let authState: AuthStatus = { initialized: true, magicLinkEnabled: false, authenticated: false };
let selectedClusterId: string | null = null;
let selectedProjectId: string | null = null;
let complianceMode = false;
let windowDays = 14;

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

function renderShell(activePath: string, contentHtml: string): string {
  const user = authState.user;
  const nav = [
    { path: "/", label: "Metrics Overview" },
    { path: "/clusters", label: "Clusters & Triage" },
    { path: "/onboarding", label: "Onboarding & MCP" },
    { path: "/settings", label: "Settings & Keys" },
  ];
  return `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-dot"></span>
          <span>OpenFeedback</span>
        </div>
        ${nav
          .map(
            (n) =>
              `<button class="nav-btn ${activePath === n.path ? "active" : ""}" data-nav="${n.path}">${n.label}</button>`
          )
          .join("")}
        <div class="sidebar-footer">
          ${
            user
              ? `<div><strong>${esc(user.name)}</strong><br/>${esc(user.email)}</div>
                 <button class="btn btn-sm" id="btn-logout">Sign out</button>`
              : `<div>Local dev mode</div>`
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
        <div class="brand" style="border:none;padding:0;margin-bottom:14px;">
          <span class="brand-dot"></span>
          <span>OpenFeedback — First-Boot Setup</span>
        </div>
        <p class="subtitle" style="margin-bottom:18px;">
          Create the initial Admin account and default workspace. Stored locally in SQLite WAL.
        </p>
        <div id="setup-err"></div>
        <form id="setup-form">
          <div class="form-group">
            <label>Your Name</label>
            <input class="input" name="name" required placeholder="Lucas Argate" />
          </div>
          <div class="form-group">
            <label>Admin Email</label>
            <input class="input" name="email" type="email" required placeholder="admin@company.com" />
          </div>
          <div class="form-group">
            <label>Password (min 8 chars)</label>
            <input class="input" name="password" type="password" minlength="8" required />
          </div>
          <div class="form-group">
            <label>Organization Name</label>
            <input class="input" name="orgName" required placeholder="ActionDev" />
          </div>
          <div class="form-group">
            <label>First Project Name</label>
            <input class="input" name="projectName" required placeholder="Main Web App" />
          </div>
          <div class="form-group">
            <label>Allowed Site Origin</label>
            <input class="input" name="siteOrigin" type="url" required value="${esc(window.location.origin)}" />
          </div>
          <button class="btn btn-primary" style="width:100%" type="submit">Create Admin & Launch Panel</button>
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
    navigate("/");
  });
}

function renderLogin(): void {
  const nextUrl = new URLSearchParams(window.location.search).get("next") || "/";
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand" style="border:none;padding:0;margin-bottom:14px;">
          <span class="brand-dot"></span>
          <span>OpenFeedback — Sign In</span>
        </div>
        <div id="login-err"></div>
        <form id="login-form">
          <div class="form-group">
            <label>Email</label>
            <input class="input" name="email" type="email" required />
          </div>
          <div class="form-group">
            <label>Password</label>
            <input class="input" name="password" type="password" required />
          </div>
          <button class="btn btn-primary" style="width:100%" type="submit">Sign In</button>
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
  const w = 680;
  const h = 160;
  const pad = 24;
  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.reports, p.resolved)));
  const barW = Math.max(6, Math.floor((w - pad * 2) / points.length) - 4);
  const bars = points
    .map((p, i) => {
      const x = pad + i * ((w - pad * 2) / points.length);
      const barH = Math.round((p.reports / maxVal) * (h - pad * 2));
      const resH = Math.round((p.resolved / maxVal) * (h - pad * 2));
      return `
        <g>
          <title>${p.date}: ${p.reports} reports, ${p.resolved} resolved, ${p.piiRedactions} PII redacted</title>
          <rect x="${x}" y="${h - pad - barH}" width="${barW}" height="${Math.max(2, barH)}" rx="3" fill="#ff007f" opacity="0.85" />
          ${resH > 0 ? `<rect x="${x}" y="${h - pad - resH}" width="${barW}" height="${resH}" rx="3" fill="#00f0ff" opacity="0.9" />` : ""}
        </g>`;
    })
    .join("");
  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:170px;display:block;">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#28283a" />
      ${bars}
    </svg>
    <div class="row subtitle" style="margin-top:6px;">
      <span><span style="color:#ff007f;">■</span> Feedback Reports</span>
      <span><span style="color:#00f0ff;">■</span> Resolved Clusters</span>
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
    const entries = Object.entries(map ?? {});
    return `
      <div class="card" style="margin:0;">
        <div class="kpi-label" style="margin-bottom:10px;">${title}</div>
        ${
          entries.length
            ? entries
                .map(
                  ([k, v]) =>
                    `<div class="row" style="justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);font-size:13px;">
                      <span>${esc(k)}</span><strong style="font-family:var(--font-mono);">${v}</strong>
                    </div>`
                )
                .join("")
            : `<div class="subtitle">No events yet</div>`
        }
      </div>
    `;
  };

  root.innerHTML = renderShell(
    "/",
    `
      <div class="page-header">
        <div>
          <h1>Metrics Overview</h1>
          <p class="subtitle">Product UX, Privacy/Security (OWASP MCP06 + PII), and Channels in one view.</p>
        </div>
        <div class="row">
          <button class="btn btn-sm ${windowDays === 7 ? "btn-primary" : ""}" data-days="7">7d</button>
          <button class="btn btn-sm ${windowDays === 14 ? "btn-primary" : ""}" data-days="14">14d</button>
          <button class="btn btn-sm ${windowDays === 30 ? "btn-primary" : ""}" data-days="30">30d</button>
        </div>
      </div>

      <div class="grid-kpi">
        <div class="card" style="margin:0;"><div class="kpi-label">Total Feedback</div><div class="kpi-value">${ov.totalFeedback ?? 0}</div><div class="kpi-sub">${ov.optInCount ?? 0} opt-in for closure</div></div>
        <div class="card" style="margin:0;"><div class="kpi-label">Open Clusters</div><div class="kpi-value">${ov.openClusters ?? 0}</div><div class="kpi-sub">${ov.inSprintClusters ?? 0} in sprint</div></div>
        <div class="card" style="margin:0;"><div class="kpi-label">Resolution Rate</div><div class="kpi-value">${ov.resolutionRate ?? 0}%</div><div class="kpi-sub">${ov.resolvedClusters ?? 0} resolved</div></div>
        <div class="card" style="margin:0;"><div class="kpi-label">PII Redacted</div><div class="kpi-value">${ov.piiRedactedTotal ?? 0}</div><div class="kpi-sub">${ov.quarantinedCount ?? 0} MCP06 quarantined</div></div>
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
      trustedTelemetry?: Array<{ feedbackId: string; domAnchor?: { cssSelector?: string }; networkTraces?: unknown[]; consoleErrors?: unknown[]; quarantined?: boolean }>;
      untrustedUserReports?: Array<{ feedbackId: string; summary: string; quarantined?: boolean; channel: string }>;
    }>(`/v1/clusters/${encodeURIComponent(selectedClusterId)}${complianceMode ? "?includeCompliance=true" : ""}`);

    if (det.ok && det.data.cluster) {
      const c = det.data.cluster;
      detailHtml = `
        <div class="card">
          <div class="page-header" style="margin-bottom:12px;">
            <div>
              <strong>${esc(c.title)}</strong>
              <div class="subtitle">${esc(c.routeOrFeature)} · ${esc(c.sensitivity)} · ${c.reportCount} report(s)</div>
            </div>
            <button class="btn btn-sm" id="btn-close-detail">Close</button>
          </div>
          <form id="patch-cluster-form" class="row" style="margin-bottom:16px;">
            <select class="select" name="status" style="max-width:170px;">
              ${["open", "in_sprint", "resolved", "wont_fix"]
                .map((s) => `<option value="${s}" ${c.status === s ? "selected" : ""}>${s}</option>`)
                .join("")}
            </select>
            <input class="input" name="prOrCommitUrl" placeholder="https://github.com/.../pull/12" value="${esc(c.prOrCommitUrl ?? "")}" style="flex:1;min-width:220px;" />
            <input class="input" name="notes" placeholder="Resolution / triage notes" value="${esc(c.notes ?? "")}" style="flex:1;min-width:220px;" />
            <button class="btn btn-primary" type="submit">Save</button>
          </form>
          <div class="kpi-label" style="margin-bottom:8px;">Untrusted User Reports (OWASP MCP06 Separated)</div>
          ${(det.data.untrustedUserReports ?? [])
            .map(
              (r) =>
                `<div class="alert">${r.quarantined ? `<span class="badge badge-critical">QUARANTINED</span> ` : ""}<span class="badge">${esc(r.channel)}</span> ${esc(r.summary)}</div>`
            )
            .join("")}
          <div class="kpi-label" style="margin:12px 0 8px;">Trusted Technical Telemetry</div>
          <pre class="code-block">${esc(JSON.stringify(det.data.trustedTelemetry ?? [], null, 2))}</pre>
        </div>
      `;
    }
  }

  root.innerHTML = renderShell(
    "/clusters",
    `
      <div class="page-header">
        <div>
          <h1>Clusters & Triage</h1>
          <p class="subtitle">Inspect deduplicated friction clusters, forensic context, and update status.</p>
        </div>
        <div class="row">
          <button class="btn btn-sm ${!complianceMode ? "btn-primary" : ""}" id="tab-standard">Standard</button>
          ${
            authState.user?.complianceClearance !== false
              ? `<button class="btn btn-sm ${complianceMode ? "btn-primary" : ""}" id="tab-compliance">Include Compliance</button>`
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
                <th>Title</th>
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
                            <td><strong>${esc(c.title)}</strong></td>
                            <td style="font-family:var(--font-mono);font-size:12px;">${esc(c.routeOrFeature)}</td>
                            <td><span class="badge badge-${esc(c.severity)}">${esc(c.severity)}</span></td>
                            <td><span class="badge badge-${esc(c.status)}">${esc(c.status)}</span></td>
                            <td style="font-family:var(--font-mono);">${c.reportCount}</td>
                            <td><button class="btn btn-sm" data-inspect="${esc(c.id)}">Inspect</button></td>
                          </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="6" class="subtitle">No clusters recorded yet. Embed the widget or send via MCP.</td></tr>`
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
    void renderClusters();
  });
}

async function renderOnboarding(): Promise<void> {
  const projRes = await api<{ projects: ProjectRow[] }>("/v1/projects");
  const first = projRes.data.projects?.[0];
  const origin = window.location.origin;
  const widgetKey = first?.publicWidgetKey ?? "of_pub_your_project_key";

  const widgetSnippet = `<script type="module" src="${origin}/widget.js"></script>\n<open-feedback endpoint="${origin}/v1/feedback" project-key="${widgetKey}"></open-feedback>`;
  const mcpSnippet = JSON.stringify(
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

  root.innerHTML = renderShell(
    "/onboarding",
    `
      <div class="page-header">
        <div>
          <h1>Onboarding & MCP Setup</h1>
          <p class="subtitle">Drop the Shadow DOM widget on your site and connect any MCP agent (Antigravity, Claude Code, Codex, Cursor, Meta Muse).</p>
        </div>
      </div>

      <div class="card">
        <div class="kpi-label" style="margin-bottom:8px;">1. Embed the Same-Origin Web Widget</div>
        <pre class="code-block" id="snip-widget">${esc(widgetSnippet)}</pre>
        <button class="btn btn-sm" style="margin-top:10px;" data-copy="snip-widget">Copy Widget Snippet</button>
      </div>

      <div class="card">
        <div class="kpi-label" style="margin-bottom:8px;">2. Connect Your AI Coding or Personal Agent (MCP)</div>
        <pre class="code-block" id="snip-mcp">${esc(mcpSnippet)}</pre>
        <button class="btn btn-sm" style="margin-top:10px;" data-copy="snip-mcp">Copy MCP Config</button>
      </div>
    `
  );
  wireShellEvents();
  root.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const el = document.getElementById(btn.dataset.copy!);
      if (el) void navigator.clipboard.writeText(el.textContent ?? "");
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy"), 1500);
    });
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
        <div class="brand" style="border:none;padding:0;margin-bottom:14px;">
          <span class="brand-dot"></span>
          <span>Authorize MCP Agent (OAuth 2.1 PKCE)</span>
        </div>
        <p class="subtitle" style="margin-bottom:14px;">
          Client <strong>${esc(clientId || "Unknown Client")}</strong> is requesting access to your OpenFeedback workspace.
        </p>
        <div class="card" style="padding:12px;">
          <div class="kpi-label">Requested Scopes</div>
          <div style="font-family:var(--font-mono);font-size:12px;margin-top:6px;">${esc(scope)}</div>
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
      <div class="card">
        <div class="page-header" style="margin-bottom:12px;">
          <div>
            <strong>Agent Discovery & Auto-IndexNow — ${esc(editing.name)}</strong>
            <div class="subtitle">Opt-in public channel (/f/:slug, /llms.txt, JSON-LD, sitemap.xml) and automatic IndexNow.org submission.</div>
          </div>
          <button class="btn btn-sm" id="btn-close-proj">Close</button>
        </div>
        <div id="disc-msg"></div>
        <form id="discovery-form">
          <div class="row" style="margin-bottom:12px;">
            <div class="form-group" style="flex:1;min-width:180px;margin:0;">
              <label>Public Slug (e.g. actiondev -> /f/actiondev)</label>
              <input class="input" name="publicSlug" value="${esc(editing.publicSlug ?? "")}" placeholder="actiondev" />
            </div>
            <div class="form-group" style="flex:1;min-width:220px;margin:0;">
              <label>Official Website URL</label>
              <input class="input" name="websiteUrl" type="url" value="${esc(editing.websiteUrl ?? "")}" placeholder="https://actiondev.com.br" />
            </div>
          </div>
          <div class="form-group">
            <label>Public Description (shown to Google, ChatGPT, Meta Muse & humans)</label>
            <textarea class="textarea" name="publicDescription" rows="2" placeholder="Official product feedback & support channel...">${esc(editing.publicDescription ?? "")}</textarea>
          </div>
          <div class="row" style="margin-bottom:14px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="publicDiscoveryEnabled" ${editing.publicDiscoveryEnabled ? "checked" : ""} />
              Enable Public Discovery (/f/:slug, /llms.txt, sitemap.xml)
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="publicIntakeMcpEnabled" ${editing.publicIntakeMcpEnabled ? "checked" : ""} />
              Enable Public Intake MCP (/mcp/public)
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" name="indexNowEnabled" ${editing.indexNowEnabled ? "checked" : ""} />
              Enable Auto-IndexNow.org (Bing / ChatGPT Search)
            </label>
          </div>
          <div class="row">
            <button class="btn btn-primary" type="submit">Save Discovery Settings</button>
            ${
              editing.publicDiscoveryEnabled && editing.indexNowEnabled && editing.publicSlug
                ? `<button class="btn" type="button" id="btn-ping-indexnow">Ping IndexNow.org Now</button>`
                : ""
            }
            ${
              editing.publicDiscoveryEnabled && editing.publicSlug
                ? `<a class="btn btn-sm" href="/f/${esc(editing.publicSlug)}" target="_blank">Open /f/${esc(editing.publicSlug)}</a>`
                : ""
            }
          </div>
          ${
            editing.indexNowKey
              ? `<div class="subtitle" style="margin-top:10px;font-family:var(--font-mono);">IndexNow Key File: /${esc(editing.indexNowKey)}.txt${editing.indexNowLastSubmittedAt ? ` · Last ping: ${esc(editing.indexNowLastSubmittedAt)}` : ""}</div>`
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
          <h1>Settings & Projects</h1>
          <p class="subtitle">Manage projects, public widget keys, Agent Discovery, and Auto-IndexNow.</p>
        </div>
      </div>

      ${discoveryCardHtml}

      <div class="card">
        <div class="kpi-label" style="margin-bottom:10px;">Create New Project</div>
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
                <th>Name</th>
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
                            <td><strong>${esc(p.name)}</strong><div class="subtitle">${esc(p.allowedOrigins.join(", "))}</div></td>
                            <td style="font-family:var(--font-mono);font-size:12px;">${esc(p.publicWidgetKey)}</td>
                            <td>
                              ${p.publicDiscoveryEnabled ? `<span class="badge badge-resolved">Public /f/${esc(p.publicSlug)}</span>` : `<span class="badge">Private</span>`}
                              ${p.indexNowEnabled ? `<span class="badge badge-medium">IndexNow</span>` : ""}
                            </td>
                            <td style="font-family:var(--font-mono);">${p.feedbackCount}</td>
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
    const form = e.currentTarget as HTMLFormElement;
    const fd = new FormData(form);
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
        <div class="brand" style="border:none;padding:0;margin-bottom:14px;">
          <span class="brand-dot"></span>
          <span>Activate Panel Account</span>
        </div>
        <p class="subtitle" style="margin-bottom:16px;">
          Your AI agent provisioned workspace <strong>${esc(check.data.orgName)}</strong>. Set your password below to access the Web Panel (your agent never sees this password).
        </p>
        <div id="act-err"></div>
        <form id="act-form">
          <div class="form-group">
            <label>Verified Email</label>
            <input class="input" value="${esc(check.data.email)}" disabled />
          </div>
          <div class="form-group">
            <label>Your Name</label>
            <input class="input" name="name" required placeholder="Lucas Argate" />
          </div>
          <div class="form-group">
            <label>Choose Password (min 8 chars)</label>
            <input class="input" name="password" type="password" minlength="8" required />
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
    navigate("/");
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
  return void (await renderOverview());
}

void render();
