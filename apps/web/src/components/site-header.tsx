"use client";

import { type ReactNode, useEffect, useState } from "react";

/**
 * The sticky header (DESIGN-DIRECTIONS §6): translucent with a blur, and a
 * bottom hairline only once the page has scrolled 8px.
 */
export function SiteHeader({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header data-scrolled={scrolled} className="site-header sticky top-0 z-header px-gutter">
      {children}
    </header>
  );
}
