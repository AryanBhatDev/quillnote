import { docVersion, docVersions, searchIndex } from "@/lib/docs/library";

/** Each version's own search index, written once at build time. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => docVersions().map(({ id }) => ({ version: id }));

export async function GET(_: Request, { params }: { params: Promise<{ version: string }> }) {
  return Response.json(searchIndex(docVersion((await params).version)));
}
