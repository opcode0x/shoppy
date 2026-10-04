import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import { apiKey } from "@better-auth/api-key";
import { expo } from "@better-auth/expo";
import { sqlite } from "./db.js";

const primaryURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const extraOrigins = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").map((origin) => origin.trim()).filter(Boolean) ?? [];
const allowedHosts = [...new Set([primaryURL, ...extraOrigins].map((origin) => new URL(origin).host))];

export const auth = betterAuth({
  database: sqlite,
  baseURL: { allowedHosts, protocol: "auto" },
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: ["shoppy://", ...extraOrigins, ...(process.env.NODE_ENV === "development" ? ["exp://", "exp://**"] : [])],
  emailAndPassword: { enabled: true },
  // Cloudflare supplies the public scheme. Keep the local HTTP origin usable for Expo Go.
  advanced: { trustedProxyHeaders: true, ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  rateLimit: { enabled: true },
  plugins: [bearer(), expo(), apiKey({
    defaultPrefix: "shoppy_",
    requireName: true,
    maximumNameLength: 80,
    keyExpiration: { defaultExpiresIn: 60 * 60 * 24 * 90, minExpiresIn: 1, maxExpiresIn: 365 },
    rateLimit: { enabled: true, timeWindow: 60 * 60 * 1000, maxRequests: 1000 },
  })],
});
