import assert from "node:assert/strict";
import test from "node:test";
import { offlineScope } from "./offlineScope.js";

test("ordinary existing server/account paths retain compatibility and isolate accounts and servers", () => {
  const scope = offlineScope("https://a.example.test", "alice");
  assert.equal(scope.queue, `${encodeURIComponent("alice|https://a.example.test")}-queue.json`);
  assert.notEqual(scope.queue, offlineScope("https://b.example.test", "alice").queue);
  assert.notEqual(scope.queue, offlineScope("https://a.example.test", "bob").queue);
  assert.equal(scope.legacyQueue, null);
});

test("long server and account namespaces never alias at the former truncation boundary", () => {
  const common = `https://${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}`;
  const first = offlineScope(`${common}.first.test`, "alice");
  const second = offlineScope(`${common}.second.test`, "alice");
  assert.equal(first.legacyQueue, second.legacyQueue); // Demonstrates the old collision.
  assert.notEqual(first.queue, second.queue);
  assert.notEqual(first.cache, second.cache);
  assert.notEqual(first.key, second.key);
  assert.ok(first.queue.split("/").every((component) => component.length <= 180));
  assert.notEqual(offlineScope("https://a.test", "x".repeat(190) + "a").queue, offlineScope("https://a.test", "x".repeat(190) + "b").queue);
});
