import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { readColorTokens } from "@/lib/design/tokens";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { GeistMono, GeistMonoLatin, GeistSans, GeistSansLatin } from "./fonts";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  // The image is opengraph-image.png in this folder.
  twitter: { card: "summary_large_image" },
};

// theme-color is read from the --bg-0 token at build time, never copied.
const bg0 = readColorTokens()["bg-0"];

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  ...(bg0 && {
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: bg0.light },
      { media: "(prefers-color-scheme: dark)", color: bg0.dark },
    ],
  }),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={[GeistSansLatin, GeistSans, GeistMonoLatin, GeistMono].map((font) => font.variable).join(" ")}>
      <body>{children}</body>
    </html>
  );
}
