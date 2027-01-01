import type { OfflineQueue } from "./offlineQueueStore";
import type { MobileSessionState } from "./mobileSessionState";
const owners = new WeakMap<OfflineQueue, { access: MobileSessionState; userId: string }>();
export function bindQueue(queue: OfflineQueue, access: MobileSessionState, userId: string) {
  const owner = { access, userId };
  owners.set(queue, owner);
  return owner;
}
export function getQueueOwner(queue: OfflineQueue) { return owners.get(queue); }
