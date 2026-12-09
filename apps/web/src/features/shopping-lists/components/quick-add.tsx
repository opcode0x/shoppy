"use client";
import { Button, Input } from "@/shared/ui";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Check } from "lucide-react";
import { itemInput } from "@shoppy/shared";
import { api, segment } from "@/shared/api/client";
import { ErrorMessage } from "@/shared/ui";

export function QuickAdd({ listId }: { listId: string }) {
  const [name, setName] = useState("");
  const [added, setAdded] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: (submittedName: string) =>
      api(`/lists/${segment(listId)}/items`, {
        method: "POST",
        body: itemInput.parse({ name: submittedName }),
      }),
    onSuccess: async (_result, submittedName) => {
      setAdded(submittedName.trim());
      setName((current) => (current === submittedName ? "" : current));
      await cache.invalidateQueries({ queryKey: ["items", listId] });
      if (input.current?.form?.contains(document.activeElement))
        input.current.focus();
    },
  });
  return (
    <div className="space-y-2">
      <form
        className="flex gap-2"
        aria-label="Quick add an item"
        aria-busy={mutation.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending && name.trim()) mutation.mutate(name);
        }}
      >
        <Input
          ref={input}
          aria-label="Quick add item"
          autoComplete="off"
          maxLength={160}
          placeholder="Add an item…"
          enterKeyHint="done"
          className="bg-canvas"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (mutation.isError) mutation.reset();
          }}
        />
        <Button
          variant="default"
          className="shrink-0"
          disabled={!name.trim() || mutation.isPending}
        >
          <Plus size={18} />
          {mutation.isPending ? "Adding…" : "Add"}
        </Button>
      </form>
      <div aria-live="polite" className="min-h-5 text-xs text-muted">
        {added && !mutation.isError ? (
          <span className="flex items-center gap-1.5">
            <Check size={13} className="text-accent" />
            <span className="truncate">Added {added}</span>
          </span>
        ) : (
          <span className="hidden sm:inline">
            Press Enter to add. Keep typing to build your list.
          </span>
        )}
      </div>
      <ErrorMessage error={mutation.error} />
    </div>
  );
}
