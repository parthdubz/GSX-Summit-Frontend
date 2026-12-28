import { defineContent } from "../define";

export const projectsContent = defineContent({
  type: "cardGrid",
  eyebrow: "Projects",
  title: "Featured Initiatives",
  intro: "Placeholder projects — replace with real initiatives later.",
  cards: [
    { title: "Project Alpha", description: "A demo initiative card.", tag: "Demo" },
    { title: "Project Beta", description: "Another placeholder entry.", tag: "Demo" },
    { title: "Project Gamma", description: "Swap in real details when ready.", tag: "Demo" },
  ],
});
