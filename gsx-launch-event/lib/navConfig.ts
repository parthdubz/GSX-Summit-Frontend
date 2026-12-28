import { LayoutDashboard, Swords, Trophy, Radio, LifeBuoy, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { Accent } from "./accents";
import type { SectionContent } from "./content/types";
import { homeContent } from "./content/items/home";
import { eventsContent } from "./content/items/events";
import { projectsContent } from "./content/items/projects";
import { aboutContent } from "./content/items/about";
import { teamContent } from "./content/items/team";
import { contactContent } from "./content/items/contact";

export type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  accent: Accent;
  content: SectionContent;
};

export const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Overview", icon: LayoutDashboard, accent: "violet", content: homeContent },
  { id: "events", label: "Arena", icon: Swords, accent: "cyan", content: eventsContent },
  { id: "projects", label: "Leaderboard", icon: Trophy, accent: "amber", content: projectsContent },
  { id: "about", label: "Sessions", icon: Radio, accent: "emerald", content: aboutContent },
  { id: "team", label: "Support", icon: LifeBuoy, accent: "fuchsia", content: teamContent },
  { id: "contact", label: "Customize", icon: SlidersHorizontal, accent: "rose", content: contactContent },
];
