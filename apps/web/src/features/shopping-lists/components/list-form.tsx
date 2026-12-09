"use client";
import { Button, Input, Label } from "@/shared/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  SHOPPING_LIST_ICONS,
  listInput,
  type ShoppingList,
  type ShoppingListIcon,
} from "@shoppy/shared";
import { api, segment } from "@/shared/api/client";
import { Modal, ErrorMessage } from "@/shared/ui";
import { ListIcon } from "./list-icon";

export function ListForm({
  list,
  onClose,
}: {
  list?: ShoppingList;
  onClose: () => void;
}) {
  const [name, setName] = useState(list?.name ?? "");
  const [icon, setIcon] = useState<ShoppingListIcon>(
    list?.icon ?? "basket.fill",
  );
  const router = useRouter();
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      api<ShoppingList>(list ? `/lists/${segment(list.id)}` : "/lists", {
        method: list ? "PATCH" : "POST",
        body: listInput.parse({ name, icon }),
      }),
    onSuccess: async (created) => {
      await cache.invalidateQueries({ queryKey: ["lists"] });
      if (list) await cache.invalidateQueries({ queryKey: ["list", list.id] });
      onClose();
      if (!list) router.push(`/lists/${created.id}`);
    },
  });
  return (
    <Modal
      title={list ? "List settings" : "Create a list"}
      onClose={onClose}
      busy={mutation.isPending}
      dirty={
        name !== (list?.name ?? "") || icon !== (list?.icon ?? "basket.fill")
      }
    >
      <form
        aria-busy={mutation.isPending}
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate();
        }}
      >
        <Label>
          List name
          <Input
            autoFocus
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. The weekly shop"
          />
        </Label>
        <fieldset>
          <legend className="mb-3 text-sm font-semibold">Choose an icon</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {SHOPPING_LIST_ICONS.map((value) => (
              <Button
                variant="ghost"
                key={value}
                type="button"
                title={value.split(".")[0]}
                aria-label={value.split(".")[0]}
                aria-pressed={icon === value}
                onClick={() => setIcon(value)}
                className={`flex min-h-11 min-w-11 aspect-square items-center justify-center rounded-xl border ${icon === value ? "border-accent bg-soft text-accent" : "border-line text-muted hover:bg-canvas"}`}
              >
                <ListIcon name={value} />
              </Button>
            ))}
          </div>
        </fieldset>
        <ErrorMessage error={mutation.error} focus />
        <div className="form-actions">
          <Button
            variant="outline"
            type="button"

            disabled={mutation.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="default"
            disabled={!name.trim() || mutation.isPending}
          >
            {mutation.isPending
              ? "Saving…"
              : list
                ? "Save changes"
                : "Create list"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
