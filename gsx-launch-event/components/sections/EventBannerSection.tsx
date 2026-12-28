import { CalendarDays, MapPin } from "lucide-react";
import type { EventBannerSectionContent } from "@/lib/content/types";
import { SectionHeader } from "./SectionHeader";
import { CtaButton } from "./CtaButton";

export function EventBannerSection({ content }: { content: EventBannerSectionContent }) {
  return (
    <>
      <SectionHeader eyebrow={content.eyebrow} title={content.title} />
      <p className="mb-5 text-sm leading-relaxed text-violet-200/80 sm:text-base">{content.description}</p>
      {(content.dateLabel || content.locationLabel) && (
        <ul className="mb-6 flex flex-col gap-2 text-sm text-violet-200/90">
          {content.dateLabel && (
            <li className="flex items-center gap-2">
              <CalendarDays size={16} className="text-violet-300" aria-hidden="true" />
              {content.dateLabel}
            </li>
          )}
          {content.locationLabel && (
            <li className="flex items-center gap-2">
              <MapPin size={16} className="text-violet-300" aria-hidden="true" />
              {content.locationLabel}
            </li>
          )}
        </ul>
      )}
      {content.cta && <CtaButton label={content.cta} />}
    </>
  );
}
