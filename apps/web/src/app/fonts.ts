import localFont from "next/font/local";

/**
 * Geist and Geist Mono, each as two faces: a preloaded one with the characters
 * English pages use (made by scripts/subset-fonts.sh), and the full file, which
 * a browser downloads only for a character outside those ranges. globals.css
 * lists them in that order.
 */
export const GeistSansLatin = localFont({
  src: "./fonts/Geist-Latin.woff2",
  variable: "--font-geist-sans-latin",
  weight: "100 900",
  adjustFontFallback: false,
});

export const GeistMonoLatin = localFont({
  src: "./fonts/GeistMono-Latin.woff2",
  variable: "--font-geist-mono-latin",
  weight: "100 900",
  adjustFontFallback: false,
});

/** Followed by next/font's metric-matched Arial fallback ("GeistSans Fallback"). */
export const GeistSans = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  preload: false,
  // Everything the Latin face leaves out.
  declarations: [
    { prop: "unicode-range", value: "U+0100-200F,U+2028-202F,U+203B-20AB,U+20AD-2121,U+2123-218F,U+2194-2211,U+2213-2712,U+2714-10FFFF" },
  ],
});

/** Its metric-matched "Geist Mono Fallback" face is in globals.css: next/font can only match Arial or Times. */
export const GeistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  preload: false,
  adjustFontFallback: false,
  fallback: ["Geist Mono Fallback", "ui-monospace", "monospace"],
  declarations: [
    { prop: "unicode-range", value: "U+0100-200F,U+2028-202F,U+203B-20AB,U+20AD-2121,U+2123-218F,U+2194-2211,U+2213-2712,U+2714-10FFFF" },
  ],
});
