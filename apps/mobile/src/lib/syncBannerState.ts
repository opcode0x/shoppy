import type { OfflineStatus } from "./offlineQueueStore";

export function syncBannerState(status: OfflineStatus, offline: boolean) {
  const attention = status.recoveryBlocked || !!status.error;
  return {
    visible: attention || status.pending > 0 || offline,
    attention,
    canRetry: !status.syncing && status.localIssue !== "uncertain" && (status.recoveryBlocked || !!status.localIssue || status.pending > 0),
    canResolve: !status.syncing && status.localIssue === "uncertain",
    // Preserve unreadable files and unresolved outcomes instead of offering a generic discard.
    canDiscard: !status.syncing && !status.recoveryBlocked && !status.localIssue && !!status.error && status.pending > 0,
    showDetails: attention || status.pending > 0,
  };
}
