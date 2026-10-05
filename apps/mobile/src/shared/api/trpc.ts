import { createTRPCProxyClient, httpBatchLink, type TRPCClientErrorLike } from "@trpc/client";
import type { AppRouter } from "@shoppy/api/src/trpc/router";
import { authClient, baseURL } from "../../lib/api";

export type AppTrpcClient = ReturnType<typeof createTRPCProxyClient<AppRouter>>;

let client: AppTrpcClient | null = null;

export function trpc() {
  if (!client) {
    client = createTRPCProxyClient<AppRouter>({
      links: [httpBatchLink({
        url: `${baseURL}/trpc`,
        async headers() {
          const cookie = await authClient.getCookie();
          return cookie ? { Cookie: cookie } : {};
        },
      })],
    });
  }
  return client;
}

export function resetTrpcClient() { client = null; }

export function trpcErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function isNetworkError(error: unknown) {
  const typed = error as TRPCClientErrorLike<AppRouter> | undefined;
  return !typed?.data?.httpStatus && /network|fetch|abort|connection/i.test(error instanceof Error ? error.message : "");
}

export function isNotFoundError(error: unknown) {
  return (error as TRPCClientErrorLike<AppRouter> | undefined)?.data?.code === "NOT_FOUND";
}
