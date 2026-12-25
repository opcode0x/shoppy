import type { QueryClient } from "@tanstack/react-query";
import { itemInput, itemUpdate, type ShoppingItem } from "@shoppy/shared";

export type QueuedChange = {
  id: string;
  listId: string;
  procedure: "addItem" | "updateItem" | "deleteItem" | "deleteArchived" | "archiveItem" | "archiveCompleted" | "restoreItem";
  /** Serialized tRPC input. Kept untyped to allow queued operations to survive app upgrades. */
  input: Record<string, any>;
};
type QueueFile = { read: () => Promise<string | null>; write: (value: string) => Promise<void>; remove: () => Promise<void> };
/** Sender assertions, not guesses from an error message: only confirmed non-application is retry-safe. */
export type QueuedSendFailure = { definitelyNotSent?: boolean; networkFailure?: boolean; authenticationRequired?: boolean };
type LocalIssue = "storage" | "uncertain" | "background";
export type OfflineStatus = { pending: number; syncing: boolean; error: string | null; recoveryBlocked: boolean; localIssue: LocalIssue | null; uncertainChange: QueuedChange | null };

export class OfflineQueueError extends Error {}

export function offlineErrorKey(status: OfflineStatus) {
  if (status.recoveryBlocked) return "sync.recoveryError";
  if (status.localIssue === "storage") return "sync.storageError";
  if (status.localIssue === "uncertain") return "sync.uncertainError";
  if (status.localIssue === "background") return "sync.backgroundError";
  return null;
}

export class OfflineQueueRecoveryError extends OfflineQueueError {
  constructor() { super("sync.recoveryError"); }
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === "string" && value.length > 0;
function validChange(value: unknown): value is QueuedChange {
  if (!record(value) || !identifier(value.id) || !identifier(value.listId) || !record(value.input) || value.input.listId !== value.listId) return false;
  switch (value.procedure) {
    case "addItem": return record(value.input.input) && identifier(value.input.input.clientId) && itemInput.safeParse(value.input.input).success;
    case "updateItem": return identifier(value.input.itemId) && itemUpdate.safeParse(value.input.input).success;
    case "deleteItem": case "archiveItem": case "restoreItem": return identifier(value.input.itemId);
    case "deleteArchived": case "archiveCompleted": return true;
    default: return false;
  }
}

export class OfflineQueue {
  private changes: QueuedChange[] = [];
  private listeners = new Set<() => void>();
  private status: OfflineStatus = { pending: 0, syncing: false, error: null, recoveryBlocked: false, localIssue: null, uncertainChange: null };
  private blocked = false;
  private loaded = false;
  private loading: Promise<void> | null = null;
  private writes: Promise<unknown> = Promise.resolve();
  private inFlight: string | null = null;
  // Only process memory can know a response was received if persisting it failed.
  private settlement: { remove: boolean } | null = null;

  constructor(private file: QueueFile, readonly queryClient: QueryClient) {}

  async load() {
    if (this.loaded && !this.status.recoveryBlocked) return;
    if (!this.loading) this.loading = this.readSaved().finally(() => { this.loading = null; });
    await this.loading;
  }

  private async readSaved() {
    try {
      const saved = await this.file.read();
      const parsed: unknown = saved === null ? [] : JSON.parse(saved);
      // Legacy arrays remain readable; version 2 records intent before a request can be sent.
      const changes: unknown = Array.isArray(parsed) ? parsed : record(parsed) && parsed.version === 2 ? parsed.changes : null;
      const inFlight: unknown = Array.isArray(parsed) ? null : record(parsed) ? parsed.inFlight : null;
      if (!Array.isArray(changes) || !changes.every(validChange) || new Set(changes.map((change) => change.id)).size !== changes.length
        || !(inFlight === null || (identifier(inFlight) && inFlight === changes[0]?.id))) throw new OfflineQueueRecoveryError();
      this.changes = changes;
      this.inFlight = inFlight;
      this.loaded = true;
      this.update({ pending: this.changes.length, recoveryBlocked: false, error: null, localIssue: null, uncertainChange: null });
      if (this.inFlight) this.markUncertain();
    } catch {
      // Keep the original file untouched until it can be read and understood in full.
      this.update({ recoveryBlocked: true, error: "sync.recoveryError" });
    }
  }

  assertWritable() {
    if (!this.loaded || this.status.recoveryBlocked) throw new OfflineQueueRecoveryError();
    const key = offlineErrorKey(this.status);
    if (key) throw new OfflineQueueError(key);
  }

  async retry(send: (change: QueuedChange) => Promise<unknown>) {
    const recovering = this.status.recoveryBlocked;
    await this.load();
    if (this.status.recoveryBlocked) return;
    if (recovering) this.reapplyToCache();
    await this.flush(send, true);
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.status;
  hasPending = () => this.changes.length > 0;
  hasPendingForList = (listId: string) => this.changes.some((change) => change.listId === listId && !(change.id === this.inFlight && (this.settlement?.remove || this.status.localIssue === "uncertain")));
  shouldPreserveOnSignOut = () => !this.loaded || this.status.recoveryBlocked || !!this.status.localIssue || this.status.syncing || !!this.inFlight;

  reapplyToCache() {
    const now = new Date().toISOString();
    for (const change of this.changes) {
      // An unresolved request may already have run; do not apply its optimistic bulk action again.
      if (change.id === this.inFlight) continue;
      const activeKey = ["items", change.listId, false];
      const archivedKey = ["items", change.listId, true];
      const active = this.queryClient.getQueryData<ShoppingItem[]>(activeKey);
      const archived = this.queryClient.getQueryData<ShoppingItem[]>(archivedKey);
      if (!active && !archived) continue;
      const body = change.input.input as Record<string, unknown> | undefined ?? change.input;
      const itemId = typeof change.input.itemId === "string" ? change.input.itemId : "";
      const setActive = (items: ShoppingItem[]) => this.queryClient.setQueryData(activeKey, items);
      const setArchived = (items: ShoppingItem[]) => this.queryClient.setQueryData(archivedKey, items);
      if (change.procedure === "addItem" && typeof body.clientId === "string") {
        if (active?.some((item) => item.id === body.clientId)) continue;
        setActive([...(active ?? []), { id: body.clientId, listId: change.listId, name: String(body.name ?? ""), category: body.category ? String(body.category) : null, description: String(body.description ?? "") || null, quantity: String(body.quantity ?? "") || null, productUrl: String(body.productUrl ?? "") || null, completedAt: null, archivedAt: null, createdAt: now, updatedAt: now }]);
      } else if (change.procedure === "updateItem") {
        if (active?.some((item) => item.id === itemId)) setActive(active.map((item) => item.id === itemId ? { ...item, ...(body.name !== undefined ? { name: String(body.name) } : {}), ...(body.category !== undefined ? { category: body.category ? String(body.category) : null } : {}), ...(body.description !== undefined ? { description: String(body.description ?? "") || null } : {}), ...(body.quantity !== undefined ? { quantity: String(body.quantity ?? "") || null } : {}), ...(body.productUrl !== undefined ? { productUrl: String(body.productUrl ?? "") || null } : {}), ...(body.completed !== undefined ? { completedAt: body.completed ? item.completedAt ?? now : null } : {}) } : item));
      } else if (change.procedure === "archiveCompleted") {
        const moving = (active ?? []).filter((item) => !!item.completedAt);
        setActive((active ?? []).filter((item) => !item.completedAt));
        setArchived([...(archived ?? []).filter((item) => !moving.some((moved) => moved.id === item.id)), ...moving.map((item) => ({ ...item, archivedAt: item.archivedAt ?? now }))]);
      } else if (change.procedure === "archiveItem") {
        const item = active?.find((entry) => entry.id === itemId);
        if (item) { setActive(active!.filter((entry) => entry.id !== itemId)); setArchived([...(archived ?? []).filter((entry) => entry.id !== itemId), { ...item, archivedAt: now }]); }
      } else if (change.procedure === "restoreItem") {
        const item = archived?.find((entry) => entry.id === itemId);
        if (item) { setArchived(archived!.filter((entry) => entry.id !== itemId)); setActive([...(active ?? []).filter((entry) => entry.id !== itemId), { ...item, archivedAt: null }]); }
      } else if (change.procedure === "deleteArchived") {
        setArchived([]);
      } else if (change.procedure === "deleteItem") {
        if (active) setActive(active.filter((item) => item.id !== itemId));
        if (archived) setArchived(archived.filter((item) => item.id !== itemId));
      }
    }
  }

  private update(next: Partial<OfflineStatus>) {
    this.status = { ...this.status, ...next };
    for (const listener of this.listeners) listener();
  }

  private serialize<T>(action: () => Promise<T>): Promise<T> {
    const task = this.writes.then(action);
    this.writes = task.catch(() => {});
    return task;
  }

  private persist(changes: QueuedChange[], inFlight: string | null) {
    return this.file.write(JSON.stringify({ version: 2, changes, inFlight }));
  }

  private markUncertain() {
    this.blocked = true;
    this.update({ localIssue: "uncertain", error: "sync.uncertainError", uncertainChange: this.changes[0] ?? null });
  }

  private storageFailure() {
    this.blocked = true;
    this.update({ localIssue: "storage", error: "sync.storageError", uncertainChange: null });
  }

  private invalidate() {
    // Query refresh failures are reflected by the queries, never left as rejected background promises.
    for (const key of ["lists", "items"]) {
      void Promise.resolve().then(() => this.queryClient.invalidateQueries({ queryKey: [key] })).catch(() => {});
    }
  }

  async enqueue(change: QueuedChange, uncertain = false) {
    this.assertWritable();
    await this.serialize(async () => {
      this.assertWritable();
      const next = [...this.changes, change];
      const inFlight = uncertain ? change.id : this.inFlight;
      // An uncertain online fallback must be the first operation, not a second in-flight request.
      if (uncertain && this.changes.length) throw new OfflineQueueError("sync.uncertainError");
      await this.persist(next, inFlight);
      this.changes = next;
      this.inFlight = inFlight;
      this.update({ pending: next.length });
      if (uncertain) { this.markUncertain(); this.invalidate(); }
    });
  }

  private async commitSettlement() {
    await this.serialize(async () => {
      if (!this.settlement) return;
      const next = this.settlement.remove ? this.changes.slice(1) : this.changes;
      await this.persist(next, null);
      // Publish the in-memory transition only after the replacement is safely persisted.
      this.changes = next;
      this.inFlight = null;
      this.settlement = null;
      this.update({ pending: next.length, localIssue: null, error: null, uncertainChange: null });
    });
  }

  async flush(send: (change: QueuedChange) => Promise<unknown>, force = false) {
    if (!this.loaded || this.status.recoveryBlocked || this.status.syncing || (this.blocked && !force)
      || (this.inFlight && !this.settlement) || !this.changes.length) return;
    this.blocked = false;
    this.update({ syncing: true, error: null, localIssue: null });
    let changed = false;
    try {
      while (this.changes.length) {
        if (this.settlement) {
          // Retry saving a known outcome, never the accepted request itself.
          changed ||= this.settlement.remove;
          await this.commitSettlement();
          continue;
        }
        const change = this.changes[0];
        await this.serialize(async () => {
          await this.persist(this.changes, change.id);
          this.inFlight = change.id;
        });
        try {
          await send(change);
          changed = true;
          this.settlement = { remove: true };
        } catch (error) {
          const failure = error as QueuedSendFailure;
          if (!failure?.definitelyNotSent) {
            // Lost responses and 5xx failures are ambiguous, including after process restart.
            changed = true;
            this.markUncertain();
            return;
          }
          this.settlement = { remove: false };
          await this.commitSettlement();
          // Session binding owns the authentication UI and only permits sends after same-account verification.
          // A confirmed auth preflight rejection stays resumable; an unconfirmed one took the uncertain path above.
          if (!failure.networkFailure && !failure.authenticationRequired) {
            this.blocked = true;
            this.update({ error: error instanceof Error ? error.message : "Could not sync a change" });
          }
          return;
        }
        await this.commitSettlement();
      }
    } catch {
      this.storageFailure();
    } finally {
      this.update({ syncing: false });
      if (changed) this.invalidate();
    }
  }

  async flushInBackground(send: (change: QueuedChange) => Promise<unknown>) {
    try { await this.flush(send); }
    catch {
      // Last-resort boundary for unexpected failures in event/timer callbacks.
      this.blocked = true;
      if (this.inFlight && !this.settlement) this.markUncertain();
      else this.update({ localIssue: "background", error: "sync.backgroundError" });
      this.update({ syncing: false });
    }
  }

  async resolveUncertain(choice: "skip" | "retry", send: (change: QueuedChange) => Promise<unknown>, expectedId = this.inFlight) {
    if (this.status.syncing || this.status.localIssue !== "uncertain" || !this.inFlight || expectedId !== this.inFlight) return;
    this.settlement = { remove: choice === "skip" };
    this.update({ localIssue: "storage", error: null, uncertainChange: null });
    this.invalidate();
    await this.flush(send, true);
  }

  async discard() {
    this.assertWritable();
    if (this.status.syncing || this.inFlight) return false;
    this.update({ syncing: true });
    try {
      await this.serialize(async () => {
        await this.file.remove();
        this.changes = [];
        this.blocked = false;
        this.update({ pending: 0, error: null });
      });
      this.invalidate();
      return true;
    } catch {
      this.storageFailure();
      return false;
    } finally {
      this.update({ syncing: false });
    }
  }
}

let activeQueue: OfflineQueue | null = null;
export function setActiveQueue(queue: OfflineQueue | null) { activeQueue = queue; }
export function getActiveQueue() { return activeQueue; }
