import type { Context } from "hono";
import type { HumanUserRecord } from "../../auth/human-auth.js";
import type { OAuth21Service } from "../../auth/oauth21.js";
import type { DomainEventBus } from "../../domain/events/bus.js";
import type { EmailAdapter } from "../../email/adapter.js";
import type { OnboardingService } from "../../onboarding/service.js";
import type { StorageAdapter } from "../../storage/types.js";

/**
 * Shared dependency contract injected into each vertical slice by the
 * Composition Root (`app.ts`). Slices depend on this contract and `domain/`
 * — never directly on other slices.
 */
export interface SliceDeps {
  storage: StorageAdapter;
  email: EmailAdapter;
  oauth: OAuth21Service;
  onboarding: OnboardingService;
  events: DomainEventBus;
  retentionDays: number;
  publicBaseUrl: string;
  oauthIssuer: string;
  isHttps: boolean;
  fetchFn?: typeof fetch;
  getSessionUser: (c: Context) => Promise<HumanUserRecord | null>;
  checkAdminAuth: (c: Context) => Promise<Response | null>;
}
