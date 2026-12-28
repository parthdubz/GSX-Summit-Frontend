import type { ContactFormSectionContent } from "@/lib/content/types";
import { SectionHeader } from "./SectionHeader";

const fieldClass =
  "w-full rounded-lg border border-violet-400/25 bg-black/40 px-3 py-2 text-sm text-violet-50 placeholder:text-violet-300/40 focus:border-violet-300 focus:outline-none";

export function ContactFormSection({ content }: { content: ContactFormSectionContent }) {
  return (
    <>
      <SectionHeader eyebrow={content.eyebrow} title={content.title} />
      {content.intro && (
        <p className="mb-5 text-sm leading-relaxed text-violet-200/80 sm:text-base">{content.intro}</p>
      )}
      <form onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-3">
        {content.fields.map((field) => (
          <label key={field.label} className="flex flex-col gap-1 text-xs font-medium text-violet-200">
            {field.label}
            {field.kind === "textarea" ? (
              <textarea rows={3} placeholder={field.placeholder} className={fieldClass} />
            ) : (
              <input type={field.kind} placeholder={field.placeholder} className={fieldClass} />
            )}
          </label>
        ))}
        <button
          type="submit"
          disabled
          aria-disabled="true"
          className="mt-1 inline-flex w-fit cursor-not-allowed items-center rounded-full bg-violet-500/40 px-5 py-2.5 text-sm font-medium text-white/60"
        >
          {content.submitLabel}
        </button>
        <p className="text-xs text-violet-300/85">{content.disabledNote}</p>
      </form>
    </>
  );
}
