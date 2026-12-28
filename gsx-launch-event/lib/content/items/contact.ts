import { defineContent } from "../define";

export const contactContent = defineContent({
  type: "contactForm",
  eyebrow: "Contact",
  title: "Get In Touch",
  intro: "Placeholder contact form.",
  fields: [
    { label: "Name", kind: "text", placeholder: "Your name" },
    { label: "Email", kind: "email", placeholder: "you@example.com" },
    { label: "Message", kind: "textarea", placeholder: "What's on your mind?" },
  ],
  submitLabel: "Send message",
  disabledNote: "Form submission isn't connected yet.",
});
