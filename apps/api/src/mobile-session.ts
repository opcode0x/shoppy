import { createAuthMiddleware } from "better-auth/api";
import type { BetterAuthOptions } from "better-auth";

export const webSessionSeconds = 7 * 24 * 60 * 60;
export const mobileSessionSeconds = 90 * 24 * 60 * 60;
const mobileLogin = (path: string | undefined, headers: Headers | undefined) =>
  path === "/sign-in/email" && headers?.get("x-shoppy-client") === "mobile";

/** A client can choose a policy only when proving its password, never when presenting an existing session. */
export const mobileSessionPolicy = {
  session: {
    expiresIn: webSessionSeconds,
    updateAge: 24 * 60 * 60,
    additionalFields: { mobileSession: { type: "boolean", defaultValue: false, input: false } },
  },
  databaseHooks: {
    session: { create: { before: async (session, ctx) => {
      const mobile = mobileLogin(ctx?.path, ctx?.headers);
      return { data: { ...session, mobileSession: mobile, ...(mobile ? { expiresAt: new Date(Date.now() + mobileSessionSeconds * 1000) } : {}) } };
    } } },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      let mobile = mobileLogin(ctx.path, ctx.headers);
      if (ctx.path !== "/sign-in/email") {
        // Read a verified signed cookie and the authoritative server row before choosing a lifetime.
        // In particular a client header/body cannot promote a web, revoked, or expired session.
        const token = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
        const saved = token ? await ctx.context.internalAdapter.findSession(token) : null;
        mobile = saved?.session.mobileSession === true && saved.session.expiresAt.getTime() > Date.now();
      }
      if (mobile) return { context: { context: { sessionConfig: { ...ctx.context.sessionConfig, expiresIn: mobileSessionSeconds } } } };
    }),
  },
} satisfies Pick<BetterAuthOptions, "session" | "databaseHooks" | "hooks">;
