#!/usr/bin/env node
import { pathToFileURL } from "node:url";

export async function smokeWeb(baseURL, { oauth = false, fetcher = fetch } = {}) {
  const base = new URL(baseURL);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash || base.pathname !== "/") throw new Error("Supply an HTTP(S) origin without credentials, path, query, or fragment.");
  const checks = [];
  const get = async (path, status, validate = () => true) => {
    const url = new URL(path, base);
    if (url.origin !== base.origin) throw new Error("Cross-origin smoke request refused.");
    const response = await fetcher(url, { method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (response.status !== status || !await validate(response.clone())) throw new Error(`Check failed: ${url.pathname} (expected ${status}, received ${response.status})`);
    checks.push({ path: url.pathname, status: response.status });
    return response;
  };
  const page = await get("/sign-in", 200, (response) => response.headers.get("content-type")?.includes("text/html"));
  const html = await page.text();
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)].map((match) => new URL(match[1], base)).filter((url) => url.origin === base.origin && url.pathname.startsWith("/_next/"));
  if (!assets.length) throw new Error("No same-origin Next.js assets were found.");
  for (const asset of new Set(assets.map((url) => url.pathname + url.search))) await get(asset, 200);
  await get("/health", 200, async (response) => (await response.json()).ok === true);
  await get("/api/lists", 401);
  await get("/api/events", 401);
  await get("/api/auth/get-session", 200, async (response) => await response.json() === null);
  await get("/mcp", 405, (response) => response.headers.get("allow")?.split(/,\s*/).includes("POST"));
  if (oauth) await get("/.well-known/oauth-protected-resource", 200, async (response) => !!(await response.json()).resource);
  return { ok: true, origin: base.origin, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: node smoke-web.mjs --base-url http://localhost:3002 [--oauth]");
  } else {
    const index = args.indexOf("--base-url");
    const unexpected = args.filter((arg, position) => arg !== "--base-url" && arg !== "--oauth" && position !== index + 1);
    try {
      if (index < 0 || !args[index + 1] || unexpected.length) throw new Error("Use --base-url with an explicit target origin; --oauth is optional.");
      console.log(JSON.stringify(await smokeWeb(args[index + 1], { oauth: args.includes("--oauth") }), null, 2));
    } catch (error) {
      console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Smoke check failed" }));
      process.exitCode = 1;
    }
  }
}
