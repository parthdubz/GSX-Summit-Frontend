import { defineContent } from "../define";

// Dummy copy for now. Swap the strings for the real chapter details; the shape stays the same.
export const aboutContent = defineContent({
  type: "cardGrid",
  eyebrow: "About",
  title: "About GSX",
  intro:
    "GSX is a student-run chapter for people who like to build. We meet every week to learn something new, ship small projects together and help each other get unstuck. Everything below is demo copy, not final content.",
  cards: [
    { title: "Our mission", description: "Make frontier technology approachable: learn in the open, build in teams and share what we find.", tag: "Why" },
    { title: "Weekly sessions", description: "Hands-on evenings on web, AI and design. Bring a laptop and a question; leave with something working.", tag: "Weekly" },
    { title: "Build nights", description: "Small teams pick a project, split the work and demo it at the end of the month.", tag: "Monthly" },
    { title: "Guest talks", description: "Engineers and designers from industry share how they work and what they would do differently.", tag: "Talks" },
    { title: "Mentorship", description: "New members are paired with someone a year ahead for code reviews and career questions.", tag: "Community" },
    { title: "Open to everyone", description: "No experience needed. If you are curious and willing to ask questions, you belong here.", tag: "Join" },
  ],
});
