import type { MetadataRoute } from "next";
import { docVersions } from "@/lib/docs/library";
import { pageHref } from "@/lib/docs/versions";
import { SITE_URL } from "@/lib/site";

// Written to a file by the static export.
export const dynamic = "force-static";

/** Every page that should appear in search results. Each must name itself as its canonical address, so `/docs` isn't here. */
export default function sitemap(): MetadataRoute.Sitemap {
  const docs = docVersions().flatMap(({ id, pages }) => pages.map(({ slug }) => pageHref(id, slug)));
  return ["/", ...docs].map((path) => ({ url: `${SITE_URL}${path}` }));
}
