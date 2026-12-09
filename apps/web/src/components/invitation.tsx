"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { api, segment } from "@/lib/api";
import { ErrorMessage, Loading } from "./ui";

export function Invitation({ token }: { token: string }) {
  const router = useRouter();
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["invitation", token],
    queryFn: ({ signal }) =>
      api<{
        listName: string;
        invitedByName: string;
        alreadyJoined: boolean;
        listId: string;
      }>(`/share-links/${segment(token)}`, { signal }),
  });
  const mutation = useMutation({
    mutationFn: () =>
      api<{ id: string }>(`/share-links/${segment(token)}/accept`, {
        method: "POST",
      }),
    onSuccess: async (list) => {
      await cache.invalidateQueries({ queryKey: ["lists"] });
      router.replace(`/lists/${list.id}`);
    },
  });
  return (
    <div className="card mx-auto mt-6 max-w-lg p-5 text-center sm:mt-12 sm:p-10">
      <Users size={38} className="mx-auto mb-6 text-accent" />
      <p className="eyebrow">There’s room for you</p>
      <h1 className="mt-3 mb-5 text-3xl font-semibold">
        A little help with the shopping.
      </h1>
      <ErrorMessage error={query.error ?? mutation.error} />
      {query.error && (
        <Link href="/" className="btn-secondary mt-5">
          Back to your lists
        </Link>
      )}
      {query.isPending ? (
        <Loading label="Checking your invitation…" />
      ) : (
        query.data && (
          <>
            <p className="mb-8 leading-7 text-muted">
              {query.data.invitedByName} invited you to{" "}
              <strong className="text-ink">{query.data.listName}</strong>.
            </p>
            <button
              className="btn w-full"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending
                ? "Joining…"
                : query.data.alreadyJoined
                  ? "Open list"
                  : "Join list"}
            </button>
          </>
        )
      )}
    </div>
  );
}
