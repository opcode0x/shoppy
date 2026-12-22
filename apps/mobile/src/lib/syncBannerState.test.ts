import assert from "node:assert/strict";
import test from "node:test";
import i18next from "i18next";
import { syncBannerState } from "./syncBannerState.js";
import { resources } from "../i18n/resources.js";

test("online recovery with no known pending count exposes details and retry, and cannot discard the unreadable file", () => {
  const state = syncBannerState({ pending: 0, syncing: false, recoveryBlocked: true, error: "sync.recoveryError" }, false);
  assert.deepEqual(state, { visible: true, attention: true, canRetry: true, canDiscard: false, showDetails: true });
});

test("ordinary sync errors retain retry/discard while a healthy online empty queue has no banner", () => {
  const status = { pending: 1, syncing: false, recoveryBlocked: false, error: "Access removed" };
  assert.deepEqual(syncBannerState(status, false), { visible: true, attention: true, canRetry: true, canDiscard: true, showDetails: true });
  assert.equal(syncBannerState({ ...status, pending: 0, error: null }, false).visible, false);
  assert.equal(syncBannerState({ ...status, pending: 0, error: null }, true).visible, true);
});

test("recovery guidance resolves in both supported languages without falling back to an internal error key", async () => {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, fallbackLng: false });
  for (const lng of ["en", "ru"]) {
    await i18n.changeLanguage(lng);
    assert.equal(i18n.exists("sync.recoveryError"), true);
    const message = i18n.t("sync.recoveryError");
    assert.notEqual(message, "sync.recoveryError");
    assert.ok(message.length > 100);
  }
});
