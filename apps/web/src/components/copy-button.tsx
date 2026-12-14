"use client";

import { useEffect, useRef, useState } from "react";
import { dur } from "@/lib/design/motion";
import { CheckIcon, CopyIcon } from "./icons";

export const COPY_FAILED = "Couldn't copy. Select the command and copy it.";

/**
 * A 28px ghost icon button that copies `text` (§4.2 copyable field). The icon
 * cross-fades to a check for --dur-success, and a polite live region says
 * "Copied". If the clipboard is refused, the icon stays and `onError` gets the
 * message for the owner to show inline, next to the field (§4.1 step 3: no
 * toast, no shake); a later success clears it.
 */
export function CopyButton({
  text,
  label,
  onError,
}: {
  text: string;
  label: string;
  onError: (message: string | null) => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopied(false);
      onError(COPY_FAILED);
      return;
    }
    onError(null);
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), dur.success);
  }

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
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}
