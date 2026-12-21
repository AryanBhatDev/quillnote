"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * Content that may be wider than the page. When it is, the box scrolls
 * sideways and becomes a labelled group the keyboard can reach; when it fits,
 * it adds no extra tab stop.
 */
export function Scroller({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setScrolls(element.scrollWidth > element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={box}
      className={`min-w-0 overflow-x-auto ${className}`}
      {...(scrolls ? { tabIndex: 0, role: "group", "aria-label": label } : {})}
    >
      {children}
    </div>
  );
}
