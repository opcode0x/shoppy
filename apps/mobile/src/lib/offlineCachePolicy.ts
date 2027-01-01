import type { Query } from "@tanstack/react-query";
export const offlineCachePolicy = {
  // Credential expiry must not delete local shopping data on an offline startup.
  maxAge: Infinity,
  buster: "shoppy-offline-v1",
  dehydrateOptions: {
    shouldDehydrateQuery: (query: Query) => query.state.data !== undefined && ["lists", "items", "invitations", "sharing"].includes(String(query.queryKey[0])),
  },
};
