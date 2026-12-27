import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { patchQueryDecoder } from "../../scripts/patch-query-decoder.mjs";

const mobileRequire = createRequire(resolve("package.json"));
const routerRequire = createRequire(mobileRequire.resolve("expo-router/package.json"));
const query = routerRequire("query-string") as {
  parse: (value: string) => Record<string, unknown>;
  stringify: (value: Record<string, unknown>, options?: { sort: boolean }) => string;
};

test("Router 57's CommonJS query namespace decodes multilingual links, repeated values and nested return URLs", () => {
  const values = { q: "Молоко & bread", tag: ["one", "two"], flag: null, empty: "", returnTo: "/lists/list-1?filter=a+b" };
  const serialized = query.stringify(values, { sort: false });
  assert.ok(serialized.includes("tag=one&tag=two"));
  assert.ok(serialized.includes("returnTo=%2Flists%2Flist-1%3Ffilter%3Da%2Bb"));
  assert.deepEqual({ ...query.parse(serialized) }, values);
  assert.deepEqual({ ...query.parse("space=a+b&encoded=%25%2F&flag&empty=") }, { space: "a b", encoded: "%/", flag: null, empty: "" });
});

test("the patched decoder preserves malformed percent runs without failing navigation", { timeout: 5000 }, () => {
  assert.equal(query.parse("q=%C2").q, "\uFFFD");
  assert.equal(typeof query.parse("q=%E0%A4%A").q, "string");
  const malformed = "%C0%AF".repeat(10_000);
  assert.equal(query.parse(`q=${malformed}`).q, malformed);
});

function fixture() {
  const base = resolve("dist/query-decoder-fixtures");
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, "case-"));
  const router = join(directory, "package.json");
  const queryDirectory = join(directory, "node_modules/query-string");
  const decoderDirectory = join(queryDirectory, "node_modules/decode-uri-component");
  mkdirSync(decoderDirectory, { recursive: true });
  writeFileSync(router, JSON.stringify({ version: "57.0.32" }));
  writeFileSync(join(queryDirectory, "package.json"), JSON.stringify({ version: "7.1.3", main: "index.js" }));
  writeFileSync(join(decoderDirectory, "package.json"), JSON.stringify({ version: "0.5.1", main: "index.js" }));
  writeFileSync(join(decoderDirectory, "index.js"), "module.exports = { default: value => value };\n");
  const queryPath = join(queryDirectory, "index.js");
  writeFileSync(queryPath, "const decodeComponent = require('decode-uri-component');\nmodule.exports = { parse: value => decodeComponent(value) };\n");
  return { directory, router, queryDirectory, decoderDirectory, queryPath };
}

test("the install backport is idempotent and keeps Router's callable query API", () => {
  const files = fixture();
  try {
    patchQueryDecoder(files.router);
    const first = readFileSync(files.queryPath, "utf8");
    patchQueryDecoder(files.router);
    assert.equal(readFileSync(files.queryPath, "utf8"), first);
    assert.equal(createRequire(files.router)("query-string").parse("value"), "value");
  } finally { rmSync(files.directory, { recursive: true, force: true }); }
});

for (const changed of ["router", "query", "decoder", "source"] as const) {
  test(`the install backport refuses an unreviewed ${changed} instead of silently patching it`, () => {
    const files = fixture();
    try {
      if (changed === "router") writeFileSync(files.router, JSON.stringify({ version: "58.0.35" }));
      if (changed === "query") writeFileSync(join(files.queryDirectory, "package.json"), JSON.stringify({ version: "7.1.4", main: "index.js" }));
      if (changed === "decoder") writeFileSync(join(files.decoderDirectory, "package.json"), JSON.stringify({ version: "0.2.2", main: "index.js" }));
      if (changed === "source") writeFileSync(files.queryPath, "module.exports = {};\n");
      const before = readFileSync(files.queryPath, "utf8");
      assert.throws(() => patchQueryDecoder(files.router), /Review|Unexpected/);
      assert.equal(readFileSync(files.queryPath, "utf8"), before);
    } finally { rmSync(files.directory, { recursive: true, force: true }); }
  });
}
