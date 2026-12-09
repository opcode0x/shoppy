"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-6 py-24 text-center">
      <h1 className="text-3xl font-semibold">Something got in the way.</h1>
      <p className="mt-4 text-muted">Please try loading the page again.</p>
      <button className="btn mt-8" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
