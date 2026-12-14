"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CopyButton } from "./copy-button";

export const packageManagers = ["npm", "pnpm", "bun"] as const;
export type PackageManager = (typeof packageManagers)[number];

export const installCommands: Record<PackageManager, string> = {
  npm: "npm install -g quillnote",
  pnpm: "pnpm add -g quillnote",
  bun: "bun add -g quillnote",
};

const STORAGE_KEY = "quillnote:pm";

function isPackageManager(value: unknown): value is PackageManager {
  return packageManagers.includes(value as PackageManager);
}

/**
 * npm / pnpm / bun tabs over the install command (direction.md, Install box):
 * a §4.5 segmented control over a §4.2 copyable field. Renders npm on the
 * server; a stored choice is applied after hydration inside fixed-width
 * boxes, so nothing shifts. Under the field, `note` (the fact line) shares
 * its place with a copy error, so an error appears inline without moving
 * anything.
 */
export function InstallBox({ note }: { note: ReactNode }) {
  const [selected, setSelected] = useState<PackageManager>("npm");
  const [copyError, setCopyError] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // The box appears more than once on the page (hero and the closing section).
  const uid = useId();

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (isPackageManager(stored)) setSelected(stored);
    } catch {
      // Storage can be unavailable (private mode, blocked); npm stays.
    }
  }, []);

  function select(pm: PackageManager, focus = false) {
    setSelected(pm);
    setCopyError(null);
    if (focus) tabRefs.current[packageManagers.indexOf(pm)]?.focus();
    try {
      localStorage.setItem(STORAGE_KEY, pm);
    } catch {
      // Not remembering the choice is fine.
    }
  }

  // Arrow keys, Home and End move between tabs and select (automatic activation).
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = packageManagers.indexOf(selected);
    const last = packageManagers.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const pm = packageManagers[next];
    if (pm) select(pm, true);
  }

  const index = packageManagers.indexOf(selected);
  const command = installCommands[selected];

  return (
    <div className="flex w-full flex-col gap-2">
      <div
        role="tablist"
        aria-label="Package manager"
        onKeyDown={onKeyDown}
        className="relative grid h-control w-fit grid-cols-3 rounded-md bg-bg-well p-0.5"
      >
        {/* The selected-item surface: one element that travels between equal-width items. */}
        <span
          aria-hidden
          className="segment-indicator pointer-events-none absolute inset-y-0.5 left-0.5 w-14 rounded-sm bg-bg-3 shadow-elev-1"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {packageManagers.map((pm, i) => (
          <button
            key={pm}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${pm}`}
            aria-selected={pm === selected}
            aria-controls={`${uid}-panel`}
            tabIndex={pm === selected ? 0 : -1}
            onClick={() => select(pm)}
            className={`hit-area pressable relative h-6.5 w-14 rounded-sm font-mono text-mono-xs select-none ${
              pm === selected ? "text-text-1" : "text-text-3 hover:text-text-2"
            }`}
          >
            {pm}
          </button>
        ))}
      </div>

      <div className="flex h-control-lg items-center gap-2 rounded-md border border-line-2 bg-bg-2 pr-1.5 pl-3">
        <span aria-hidden className="font-mono text-mono-sm text-text-4 select-none">
          $
        </span>
        <code
          id={`${uid}-panel`}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${selected}`}
          className="min-w-0 flex-1 truncate font-mono text-mono-sm text-text-1 select-all"
        >
          {command}
        </code>
        <CopyButton text={command} label="Copy install command" onError={setCopyError} />
      </div>

      <div className="mt-1 grid font-mono text-mono-xs text-balance">
        <p className={`col-start-1 row-start-1 text-text-3 ${copyError ? "invisible" : ""}`}>{note}</p>
        <p role="alert" className={`col-start-1 row-start-1 text-danger-ink ${copyError ? "" : "invisible"}`}>
          {copyError}
        </p>
      </div>
    </div>
  );
}
