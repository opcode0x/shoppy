"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShoppingBasket, ShieldCheck, Check, Leaf } from "lucide-react";
import { auth } from "@/lib/auth";
import { safeReturnPath } from "@/lib/navigation";
import { PasswordField } from "@/components/password-field";
import { ErrorMessage } from "@/components/ui";

export default function SignInPage() {
  const router = useRouter();
  const { data: session } = auth.useSession();
  const [pending, setPending] = useState(false);
  const [recoveryHelp, setRecoveryHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (session) {
      router.replace(destination());
    }
  }, [session, router]);
  function destination() {
    const next = new URLSearchParams(window.location.search).get("next");
    return safeReturnPath(next, window.location.origin);
  }
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-accent p-14 text-white lg:flex">
        <Link href="/" className="flex items-center gap-3 text-2xl font-bold">
          <ShoppingBasket />
          shoppy.
        </Link>
        <div className="relative z-10 max-w-md">
          <span className="mb-8 inline-flex rounded-full border border-white/25 px-4 py-2 text-xs font-semibold tracking-widest uppercase">
            Less juggling. More living.
          </span>
          <h2 className="text-6xl leading-[1.08] font-semibold tracking-[-0.05em]">
            A little list.
            <br />A lighter day.
          </h2>
          <p className="mt-6 max-w-sm text-lg leading-8 text-white/75">
            Everything you need, in one place. Make a list, share the load, and
            get on with your day.
          </p>
          <div className="mt-12 rotate-[-3deg] rounded-3xl bg-white/10 p-6 shadow-xl">
            <p className="mb-5 flex items-center gap-3 font-semibold">
              <Leaf size={22} />
              The weekly shop
            </p>
            {[
              "Something fresh",
              "The everyday essentials",
              "A little treat",
            ].map((text, index) => (
              <div
                key={text}
                className="flex items-center gap-3 border-t border-white/10 py-4 text-sm"
              >
                <span
                  className={`flex size-5 items-center justify-center rounded-md border border-white/40 ${index === 0 ? "bg-white text-accent" : ""}`}
                >
                  {index === 0 && <Check size={14} />}
                </span>
                <span
                  className={index === 0 ? "text-white/60 line-through" : ""}
                >
                  {text}
                </span>
              </div>
            ))}
          </div>
        </div>
        <p className="text-sm text-white/60">
          A small space for a more organized everyday.
        </p>
        <div className="pointer-events-none absolute -right-36 -bottom-36 size-[500px] rounded-full border-[80px] border-white/5" />
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2 text-xl font-bold text-accent lg:hidden">
            <ShoppingBasket />
            shoppy.
          </div>
          <p className="eyebrow text-accent">Your lists are waiting</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight">
            Welcome back.
          </h1>
          <p className="mt-3 text-muted">
            Sign in to pick up where you left off.
          </p>
          <form
            className="mt-10 space-y-5"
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
                else {
                  // Start a fresh authenticated document so old session/query requests
                  // cannot overwrite the newly signed-in state after a reset or logout.
                  window.location.replace(destination());
                }
              } catch {
                setError("Could not connect. Please try again.");
              } finally {
                setPending(false);
              }
            }}
          >
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </label>
            <PasswordField
              label="Password"
              name="password"
              autoComplete="current-password"
              placeholder="Your password"
              required
            />
            <div className="text-right">
              <button
                type="button"
                className="min-h-11 text-sm font-semibold text-accent hover:underline"
                aria-expanded={recoveryHelp}
                aria-controls="password-recovery-help"
                onClick={() => setRecoveryHelp(!recoveryHelp)}
              >
                Forgot password?
              </button>
            </div>
            {recoveryHelp && (
              <p
                id="password-recovery-help"
                role="status"
                className="rounded-xl bg-soft p-4 text-sm leading-6 text-ink"
              >
                Contact your Shoppy server administrator to reset your password.
                Your shopping lists will be kept. Email recovery isn’t enabled
                on this server.
              </p>
            )}
            <ErrorMessage error={error} />
            <button className="btn mt-2 w-full" disabled={pending}>
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="mt-6 text-center text-sm leading-6 text-muted">
            Need an account? Ask your server administrator
            <br />
            to create one for you.
          </p>
          <p className="mt-14 flex items-center justify-center gap-2 text-xs text-muted">
            <ShieldCheck size={15} />
            Your lists stay on your Shoppy server.
          </p>
        </div>
      </section>
    </main>
  );
}
