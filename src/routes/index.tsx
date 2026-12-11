import { createFileRoute } from "@tanstack/react-router";
import { Game } from "@/components/Game";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Landgrab — Historical conquest game" },
      { name: "description", content: "Command shifting front lines across Atlantic and historical war scenarios." },
      { property: "og:title", content: "Landgrab — Historical conquest game" },
      { property: "og:description", content: "Command shifting front lines across Atlantic and historical war scenarios." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Game,
});
