"use client";
import { createAuthClient } from "better-auth/react";
import { apiKeyClient } from "@better-auth/api-key/client";

// Better Auth uses same-origin, HttpOnly session cookies. No tokens in browser storage.
export const auth = createAuthClient({ plugins: [apiKeyClient()] });
