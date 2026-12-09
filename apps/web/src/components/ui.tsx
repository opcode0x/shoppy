"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  X,
  ShoppingBasket,
  List,
  ShoppingCart,
  ShoppingBag,
  Leaf,
  Carrot,
  Utensils,
  Coffee,
  Refrigerator,
  House,
  Gift,
  PawPrint,
} from "lucide-react";
import type { ShoppingListIcon } from "@shoppy/shared";

export function ListIcon({
  name,
  size = 22,
}: {
  name?: ShoppingListIcon | null;
  size?: number;
}) {
  const Icon = {
    "list.bullet": List,
    "basket.fill": ShoppingBasket,
    "cart.fill": ShoppingCart,
    "bag.fill": ShoppingBag,
    "leaf.fill": Leaf,
    "carrot.fill": Carrot,
    "fork.knife": Utensils,
    "takeoutbag.and.cup.and.straw.fill": Coffee,
    "refrigerator.fill": Refrigerator,
    "house.fill": House,
    "gift.fill": Gift,
    "pawprint.fill": PawPrint,
  }[name ?? "list.bullet"];
  return <Icon size={size} aria-hidden="true" strokeWidth={1.8} />;
}
export function ErrorMessage({
  error,
  focus = false,
}: {
  error: unknown;
  focus?: boolean;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error && focus) {
      ref.current?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: "nearest" });
    }
  }, [error, focus]);
  if (!error) return null;
  const issues =
    typeof error === "object" && error !== null && "issues" in error
      ? error.issues
      : null;
  const message = Array.isArray(issues)
    ? issues.map((issue: { message: string }) => issue.message).join(" ")
    : typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof error.message === "string"
      ? /fetch|network|load failed/i.test(error.message)
        ? "Could not connect. Check your connection and try again."
        : error.message
      : String(error);
  return (
    <p
      ref={ref}
      tabIndex={focus ? -1 : undefined}
      role="alert"
      className="scroll-mb-24 flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm leading-6 text-danger [overflow-wrap:anywhere]"
    >
      <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      {message}
    </p>
  );
}

export function LoadError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div className="my-6 space-y-3">
      <ErrorMessage error={error} />
      <button className="btn-secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  busy = false,
  dirty = false,
  dismissOnBackdrop = true,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  dirty?: boolean;
  dismissOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const lastField = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const [discarding, setDiscarding] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;
    const opener = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    dialog
      ?.querySelector<HTMLElement>(
        "input:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled]), select:not([disabled])",
      )
      ?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    if (discarding) keepEditing.current?.focus();
    else lastField.current?.focus();
  }, [discarding]);
  const requestClose = () => {
    if (busy) return;
    if (discarding) {
      setDiscarding(false);
      return;
    }
    if (dirty) {
      lastField.current = document.activeElement as HTMLElement;
      setDiscarding(true);
    } else onClose();
  };
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          dismissOnBackdrop &&
          event.target === event.currentTarget &&
          (event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom)
        )
          requestClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-3xl bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3 sm:px-6">
        <h2
          id={titleId}
          className="min-w-0 text-lg font-bold [overflow-wrap:anywhere]"
        >
          {discarding ? "Discard changes?" : title}
        </h2>
        <button
          type="button"
          className="icon-btn"
          disabled={busy}
          onClick={requestClose}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>
      <div className="p-5 sm:p-6">
        <div hidden={discarding}>{children}</div>
        {discarding && (
          <div>
            <p className="mb-6 text-sm leading-6 text-muted">
              Your changes haven’t been saved. Keep editing or discard them.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <button
                ref={keepEditing}
                type="button"
                className="btn-secondary"
                onClick={() => setDiscarding(false)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="btn bg-danger hover:bg-danger/90"
                onClick={onClose}
              >
                Discard changes
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
export function Loading({ label = "Loading your lists…" }: { label?: string }) {
  return (
    <div role="status" className="p-12 text-center text-muted">
      <span className="mb-4 inline-block size-6 animate-spin rounded-full border-2 border-line border-t-accent motion-reduce:animate-none" />
      <p>{label}</p>
    </div>
  );
}

export function ActionMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node))
        ref.current?.removeAttribute("open");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current?.open) {
        event.preventDefault();
        event.stopPropagation();
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details ref={ref} className="relative shrink-0">
      <summary
        aria-label={label}
        title={label}
        className="icon-btn border border-line bg-surface"
      >
        <span aria-hidden="true" className="text-xl font-bold leading-none">
          ···
        </span>
      </summary>
      <div
        onClick={(event) => {
          const action = (event.target as HTMLElement).closest("button, a");
          if (action && !action.hasAttribute("disabled") && ref.current) {
            ref.current.open = false;
            ref.current.querySelector("summary")?.focus();
          }
        }}
        className="absolute right-0 z-30 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-2 shadow-xl"
      >
        {children}
      </div>
    </details>
  );
}
