export function CtaButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded-full bg-violet-700 px-5 py-2.5 text-sm font-medium text-white transition hover:brightness-125"
    >
      {label}
      <span aria-hidden="true">&rarr;</span>
    </button>
  );
}
