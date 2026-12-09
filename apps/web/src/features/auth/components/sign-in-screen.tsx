"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Brand,
  Button,
  Input,
  Label,
  PasswordField,
  ErrorMessage,
} from "@/shared/ui";
import { auth } from "../lib/auth-client";
import { safeReturnPath } from "../lib/navigation";

export function SignInScreen() {
  const router = useRouter();
  const { data: session } = auth.useSession();
  const [pending, setPending] = useState(false);
  const [recoveryHelp, setRecoveryHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const destination = () =>
    safeReturnPath(
      new URLSearchParams(window.location.search).get("next"),
      window.location.origin,
    );
  useEffect(() => {
    if (session) router.replace(destination());
  }, [session, router]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-6 py-12">
      <section className="page-enter w-full max-w-[360px]">
        <Brand />
        <h1 className="mt-9">Sign in</h1>
        <p className="mt-2 text-sm text-muted">
          Use your Shoppy server account.
        </p>
        <form
          className="mt-7 space-y-5"
          aria-busy={pending}
          onSubmit={async (event) => {
            event.preventDefault();
            if (pending) return;
            setPending(true);
            setError(null);
            const form = new FormData(event.currentTarget);
            try {
              const result = await auth.signIn.email({
                email: String(form.get("email")).trim(),
                password: String(form.get("password")),
              });
              if (result.error)
                setError(
                  result.error.message ?? "Sign-in failed. Please try again.",
                );
              else window.location.replace(destination());
            } catch {
              setError("Could not connect. Please try again.");
            } finally {
              setPending(false);
            }
          }}
        >
          <div>
            <Label htmlFor="email">Email address</Label>
            <Input
              className="mt-2"
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
            />
          </div>
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            required
          />
          <ErrorMessage error={error} />
          <Button className="w-full" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <Button
          variant="link"
          className="mt-2 h-11 px-0 font-normal text-muted"
          aria-expanded={recoveryHelp}
          aria-controls="password-recovery-help"
          onClick={() => setRecoveryHelp(!recoveryHelp)}
        >
          Forgot password?
        </Button>
        {recoveryHelp && (
          <p
            id="password-recovery-help"
            role="status"
            className="page-enter rounded-lg border border-line bg-canvas p-3 text-sm leading-6"
          >
            Contact your Shoppy server administrator to reset your password.
            Your shopping lists will be kept. Email recovery isn’t enabled on
            this server.
          </p>
        )}
        <p className="mt-6 border-t border-line pt-5 text-sm leading-6 text-muted">
          Need an account? Ask your server administrator.
        </p>
      </section>
    </main>
  );
}
