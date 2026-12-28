import type { TeamSectionContent } from "@/lib/content/types";
import { SectionHeader } from "./SectionHeader";

export function TeamSection({ content }: { content: TeamSectionContent }) {
  return (
    <>
      <SectionHeader eyebrow={content.eyebrow} title={content.title} />
      {content.intro && (
        <p className="mb-5 text-sm leading-relaxed text-violet-200/80 sm:text-base">{content.intro}</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {content.members.map((member) => (
          <li key={member.name} className="flex items-center gap-3 rounded-xl border border-violet-400/20 bg-violet-500/5 p-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-300/40 bg-violet-500/20 text-xs font-semibold text-violet-100"
            >
              {member.initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-violet-50">{member.name}</p>
              <p className="truncate text-xs text-violet-200/80">{member.role}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
