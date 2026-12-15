import type { MetadataRoute } from "next";

/**
 * What crawlers may index. Everything signed-in (accounts, the admin console,
 * a table's own campaign page, one party's page) stays out: those pages are
 * either private or empty to a crawler, and a private table's link is its
 * invitation, so it should never turn up in a search.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/account", "/admin", "/onboarding", "/gm", "/campaign/", "/parties/"],
    },
    sitemap: "https://questsandfables.com/sitemap.xml",
    host: "https://questsandfables.com",
  };
}
