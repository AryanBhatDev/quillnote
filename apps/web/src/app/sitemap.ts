import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Written to a file by the static export.
export const dynamic = "force-static";

/** Every page that should appear in search results. Each must name itself as its canonical address. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/` }];
}
