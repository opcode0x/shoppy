"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./dialog";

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
  const [opener] = useState(() =>
    typeof document === "undefined"
      ? null
      : (document.activeElement as HTMLElement | null),
  );
  const content = useRef<HTMLDivElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const lastField = useRef<HTMLElement | null>(null);
  const [discarding, setDiscarding] = useState(false);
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <DialogContent
        ref={content}
        showCloseButton={false}
        aria-busy={busy}
        className="block max-h-[90dvh] overflow-y-auto overscroll-contain rounded-xl border-line bg-surface p-0 shadow-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const first = content.current?.querySelector<HTMLElement>(
            "input:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled]), select:not([disabled]), button",
          );
          first?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener?.isConnected) opener.focus();
        }}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          requestClose();
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
          if (dismissOnBackdrop) requestClose();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3 sm:px-6">
          <DialogTitle className="min-w-0 text-base leading-6 font-semibold [overflow-wrap:anywhere]">
            {discarding ? "Discard changes?" : title}
          </DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={requestClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </Button>
        </div>
        <DialogDescription className="sr-only">
          {discarding
            ? "Your changes have not been saved."
            : `${title}. Review your details before saving.`}
        </DialogDescription>
        <div className="p-5 sm:p-6">
          <div hidden={discarding}>{children}</div>
          {discarding && (
            <div>
              <p className="mb-6 text-sm leading-6 text-muted">
                Your changes haven’t been saved. Keep editing or discard them.
              </p>
              <div className="flex flex-wrap justify-end gap-3">
                <Button
                  ref={keepEditing}
                  type="button"
                  variant="outline"
                  onClick={() => setDiscarding(false)}
                >
                  Keep editing
                </Button>
                <Button type="button" variant="destructive" onClick={onClose}>
                  Discard changes
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
