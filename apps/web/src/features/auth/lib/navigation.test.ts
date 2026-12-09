import assert from "node:assert/strict";
import test from "node:test";
import { safeReturnPath } from "./navigation";

test("post-sign-in navigation preserves app routes and rejects external destinations", () => {
  const origin = "https://shoppy.example.test";
  for (const path of [
    "/",
    "/account",
    "/lists/list-123",
    "/invite/abc?server=test",
  ])
    assert.equal(safeReturnPath(path, origin), path);
  for (const path of [
    null,
    "https://attacker.test",
    "//attacker.test",
    "/\\attacker.test",
    "/\n/attacker.test",
    "/\t/attacker.test",
    "javascript:alert(1)",
  ])
    assert.equal(safeReturnPath(path, origin), "/");
});
