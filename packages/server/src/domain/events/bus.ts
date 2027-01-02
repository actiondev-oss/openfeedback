import type { DomainEvent, DomainEventOf, DomainEventType } from "./types.js";

export type DomainEventListener<T extends DomainEventType = DomainEventType> = (
  event: DomainEventOf<T>
) => void | Promise<void>;

export type WildcardEventListener = (event: DomainEvent) => void | Promise<void>;

/**
 * Lightweight typed in-process DomainEventBus (EDD).
 * Decouples vertical slices today and acts as the bridge to persistent
 * background workers (System 1 Classifier, Sleep Agent, Notifications) tomorrow.
 */
export class DomainEventBus {
  private readonly listeners = new Map<DomainEventType, Set<DomainEventListener<any>>>();
  private readonly wildcardListeners = new Set<WildcardEventListener>();
  private readonly recentEvents: DomainEvent[] = [];
  private readonly maxRecent: number;

  constructor(maxRecent = 100) {
    this.maxRecent = maxRecent;
  }

  on<T extends DomainEventType>(type: T, listener: DomainEventListener<T>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  onAny(listener: WildcardEventListener): () => void {
    this.wildcardListeners.add(listener);
    return () => {
      this.wildcardListeners.delete(listener);
    };
  }

  async emit<T extends DomainEventType>(event: DomainEventOf<T>): Promise<void> {
    this.recentEvents.push(event);
    if (this.recentEvents.length > this.maxRecent) {
      this.recentEvents.shift();
    }

    const typed = this.listeners.get(event.type);
    const tasks: Array<Promise<void>> = [];

    if (typed) {
      for (const fn of typed) {
        tasks.push(
          Promise.resolve()
            .then(() => fn(event))
            .catch(() => {
              // Isolate subscriber errors so domain side-effects never crash HTTP handlers
            })
        );
      }
    }

    for (const fn of this.wildcardListeners) {
      tasks.push(
        Promise.resolve()
          .then(() => fn(event))
          .catch(() => {})
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  getRecentEvents(limit = 50): DomainEvent[] {
    return this.recentEvents.slice(-limit);
  }
}
