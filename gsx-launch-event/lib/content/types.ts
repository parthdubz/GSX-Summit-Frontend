import { z } from "zod";

// Base fields every section type shares. A future real CMS entry would map
// onto one of these shapes exactly — this schema is the seam: swap where the
// data comes from, not how it's rendered.
const baseSection = z.object({
  eyebrow: z.string(),
  title: z.string(),
});

export const textSectionSchema = baseSection.extend({
  type: z.literal("text"),
  body: z.string(),
  cta: z.string().optional(),
});

export const eventBannerSectionSchema = baseSection.extend({
  type: z.literal("eventBanner"),
  description: z.string(),
  dateLabel: z.string().optional(),
  locationLabel: z.string().optional(),
  cta: z.string().optional(),
});

export const cardGridSectionSchema = baseSection.extend({
  type: z.literal("cardGrid"),
  intro: z.string().optional(),
  cards: z
    .array(
      z.object({
        title: z.string(),
        description: z.string(),
        tag: z.string().optional(),
      }),
    )
    .min(1),
});

export const teamSectionSchema = baseSection.extend({
  type: z.literal("team"),
  intro: z.string().optional(),
  members: z
    .array(
      z.object({
        name: z.string(),
        role: z.string(),
        initials: z.string().max(3),
      }),
    )
    .min(1),
});

export const contactFormSectionSchema = baseSection.extend({
  type: z.literal("contactForm"),
  intro: z.string().optional(),
  fields: z
    .array(
      z.object({
        label: z.string(),
        kind: z.enum(["text", "email", "textarea"]),
        placeholder: z.string().optional(),
      }),
    )
    .min(1),
  submitLabel: z.string(),
  disabledNote: z.string(),
});

export const sectionContentSchema = z.discriminatedUnion("type", [
  textSectionSchema,
  eventBannerSectionSchema,
  cardGridSectionSchema,
  teamSectionSchema,
  contactFormSectionSchema,
]);

export type TextSectionContent = z.infer<typeof textSectionSchema>;
export type EventBannerSectionContent = z.infer<typeof eventBannerSectionSchema>;
export type CardGridSectionContent = z.infer<typeof cardGridSectionSchema>;
export type TeamSectionContent = z.infer<typeof teamSectionSchema>;
export type ContactFormSectionContent = z.infer<typeof contactFormSectionSchema>;
export type SectionContent = z.infer<typeof sectionContentSchema>;
