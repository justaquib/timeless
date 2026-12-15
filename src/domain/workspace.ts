export type Section =
  | "dashboard"
  | "compose"
  | "templates"
  | "audience"
  | "follow-up"
  | "activity"
  | "tasks"
  | "vault"
  | "scraper"
  | "preferences";

export const sectionDetails: Record<Section, { title: string; description: string }> = {
  dashboard: { title: "Dashboard", description: "A quick view of your outreach and replies." },
  compose: { title: "Compose email", description: "Create a personal note for your client list." },
  templates: { title: "Email templates", description: "Write once, personalize every message." },
  audience: { title: "Your audience", description: "Manage the people you want to reach." },
  "follow-up": {
    title: "Follow up",
    description: "Review and reply to new conversations, manage pending follow-ups, and restore ignored conversations.",
  },
  activity: { title: "Sent emails", description: "Keep track of each individual delivery." },
  tasks: { title: "Tasks", description: "Capture and complete the things on your list." },
  vault: { title: "Vault", description: "Keep private credentials and hidden items in one place." },
  scraper: { title: "Web scraper", description: "Find pages by keyword and date, then share a link." },
  preferences: { title: "Preferences", description: "Shape how Timeless looks and works for you." },
};
