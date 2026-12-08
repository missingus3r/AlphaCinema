import Link from 'next/link';
import { Suspense } from 'react';
import { HeroCarousel } from '@/components/HeroCarousel';
import { Rail, RailSkeleton } from '@/components/Rail';
import { homeRails } from '@/lib/catalog';
import { loadDb } from '@/lib/db';
import { formatRuntime } from '@/lib/text';

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const { slides, rails } = homeRails(await loadDb());
  return (
    <>
      <HeroCarousel
        slides={slides.map((c) => ({
          slug: c.slug,
          title: c.title,
          meta: [`${c.kindLabel}${c.year ? ` de ${c.year}` : ''}`, formatRuntime(c.runtimeMinutes), c.directors.length ? `dirigido por ${c.directors.join(' y ')}` : null]
            .filter(Boolean)
            .join(', '),
          synopsis: c.synopsis,
          synopsisLang: c.synopsisLang,
          backdropUrl: c.backdropUrl,
          posterUrl: c.posterUrl,
          sourceLabel: c.sourceLabel,
          rightsLabel: c.rightsLabel,
        }))}
      />

      <div className="pb-16">
        {rails.map((rail) => (
          <Rail key={rail.key} title={rail.title} href={rail.href} items={rail.items} />
        ))}
      </div>

      <section className="mx-auto mb-16 max-w-7xl px-4 md:px-6">
        <div className="grid gap-6 rounded-2xl border border-line/70 bg-ink-2 p-6 md:grid-cols-[1fr_auto] md:items-center md:p-8">
          <div>
            <h2 className="marquee text-3xl">Todo el cine abierto, en un solo lugar</h2>
            <p className="mt-2 max-w-2xl leading-relaxed text-paper-dim">
              AlphaCinema no aloja videos: los reproduce con el reproductor oficial de cada fuente y muestra la licencia y el
              origen de cada obra. El catálogo se actualiza solo todos los días.
            </p>
          </div>
          <Link href="/fuentes" className="inline-flex h-11 items-center justify-center rounded-full px-5 font-medium ring-1 ring-line hover:ring-paper-dim">
            Fuentes y licencias
          </Link>
        </div>
      </section>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando catálogo">
      <div className="mx-auto flex min-h-[min(78vh,720px)] max-w-7xl flex-col justify-end px-4 pb-20 md:px-6">
        <div className="skeleton h-5 w-72 rounded" />
        <div className="skeleton mt-4 h-28 w-[min(36rem,90%)] rounded" />
        <div className="skeleton mt-6 h-5 w-[min(30rem,80%)] rounded" />
      </div>
      <RailSkeleton />
      <RailSkeleton />
    </div>
  );
}
