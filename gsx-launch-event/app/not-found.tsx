import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black px-6 text-center text-violet-100">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-violet-200/80">That address does not lead anywhere on this site.</p>
      <Link href="/" className="rounded-full bg-violet-700 px-5 py-2.5 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-violet-200">
        Back to the start
      </Link>
    </main>
  );
}
