"use client";
import { Button, Input, Progress } from "@/shared/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Check,
  Plus,
  Search,
  Users,
  Archive,
  Settings2,
  Trash2,
  Pencil,
  ExternalLink,
  RotateCcw,
  ShoppingBasket,
  ChevronLeft,
  ChevronDown,
  X,
} from "lucide-react";
import type { ShoppingItem, ShoppingList } from "@shoppy/shared";
import { ApiError, api, segment } from "@/shared/api/client";
import {
  ActionMenu,
  ErrorMessage,
  Loading,
  LoadError,
  Modal,
} from "@/shared/ui";
import { ListIcon } from "./list-icon";
import { ItemForm } from "./item-form";
import { ListForm } from "./list-form";
import { QuickAdd } from "./quick-add";

type Operation = { run: () => Promise<unknown>; success?: string };
type Confirmation = Operation & {
  title: string;
  message: string;
  action: string;
};
export function ListDetailScreen({
  id,
  archived = false,
}: {
  id: string;
  archived?: boolean;
}) {
  const path = `/lists/${segment(id)}`;
  const cache = useQueryClient();
  const router = useRouter();
  const list = useQuery({
    queryKey: ["list", id],
    queryFn: ({ signal }) => api<ShoppingList>(path, { signal }),
  });
  const items = useQuery({
    queryKey: ["items", id, archived],
    queryFn: ({ signal }) =>
      api<ShoppingItem[]>(`${path}/items${archived ? "?archived=true" : ""}`, {
        signal,
      }),
  });
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"all" | "remaining" | "completed">("all");
  const [completedOpen, setCompletedOpen] = useState(true);
  const [editing, setEditing] = useState<ShoppingItem | "new" | null>(null);
  const [settings, setSettings] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ["items", id] }),
      cache.invalidateQueries({ queryKey: ["lists"] }),
    ]);
  const mutation = useMutation({
    mutationFn: (operation: Operation) => operation.run(),
    onSuccess: async (_result, operation) => {
      setConfirmation(null);
      setNotice(operation.success ?? "");
      await refresh();
    },
  });
  const change = (
    itemId: string,
    method: string,
    body?: unknown,
    suffix = "",
  ) => api(`${path}/items/${segment(itemId)}${suffix}`, { method, body });
  const toggleKey = ["complete-item", id];
  const pending = useMutationState({
    filters: { mutationKey: toggleKey, status: "pending" },
    select: (entry) =>
      (entry.state.variables as { item: ShoppingItem }).item.id,
  });
  const toggle = useMutation({
    mutationKey: toggleKey,
    mutationFn: ({
      item,
      completed,
    }: {
      item: ShoppingItem;
      completed: boolean;
    }) => change(item.id, "PATCH", { completed }),
    onMutate: async ({ item, completed }) => {
      await cache.cancelQueries({ queryKey: ["items", id] });
      cache.setQueryData<ShoppingItem[]>(["items", id, false], (current) =>
        current?.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                completedAt: completed ? new Date().toISOString() : null,
              }
            : entry,
        ),
      );
      return item.completedAt;
    },
    onError: (_error, { item }, previous) => {
      cache.setQueryData<ShoppingItem[]>(["items", id, false], (current) =>
        current?.map((entry) =>
          entry.id === item.id
            ? { ...entry, completedAt: previous ?? null }
            : entry,
        ),
      );
    },
    onSettled: async () => {
      if (cache.isMutating({ mutationKey: toggleKey }) === 1)
        await cache.invalidateQueries({ queryKey: ["items", id] });
    },
  });
  const confirm = (value: Confirmation) => {
    mutation.reset();
    setConfirmation(value);
  };
  const accessError = [list.error, items.error].find(
    (error) => error instanceof ApiError && [403, 404].includes(error.status),
  );
  if (accessError || (list.error && !list.data) || (items.error && !items.data))
    return (
      <>
        <Link className="btn-secondary" href="/">
          Back to your lists
        </Link>
        <LoadError
          error={accessError ?? list.error ?? items.error}
          onRetry={() => {
            void list.refetch();
            void items.refetch();
          }}
        />
      </>
    );
  if (!list.data || !items.data) return <Loading label="Getting your items…" />;
  const filtered = items.data.filter(
    (item) =>
      (archived ||
        view === "all" ||
        (view === "completed" ? !!item.completedAt : !item.completedAt)) &&
      `${item.name} ${item.quantity ?? ""} ${item.category ?? ""} ${item.description ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const completed = items.data.filter((item) => item.completedAt).length;
  const total = items.data.length;
  const groups = new Map<string, { title: string; items: ShoppingItem[] }>();
  for (const item of [...filtered].sort(
    (a, b) => Number(!!a.completedAt) - Number(!!b.completedAt),
  )) {
    const done = !archived && !!item.completedAt;
    const category = item.category || "Essentials";
    const key = done ? "completed" : `category:${category}`;
    const group = groups.get(key) ?? {
      title: done ? "Completed" : category,
      items: [],
    };
    group.items.push(item);
    groups.set(key, group);
  }
  const menuClass =
    "flex min-h-11 w-full items-center gap-3 rounded-xl p-3 text-left text-sm hover:bg-canvas";
  return (
    <div className="mx-auto max-w-[800px]">
      <Link
        href={archived ? `/lists/${id}` : "/"}
        className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-accent sm:mb-5"
      >
        <ChevronLeft size={17} />
        {archived ? "Back to list" : "All lists"}
      </Link>
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
          <span className="shrink-0 rounded-xl bg-soft p-3 text-accent">
            <ListIcon name={list.data.icon} size={24} />
          </span>
          <div className="min-w-0">
            <p className="eyebrow hidden sm:block">
              {archived
                ? "Archived items"
                : list.data.role === "member"
                  ? "Shared with you"
                  : "Shopping list"}
            </p>
            <h1 className="text-2xl font-semibold tracking-normal sm:mt-1 sm:text-[28px]">
              {list.data.name}
            </h1>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          {!archived && (
            <>
              <Link href={`/lists/${id}/sharing`} className="btn-secondary">
                <Users size={17} />
                Share
              </Link>
              <Button variant="outline" onClick={() => setEditing("new")}>
                <Plus size={18} />
                Add item
              </Button>
            </>
          )}
          <ActionMenu label="List options">
            {!archived ? (
              <>
                <Link className={menuClass} href={`/lists/${id}/archived`}>
                  <Archive size={16} />
                  Archived items
                </Link>
                <Button
                  variant="ghost"
                  className={menuClass}
                  disabled={
                    !completed || mutation.isPending || !!pending.length
                  }
                  onClick={() =>
                    mutation.mutate({
                      run: () =>
                        api(`${path}/items/archive-completed`, {
                          method: "POST",
                        }),
                      success: "Completed items moved to the archive.",
                    })
                  }
                >
                  <Archive size={16} />
                  Archive completed
                </Button>
                {list.data.role === "owner" && (
                  <>
                    <Button
                      variant="ghost"
                      className={menuClass}
                      onClick={() => setSettings(true)}
                    >
                      <Settings2 size={16} />
                      List settings
                    </Button>
                    <Button
                      variant="ghost"
                      className={`${menuClass} text-danger`}
                      onClick={() =>
                        confirm({
                          title: "Delete this list?",
                          message:
                            "The list and all its items will be permanently deleted for everyone.",
                          action: "Delete list",
                          run: async () => {
                            await api(path, { method: "DELETE" });
                            cache.removeQueries({ queryKey: ["list", id] });
                            router.replace("/");
                          },
                        })
                      }
                    >
                      <Trash2 size={16} />
                      Delete list
                    </Button>
                  </>
                )}
              </>
            ) : (
              <Button
                variant="ghost"
                className={`${menuClass} text-danger`}
                disabled={!total || mutation.isPending}
                onClick={() =>
                  confirm({
                    title: "Clear archived items?",
                    message: "All archived items will be permanently deleted.",
                    action: "Clear archive",
                    run: () =>
                      api(`${path}/items/archived`, { method: "DELETE" }),
                    success: "Archive cleared.",
                  })
                }
              >
                <Trash2 size={16} />
                Clear archive
              </Button>
            )}
          </ActionMenu>
        </div>
      </header>
      {(list.error || items.error) && (
        <LoadError
          error={list.error ?? items.error}
          onRetry={() => {
            void list.refetch();
            void items.refetch();
          }}
        />
      )}
      <ErrorMessage
        error={confirmation ? null : (mutation.error ?? toggle.error)}
      />
      {notice && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-3 rounded-xl bg-soft px-4 py-2 text-sm text-accent"
        >
          <span>{notice}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Dismiss message"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </Button>
        </div>
      )}
      {!archived && (
        <div className="mb-5 rounded-xl border border-line bg-surface p-3 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-medium" role="status">
              {total === 0
                ? "Start your list"
                : completed === total
                  ? "Everything checked off"
                  : `${total - completed} ${total - completed === 1 ? "item" : "items"} left to buy`}
            </p>
            <span className="shrink-0 text-xs text-muted">
              {completed} of {total} completed
            </span>
          </div>
          <Progress
            value={total ? (completed / total) * 100 : 0}
            aria-label="Shopping progress"
            className="mb-3 h-1 bg-line sm:mb-5"
          />
          <QuickAdd listId={id} />
        </div>
      )}
      {total > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          {!archived && (
            <div
              role="group"
              aria-label="Filter items"
              className="flex max-w-full gap-1 rounded-lg border border-line bg-surface p-1"
            >
              {(
                [
                  ["all", "All", total],
                  ["remaining", "To buy", total - completed],
                  ["completed", "Completed", completed],
                ] as const
              ).map(([key, label, count]) => (
                <Button
                  key={key}
                  variant="ghost"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={`min-w-0 gap-1.5 px-2.5 text-sm sm:px-3 ${view === key ? "bg-soft text-accent" : "text-muted"}`}
                >
                  {label}
                  <span className="text-xs tabular-nums">{count}</span>
                </Button>
              ))}
            </div>
          )}
          <div className="relative w-full sm:w-60">
            <Search
              size={17}
              className="pointer-events-none absolute top-3.5 left-3 text-muted"
            />
            <Input
              type="search"
              aria-label="Search items"
              placeholder="Search this list…"
              className="pl-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      )}
      <div className="space-y-6">
        {Array.from(groups).map(([key, group]) => (
          <section key={key}>
            <div className="mb-2 flex items-center justify-between gap-2">
              {key === "completed" ? (
                <Button
                  variant="ghost"
                  className="-ml-2 gap-2 px-2 text-muted"
                  aria-expanded={completedOpen}
                  aria-controls="completed-items"
                  onClick={() => setCompletedOpen(!completedOpen)}
                >
                  <ChevronDown
                    size={16}
                    className={`shrink-0 transition-transform ${completedOpen ? "" : "-rotate-90"}`}
                  />
                  <span className="text-sm font-medium">{group.title}</span>
                  <span className="text-xs tabular-nums">
                    {group.items.length}
                  </span>
                </Button>
              ) : (
                <h2 className="flex min-w-0 items-center gap-2 text-sm font-medium text-muted">
                  {group.title}
                  <span className="shrink-0 text-xs tabular-nums">
                    {group.items.length}
                  </span>
                </h2>
              )}
              {key === "completed" && (
                <Button
                  variant="ghost"
                  className="shrink-0 gap-1.5 px-2 text-sm text-muted"
                  disabled={mutation.isPending || !!pending.length}
                  onClick={() =>
                    mutation.mutate({
                      run: () =>
                        api(`${path}/items/archive-completed`, {
                          method: "POST",
                        }),
                      success: "Completed items moved to the archive.",
                    })
                  }
                >
                  <Archive size={15} />
                  Archive
                </Button>
              )}
            </div>
            <div
              id={key === "completed" ? "completed-items" : undefined}
              hidden={key === "completed" && !completedOpen}
              className="card divide-y divide-line"
            >
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className="list-row flex items-start gap-2 px-3 py-2 sm:gap-3 sm:px-4 sm:py-3"
                >
                  {!archived && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${item.completedAt ? "Uncheck" : "Complete"} ${item.name}`}
                      aria-pressed={!!item.completedAt}
                      disabled={pending.includes(item.id)}
                      onClick={() =>
                        toggle.mutate({ item, completed: !item.completedAt })
                      }
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-soft"
                    >
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition ${item.completedAt ? "border-accent bg-accent text-white" : "border-muted bg-surface"}`}
                      >
                        {item.completedAt && <Check size={17} />}
                      </span>
                    </Button>
                  )}
                  <div className="min-w-0 flex-1 py-2">
                    <p
                      className={`font-medium ${item.completedAt && !archived ? "text-muted line-through" : ""}`}
                    >
                      {item.name}
                    </p>
                    {(item.quantity || item.description) && (
                      <p className="mt-1 text-sm leading-6 text-muted">
                        {[item.quantity, item.description]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    {item.productUrl &&
                      /^https?:\/\//i.test(item.productUrl) && (
                        <a
                          className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm text-accent hover:underline"
                          href={item.productUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Product link
                          <ExternalLink size={14} />
                        </a>
                      )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {archived && (
                      <Button
                        variant="ghost"
                        size="icon"

                        aria-label={`Restore ${item.name}`}
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            run: () =>
                              change(item.id, "POST", undefined, "/restore"),
                            success: `${item.name} restored to the list.`,
                          })
                        }
                      >
                        <RotateCcw size={17} />
                      </Button>
                    )}
                    <ActionMenu label={`Actions for ${item.name}`}>
                      {!archived && (
                        <Button
                          variant="ghost"
                          className={menuClass}
                          onClick={() => setEditing(item)}
                        >
                          <Pencil size={16} />
                          Edit item
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        className={`${menuClass} text-danger`}
                        onClick={() =>
                          confirm({
                            title: `Delete ${item.name}?`,
                            message:
                              "This item will be permanently removed from the list.",
                            action: "Delete item",
                            run: () => change(item.id, "DELETE"),
                            success: `${item.name} deleted.`,
                          })
                        }
                      >
                        <Trash2 size={16} />
                        Delete item
                      </Button>
                    </ActionMenu>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!filtered.length && (
        <div className="card px-5 py-12 text-center">
          <ShoppingBasket size={36} className="mx-auto mb-4 text-accent" />
          <h2 className="text-xl font-semibold">
            {search.trim()
              ? "No matching items."
              : archived
                ? "No archived items."
                : view === "remaining" && total > 0
                  ? "Everything is checked off."
                  : view === "completed" && total > 0
                    ? "Nothing checked off yet."
                    : "No items yet."}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {search.trim()
              ? "Try a different search or show the whole list."
              : archived
                ? "Completed items will appear here when you archive them."
                : view === "remaining" && total > 0
                  ? "Switch to All to review your list or add something else above."
                  : view === "completed" && total > 0
                    ? "Check off items as you shop. They’ll appear here."
                    : "Type your first item above. Use Add item for quantities, categories, and notes."}
          </p>
          {(search.trim() || view !== "all") && (
            <Button
              variant="outline"
              className="mt-5"
              onClick={() => {
                setSearch("");
                setView("all");
              }}
            >
              Show all items
            </Button>
          )}
        </div>
      )}
      {editing && (
        <ItemForm
          listId={id}
          item={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {settings && (
        <ListForm list={list.data} onClose={() => setSettings(false)} />
      )}
      {confirmation && (
        <Modal
          title={confirmation.title}
          busy={mutation.isPending}
          onClose={() => setConfirmation(null)}
        >
          <p className="mb-6 text-sm leading-6 text-muted">
            {confirmation.message}
          </p>
          <ErrorMessage error={mutation.error} />
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <Button
              variant="outline"

              disabled={mutation.isPending}
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"

              disabled={mutation.isPending}
              onClick={() => mutation.mutate(confirmation)}
            >
              {mutation.isPending ? "Removing…" : confirmation.action}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
