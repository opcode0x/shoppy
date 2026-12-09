"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShoppingBasket,
  Plus,
  UserRound,
  LogOut,
  Menu,
  X,
  WifiOff,
} from "lucide-react";
import type { ShoppingList } from "@shoppy/shared";
import { auth } from "@/lib/auth";
import { api } from "@/lib/api";
import { ListIcon, Loading, ErrorMessage } from "./ui";
import { ListForm } from "./list-form";

function NavigationDrawer({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const overflow = document.body.style.overflow;
    const opener = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    const desktop = window.matchMedia("(min-width: 1024px)");
    const resize = () => {
      if (desktop.matches) onClose();
    };
    desktop.addEventListener("change", resize);
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
      desktop.removeEventListener("change", resize);
    };
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      id="mobile-navigation"
      aria-label="Navigation"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          event.clientX > event.currentTarget.getBoundingClientRect().right
        )
          onClose();
      }}
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(320px,calc(100%-2rem))] max-w-none flex-col border-0 bg-surface p-5 text-ink shadow-xl open:flex"
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="flex items-center gap-2 text-xl font-bold">
          <ShoppingBasket className="text-accent" />
          shoppy.
        </span>
        <button
          className="icon-btn"
          aria-label="Close navigation"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: session, isPending, error, refetch } = auth.useSession();
  const userId = session?.user.id;
  const path = usePathname();
  const router = useRouter();
  const cache = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const [online, setOnline] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const logoutStarted = useRef(false);
  const [signOutError, setSignOutError] = useState<Error | null>(null);
  const lists = useQuery({
    queryKey: ["lists", userId],
    queryFn: ({ signal }) => api<ShoppingList[]>("/lists", { signal }),
    enabled: !!session,
  });
  useEffect(() => {
    if (!isPending && !session && !error && !logoutStarted.current)
      router.replace(`/sign-in?next=${encodeURIComponent(path)}`);
  }, [session, isPending, error, path, router]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    const expired = () => {
      cache.clear();
      void refetch();
    };
    window.addEventListener("shoppy:session-expired", expired);
    return () => window.removeEventListener("shoppy:session-expired", expired);
  }, [cache, refetch]);
  useEffect(() => {
    if (!userId) return;
    const stream = new EventSource("/api/events");
    const refresh = () => {
      void cache.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== "api-keys",
      });
    };
    stream.onopen = refresh;
    stream.onmessage = refresh;
    return () => stream.close();
  }, [userId, cache]);
  if (error)
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorMessage error={error} />
        <button className="btn mt-4" onClick={() => void refetch()}>
          Try again
        </button>
      </main>
    );
  if (isPending || !session) return <Loading label="Checking your session…" />;
  const signOut = async () => {
    logoutStarted.current = true;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const result = await auth.signOut();
      if (result.error)
        throw new Error(
          result.error.message ?? "Could not sign out. Please try again.",
        );
      cache.clear();
      window.location.replace("/sign-in");
    } catch (error) {
      logoutStarted.current = false;
      setSignOutError(
        error instanceof Error
          ? error
          : new Error("Could not sign out. Please try again."),
      );
    } finally {
      setSigningOut(false);
    }
  };
  const navigation = (
    <>
      <Link
        href="/"
        aria-current={path === "/" ? "page" : undefined}
        onClick={() => setMenu(false)}
        className={`mb-5 flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-bold ${path === "/" ? "bg-soft text-accent" : "hover:bg-canvas"}`}
      >
        <ShoppingBasket size={20} />
        All lists
        <span className="ml-auto text-xs">{lists.data?.length ?? "—"}</span>
      </Link>
      <div className="mb-2 flex shrink-0 items-center justify-between px-3">
        <h2 className="eyebrow">Your lists</h2>
        <button
          className="icon-btn -mr-3"
          onClick={() => {
            setMenu(false);
            setCreating(true);
          }}
          aria-label="Create list"
        >
          <Plus size={18} />
        </button>
      </div>
      <nav
        aria-label="Shopping lists"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain"
      >
        {lists.error ? (
          <p className="px-3 text-sm text-danger">
            Couldn’t load your lists.{" "}
            <button className="underline" onClick={() => void lists.refetch()}>
              Retry
            </button>
          </p>
        ) : (
          lists.data?.map((list) => (
            <Link
              key={list.id}
              href={`/lists/${list.id}`}
              title={list.name}
              aria-current={
                path.startsWith(`/lists/${list.id}`) ? "page" : undefined
              }
              onClick={() => setMenu(false)}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${path.startsWith(`/lists/${list.id}`) ? "bg-soft font-semibold text-accent" : "text-muted hover:bg-canvas"}`}
            >
              <ListIcon name={list.icon} size={18} />
              <span className="truncate">{list.name}</span>
            </Link>
          ))
        )}
      </nav>
      <div className="mt-5 shrink-0 border-t border-line pt-4">
        <Link
          href="/account"
          aria-current={path === "/account" ? "page" : undefined}
          onClick={() => setMenu(false)}
          className={`flex items-center gap-3 rounded-xl p-3 ${path === "/account" ? "bg-soft" : "hover:bg-canvas"}`}
        >
          <span className="rounded-full bg-soft p-2 text-accent">
            <UserRound size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">
              {session.user.name}
            </span>
            <span className="text-sm text-muted">Your account</span>
          </span>
        </Link>
        <button
          disabled={signingOut}
          onClick={() => void signOut()}
          className="flex min-h-11 items-center gap-3 px-4 text-sm text-muted hover:text-danger"
        >
          <LogOut size={16} />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
        <ErrorMessage error={signOutError} />
      </div>
    </>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <a
        href="#page-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-surface focus:p-4"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface px-5 lg:hidden">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold">
          <ShoppingBasket className="text-accent" />
          shoppy.
        </Link>
        <button
          className="icon-btn"
          aria-label="Open navigation"
          aria-expanded={menu}
          aria-controls="mobile-navigation"
          onClick={() => setMenu(true)}
        >
          <Menu size={22} />
        </button>
      </header>
      <aside className="sticky top-0 hidden h-dvh min-h-0 flex-col border-r border-line bg-surface p-5 lg:flex">
        <Link
          href="/"
          className="mt-3 mb-10 flex shrink-0 items-center gap-3 px-3 text-2xl font-bold tracking-tight"
        >
          <span className="rounded-xl bg-accent p-2 text-white">
            <ShoppingBasket size={25} />
          </span>
          shoppy.
        </Link>
        {navigation}
      </aside>
      {menu && (
        <NavigationDrawer onClose={closeMenu}>{navigation}</NavigationDrawer>
      )}
      <main className="min-w-0">
        {!online && (
          <p
            role="status"
            className="flex items-center justify-center gap-2 bg-amber-100 px-5 py-3 text-sm text-amber-900"
          >
            <WifiOff size={16} />
            You’re offline. Reconnect before making changes.
          </p>
        )}
        <div
          id="page-content"
          tabIndex={-1}
          className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-10 lg:px-14 lg:py-12"
        >
          {children}
        </div>
      </main>
      {creating && <ListForm onClose={() => setCreating(false)} />}
    </div>
  );
}
