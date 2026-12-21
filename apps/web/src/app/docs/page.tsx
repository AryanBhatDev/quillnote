import { DocsPage, docsMetadata } from "@/components/docs/docs-page";
import { docPage, latestVersion } from "@/lib/docs/library";
import { HOME } from "@/lib/docs/versions";

/** `/docs` shows the latest version's overview. Its links all carry the version, so they stay right after a release. */
export const generateMetadata = () => docsMetadata(latestVersion(), docPage(latestVersion(), HOME));

export default function LatestDocs() {
  return <DocsPage version={latestVersion()} page={docPage(latestVersion(), HOME)} />;
}
