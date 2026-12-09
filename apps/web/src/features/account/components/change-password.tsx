"use client";
import { Button } from "@/shared/ui";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { auth } from "@/features/auth";
import { Modal, ErrorMessage } from "@/shared/ui";
import { PasswordField } from "@/shared/ui";

export function ChangePassword({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const result = await auth.changePassword({
        currentPassword: String(form.get("currentPassword")),
        newPassword: String(form.get("newPassword")),
        revokeOtherSessions: true,
      });
      if (result.error)
        throw new Error(
          result.error.message ??
            "Could not change your password. Please try again.",
        );
    },
    onSuccess,
  });
  return (
    <Modal
      title="Change password"
      onClose={onClose}
      busy={mutation.isPending}
      dirty={dirty}
    >
      <form
        className="space-y-5"
        aria-busy={mutation.isPending}
        onChange={() => {
          setDirty(true);
          setMismatch(false);
          if (!mutation.isPending) mutation.reset();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (mutation.isPending) return;
          const form = new FormData(event.currentTarget);
          if (form.get("newPassword") !== form.get("confirmPassword")) {
            setMismatch(true);
            event.currentTarget
              .querySelector<HTMLInputElement>('[name="confirmPassword"]')
              ?.focus();
            return;
          }
          mutation.mutate(form);
        }}
      >
        <PasswordField
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
          required
          autoFocus
        />
        <div>
          <PasswordField
            label="New password"
            name="newPassword"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            aria-describedby="new-password-help"
          />
          <p id="new-password-help" className="mt-2 text-sm text-muted">
            Use at least 8 characters. Your other devices will be signed out.
          </p>
        </div>
        <PasswordField
          label="Confirm new password"
          name="confirmPassword"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          aria-invalid={mismatch || undefined}
          aria-describedby={mismatch ? "password-mismatch" : undefined}
        />
        {mismatch && (
          <p
            id="password-mismatch"
            role="alert"
            className="text-sm text-danger"
          >
            The new passwords don’t match.
          </p>
        )}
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
          <Button variant="default" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Update password"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
