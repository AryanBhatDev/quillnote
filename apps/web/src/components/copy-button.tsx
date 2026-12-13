"use client";

import { useEffect, useRef, useState } from "react";
import { dur } from "@/lib/design/motion";
import { CheckIcon, CopyIcon } from "./icons";

type State = "idle" | "copied" | "failed";

/**
 * A 28px ghost icon button that copies `text` (§4.2 copyable field). The icon
 * cross-fades to a check for --dur-success, and a polite live region says
 * "Copied". If the clipboard is refused, the live region says how to copy by
 * hand instead (errors inline, no toast).
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    timer.current = setTimeout(() => setState("idle"), dur.success);
  }

  const copied = state === "copied";

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={copy}
        className="hit-area pressable grid size-control-sm shrink-0 place-items-center rounded-sm text-text-3 select-none hover:bg-bg-hover hover:text-text-1"
      >
        <CopyIcon className="swap-icon col-start-1 row-start-1 size-4" data-hidden={copied} />
        <CheckIcon className="swap-icon col-start-1 row-start-1 size-4" data-hidden={!copied} />
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Copied" : state === "failed" ? "Couldn't copy. Select the command and copy it." : ""}
      </span>
    </>
  );
}
