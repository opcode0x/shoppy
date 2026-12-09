import assert from "node:assert/strict";
import test from "node:test";
import { smokeWeb } from "./smoke-web.mjs";

test("smoke checks are anonymous GETs and never follow third-party assets", async () => {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push(url.pathname);
    assert.equal(url.origin, "https://shoppy.example.test");
    assert.equal(options.method, "GET"); assert.equal(options.redirect, "manual"); assert.equal(options.headers, undefined);
    if (url.pathname === "/sign-in") return new Response('<html><script src="/_next/app.js"></script><link href="/_next/app.css"/><script src="https://third-party.example/ignored.js"></script></html>', { headers: { "content-type": "text/html" } });
    if (url.pathname.startsWith("/_next/")) return new Response("asset");
    if (url.pathname === "/health") return Response.json({ ok: true });
    if (["/api/lists", "/api/events"].includes(url.pathname)) return Response.json({ error: "Sign in required" }, { status: 401 });
    if (url.pathname === "/api/auth/get-session") return Response.json(null);
    if (url.pathname === "/mcp") return new Response(null, { status: 405, headers: { allow: "POST" } });
    if (url.pathname.startsWith("/.well-known/")) return Response.json({ resource: "https://shoppy.example.test/mcp" });
    throw new Error("Unexpected request");
  };
  assert.equal((await smokeWeb("https://shoppy.example.test", { oauth: true, fetcher })).ok, true);
  assert.equal(requests.length, 9);
});

test("smoke checks fail on exposed shopping data or an unsafe target", async () => {
  await assert.rejects(() => smokeWeb("https://user:password@shoppy.example.test"), /without credentials/);
  const fetcher = async (url) => url.pathname === "/sign-in" ? new Response('<script src="/_next/app.js"></script>', { headers: { "content-type": "text/html" } }) : url.pathname === "/health" ? Response.json({ ok: true }) : new Response("public data");
  await assert.rejects(() => smokeWeb("https://shoppy.example.test", { fetcher }), /api\/lists/);
});
