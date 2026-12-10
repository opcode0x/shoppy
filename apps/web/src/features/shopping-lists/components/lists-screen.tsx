"use client";
import {
  Button,
  Card,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui";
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
import { auth } from "@/features/auth";
import { api, segment } from "@/shared/api/client";
import { ErrorMessage, Loading, LoadError } from "@/shared/ui";
import { ListIcon } from "./list-icon";
import { ListForm } from "./list-form";

export function ListsScreen() {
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
  const [scope, setScope] = useState<"all" | "owner" | "member">("all");
  const [sort, setSort] = useState<"original" | "name">("original");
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
    lists.data?.filter(
      (list) =>
        (scope === "all" || list.role === scope) &&
        list.name.toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  const visible =
    sort === "name"
      ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
      : filtered;
  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1>Lists</h1>
          <p className="mt-2 text-sm text-muted">
            Plan a shop, pick up where you left off, or join a shared list.
          </p>
        </div>
        <Button variant="default" onClick={() => setCreating(true)}>
          <Plus size={18} />
          New list
        </Button>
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
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-soft p-5"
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
                <Button
                  variant="outline"

                  disabled={respond.isPending}
                  onClick={() =>
                    respond.mutate({ id: invite.id, action: "decline" })
                  }
                >
                  Decline
                </Button>
                <Button
                  variant="default"

                  disabled={respond.isPending}
                  onClick={() =>
                    respond.mutate({ id: invite.id, action: "accept" })
                  }
                >
                  Join list
                </Button>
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
            <Input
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
      {lists.data && lists.data.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter lists"
            className="flex flex-wrap gap-1"
          >
            {(
              [
                ["all", "All lists"],
                ["owner", "Created by me"],
                ["member", "Shared with me"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                variant="ghost"
                className={`px-2.5 text-sm ${scope === key ? "bg-soft text-accent" : "text-muted"}`}
                aria-pressed={scope === key}
                onClick={() => setScope(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          <Select
            value={sort}
            onValueChange={(value) => {
              if (value === "original" || value === "name") setSort(value);
            }}
          >
            <SelectTrigger aria-label="Sort lists" className="min-w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectItem value="original">Default order</SelectItem>
              <SelectItem value="name">Name: A–Z</SelectItem>
            </SelectContent>
          </Select>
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
              : scope === "member"
                ? "No shared lists yet."
                : scope === "owner"
                  ? "No lists created by you."
                  : "No lists yet."}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            {search.trim()
              ? "Try a different name or show all your lists."
              : scope === "member"
                ? "Lists you join through invitations appear here."
                : "Create your first shopping list to get started."}
          </p>
          <Button
            variant="default"
            className="mt-6"
            onClick={() => {
              if (search.trim() || scope !== "all") {
                setSearch("");
                setScope("all");
              } else setCreating(true);
            }}
          >
            {search.trim() || scope !== "all"
              ? "Show all lists"
              : "Create your first list"}
          </Button>
        </section>
      ) : (
        <Card className="gap-0 overflow-hidden rounded-xl border-line py-0 shadow-none">
          <div className="divide-y divide-line">
            {visible.map((list) => (
              <Link
                key={list.id}
                href={`/lists/${list.id}`}
                className="list-row flex min-h-[76px] items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas sm:px-5"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-soft text-accent">
                  <ListIcon name={list.icon} size={21} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-medium">{list.name}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                    {list.role === "member" ? (
                      <>
                        <Users size={14} />
                        Shared with you
                      </>
                    ) : (
                      "Created by you"
                    )}
                  </p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-muted" />
              </Link>
            ))}
          </div>
        </Card>
      )}
      {creating && <ListForm onClose={() => setCreating(false)} />}
    </>
  );
}
