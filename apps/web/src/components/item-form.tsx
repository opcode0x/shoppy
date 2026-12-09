"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  COMMON_SHOPPING_CATEGORIES,
  itemInput,
  type ShoppingItem,
} from "@shoppy/shared";
import { api, segment } from "@/lib/api";
import { ErrorMessage, Modal } from "./ui";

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
        <label>
          Item name
          <input
            autoFocus
            required
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="What do you need?"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            Quantity
            <input
              name="quantity"
              maxLength={40}
              defaultValue={item?.quantity ?? ""}
              placeholder="e.g. 2 cartons"
            />
          </label>
          <label>
            Category
            <input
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
          </label>
        </div>
        <label>
          Notes
          <textarea
            name="description"
            maxLength={200}
            defaultValue={item?.description ?? ""}
            placeholder="Brand, size, or a little reminder"
            rows={3}
          />
        </label>
        <label>
          Product link
          <input
            name="productUrl"
            type="url"
            maxLength={2000}
            defaultValue={item?.productUrl ?? ""}
            placeholder="https://…"
          />
        </label>
        <ErrorMessage error={mutation.error} focus />
        <div className="form-actions">
          <button
            type="button"
            className="btn-secondary"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="btn" disabled={!name.trim() || mutation.isPending}>
            {mutation.isPending
              ? "Saving…"
              : item
                ? "Save changes"
                : "Add item"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
