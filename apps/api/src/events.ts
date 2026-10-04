export type ShoppingChange = { listId?: string };

type Listener = (change: ShoppingChange) => void;
const listeners = new Map<string, Set<Listener>>();

export function subscribeToChanges(userId: string, listener: Listener) {
  const userListeners = listeners.get(userId) ?? new Set<Listener>();
  userListeners.add(listener);
  listeners.set(userId, userListeners);
  return () => {
    userListeners.delete(listener);
    if (userListeners.size === 0) listeners.delete(userId);
  };
}

export function publishChange(userIds: Iterable<string>, change: ShoppingChange) {
  for (const userId of new Set(userIds)) {
    for (const listener of listeners.get(userId) ?? []) listener(change);
  }
}
