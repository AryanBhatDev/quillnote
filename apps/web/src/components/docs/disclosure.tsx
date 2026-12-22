"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * A `<details>` that behaves like a menu: Esc closes it and gives focus back
 * to its button, and so does moving on to something else on the page. Works
 * as a plain disclosure before the page's script has loaded.
 */
export function MenuDisclosure({ summary, summaryClassName, className = "", children }: { summary: ReactNode; summaryClassName: string; className?: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const element = details.current;
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !element.open) return;
      element.open = false;
      element.querySelector("summary")?.focus();
    };
    const onLeave = (event: Event) => {
      if (element.open && event.target instanceof Node && !element.contains(event.target)) element.open = false;
    };
    element.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onLeave);
    document.addEventListener("focusin", onLeave);
    return () => {
      element.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onLeave);
      document.removeEventListener("focusin", onLeave);
    };
  }, []);

  return (
    <details ref={details} className={`disclosure ${className}`}>
      <summary className={summaryClassName}>{summary}</summary>
      {children}
    </details>
  );
}
