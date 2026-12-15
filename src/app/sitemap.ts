import type { MetadataRoute } from "next";

const SITE = "https://questsandfables.com";

/** The public pages, the ones worth finding from a search. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number; changeFrequency: "weekly" | "monthly" }[] = [
    { path: "", priority: 1, changeFrequency: "weekly" },
    { path: "/parties", priority: 0.9, changeFrequency: "weekly" },
    { path: "/character-builder", priority: 0.9, changeFrequency: "monthly" },
    { path: "/character-builder/custom", priority: 0.5, changeFrequency: "monthly" },
    { path: "/campaign", priority: 0.6, changeFrequency: "monthly" },
    { path: "/join", priority: 0.6, changeFrequency: "monthly" },
    { path: "/safety", priority: 0.5, changeFrequency: "monthly" },
    { path: "/licence", priority: 0.3, changeFrequency: "monthly" },
    { path: "/sign-in", priority: 0.3, changeFrequency: "monthly" },
  ];
  return pages.map(({ path, priority, changeFrequency }) => ({
    url: `${SITE}${path}`,
    changeFrequency,
    priority,
  }));
}
