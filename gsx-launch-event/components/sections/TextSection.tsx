import type { TextSectionContent } from "@/lib/content/types";
import { SectionHeader } from "./SectionHeader";
import { CtaButton } from "./CtaButton";

export function TextSection({ content }: { content: TextSectionContent }) {
  return (
    <>
      <SectionHeader eyebrow={content.eyebrow} title={content.title} />
      <p className="mb-6 text-sm leading-relaxed text-violet-200/80 sm:text-base">{content.body}</p>
      {content.cta && <CtaButton label={content.cta} />}
    </>
  );
}
