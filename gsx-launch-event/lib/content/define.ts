import { sectionContentSchema, type SectionContent } from "./types";

export function defineContent(input: SectionContent): SectionContent {
  return sectionContentSchema.parse(input);
}
