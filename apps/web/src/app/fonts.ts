import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";

/** Geist (GeistSans), with next/font's metric-matched Arial fallback ("GeistSans Fallback"). */
export { GeistSans };

/**
 * Geist Mono (the export name becomes the font-family name). geist's own loader turns next/font's fallback adjustment off and
 * lists generic monospace faces first, so it's loaded here with the
 * metric-matched "Geist Mono Fallback" face from globals.css next in line.
 */
export const GeistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["Geist Mono Fallback", "ui-monospace", "monospace"],
});
