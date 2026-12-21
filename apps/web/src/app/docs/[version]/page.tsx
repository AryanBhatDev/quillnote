import { DocsPage, docsMetadata } from "@/components/docs/docs-page";
import { docPage, docVersion, docVersions } from "@/lib/docs/library";
import { HOME } from "@/lib/docs/versions";

type Props = { params: Promise<{ version: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => docVersions().map(({ id }) => ({ version: id }));

export async function generateMetadata({ params }: Props) {
  const version = docVersion((await params).version);
  return docsMetadata(version, docPage(version, HOME));
}

export default async function VersionHome({ params }: Props) {
  const version = docVersion((await params).version);
  return <DocsPage version={version} page={docPage(version, HOME)} />;
}
