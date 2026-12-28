import type { CardGridSectionContent } from "@/lib/content/types";
import { SectionHeader } from "./SectionHeader";

export function CardGridSection({ content }: { content: CardGridSectionContent }) {
  return (
    <>
      <SectionHeader eyebrow={content.eyebrow} title={content.title} />
      {content.intro && (
        <p className="mb-5 text-sm leading-relaxed text-violet-200/80 sm:text-base">{content.intro}</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {content.cards.map((card) => (
          <li key={card.title} className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 transition duration-300 hover:-translate-y-0.5 hover:border-violet-300/50 hover:bg-violet-500/10">
            {card.tag && (
              <span className="mb-2 inline-block rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-violet-200 uppercase">
                {card.tag}
              </span>
            )}
            <h3 className="text-sm font-semibold text-violet-50">{card.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-violet-200/80">{card.description}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
