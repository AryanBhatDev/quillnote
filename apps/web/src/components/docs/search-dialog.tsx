"use client";

import Link from "next/link";
import { Fragment, type KeyboardEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { search, type SearchEntry, searchTerms } from "@/lib/docs/search";
import { pageHref } from "@/lib/docs/versions";
import { SearchIcon } from "../icons";

type Index = { state: "none" | "loading" | "failed" } | { state: "ready"; entries: SearchEntry[] };

/**
 * Search over one version of the docs. The index is a static file that's
 * fetched the first time search opens. Results are ordinary links; the arrow
 * keys move between them and the field.
 */
export function DocsSearch({ version }: { version: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState<Index>({ state: "none" });
  const [query, setQuery] = useState("");
  const [shortcut, setShortcut] = useState("");
  const asked = useDeferredValue(query);

  async function load() {
    setIndex({ state: "loading" });
    try {
      const response = await fetch(`${pageHref(version)}/search.json`);
      if (!response.ok) throw new Error(String(response.status));
      setIndex({ state: "ready", entries: (await response.json()) as SearchEntry[] });
    } catch {
      setIndex({ state: "failed" });
    }
  }

  function open() {
    if (dialog.current?.open) return;
    dialog.current?.showModal();
    field.current?.focus();
    field.current?.select();
    if (index.state === "none" || index.state === "failed") void load();
  }
  const latestOpen = useRef(open);
  latestOpen.current = open;

  useEffect(() => {
    setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K");
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      latestOpen.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = useMemo(() => (index.state === "ready" ? search(index.entries, asked) : []), [index, asked]);
  const typed = query.trim() !== "";
  const terms = searchTerms(asked);

  let status = "";
  if (index.state === "loading") status = "Loading search";
  else if (index.state === "ready" && typed) {
    status = results.length === 0 ? `Nothing in the ${version} docs matches “${asked.trim()}”.` : `${results.length} ${results.length === 1 ? "result" : "results"}`;
  }

  /** ↓ and ↑ move through the field and the results; Enter in the field opens the first one. */
  function onKeyDown(event: KeyboardEvent) {
    const links = [...(list.current?.querySelectorAll("a") ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "ArrowDown") links[Math.min(at + 1, links.length - 1)]?.focus();
    else if (event.key === "ArrowUp" && at === 0) field.current?.focus();
    else if (event.key === "ArrowUp" && at > 0) links[at - 1]?.focus();
    else if (event.key === "Enter" && at < 0 && document.activeElement === field.current) links[0]?.click();
    else return;
    event.preventDefault();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-keyshortcuts="Meta+K Control+K"
        className="hit-area pressable flex h-control items-center gap-2 rounded-sm px-2 text-md text-text-2 select-none hover:bg-bg-hover hover:text-text-1 md:bg-bg-1 md:shadow-elev-1"
      >
        <SearchIcon className="size-4 shrink-0" />
        <span className="sr-only md:not-sr-only">Search {version}</span>
        <kbd aria-hidden className="hidden min-w-10 text-right font-sans text-sm text-text-3 md:block">
          {shortcut}
        </kbd>
      </button>

      <dialog
        ref={dialog}
        aria-label={`Search the ${version} docs`}
        onKeyDown={onKeyDown}
        // A click on the backdrop lands on the dialog itself, outside its content.
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
        className="search-dialog max-w-text rounded-xl bg-bg-2 text-text-1 shadow-elev-3 open:flex"
      >
        <div className="flex min-h-0 w-full flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-line-1 px-4">
            <SearchIcon className="size-4 shrink-0 text-text-3" />
            <input
              ref={field}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={`Search the ${version} docs`}
              placeholder={`Search the ${version} docs`}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              className="search-field h-14 min-w-0 flex-1 bg-transparent text-lead text-text-1 placeholder:text-text-3"
            />
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="hit-area pressable h-control shrink-0 rounded-sm px-2 text-md text-text-2 hover:bg-bg-hover hover:text-text-1"
            >
              Close
            </button>
          </div>

          <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
            <p role="status" className={results.length > 0 && typed ? "sr-only" : "px-2 py-3 text-md text-text-3 empty:hidden"}>
              {status}
            </p>
            {index.state === "failed" ? (
              <div role="alert" className="flex items-center justify-between gap-4 px-2 py-2 text-md text-text-2">
                Search didn’t load. Check your connection.
                <button type="button" onClick={load} className="hit-area pressable h-control shrink-0 rounded-sm bg-bg-1 px-3 text-text-1 shadow-elev-1 hover:bg-bg-hover">
                  Try again
                </button>
              </div>
            ) : null}
            {index.state === "ready" && !typed ? (
              <p className="px-2 py-3 text-md text-text-3">Type a command, a key or a question.</p>
            ) : null}
            <ul ref={list} aria-label="Results" hidden={results.length === 0}>
              {results.map((result) => (
                <li key={result.href}>
                  <Link
                    href={result.href}
                    prefetch={false}
                    onClick={() => dialog.current?.close()}
                    className="flex min-h-hit flex-col gap-0.5 rounded-md px-3 py-2 hover:bg-bg-hover focus-visible:bg-bg-active"
                  >
                    <span className="text-lg text-text-1">
                      <Marked text={result.heading ?? result.page} terms={terms} />
                      {result.heading ? <span className="text-sm font-regular text-text-3"> in {result.page}</span> : null}
                    </span>
                    <span className="text-sm break-words text-text-3">
                      <Marked text={result.snippet} terms={terms} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** Text with the searched words marked. */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return text;
  const pattern = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "giu");
  return text.split(pattern).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-transparent text-accent-text">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
