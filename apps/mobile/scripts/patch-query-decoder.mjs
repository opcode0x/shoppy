import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const original = "const decodeComponent = require('decode-uri-component');";
const adapted = "const decoderModule = require('decode-uri-component');\nconst decodeComponent = decoderModule.default ?? decoderModule;";

// Router 57 needs query-string's CommonJS namespace. Its decoder must use the patched ESM release.
// Keep this backport local to mobile installation; server/web filtered installs do not run it.
export function patchQueryDecoder(routerManifest = require.resolve("expo-router/package.json")) {
  const router = JSON.parse(readFileSync(routerManifest, "utf8"));
  if (router.version !== "57.0.32") throw new Error("Review the mobile query decoder backport before changing Expo Router versions");
  const routerRequire = createRequire(routerManifest);
  const queryPath = routerRequire.resolve("query-string");
  const queryManifest = JSON.parse(readFileSync(join(dirname(queryPath), "package.json"), "utf8"));
  const queryRequire = createRequire(queryPath);
  const decoderPath = queryRequire.resolve("decode-uri-component");
  const decoderManifest = JSON.parse(readFileSync(join(dirname(decoderPath), "package.json"), "utf8"));
  if (queryManifest.version !== "7.1.3" || decoderManifest.version !== "0.5.1") {
    throw new Error("Review the mobile query decoder backport before changing query-string or decode-uri-component versions");
  }
  const source = readFileSync(queryPath, "utf8");
  if (source.includes(adapted)) return;
  if (!source.includes(original)) throw new Error("Unexpected query-string decoder import; refusing to apply an unverified backport");
  writeFileSync(queryPath, source.replace(original, adapted));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) patchQueryDecoder();
