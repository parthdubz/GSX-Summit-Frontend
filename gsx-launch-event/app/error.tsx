"use client";

// Last-resort fallback: a render error shows this instead of a blank page.
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black px-6 text-center text-violet-100">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-violet-200/80">The page hit an unexpected problem. Trying again usually fixes it.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-violet-700 px-5 py-2.5 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-violet-200"
      >
        Try again
      </button>
    </main>
  );
}
