import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Written to a file by the static export.
export const dynamic = "force-static";

/**
 * Crawlers that find pages for search results and AI answers, or open a page
 * because someone asked about it. Named so that a later rule for every other
 * crawler (`*`) can't shut them out by accident.
 */
const SEARCH_AND_ANSWERS = [
  "Googlebot",
  "Bingbot",
  "Applebot",
  "DuckAssistBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "meta-webindexer",
  "meta-externalfetcher",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: SEARCH_AND_ANSWERS, allow: "/" },
      { userAgent: "*", allow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
