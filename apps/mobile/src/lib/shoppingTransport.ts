import { AuthenticationRequiredError, type MobileSessionState } from "./mobileSessionState";

/** Each request keeps the verified account, server and cookie it started with. */
export function shoppingTransport(access: MobileSessionState, userId?: string, fetcher: typeof fetch = fetch) {
  const credential = access.capture(userId);
  return {
    server: access.server,
    cookie: credential.cookie,
    fetch: (async (input, init) => {
      credential.assertCurrent();
      const response = await fetcher(input, init);
      if (response.status === 401) {
        credential.reject();
        // API authentication rejects before invoking a shopping procedure.
        throw new AuthenticationRequiredError();
      }
      // A sent request can have applied. A transition after send is ambiguous.
      try { credential.assertCurrent(); }
      catch { throw new Error("Account changed while a request was in progress"); }
      return response;
    }) as typeof fetch,
  };
}
