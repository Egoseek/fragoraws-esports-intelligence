import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import { SampleBanner } from "@/components/shell/data-source";
import { Header } from "@/components/shell/header";
import { Sidebar } from "@/components/shell/sidebar";
import "./globals.css";
import "./print.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Cloud9 Esports Intelligence", template: "%s · Cloud9 Esports Intelligence" },
  description: "VALORANT scouting and tactical analysis for professional coaching staff, built on GRID match data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>
          <div className="flex min-h-dvh print:block">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col print:block">
              <SampleBanner />
              <Header />
              <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 lg:px-6">{children}</main>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
