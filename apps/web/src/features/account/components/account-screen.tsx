"use client";
import { Button, Input, Textarea, Label } from "@/shared/ui";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  KeyRound,
  Plus,
  Copy,
  Trash2,
  Pencil,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { auth } from "@/features/auth";
import { ChangePassword } from "./change-password";
import { ErrorMessage, Loading, LoadError, Modal } from "@/shared/ui";

type Key = {
  id: string;
  name: string | null;
  start: string | null;
  expiresAt: string | Date | null;
};
export function AccountScreen() {
  const { data: session } = auth.useSession();
  const cache = useQueryClient();
  const [tokenDraftDirty, setTokenDraftDirty] = useState(false);
  const [editing, setEditing] = useState<Key | "new" | null>(null);
  const [revoke, setRevoke] = useState<Key | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const tokenField = useRef<HTMLTextAreaElement>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const query = useQuery({
    queryKey: ["api-keys", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const keys: Key[] = [];
      for (let offset = 0; ; offset += 100) {
        const result = await auth.apiKey.list({
          query: {
            limit: 100,
            offset,
            sortBy: "createdAt",
            sortDirection: "desc",
          },
        });
        if (result.error || !result.data)
          throw new Error(
            result.error?.message ?? "Could not load API tokens.",
          );
        keys.push(...result.data.apiKeys);
        if (!result.data.apiKeys.length || keys.length >= result.data.total)
          return keys;
      }
    },
  });
  const mutation = useMutation({
    mutationFn: async (
      operation: () => Promise<{
        error?: { message?: string } | null;
        data?: unknown;
      }>,
    ) => {
      const result = await operation();
      if (result.error)
        throw new Error(result.error.message ?? "Could not update token.");
      return result.data &&
        typeof result.data === "object" &&
        "key" in result.data &&
        typeof result.data.key === "string"
        ? result.data.key
        : null;
    },
    onSuccess: async (key) => {
      if (key) {
        setCreated(key);
        setCopied(false);
        setCopyError(null);
      }
      setEditing(null);
      setRevoke(null);
      await cache.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  return (
    <div className="max-w-3xl">
      <h1 className="mt-3 mb-10 text-[28px] font-semibold tracking-normal">
        Your account
      </h1>
      <div className="card mb-8 flex items-center gap-5 p-6">
        <span className="rounded-xl bg-soft p-4 text-accent">
          <UserRound size={32} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold">
            {session?.user.name}
          </h2>
          <p className="mt-1 truncate text-sm text-muted">
            {session?.user.email}
          </p>
        </div>
      </div>
      <section className="card mb-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Password & security</h2>
            <p className="mt-2 text-sm text-muted">
              Choose a password you can keep in your password manager.
            </p>
          </div>
          <Button
            variant="outline"

            onClick={() => setChangingPassword(true)}
          >
            Change password
          </Button>
        </div>
        {passwordChanged && (
          <p
            role="status"
            className="mt-4 rounded-xl bg-soft p-3 text-sm text-accent"
          >
            Password updated. Your other devices have been signed out.
          </p>
        )}
      </section>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-6">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <KeyRound size={19} />
              API tokens
            </h2>
            <p className="mt-2 text-sm text-muted">
              Connect Shoppy to your favorite tools.
            </p>
          </div>
          <Button
            variant="outline"

            onClick={() => {
              mutation.reset();
              setTokenDraftDirty(false);
              setEditing("new");
            }}
          >
            <Plus size={17} />
            New token
          </Button>
        </div>
        <ErrorMessage error={editing || revoke ? null : mutation.error} />
        {query.isPending ? (
          <Loading label="Loading tokens…" />
        ) : query.error && !query.data ? (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data?.length ? (
          <div className="divide-y divide-line">
            {query.data.map((key) => (
              <div key={key.id} className="flex items-center gap-3 p-6">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold">
                    {key.name ?? "API token"}
                  </h3>
                  <p className="mt-1 text-xs text-muted">
                    {key.start ?? "shoppy_"}… ·{" "}
                    {key.expiresAt
                      ? `Expires ${new Date(key.expiresAt).toLocaleDateString()}`
                      : "No expiry"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"

                  aria-label={`Rename ${key.name}`}
                  onClick={() => {
                    mutation.reset();
                    setTokenDraftDirty(false);
                    setEditing(key);
                  }}
                >
                  <Pencil size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"

                  aria-label={`Revoke ${key.name}`}
                  onClick={() => {
                    mutation.reset();
                    setRevoke(key);
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-muted">
            No tokens yet. Create one when you need an integration.
          </p>
        )}
      </section>
      <p className="mt-6 flex items-start gap-2 text-sm leading-6 text-muted">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" />
        Tokens can access your lists. Keep them private and revoke any you no
        longer use.
      </p>
      {changingPassword && (
        <ChangePassword
          onClose={() => setChangingPassword(false)}
          onSuccess={() => {
            setChangingPassword(false);
            setPasswordChanged(true);
          }}
        />
      )}
      {editing && (
        <Modal
          title={editing === "new" ? "Create an API token" : "Rename token"}
          onClose={() => setEditing(null)}
          busy={mutation.isPending}
          dirty={tokenDraftDirty}
        >
          <form
            onChange={() => setTokenDraftDirty(true)}
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (mutation.isPending) return;
              const form = new FormData(event.currentTarget);
              const name = String(form.get("name")).trim();
              mutation.mutate(async () => {
                if (editing !== "new")
                  return auth.apiKey.update({ keyId: editing.id, name });
                const result = await auth.apiKey.create({
                  name,
                  expiresIn: Number(form.get("duration")),
                });
                return result;
              });
            }}
          >
            <Label>
              Token name
              <Input
                name="name"
                autoFocus
                required
                maxLength={80}
                defaultValue={editing === "new" ? "" : (editing.name ?? "")}
                placeholder="e.g. My assistant"
              />
            </Label>
            {editing === "new" && (
              <Label>
                Expires after
                <select name="duration" defaultValue="7776000">
                  <option value="2592000">30 days</option>
                  <option value="7776000">90 days</option>
                  <option value="31536000">365 days</option>
                </select>
              </Label>
            )}
            <ErrorMessage error={mutation.error} />
            <Button
              variant="default"
              className="w-full"
              disabled={mutation.isPending}
            >
              {mutation.isPending
                ? "Saving…"
                : editing === "new"
                  ? "Create token"
                  : "Save name"}
            </Button>
          </form>
        </Modal>
      )}
      {created && (
        <Modal
          title="Save your token"
          onClose={() => setCreated(null)}
          dismissOnBackdrop={false}
        >
          <p className="mb-4 text-sm leading-6 text-muted">
            This is the only time the full token is shown. Copy it somewhere
            safe.
          </p>
          <Textarea
            ref={tokenField}
            aria-label="New API token"
            readOnly
            rows={3}
            value={created}
            onFocus={(event) => event.target.select()}
            className="font-mono text-sm"
          />
          <Button
            variant="default"
            className="mt-5 w-full"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(created);
                setCopied(true);
                setCopyError(null);
              } catch {
                setCopied(false);
                setCopyError(
                  "Couldn’t copy automatically. The token is selected; copy it manually.",
                );
                tokenField.current?.focus();
                tokenField.current?.select();
              }
            }}
          >
            <Copy size={16} />
            {copied ? "Copied!" : "Copy token"}
          </Button>
          {copyError && (
            <p role="status" className="mt-3 text-sm text-danger">
              {copyError}
            </p>
          )}
          <Button
            variant="outline"
            type="button"
            className="mt-3 w-full"
            onClick={() => setCreated(null)}
          >
            Done
          </Button>
        </Modal>
      )}
      {revoke && (
        <Modal
          title={`Revoke ${revoke.name}?`}
          onClose={() => setRevoke(null)}
          busy={mutation.isPending}
        >
          <p className="mb-6 text-sm text-muted">
            Tools using this token will lose access immediately.
          </p>
          <ErrorMessage error={mutation.error} />
          <Button
            variant="destructive"

            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate(() => auth.apiKey.delete({ keyId: revoke.id }))
            }
          >
            Revoke token
          </Button>
        </Modal>
      )}
    </div>
  );
}
