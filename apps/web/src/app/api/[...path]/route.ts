import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function proxy(request: NextRequest) {
  // The destination is administrator-controlled, never supplied by a browser.
  const upstream = new URL(
    process.env.SHOPPY_API_URL ?? "http://127.0.0.1:3333",
  );
  upstream.pathname = request.nextUrl.pathname;
  upstream.search = request.nextUrl.search;
  const headers = new Headers();
  for (const name of [
    "accept",
    "content-type",
    "cookie",
    "origin",
    "user-agent",
    "last-event-id",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set(
    "x-forwarded-host",
    request.headers.get("host") ?? request.nextUrl.host,
  );
  headers.set("x-forwarded-proto", request.nextUrl.protocol.slice(0, -1));
  try {
    const response = await fetch(upstream, {
      method: request.method,
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.arrayBuffer(),
    });
    const resultHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "location", "retry-after"]) {
      const value = response.headers.get(name);
      if (value) resultHeaders.set(name, value);
    }
    for (const cookie of response.headers.getSetCookie())
      resultHeaders.append("set-cookie", cookie);
    if (response.headers.get("content-type")?.includes("text/event-stream"))
      resultHeaders.set("X-Accel-Buffering", "no");
    return new Response(response.body, {
      status: response.status,
      headers: resultHeaders,
    });
  } catch {
    return Response.json(
      { error: "The Shoppy server is temporarily unavailable." },
      { status: 502 },
    );
  }
}
export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as HEAD,
};
