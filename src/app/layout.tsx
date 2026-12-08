import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Hanken_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { BottomNav, BottomNavView } from "@/components/BottomNav";
import { HeaderView, SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const marquee = Big_Shoulders({
  variable: "--font-marquee",
  subsets: ["latin"],
  axes: ["opsz"],
});

const text = Hanken_Grotesk({
  variable: "--font-text",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "AlphaCinema — cine libre y gratis", template: "%s · AlphaCinema" },
  description:
    "Películas, cortos y documentales que se pueden ver gratis y de forma legal, con la licencia y la fuente de cada uno a la vista.",
  applicationName: "AlphaCinema",
};

export const viewport: Viewport = {
  themeColor: "#17181b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${marquee.variable} ${text.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-lamp focus:px-4 focus:py-2 focus:text-ink"
        >
          Saltar al contenido
        </a>
        <Suspense fallback={<HeaderView pathname="" />}>
          <SiteHeader />
        </Suspense>
        <main id="contenido" className="flex-1 pb-24 md:pb-0">
          {children}
        </main>
        <footer className="hidden border-t border-line/60 px-6 py-10 text-sm text-paper-dim md:block">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl">
              AlphaCinema no aloja videos: reproduce con el player oficial de cada fuente o te lleva a ella. Cada obra muestra su
              licencia y su origen.
            </p>
            <nav className="flex gap-6" aria-label="Información">
              <a className="hover:text-paper" href="/fuentes">Fuentes y licencias</a>
              <a className="hover:text-paper" href="/legal">Aviso legal</a>
              <a className="hover:text-paper" href="/ajustes">Ajustes</a>
            </nav>
          </div>
        </footer>
        <Suspense fallback={<BottomNavView pathname="" />}>
          <BottomNav />
        </Suspense>
      </body>
    </html>
  );
}
