import type { OfflineStatus } from "./offlineQueueStore";

export function syncBannerState(status: OfflineStatus, offline: boolean) {
  const attention = status.recoveryBlocked || !!status.error;
  return {
    visible: attention || status.pending > 0 || offline,
    attention,
    canRetry: status.recoveryBlocked || status.pending > 0,
    // An unreadable file may contain changes whose count is unknown; preserve it for recovery.
    canDiscard: !status.recoveryBlocked && !!status.error && status.pending > 0,
    showDetails: attention || status.pending > 0,
  };
}
