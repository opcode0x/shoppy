"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  Users,
  ShoppingBasket,
  ChevronRight,
} from "lucide-react";
import type { ListInvitation, ShoppingList } from "@shoppy/shared";
import { auth } from "@/lib/auth";
import { api, segment } from "@/lib/api";
import { ListIcon, ErrorMessage, Loading, LoadError } from "@/components/ui";
import { ListForm } from "@/components/list-form";

export default function ListsPage() {
  const { data: session } = auth.useSession();
  const cache = useQueryClient();
  const lists = useQuery({
    queryKey: ["lists", session?.user.id],
    queryFn: ({ signal }) => api<ShoppingList[]>("/lists", { signal }),
    enabled: !!session,
  });
  const invites = useQuery({
    queryKey: ["invitations", session?.user.id],
    queryFn: ({ signal }) => api<ListInvitation[]>("/invitations", { signal }),
    enabled: !!session,
  });
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const respond = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string;
      action: "accept" | "decline";
    }) => api(`/invitations/${segment(id)}/${action}`, { method: "POST" }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["lists"] }),
        cache.invalidateQueries({ queryKey: ["invitations"] }),
      ]);
    },
  });
  const filtered =
    lists.data?.filter((list) =>
      list.name.toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">A little more organized</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Your shopping lists<span className="text-accent">.</span>
          </h1>
          <p className="mt-3 text-muted">
            Plan a little. Shop a little easier.
          </p>
        </div>
        <button className="btn" onClick={() => setCreating(true)}>
          <Plus size={18} />
          New list
        </button>
      </header>
      <ErrorMessage error={respond.error} />
      {invites.error && (
        <LoadError
          error={invites.error}
          onRetry={() => void invites.refetch()}
        />
      )}
      {!!invites.data?.length && (
        <section aria-label="Invitations" className="mb-8 space-y-3">
          {invites.data.map((invite) => (
            <div
              key={invite.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-soft p-5"
            >
              <div className="min-w-0">
                <p className="font-semibold">
                  You’re invited to {invite.listName}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {invite.invitedByName} wants to shop together.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  className="btn-secondary"
                  disabled={respond.isPending}
                  onClick={() =>
                    respond.mutate({ id: invite.id, action: "decline" })
                  }
                >
                  Decline
                </button>
                <button
                  className="btn"
                  disabled={respond.isPending}
                  onClick={() =>
                    respond.mutate({ id: invite.id, action: "accept" })
                  }
                >
                  Join list
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {lists.data && lists.data.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-sm font-semibold text-muted">
            {search.trim()
              ? `${filtered.length} of ${lists.data.length}`
              : lists.data.length}{" "}
            {lists.data.length === 1 ? "list" : "lists"}
          </p>
          <div className="relative w-full sm:w-64">
            <Search
              size={17}
              className="pointer-events-none absolute top-3.5 left-3 text-muted"
            />
            <input
              type="search"
              aria-label="Search lists"
              placeholder="Find a list…"
              className="pl-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      )}
      {lists.isPending ? (
        <Loading />
      ) : lists.error && !lists.data ? (
        <LoadError error={lists.error} onRetry={() => void lists.refetch()} />
      ) : !filtered.length ? (
        <section className="card px-6 py-14 text-center">
          <ShoppingBasket size={38} className="mx-auto mb-5 text-accent" />
          <h2 className="text-xl font-semibold">
            {search.trim()
              ? "No lists match your search."
              : "Your next shop starts here."}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            {search.trim()
              ? "Try a different name or show all your lists."
              : "Create a list for your weekly shop, a special occasion, or anything you need."}
          </p>
          <button
            className="btn mt-6"
            onClick={() => (search.trim() ? setSearch("") : setCreating(true))}
          >
            {search.trim() ? "Clear search" : "Create your first list"}
          </button>
        </section>
      ) : (
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((list) => (
            <Link
              key={list.id}
              href={`/lists/${list.id}`}
              className="card group flex min-h-52 min-w-0 flex-col p-5 transition hover:border-accent/40 hover:shadow-md sm:p-6"
            >
              <div className="mb-6 flex items-center justify-between">
                <span className="rounded-2xl bg-soft p-3.5 text-accent">
                  <ListIcon name={list.icon} size={26} />
                </span>
                <ChevronRight size={18} className="text-muted" />
              </div>
              <h2 className="text-xl font-semibold tracking-tight">
                {list.name}
              </h2>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-sm text-muted">
                <span className="flex items-center gap-1.5">
                  {list.role === "member" ? (
                    <>
                      <Users size={14} />
                      Shared with you
                    </>
                  ) : (
                    "Created by you"
                  )}
                </span>
                <time dateTime={list.updatedAt}>
                  {new Date(list.updatedAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </time>
              </div>
            </Link>
          ))}
          {!search.trim() && (
            <button
              onClick={() => setCreating(true)}
              className="flex min-h-52 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-line text-muted transition hover:border-accent/40 hover:bg-soft"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-surface">
                <Plus size={22} />
              </span>
              <span className="text-sm font-semibold">Create a new list</span>
            </button>
          )}
        </div>
      )}
      {creating && <ListForm onClose={() => setCreating(false)} />}
    </>
  );
}
