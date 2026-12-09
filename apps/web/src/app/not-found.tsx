import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-6 py-24 text-center">
      <h1 className="text-3xl font-semibold">This page isn’t on the list.</h1>
      <p className="mt-4 text-muted">
        The link may be incomplete or out of date.
      </p>
      <Link className="btn mt-8" href="/">
        Back to your lists
      </Link>
    </main>
  );
}
