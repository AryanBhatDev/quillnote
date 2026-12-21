import { DocsPage, docsMetadata } from "@/components/docs/docs-page";
import { docPage, docVersion, docVersions } from "@/lib/docs/library";
import { HOME } from "@/lib/docs/versions";

type Props = { params: Promise<{ version: string; page: string }> };

export const dynamicParams = false;
export const generateStaticParams = () =>
  docVersions().flatMap(({ id, pages }) => pages.filter(({ slug }) => slug !== HOME).map(({ slug }) => ({ version: id, page: slug })));

export async function generateMetadata({ params }: Props) {
  const { version, page } = await params;
  return docsMetadata(docVersion(version), docPage(docVersion(version), page));
}

export default async function VersionPage({ params }: Props) {
  const { version, page } = await params;
  return <DocsPage version={docVersion(version)} page={docPage(docVersion(version), page)} />;
}
