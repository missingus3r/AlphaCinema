'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/', label: 'Inicio' },
  { href: '/explorar', label: 'Explorar' },
  { href: '/mi-lista', label: 'Mi lista' },
  { href: '/fuentes', label: 'Fuentes' },
];

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2" aria-label="AlphaCinema, inicio">
      <span className="relative grid size-7 place-items-center rounded-full bg-lamp/15">
        <span className="size-2.5 rounded-full bg-lamp shadow-[0_0_14px_3px] shadow-lamp/60" />
      </span>
      <span className="marquee text-[1.7rem] leading-none tracking-wide">AlphaCinema</span>
    </Link>
  );
}

export function SiteHeader() {
  return <HeaderView pathname={usePathname()} />;
}

/** Sin hooks: también sirve de fallback estático mientras se resuelve la URL. */
export function HeaderView({ pathname }: { pathname: string }) {
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-40 border-b border-line/50 bg-ink/85 backdrop-blur-md supports-[backdrop-filter]:bg-ink/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 md:px-6">
        <Logo />
        <nav aria-label="Principal" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className="rounded-full px-3.5 py-1.5 text-[0.95rem] text-paper-dim transition-colors hover:text-paper aria-[current=page]:bg-ink-3 aria-[current=page]:text-paper"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <form action="/explorar" role="search" className="ml-auto flex items-center">
          <label htmlFor="header-q" className="sr-only">
            Buscar películas
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-paper-dim" aria-hidden />
            <input
              id="header-q"
              name="q"
              type="search"
              placeholder="Buscar título, director, año…"
              className="h-10 w-44 rounded-full border border-line bg-ink-2 pl-9 pr-4 text-sm text-paper placeholder:text-paper-dim/80 focus:w-64 focus:border-lamp/70 focus:outline-none sm:w-64 sm:focus:w-80 motion-safe:transition-[width]"
            />
          </div>
        </form>
      </div>
    </header>
  );
}
