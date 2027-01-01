-- OpenFeedback Multi-Tenant Schema (SQLite / Cloudflare D1)
-- Apply locally with sqlite3 or on Cloudflare with: wrangler d1 execute <DB> --file=drizzle/0001_multi_tenant_init.sql

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  retention_days INTEGER NOT NULL DEFAULT 60,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS tenant_memberships_tenant_user_uq ON tenant_memberships(tenant_id, user_id);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  allowed_origins_json TEXT NOT NULL DEFAULT '[]',
  public_widget_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_tenant_idx ON projects(tenant_id);

CREATE TABLE IF NOT EXISTS onboarding_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  org_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  site_origin TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'pt-BR',
  code_hash TEXT NOT NULL,
  magic_token_hash TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_tenant_id TEXT,
  created_project_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS onboarding_challenges_email_idx ON onboarding_challenges(email);

CREATE TABLE IF NOT EXISTS friction_clusters (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  title TEXT NOT NULL,
  route_or_feature TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  report_count INTEGER NOT NULL DEFAULT 1,
  channels_json TEXT NOT NULL DEFAULT '[]',
  opt_in_count INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  pr_or_commit_url TEXT,
  notes TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS friction_clusters_tenant_project_fp_uq ON friction_clusters(tenant_id, project_id, fingerprint);

CREATE TABLE IF NOT EXISTS feedback_items (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  cluster_id TEXT NOT NULL REFERENCES friction_clusters(id) ON DELETE CASCADE,
  sanitized_summary TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  channel TEXT NOT NULL,
  route_or_feature TEXT NOT NULL,
  dom_anchor_json TEXT,
  console_errors_json TEXT,
  user_ref_hash TEXT,
  opt_in_followup INTEGER NOT NULL DEFAULT 0,
  followup_channel TEXT NOT NULL DEFAULT 'none',
  pii_redacted_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_items_cluster_idx ON feedback_items(tenant_id, project_id, cluster_id);
CREATE INDEX IF NOT EXISTS feedback_items_expires_idx ON feedback_items(expires_at);
