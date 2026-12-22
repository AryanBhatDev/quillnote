import Link from "next/link";
import { hasPage, matchingHref, type VersionInfo } from "@/lib/docs/versions";
import { ChevronIcon } from "../icons";
import { MenuDisclosure } from "./disclosure";

/** The docs' versions, newest first. Each link goes to the page being read, or to that version's overview when it has no such page. */
export function VersionSwitcher({ versions, current, slug }: { versions: VersionInfo[]; current: string; slug: string }) {
  return (
    <MenuDisclosure
      className="relative"
      summaryClassName="hit-area pressable flex h-control cursor-pointer items-center gap-1 rounded-sm px-2 text-md text-text-2 select-none hover:bg-bg-hover hover:text-text-1"
      summary={
        <>
          <span className="sr-only">Version </span>
          {current}
          <ChevronIcon className="faq-chevron size-4 text-text-3" />
        </>
      }
    >
      <ul aria-label="Versions" className="absolute top-full right-0 z-overlay mt-1 flex w-52 flex-col rounded-lg bg-bg-2 p-1 shadow-elev-2">
        {versions.map((version) => (
          <li key={version.id}>
            <Link
              href={matchingHref(version, slug)}
              prefetch={false}
              aria-current={version.id === current ? "true" : undefined}
              className={`flex min-h-hit flex-col justify-center rounded-md px-3 py-1.5 text-md hover:bg-bg-hover ${
                version.id === current ? "bg-bg-active text-text-1" : "text-text-2"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                {version.id}
                <span className="text-sm text-text-3">{version.latest ? "Latest" : "Earlier version"}</span>
              </span>
              {hasPage(version, slug) ? null : <span className="text-sm text-text-3">No such page, opens its overview</span>}
            </Link>
          </li>
        ))}
      </ul>
    </MenuDisclosure>
  );
}
