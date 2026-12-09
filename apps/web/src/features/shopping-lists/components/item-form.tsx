"use client";
import { Button, Input, Textarea, Label } from "@/shared/ui";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  COMMON_SHOPPING_CATEGORIES,
  itemInput,
  type ShoppingItem,
} from "@shoppy/shared";
import { api, segment } from "@/shared/api/client";
import { ErrorMessage, Modal } from "@/shared/ui";

export function ItemForm({
  listId,
  item,
  onClose,
}: {
  listId: string;
  item?: ShoppingItem;
  onClose: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const cache = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const optional = (key: string) =>
        String(form.get(key) ?? "").trim() || null;
      const body = itemInput.parse({
        name,
        quantity: optional("quantity"),
        category: optional("category"),
        description: optional("description"),
        productUrl: optional("productUrl"),
      });
      return api(
        `/lists/${segment(listId)}/items${item ? `/${segment(item.id)}` : ""}`,
        { method: item ? "PATCH" : "POST", body },
      );
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["items", listId] });
      onClose();
    },
  });
  return (
    <Modal
      title={item ? "Edit item" : "Add item"}
      onClose={onClose}
      busy={mutation.isPending}
      dirty={dirty}
    >
      <form
        aria-busy={mutation.isPending}
        onChange={() => setDirty(true)}
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending)
            mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <Label>
          Item name
          <Input
            autoFocus
            required
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="What do you need?"
          />
        </Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label>
            Quantity
            <Input
              name="quantity"
              maxLength={40}
              defaultValue={item?.quantity ?? ""}
              placeholder="e.g. 2 cartons"
            />
          </Label>
          <Label>
            Category
            <Input
              name="category"
              list="categories"
              maxLength={80}
              defaultValue={item?.category ?? ""}
              placeholder="Choose or type"
            />
            <datalist id="categories">
              {COMMON_SHOPPING_CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </datalist>
          </Label>
        </div>
        <Label>
          Notes
          <Textarea
            name="description"
            maxLength={200}
            defaultValue={item?.description ?? ""}
            placeholder="Brand, size, or a little reminder"
            rows={3}
          />
        </Label>
        <Label>
          Product link
          <Input
            name="productUrl"
            type="url"
            maxLength={2000}
            defaultValue={item?.productUrl ?? ""}
            placeholder="https://…"
          />
        </Label>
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
              : item
                ? "Save changes"
                : "Add item"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
