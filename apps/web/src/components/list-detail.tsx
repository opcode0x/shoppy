"use client";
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
} from "lucide-react";
import type { ShoppingItem, ShoppingList } from "@shoppy/shared";
import { ApiError, api, segment } from "@/lib/api";
import {
  ActionMenu,
  ErrorMessage,
  ListIcon,
  Loading,
  LoadError,
  Modal,
} from "./ui";
import { ItemForm } from "./item-form";
import { ListForm } from "./list-form";
import { QuickAdd } from "./quick-add";

type Operation = { run: () => Promise<unknown>; success?: string };
type Confirmation = Operation & {
  title: string;
  message: string;
  action: string;
};
export function ListDetail({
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
  const filtered = items.data.filter((item) =>
    `${item.name} ${item.category ?? ""} ${item.description ?? ""}`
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
    <>
      <Link
        href={archived ? `/lists/${id}` : "/"}
        className="mb-6 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-accent"
      >
        <ChevronLeft size={17} />
        {archived ? "Back to list" : "All lists"}
      </Link>
      <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
          <span className="shrink-0 rounded-2xl bg-soft p-3 text-accent sm:p-4">
            <ListIcon name={list.data.icon} size={28} />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">
              {archived ? "Archived items" : "Shopping list"}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">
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
              <button className="btn" onClick={() => setEditing("new")}>
                <Plus size={18} />
                Add item
              </button>
            </>
          )}
          <ActionMenu label="List options">
            {!archived ? (
              <>
                <Link className={menuClass} href={`/lists/${id}/archived`}>
                  <Archive size={16} />
                  Archived items
                </Link>
                <button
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
                </button>
                {list.data.role === "owner" && (
                  <>
                    <button
                      className={menuClass}
                      onClick={() => setSettings(true)}
                    >
                      <Settings2 size={16} />
                      List settings
                    </button>
                    <button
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
                    </button>
                  </>
                )}
              </>
            ) : (
              <button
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
              </button>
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
        <p
          role="status"
          className="mb-5 rounded-xl bg-soft px-4 py-3 text-sm text-accent"
        >
          {notice}
        </p>
      )}
      {!archived && (
        <>
          <div className="card mb-5 p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">
                {completed === total && total > 0
                  ? "All picked up. Nicely done!"
                  : "Shopping progress"}
              </span>
              <span className="shrink-0 text-sm text-muted">
                {completed} of {total} items
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Shopping progress"
              aria-valuenow={completed}
              aria-valuemax={total || 1}
              aria-valuemin={0}
              className="h-1.5 overflow-hidden rounded-full bg-soft"
            >
              <div
                style={{ width: `${total ? (completed / total) * 100 : 0}%` }}
                className="h-full rounded-full bg-accent transition-[width] motion-reduce:transition-none"
              />
            </div>
          </div>
          <QuickAdd listId={id} />
        </>
      )}
      {total > 0 && (
        <div className="relative mb-6 max-w-sm">
          <Search
            size={17}
            className="pointer-events-none absolute top-3.5 left-3 text-muted"
          />
          <input
            type="search"
            aria-label="Search items"
            placeholder="Search items…"
            className="pl-10"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      )}
      <div className="space-y-6">
        {Array.from(groups).map(([key, group]) => (
          <section key={key}>
            <div className="mb-3 flex items-start gap-3">
              <h2 className="eyebrow min-w-0">{group.title}</h2>
              <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-xs text-muted">
                {group.items.length}
              </span>
            </div>
            <div className="card divide-y divide-line">
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2 px-3 py-3 sm:gap-3 sm:px-5 sm:py-4"
                >
                  {!archived && (
                    <button
                      aria-label={`${item.completedAt ? "Uncheck" : "Complete"} ${item.name}`}
                      aria-pressed={!!item.completedAt}
                      disabled={pending.includes(item.id)}
                      onClick={() =>
                        toggle.mutate({ item, completed: !item.completedAt })
                      }
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-soft"
                    >
                      <span
                        className={`flex size-6 items-center justify-center rounded-md border transition ${item.completedAt ? "border-accent bg-accent text-white" : "border-muted bg-surface"}`}
                      >
                        {item.completedAt && <Check size={17} />}
                      </span>
                    </button>
                  )}
                  <div className="min-w-0 flex-1 py-2">
                    <p
                      className={`font-semibold ${item.completedAt && !archived ? "text-muted line-through" : ""}`}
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
                      <button
                        className="icon-btn"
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
                      </button>
                    )}
                    <ActionMenu label={`Actions for ${item.name}`}>
                      {!archived && (
                        <button
                          className={menuClass}
                          onClick={() => setEditing(item)}
                        >
                          <Pencil size={16} />
                          Edit item
                        </button>
                      )}
                      <button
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
                      </button>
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
                ? "A clean slate."
                : "What’s on your list?"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {search.trim()
              ? "Try a different search or show the whole list."
              : archived
                ? "Completed items will appear here when you archive them."
                : "Add an item above, or include quantities and notes with Add item."}
          </p>
          {search.trim() && (
            <button
              className="btn-secondary mt-5"
              onClick={() => setSearch("")}
            >
              Clear search
            </button>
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
            <button
              className="btn-secondary"
              disabled={mutation.isPending}
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </button>
            <button
              className="btn bg-danger hover:bg-danger/90"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(confirmation)}
            >
              {mutation.isPending ? "Removing…" : confirmation.action}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
