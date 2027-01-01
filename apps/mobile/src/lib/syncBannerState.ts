import type { OfflineStatus } from "./offlineQueueStore";

export function syncBannerState(status: OfflineStatus & { authenticationRequired?: boolean }, offline: boolean) {
  const attention = status.recoveryBlocked || !!status.error || !!status.authenticationRequired;
  return {
    visible: attention || status.pending > 0 || offline,
    attention,
    canRetry: !status.authenticationRequired && !status.syncing && status.localIssue !== "uncertain" && (status.recoveryBlocked || !!status.localIssue || status.pending > 0),
    canResolve: !status.authenticationRequired && !status.syncing && status.localIssue === "uncertain",
    // Preserve unreadable files and unresolved outcomes instead of offering a generic discard.
    canDiscard: !status.authenticationRequired && !status.syncing && !status.recoveryBlocked && !status.localIssue && !!status.error && status.pending > 0,
    showDetails: attention || status.pending > 0,
  };
}
