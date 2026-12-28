import type { SectionContent } from "./types";

export function summarize(content: SectionContent): string {
  switch (content.type) {
    case "text":
      return content.body;
    case "eventBanner":
      return content.description;
    case "cardGrid":
    case "team":
    case "contactForm":
      return content.intro ?? content.title;
    default: {
      const unhandled: never = content;
      throw new Error(`No summary for section type: ${JSON.stringify(unhandled)}`);
    }
  }
}
