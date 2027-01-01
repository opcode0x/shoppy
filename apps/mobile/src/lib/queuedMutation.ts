import type { OfflineQueue, QueuedChange } from "./offlineQueueStore";

type NetworkState = { isConnected?: boolean | null; isInternetReachable?: boolean | null };

export function confirmedMutationRejection(procedure: QueuedChange["procedure"], status: number | undefined) {
  if (status === 404) {
    // update/archive/restore reread the item after writing, so their NOT_FOUND can follow a mutation.
    return ["addItem", "deleteItem", "deleteArchived", "archiveCompleted"].includes(procedure);
  }
  return status !== undefined && [400, 401, 403, 409, 422, 429].includes(status);
}

export async function sendWhenReachable<T>(getNetwork: () => Promise<NetworkState>, send: () => Promise<T>): Promise<T> {
  const network = await getNetwork().catch(() => null);
  if (network?.isConnected === false || network?.isInternetReachable === false) {
    throw Object.assign(new Error("Network unavailable"), { networkFailure: true, definitelyNotSent: true });
  }
  // Unknown connectivity is not evidence that a request cannot reach the server.
  return send();
}

export async function mutateWithQueue<T>(queue: OfflineQueue | null, change: QueuedChange, send: () => Promise<T>, fallback: () => T): Promise<T> {
  queue?.assertWritable();
  if (queue?.hasPending()) {
    await queue.enqueue(change);
    return fallback();
  }
  try { return await send(); }
  catch (error) {
    const failure = error as { networkFailure?: boolean; authenticationRequired?: boolean; definitelyNotSent?: boolean };
    if (!queue || (!failure?.networkFailure && !failure?.authenticationRequired)) throw error;
    // A lost response from an online attempt must not turn into a silently replayable change.
    await queue.enqueue(change, !failure.definitelyNotSent);
    return fallback();
  }
}
