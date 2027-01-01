import assert from "node:assert/strict";
import test from "node:test";
import i18next from "i18next";
import { syncBannerState } from "./syncBannerState.js";
import { resources } from "../i18n/resources.js";
import { offlineErrorKey, type OfflineStatus } from "./offlineQueueStore.js";

test("online recovery with no known pending count exposes details and retry, and cannot discard the unreadable file", () => {
  const state = syncBannerState({ pending: 0, syncing: false, recoveryBlocked: true, localIssue: null, uncertainChange: null, error: "sync.recoveryError" }, false);
  assert.deepEqual(state, { visible: true, attention: true, canRetry: true, canResolve: false, canDiscard: false, showDetails: true });
});

test("ordinary sync errors retain retry/discard while a healthy online empty queue has no banner", () => {
  const status = { pending: 1, syncing: false, recoveryBlocked: false, localIssue: null, uncertainChange: null, error: "Access removed" };
  assert.deepEqual(syncBannerState(status, false), { visible: true, attention: true, canRetry: true, canResolve: false, canDiscard: true, showDetails: true });
  assert.equal(syncBannerState({ ...status, pending: 0, error: null }, false).visible, false);
  assert.equal(syncBannerState({ ...status, pending: 0, error: null }, true).visible, true);
});

test("recovery guidance resolves in both supported languages without falling back to an internal error key", async () => {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, fallbackLng: false });
  for (const lng of ["en", "ru"]) {
    await i18n.changeLanguage(lng);
    for (const key of ["sync.recoveryError", "sync.storageError", "sync.uncertainError", "sync.backgroundError"]) {
      assert.equal(i18n.exists(key), true);
      const message = i18n.t(key);
      assert.notEqual(message, key);
      assert.ok(message.length > 70);
    }
    for (const key of ["sync.keepServer", "sync.sendAgain", "sync.keepServerConfirm", "sync.sendAgainConfirm", "sync.uncertainContext", "sync.unknownList"]) {
      assert.equal(i18n.exists(key), true);
    }
    for (const procedure of ["addItem", "updateItem", "deleteItem", "deleteArchived", "archiveItem", "archiveCompleted", "restoreItem"]) {
      assert.equal(i18n.exists(`sync.operation.${procedure}`), true);
    }
  }
});

test("acknowledgement storage failure offers persistence Retry, while uncertainty requires reconciliation", () => {
  const status: OfflineStatus = { pending: 1, syncing: false, recoveryBlocked: false, localIssue: "storage", uncertainChange: null, error: "sync.storageError" };
  assert.equal(offlineErrorKey(status), "sync.storageError");
  assert.deepEqual(syncBannerState(status, false), { visible: true, attention: true, canRetry: true, canResolve: false, canDiscard: false, showDetails: true });
  const uncertain: OfflineStatus = { ...status, localIssue: "uncertain", error: "sync.uncertainError" };
  assert.equal(offlineErrorKey(uncertain), "sync.uncertainError");
  assert.deepEqual(syncBannerState(uncertain, false), { visible: true, attention: true, canRetry: false, canResolve: true, canDiscard: false, showDetails: true });
  const syncing = syncBannerState({ ...uncertain, syncing: true }, false);
  assert.equal(syncing.canRetry, false);
  assert.equal(syncing.canResolve, false);
  assert.equal(syncing.canDiscard, false);
});


test("authentication-needed status is visible even online with no pending edits, and cannot retry or discard protected work", async () => {
  const status: OfflineStatus = { pending: 0, syncing: false, recoveryBlocked: false, localIssue: null, uncertainChange: null, error: null };
  assert.deepEqual(syncBannerState({ ...status, authenticationRequired: true }, false), { visible: true, attention: true, canRetry: false, canResolve: false, canDiscard: false, showDetails: true });
  const uncertain = syncBannerState({ ...status, pending: 1, authenticationRequired: true, localIssue: "uncertain", error: "sync.uncertainError" }, true);
  assert.equal(uncertain.canResolve, false);
  assert.equal(uncertain.canDiscard, false);
  assert.equal(syncBannerState({ ...status, pending: 1, authenticationRequired: false }, false).canRetry, true);
  const i18n = i18next.createInstance();
  await i18n.init({ resources, fallbackLng: false });
  for (const lng of ["en", "ru"]) {
    await i18n.changeLanguage(lng);
    for (const key of ["sync.authRequired", "sync.authMessage", "signin.resumeHint", "signin.continueOffline", "signin.verifyError", "signin.authBusy", "sync.noSavedLists", "sync.noSavedItems"]) {
      assert.equal(i18n.exists(key), true);
      assert.notEqual(i18n.t(key), key);
    }
  }
});
