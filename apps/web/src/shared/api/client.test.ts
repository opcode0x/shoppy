import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "../../app/api/[...path]/route";

// Exercise the real network boundary, including cookies, CSRF origin, and streaming.
test("same-origin API proxy preserves sessions and the browser origin", async () => {
  const server = createServer((req, res) => {
    assert.equal(req.url, "/api/auth/sign-in/email?test=1");
    assert.equal(req.headers.origin, "https://shoppy.example.test");
    assert.equal(req.headers["x-forwarded-host"], "shoppy.example.test");
    assert.equal(req.headers["x-forwarded-proto"], "https");
    assert.equal(req.headers.cookie, "session=existing");
    assert.equal(req.headers.authorization, undefined);
    res.setHeader("Set-Cookie", [
      "session=new; HttpOnly; Secure; SameSite=Lax",
      "preference=one; SameSite=Lax",
    ]);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  process.env.SHOPPY_API_URL = `http://127.0.0.1:${address.port}`;
  try {
    const response = await POST(
      new NextRequest("https://0.0.0.0:3002/api/auth/sign-in/email?test=1", {
        method: "POST",
        headers: {
          host: "shoppy.example.test",
          origin: "https://shoppy.example.test",
          cookie: "session=existing",
          authorization: "Bearer should-not-forward",
          "x-forwarded-host": "attacker.test",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email: "test@example.test",
          password: "test",
        }),
      }),
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.getSetCookie().length, 2);
    assert.deepEqual(await response.json(), { ok: true });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    delete process.env.SHOPPY_API_URL;
  }
});

test("API proxy returns a useful error when the fixed upstream is unavailable", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Unavailable");
  };
  try {
    const response = await GET(
      new NextRequest("https://shoppy.example.test/api/lists"),
    );
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /temporarily unavailable/);
  } finally {
    globalThis.fetch = original;
  }
});
