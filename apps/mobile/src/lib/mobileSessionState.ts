/** Local identity is a cache selector, never a credential or permission to sync. */
export type LocalIdentity = { id: string; email: string; name: string };
export type VerifiedSession = { user: LocalIdentity; session: { expiresAt: Date | string } };
export type IdentityStorage = { read(): Promise<string | null>; write(value: string): Promise<void> };
export class AuthenticationRequiredError extends Error {
  readonly authenticationRequired = true;
  readonly definitelyNotSent = true;
  constructor() { super("Sign in again to sync your saved changes."); }
}
export class ConnectionRequiredError extends Error {
  readonly networkFailure = true;
  readonly definitelyNotSent = true;
  constructor() { super("Connect to sync your saved changes."); }
}
export function isAuthenticationError(error: unknown): boolean {
  const value = error as { authenticationRequired?: boolean; cause?: unknown; data?: { httpStatus?: number } } | undefined;
  return !!value && (value.authenticationRequired === true || value.data?.httpStatus === 401 || (!!value.cause && value.cause !== error && isAuthenticationError(value.cause)));
}
export function isConfirmedAuthenticationError(error: unknown): boolean {
  const value = error as { authenticationRequired?: boolean; definitelyNotSent?: boolean; cause?: unknown; data?: { httpStatus?: number } } | undefined;
  return !!value && ((value.authenticationRequired === true && value.definitelyNotSent === true) || value.data?.httpStatus === 401 || (!!value.cause && value.cause !== error && isConfirmedAuthenticationError(value.cause)));
}

/** Migrate only historical local identity, never an expired credential, from Expo's prior session cache. */
export async function readLocalIdentity(read: (key: string) => Promise<string | null>, prefix: string) {
  const saved = await read(`${prefix}_local_identity`);
  if (saved !== null) return saved; // Includes an explicit sign-out tombstone.
  try {
    const previous = JSON.parse(await read(`${prefix}_session_data`) ?? "null");
    const user = previous?.user;
    return user ? JSON.stringify({ id: user.id, email: user.email, name: user.name, sessionExpiresAt: previous.session?.expiresAt }) : null;
  } catch { return null; }
}
export type MobileSessionSnapshot = { ready: boolean; identity: LocalIdentity | null; authenticated: boolean; authenticationRequired: boolean; connectionUnavailable: boolean };

export class MobileSessionState {
  private state: MobileSessionSnapshot = { ready: false, identity: null, authenticated: false, authenticationRequired: false, connectionUnavailable: false };
  private credential: { cookie: string; expiresAt: number; userId: string } | null = null;
  private listeners = new Set<() => void>();
  private epoch = 0;
  private cachedExpiry: number | null = null;
  private disposed = false;
  private signedOut = false;
  private writes: Promise<unknown> = Promise.resolve();
  constructor(readonly server: string, private storage: IdentityStorage) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.state;
  private update(patch: Partial<MobileSessionSnapshot>) { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener(); }
  private save(identity: LocalIdentity | null, expiry = this.cachedExpiry) {
    const value = identity ? { ...identity, sessionExpiresAt: expiry === null ? null : new Date(expiry).toISOString() } : { signedOut: true };
    const task = this.writes.then(() => this.storage.write(JSON.stringify(value)));
    this.writes = task.catch(() => {});
    return task;
  }
  async load() {
    if (this.state.ready) return;
    const epoch = this.epoch;
    let identity: LocalIdentity | null = null;
    let signedOut = false;
    let cachedExpiry: number | null = null;
    try {
      const value = JSON.parse(await this.storage.read() ?? "null");
      signedOut = value?.signedOut === true;
      const expiry = value?.sessionExpiresAt ? new Date(value.sessionExpiresAt).getTime() : NaN;
      cachedExpiry = Number.isFinite(expiry) ? expiry : null;
      if (value && typeof value.id === "string" && value.id && typeof value.email === "string" && typeof value.name === "string") identity = { id: value.id, email: value.email, name: value.name };
    } catch { /* An unreadable identity must never select another account's data. */ }
    if (!this.disposed && epoch === this.epoch && !this.state.ready) {
      this.signedOut = signedOut;
      this.cachedExpiry = cachedExpiry;
      if (identity) await this.save(identity).catch(() => {});
      if (!this.disposed && epoch === this.epoch && !this.state.ready) this.update({ ready: true, identity, authenticationRequired: !!identity && this.cachedExpiry !== null && this.cachedExpiry <= Date.now() });
    }
  }
  /** Cancels older checks before sign-in, logout, server changes, or disposal. */
  suspend() { this.epoch++; this.credential = null; this.update({ authenticated: false, authenticationRequired: true }); }
  beginSignIn() { this.suspend(); }
  allowSignIn() { this.signedOut = false; }
  activate() { this.disposed = false; this.epoch++; }
  expiresIn() { return this.credential ? Math.max(0, this.credential.expiresAt - Date.now()) : 0; }
  requireAuthentication() { this.credential = null; this.update({ authenticated: false, authenticationRequired: true, connectionUnavailable: false }); }
  connectionFailed() { this.update({ connectionUnavailable: true }); }
  dispose() { this.disposed = true; this.suspend(); }
  matchesIdentity(userId: string) { return !this.disposed && this.state.identity?.id === userId; }
  canSend(userId = this.state.identity?.id) {
    return !this.disposed && !!userId && this.state.identity?.id === userId && !!this.credential && this.credential.userId === userId && this.credential.expiresAt > Date.now();
  }
  capture(userId = this.state.identity?.id) {
    if (!this.canSend(userId)) {
      const expired = this.cachedExpiry !== null && this.cachedExpiry <= Date.now();
      if (this.disposed || !userId || !this.matchesIdentity(userId) || this.signedOut || this.state.authenticationRequired || expired) {
        if (!this.disposed && this.matchesIdentity(userId!)) this.requireAuthentication();
        throw new AuthenticationRequiredError();
      }
      this.connectionFailed();
      throw new ConnectionRequiredError();
    }
    const cookie = this.credential!.cookie;
    const epoch = this.epoch;
    return { cookie, reject: () => { if (this.credential?.cookie === cookie && this.state.identity?.id === userId) this.requireAuthentication(); }, assertCurrent: () => {
      if (epoch !== this.epoch || !this.canSend(userId)) throw new AuthenticationRequiredError();
    } };
  }
  async check(fetchSession: () => Promise<{ data: VerifiedSession | null; cookie: string; error?: unknown }>, expectedUserId?: string) {
    const epoch = this.epoch;
    if (this.signedOut || this.disposed) return;
    let result: Awaited<ReturnType<typeof fetchSession>>;
    try { result = await fetchSession(); }
    catch { if (!this.disposed && epoch === this.epoch) this.connectionFailed(); return; }
    if (this.disposed || epoch !== this.epoch) return;
    if (result.error) {
      if (isAuthenticationError(result.error) || (result.error as { status?: number }).status === 401) this.requireAuthentication();
      else this.connectionFailed();
      return; // Connectivity/server errors do not erase local identity or become a logout.
    }
    const data = result.data;
    const expiry = data ? new Date(data.session.expiresAt).getTime() : 0;
    if (!data || !result.cookie || !Number.isFinite(expiry) || expiry <= Date.now()) { this.requireAuthentication(); return; }
    const identity = { id: data.user.id, email: data.user.email, name: data.user.name };
    const expected = expectedUserId ?? this.state.identity?.id;
    if (expected && identity.id !== expected) { this.requireAuthentication(); return; }
    // Stop access to the old account before persisting/selecting a different one.
    if (this.state.identity?.id !== identity.id) this.requireAuthentication();
    if (this.state.identity?.id !== identity.id || this.state.identity.email !== identity.email || this.state.identity.name !== identity.name || this.cachedExpiry !== expiry)
      await this.save(identity, expiry);
    if (this.disposed || epoch !== this.epoch) return;
    this.cachedExpiry = expiry;
    this.credential = { cookie: result.cookie, expiresAt: expiry, userId: identity.id };
    this.update({ ready: true, identity, authenticated: true, authenticationRequired: false, connectionUnavailable: false });
  }
  async forget() {
    this.suspend();
    this.signedOut = true;
    await this.save(null);
    this.update({ identity: null, ready: true });
  }
}

let active: MobileSessionState | null = null;
export function setActiveSession(value: MobileSessionState | null) { active = value; }
export function getActiveSession() { return active; }
