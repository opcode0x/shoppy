import { createTRPCProxyClient, httpBatchLink, type TRPCClientErrorLike } from "@trpc/client";
import { shoppingTransport } from "../../lib/shoppingTransport";
import type { AppRouter } from "@shoppy/api/src/trpc/router";
import { AuthenticationRequiredError, getActiveSession, isAuthenticationError, type MobileSessionState } from "../../lib/mobileSessionState";

export type AppTrpcClient = ReturnType<typeof createTRPCProxyClient<AppRouter>>;
export type RequestOwner = { access: MobileSessionState; userId: string };

export function trpc(owner?: RequestOwner) {
  const access = owner?.access ?? getActiveSession();
  if (!access || (owner && getActiveSession() !== access)) throw new AuthenticationRequiredError();
  const transport = shoppingTransport(access, owner?.userId);
  return createTRPCProxyClient<AppRouter>({
    links: [httpBatchLink({
      url: `${transport.server}/trpc`,
      headers: { Cookie: transport.cookie },
      fetch: transport.fetch,
    })],
  });
}

export function resetTrpcClient() { /* Each call captures its own server/account credential. */ }

export function trpcErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function isNetworkError(error: unknown) {
  const typed = error as TRPCClientErrorLike<AppRouter> | undefined;
  return !isAuthenticationError(error) && !typed?.data?.httpStatus && /network|fetch|abort|connection/i.test(error instanceof Error ? error.message : "");
}

export function isNotFoundError(error: unknown) {
  return (error as TRPCClientErrorLike<AppRouter> | undefined)?.data?.code === "NOT_FOUND";
}
