import type { SectionContent } from "@/lib/content/types";
import { TextSection } from "./TextSection";
import { EventBannerSection } from "./EventBannerSection";
import { CardGridSection } from "./CardGridSection";
import { TeamSection } from "./TeamSection";
import { ContactFormSection } from "./ContactFormSection";

export function SectionRenderer({ content }: { content: SectionContent }) {
  switch (content.type) {
    case "text":
      return <TextSection content={content} />;
    case "eventBanner":
      return <EventBannerSection content={content} />;
    case "cardGrid":
      return <CardGridSection content={content} />;
    case "team":
      return <TeamSection content={content} />;
    case "contactForm":
      return <ContactFormSection content={content} />;
    default: {
      const unhandled: never = content;
      throw new Error(`No renderer for section type: ${JSON.stringify(unhandled)}`);
    }
  }
}
