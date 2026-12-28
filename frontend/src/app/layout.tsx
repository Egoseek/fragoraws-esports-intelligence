import type { Metadata } from "next";
import { Special_Gothic } from "next/font/google";
import { Suspense } from "react";
import { Tips } from "@/components/kit/tips";
import { Providers } from "@/components/providers";
import { SeasonDecor, SeasonEnd } from "@/components/season/season";
import { AccessLink } from "@/components/shell/access-link";
import { Ahead } from "@/components/shell/ahead";
import { Footer, SampleBanner } from "@/components/shell/data-source";
import { Header } from "@/components/shell/header";
import { MenuPane } from "@/components/shell/menu";
import { SearchPane } from "@/components/shell/search";
import { APP } from "@/lib/brand";
import { PUBLIC_DEMO } from "@/lib/demo";
import { SEASON_EARLY } from "@/lib/season/names";
import "./globals.css";
import "./board.css";
import "./kit.css";
import "./motion.css";
import "./work.css";
import "./analysis.css";
import "./save.css";
import "./season.css";
import "./print.css";

/** One typeface in three widths: see "type-wide" and "type-figure" in globals.css. */
const specialGothic = Special_Gothic({
  variable: "--font-special-gothic",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  // Next.js has no measurements of this typeface, so it cannot make a matching stand-in by itself.
  adjustFontFallback: false,
  fallback: ["Arial", "sans-serif"],
});

export const metadata: Metadata = {
  title: { default: APP, template: `%s · ${APP}` },
  description: `VALORANT scouting and tactical analysis for professional coaching staff, built on GRID match data.${PUBLIC_DEMO ? " Public demo with invented matches." : ""}`,
  // Search engines must not list invented results.
  robots: PUBLIC_DEMO ? { index: false, follow: false } : undefined,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script writes the season of the reader into <html>, which the server cannot know.
    <html lang="en" data-scroll-behavior="smooth" className={`dark ${specialGothic.variable} antialiased motion-safe:scroll-smooth`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SEASON_EARLY }} />
      </head>
      <body className="flex min-h-dvh flex-col print:block">
        <Providers>
          <a href="#content" className="sr-only z-50 bg-foreground px-4 py-2 font-semibold text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
            Skip to the page
          </a>
          <SampleBanner />
          <Header />
          <Suspense>
            <SeasonDecor />
          </Suspense>
          <main id="content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <Suspense>
            <SeasonEnd />
          </Suspense>
          <Footer />
          <MenuPane />
          <Suspense>
            <SearchPane />
          </Suspense>
          <Tips />
          <Ahead />
          {PUBLIC_DEMO && (
            <Suspense>
              <AccessLink />
            </Suspense>
          )}
        </Providers>
      </body>
    </html>
  );
}
