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
export type OfflineStatus = { pending: number; syncing: boolean; error: string | null; recoveryBlocked: boolean };

export class OfflineQueueRecoveryError extends Error {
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
  private status: OfflineStatus = { pending: 0, syncing: false, error: null, recoveryBlocked: false };
  private blocked = false;
  private loaded = false;
  private loading: Promise<void> | null = null;
  private writes: Promise<unknown> = Promise.resolve();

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
      // Validate the entire file: filtering could silently discard an operation from an older app.
      if (!Array.isArray(parsed) || !parsed.every(validChange) || new Set(parsed.map((change) => change.id)).size !== parsed.length) throw new OfflineQueueRecoveryError();
      this.changes = parsed;
      this.loaded = true;
      this.update({ pending: this.changes.length, recoveryBlocked: false, error: null });
    } catch {
      // Keep the original file untouched until it can be read and understood in full.
      this.update({ recoveryBlocked: true, error: "sync.recoveryError" });
    }
  }

  assertWritable() {
    if (!this.loaded || this.status.recoveryBlocked) throw new OfflineQueueRecoveryError();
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
  hasPendingForList = (listId: string) => this.changes.some((change) => change.listId === listId);

  reapplyToCache() {
    const now = new Date().toISOString();
    for (const change of this.changes) {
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

  async enqueue(change: QueuedChange) {
    this.assertWritable();
    const task = this.writes.then(async () => {
      this.assertWritable();
      this.changes.push(change);
      try { await this.file.write(JSON.stringify(this.changes)); }
      catch (error) { this.changes.pop(); throw error; }
      this.update({ pending: this.changes.length });
    });
    this.writes = task.catch(() => {});
    await task;
  }

  async flush(send: (change: QueuedChange) => Promise<unknown>, force = false) {
    if (!this.loaded || this.status.recoveryBlocked || this.status.syncing || (this.blocked && !force) || !this.changes.length) return;
    this.blocked = false;
    this.update({ syncing: true, error: null });
    let changed = false;
    try {
      while (this.changes.length) {
        const change = this.changes[0];
        try { await send(change); }
        catch (error) {
          if ((error as { networkFailure?: boolean })?.networkFailure) return;
          this.blocked = true;
          this.update({ error: error instanceof Error ? error.message : "Could not sync a change" });
          return;
        }
        const persisted = this.writes.then(async () => {
          this.changes.shift();
          await this.file.write(JSON.stringify(this.changes));
          this.update({ pending: this.changes.length });
        });
        this.writes = persisted.catch(() => {});
        await persisted;
        changed = true;
      }
    } finally {
      this.update({ syncing: false });
      if (changed) {
        void this.queryClient.invalidateQueries({ queryKey: ["lists"] });
        void this.queryClient.invalidateQueries({ queryKey: ["items"] });
      }
    }
  }

  async discard() {
    this.assertWritable();
    this.changes = [];
    this.blocked = false;
    await this.file.remove();
    this.update({ pending: 0, error: null });
    void this.queryClient.invalidateQueries({ queryKey: ["items"] });
  }
}

let activeQueue: OfflineQueue | null = null;
export function setActiveQueue(queue: OfflineQueue | null) { activeQueue = queue; }
export function getActiveQueue() { return activeQueue; }
