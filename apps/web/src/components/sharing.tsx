"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Users, Link2, Copy, UserPlus, X } from "lucide-react";
import type { ListSharing } from "@shoppy/shared";
import { auth } from "@/lib/auth";
import { api, segment } from "@/lib/api";
import { ErrorMessage, Loading, LoadError, Modal } from "./ui";

export function Sharing({ id }: { id: string }) {
  const { data: session } = auth.useSession();
  const cache = useQueryClient();
  const router = useRouter();
  const path = `/lists/${segment(id)}`;
  const query = useQuery({
    queryKey: ["sharing", id],
    queryFn: ({ signal }) => api<ListSharing>(`${path}/sharing`, { signal }),
  });
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const linkField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setCopied(false);
    setCopyError(null);
  }, [query.data?.shareLink?.token]);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    action: string;
    run: () => Promise<unknown>;
  } | null>(null);
  const [email, setEmail] = useState("");
  const mutation = useMutation({
    mutationFn: (operation: () => Promise<unknown>) => operation(),
    onSuccess: async () => {
      setConfirmation(null);
      await cache.invalidateQueries({ queryKey: ["sharing", id] });
    },
  });
  const owner = session?.user.id === query.data?.owner.id;
  return (
    <div className="max-w-2xl">
      <Link
        href={`/lists/${id}`}
        className="mb-8 inline-flex items-center gap-1 text-sm text-muted"
      >
        <ChevronLeft size={17} />
        Back to list
      </Link>
      <p className="eyebrow">Better, together</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">
        People & sharing<span className="text-accent">.</span>
      </h1>
      <p className="mt-3 mb-8 text-muted">
        A shared list keeps everyone on the same page.
      </p>
      <ErrorMessage error={confirmation ? null : mutation.error} />
      {query.error && (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {query.isPending ? (
        <Loading label="Loading people…" />
      ) : (
        query.data && (
          <div className="space-y-8">
            <section className="card overflow-hidden">
              <h2 className="flex items-center gap-2 border-b border-line px-6 py-5 font-semibold">
                <Users size={18} />
                People on this list
              </h2>
              {[query.data.owner, ...query.data.members].map((person) => (
                <div
                  key={person.id}
                  className="flex items-center gap-3 border-b border-line px-6 py-4 last:border-0"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-soft text-sm font-bold text-accent">
                    {person.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {person.name}
                      {person.id === session?.user.id ? " (you)" : ""}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {person.email}
                    </p>
                  </div>
                  <span className="text-xs text-muted">
                    {person.id === query.data?.owner.id ? "Owner" : "Member"}
                  </span>
                  {owner && person.id !== session?.user.id && (
                    <button
                      className="icon-btn"
                      aria-label={`Remove ${person.name}`}
                      onClick={() =>
                        setConfirmation({
                          title: `Remove ${person.name} from this list?`,
                          action: "Remove person",
                          run: () =>
                            api(`${path}/members/${segment(person.id)}`, {
                              method: "DELETE",
                            }),
                        })
                      }
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </section>
            {owner && (
              <>
                <section className="card p-4 sm:p-6">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Link2 size={18} />
                    Invite with a link
                  </h2>
                  <p className="mt-2 mb-5 text-sm leading-6 text-muted">
                    Anyone with the link and an account on this server can join.
                    Turn the link off at any time.
                  </p>
                  {query.data.shareLink ? (
                    <div className="flex flex-wrap gap-3">
                      <button
                        className="btn-secondary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              `${window.location.origin}/invite/${query.data!.shareLink!.token}`,
                            );
                            setCopied(true);
                            setCopyError(null);
                          } catch {
                            setCopied(false);
                            setCopyError(
                              "Couldn’t copy automatically. Select and copy the invite link below.",
                            );
                            linkField.current?.focus();
                            linkField.current?.select();
                          }
                        }}
                      >
                        <Copy size={16} />
                        {copied ? "Copied!" : "Copy invite link"}
                      </button>
                      <button
                        className="btn-secondary text-danger"
                        onClick={() =>
                          setConfirmation({
                            title: "Turn off this invite link?",
                            action: "Turn link off",
                            run: () =>
                              api(`${path}/share-link`, { method: "DELETE" }),
                          })
                        }
                      >
                        Turn link off
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn-secondary"
                      disabled={mutation.isPending}
                      onClick={() =>
                        mutation.mutate(() =>
                          api(`${path}/share-link`, { method: "POST" }),
                        )
                      }
                    >
                      <Link2 size={16} />
                      Create invite link
                    </button>
                  )}
                  {query.data.shareLink && (
                    <input
                      ref={linkField}
                      className="mt-4 text-sm text-muted"
                      aria-label="Invite link"
                      readOnly
                      value={
                        typeof window === "undefined"
                          ? ""
                          : `${window.location.origin}/invite/${query.data.shareLink.token}`
                      }
                      onFocus={(event) => event.target.select()}
                    />
                  )}
                  {copyError && (
                    <p role="status" className="mt-3 text-sm text-danger">
                      {copyError}
                    </p>
                  )}
                </section>
                <section className="card p-4 sm:p-6">
                  <h2 className="mb-2 flex items-center gap-2 font-semibold">
                    <UserPlus size={18} />
                    Invite by email
                  </h2>
                  <p className="mb-5 text-sm leading-6 text-muted">
                    The invitation appears in their Shoppy account. No email is
                    sent.
                  </p>
                  <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      mutation.mutate(() =>
                        api(`${path}/invitations`, {
                          method: "POST",
                          body: { email: email.trim().toLowerCase() },
                        }).then(() => setEmail("")),
                      );
                    }}
                  >
                    <label className="min-w-[180px] flex-1">
                      Email address
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="friend@example.com"
                      />
                    </label>
                    <button className="btn" disabled={mutation.isPending}>
                      Invite
                    </button>
                  </form>
                  {!!query.data.invitations.length && (
                    <div className="mt-6 border-t border-line pt-4">
                      <h3 className="eyebrow mb-3">Pending invitations</h3>
                      {query.data.invitations.map((invite) => (
                        <div
                          key={invite.id}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <span className="truncate text-sm">
                            {invite.email}
                          </span>
                          <button
                            className="icon-btn"
                            aria-label={`Cancel invitation to ${invite.email}`}
                            disabled={mutation.isPending}
                            onClick={() =>
                              mutation.mutate(() =>
                                api(
                                  `${path}/invitations/${segment(invite.id)}`,
                                  { method: "DELETE" },
                                ),
                              )
                            }
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
            {!owner && (
              <button
                className="btn-secondary text-danger"
                onClick={() =>
                  setConfirmation({
                    title: "Leave this shared list?",
                    action: "Leave list",
                    run: async () => {
                      await api(`${path}/leave`, { method: "POST" });
                      await cache.invalidateQueries({ queryKey: ["lists"] });
                      router.replace("/");
                    },
                  })
                }
              >
                Leave list
              </button>
            )}
          </div>
        )
      )}
      {confirmation && (
        <Modal
          title={confirmation.title}
          onClose={() => setConfirmation(null)}
          busy={mutation.isPending}
        >
          <p className="mb-6 text-sm text-muted">
            Existing list items will be kept.
          </p>
          <ErrorMessage error={mutation.error} />
          <div className="mt-5 flex justify-end gap-3">
            <button
              className="btn-secondary"
              disabled={mutation.isPending}
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </button>
            <button
              className="btn"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(confirmation.run)}
            >
              {mutation.isPending ? "Updating…" : confirmation.action}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
