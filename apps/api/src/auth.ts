import { betterAuth } from "better-auth";
import { bearer, jwt } from "better-auth/plugins";
import { apiKey } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { expo } from "@better-auth/expo";
import { postgres, sqlite } from "./db.js";
import { mobileSessionPolicy } from "./mobile-session.js";

const primaryURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
export const mcpResource = process.env.SHOPPY_MCP_RESOURCE ?? new URL("/mcp", primaryURL).href;
export const mcpOAuthEnabled = Boolean(process.env.SHOPPY_MCP_RESOURCE) || ["localhost", "127.0.0.1", "[::1]"].includes(new URL(primaryURL).hostname);
const extraOrigins = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").map((origin) => origin.trim()).filter(Boolean) ?? [];
const allowedHosts = [...new Set([primaryURL, ...extraOrigins].map((origin) => new URL(origin).host))];

export const auth = betterAuth({
  ...mobileSessionPolicy,
  database: postgres ?? sqlite!,
  baseURL: { allowedHosts, protocol: "auto" },
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: ["shoppy://", ...extraOrigins, ...(process.env.NODE_ENV === "development" ? ["exp://", "exp://**"] : [])],
  emailAndPassword: { enabled: true },
  // Honor the forwarded scheme from a reverse proxy while allowing local Expo Go connections.
  advanced: { trustedProxyHeaders: true, ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  rateLimit: { enabled: true },
  plugins: [bearer(), expo(), ...(mcpOAuthEnabled ? [jwt(), mcp({
    loginPage: "/oauth/sign-in",
    consentPage: "/oauth/consent",
    resource: mcpResource,
    scopes: ["openid", "profile", "offline_access", "mcp:tools"],
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
  }), cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" })] : []), apiKey({
    defaultPrefix: "shoppy_",
    requireName: true,
    maximumNameLength: 80,
    keyExpiration: { defaultExpiresIn: 60 * 60 * 24 * 90, minExpiresIn: 1, maxExpiresIn: 365 },
    rateLimit: { enabled: true, timeWindow: 60 * 60 * 1000, maxRequests: 1000 },
  })],
});
