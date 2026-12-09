/** Keep post-authentication navigation on this app, including unusual URL input. */
export function safeReturnPath(value: string | null, origin: string): string {
  if (
    !value?.startsWith("/") ||
    value.startsWith("//") ||
    /[\u0000-\u001f\u007f\\]/.test(value)
  )
    return "/";
  try {
    const destination = new URL(value, origin);
    return destination.origin === origin
      ? `${destination.pathname}${destination.search}${destination.hash}`
      : "/";
  } catch {
    return "/";
  }
}
