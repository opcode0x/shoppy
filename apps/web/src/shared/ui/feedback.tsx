"use client";
import { useEffect, useRef } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "./button";
import { Skeleton } from "./skeleton";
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
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function Loading({ label = "Loading your lists…" }: { label?: string }) {
  return (
    <div role="status" className="p-12 text-center text-muted">
      <Skeleton className="mx-auto mb-4 h-2 w-24 bg-line" />
      <p>{label}</p>
    </div>
  );
}
