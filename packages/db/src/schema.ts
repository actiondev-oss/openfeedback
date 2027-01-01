import { integer, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  plan: text("plan", { enum: ["free", "pro", "team"] }).notNull().default("free"),
  retentionDays: integer("retention_days").notNull().default(60),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerifiedAt: text("email_verified_at"),
  createdAt: text("created_at").notNull(),
});

export const tenantMemberships = sqliteTable(
  "tenant_memberships",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull().default("owner"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("tenant_memberships_tenant_user_uq").on(t.tenantId, t.userId)]
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    allowedOriginsJson: text("allowed_origins_json").notNull().default("[]"),
    publicWidgetKey: text("public_widget_key").notNull().unique(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("projects_tenant_idx").on(t.tenantId)]
);

export const onboardingChallenges = sqliteTable(
  "onboarding_challenges",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    orgName: text("org_name").notNull(),
    projectName: text("project_name").notNull(),
    siteOrigin: text("site_origin").notNull(),
    locale: text("locale", { enum: ["pt-BR", "en-US"] }).notNull().default("pt-BR"),
    codeHash: text("code_hash").notNull(),
    magicTokenHash: text("magic_token_hash").notNull().unique(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdTenantId: text("created_tenant_id"),
    createdProjectId: text("created_project_id"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("onboarding_challenges_email_idx").on(t.email)]
);

export const frictionClusters = sqliteTable(
  "friction_clusters",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    title: text("title").notNull(),
    routeOrFeature: text("route_or_feature").notNull(),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull().default("open"),
    reportCount: integer("report_count").notNull().default(1),
    channelsJson: text("channels_json").notNull().default("[]"),
    optInCount: integer("opt_in_count").notNull().default(0),
    firstSeenAt: text("first_seen_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    prOrCommitUrl: text("pr_or_commit_url"),
    notes: text("notes"),
  },
  (t) => [
    uniqueIndex("friction_clusters_tenant_project_fp_uq").on(
      t.tenantId,
      t.projectId,
      t.fingerprint
    ),
  ]
);

export const feedbackItems = sqliteTable(
  "feedback_items",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    clusterId: text("cluster_id")
      .notNull()
      .references(() => frictionClusters.id, { onDelete: "cascade" }),
    sanitizedSummary: text("sanitized_summary").notNull(),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    channel: text("channel").notNull(),
    routeOrFeature: text("route_or_feature").notNull(),
    domAnchorJson: text("dom_anchor_json"),
    consoleErrorsJson: text("console_errors_json"),
    userRefHash: text("user_ref_hash"),
    optInFollowup: integer("opt_in_followup", { mode: "boolean" }).notNull().default(false),
    followupChannel: text("followup_channel").notNull().default("none"),
    piiRedactedCount: integer("pii_redacted_count").notNull().default(0),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (t) => [
    index("feedback_items_cluster_idx").on(t.tenantId, t.projectId, t.clusterId),
    index("feedback_items_expires_idx").on(t.expiresAt),
  ]
);
