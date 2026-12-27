/** Keep existing short paths while retaining the complete server/account namespace for long ones. */
export function offlineScope(server: string, userId: string) {
  const encoded = encodeURIComponent(`${userId}|${server}`);
  if (encoded.length <= 180) return { directory: "", cache: `${encoded}-cache.json`, queue: `${encoded}-queue.json`, key: encoded, legacyQueue: null };
  // Truncation can alias two servers whose hostnames differ only near the end.
  // Fixed-size directory components avoid both that alias and filesystem filename limits.
  const directory = `scoped/${encoded.match(/.{1,120}/g)!.join("/")}/`;
  return { directory, cache: `${directory}cache.json`, queue: `${directory}queue.json`, key: encoded, legacyQueue: `${encoded.slice(0, 180)}-queue.json` };
}
