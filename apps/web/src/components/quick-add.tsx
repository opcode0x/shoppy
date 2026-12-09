"use client";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { itemInput } from "@shoppy/shared";
import { api, segment } from "@/lib/api";
import { ErrorMessage } from "./ui";

export function QuickAdd({ listId }: { listId: string }) {
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: (submittedName: string) =>
      api(`/lists/${segment(listId)}/items`, {
        method: "POST",
        body: itemInput.parse({ name: submittedName }),
      }),
    onSuccess: async (_result, submittedName) => {
      setName((current) => (current === submittedName ? "" : current));
      await cache.invalidateQueries({ queryKey: ["items", listId] });
      input.current?.focus();
    },
  });
  return (
    <div className="mb-6 space-y-3">
      <form
        className="flex gap-2"
        aria-label="Quick add an item"
        aria-busy={mutation.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending && name.trim()) mutation.mutate(name);
        }}
      >
        <input
          ref={input}
          aria-label="Quick add item"
          autoComplete="off"
          maxLength={160}
          placeholder="Add an item…"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (mutation.isError) mutation.reset();
          }}
        />
        <button
          className="btn shrink-0"
          disabled={!name.trim() || mutation.isPending}
        >
          <Plus size={18} />
          {mutation.isPending ? "Adding…" : "Add"}
        </button>
      </form>
      <ErrorMessage error={mutation.error} />
    </div>
  );
}
