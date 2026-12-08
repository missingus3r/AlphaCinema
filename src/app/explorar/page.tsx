import { X } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ExploreShell } from '@/components/ExploreShell';
import { CardSkeleton, MediaCard } from '@/components/MediaCard';
import { parseCatalogQuery, queryCatalog, SORTS, type CatalogResult } from '@/lib/catalog';
import { loadDb } from '@/lib/db';

export const metadata = { title: 'Explorar' };

export default function ExplorePage(props: PageProps<'/explorar'>) {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Explorar</h1>
      <div className="mt-4">
        <Suspense fallback={<ExploreSkeleton />}>
          <Explore searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

const FILTER_KEYS = ['source', 'type', 'genre', 'decade', 'duration', 'language', 'subtitles', 'license'] as const;
const FILTER_LABELS: Record<(typeof FILTER_KEYS)[number], string> = {
  source: 'Colección o canal',
  type: 'Tipo',
  genre: 'Género',
  decade: 'Década',
  duration: 'Duración',
  language: 'Idioma original',
  subtitles: 'Subtítulos disponibles',
  license: 'Licencia',
};

async function Explore({ searchParams }: { searchParams: PageProps<'/explorar'>['searchParams'] }) {
  const sp = await searchParams;
  const query = parseCatalogQuery(sp);
  const result = queryCatalog(await loadDb(), query);
  const groups = FILTER_KEYS.map((key) => ({ key, label: FILTER_LABELS[key], facets: result.facets[key] }));

  return (
    <ExploreShell groups={groups} sorts={SORTS}>
      <ActiveFilters sp={sp} result={result} />
      {result.items.length ? (
        <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
          {result.items.map((card) => (
            <li key={card.id}>
              <MediaCard card={card} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-2xl border border-dashed border-line p-10 text-center">
          <p className="text-lg">No hay títulos con esa combinación.</p>
          <p className="mt-1 text-paper-dim">Prueba quitando un filtro o buscando con otras palabras.</p>
          <Link href="/explorar" className="mt-5 inline-flex h-11 items-center rounded-full bg-lamp px-5 font-semibold text-ink">
            Limpiar filtros
          </Link>
        </div>
      )}
      {result.pages > 1 && (
        <nav aria-label="Páginas" className="mt-10 flex items-center justify-center gap-4">
          {result.page > 1 && <PageLink sp={sp} page={result.page - 1} label="Anteriores" />}
          <span className="text-sm text-paper-dim">
            Página {result.page} de {result.pages}
          </span>
          {result.page < result.pages && <PageLink sp={sp} page={result.page + 1} label="Cargar más" />}
        </nav>
      )}
    </ExploreShell>
  );
}

type SP = Awaited<PageProps<'/explorar'>['searchParams']>;

function toParams(sp: SP) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && v) p.set(k, v);
  return p;
}

function PageLink({ sp, page, label }: { sp: SP; page: number; label: string }) {
  const p = toParams(sp);
  p.set('page', String(page));
  return (
    <Link href={`/explorar?${p}`} className="inline-flex h-11 items-center rounded-full px-5 ring-1 ring-line hover:ring-paper-dim">
      {label}
    </Link>
  );
}

/** Resumen y chips removibles de los filtros activos. */
function ActiveFilters({ sp, result }: { sp: SP; result: CatalogResult }) {
  const params = toParams(sp);
  const chips: { label: string; href: string }[] = [];
  const without = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (value === undefined) next.delete(key);
    else {
      const rest = (next.get(key) ?? '').split(',').filter((v) => v && v !== value);
      if (rest.length) next.set(key, rest.join(','));
      else next.delete(key);
    }
    const qs = next.toString();
    return qs ? `/explorar?${qs}` : '/explorar';
  };

  if (params.get('q')) chips.push({ label: `«${params.get('q')}»`, href: without('q') });
  for (const key of FILTER_KEYS) {
    for (const value of (params.get(key) ?? '').split(',').filter(Boolean)) {
      const label = result.facets[key].find((f) => f.value === value)?.label ?? value;
      chips.push({ label, href: without(key, value) });
    }
  }
  if (params.get('yearFrom')) chips.push({ label: `Desde ${params.get('yearFrom')}`, href: without('yearFrom') });
  if (params.get('yearTo')) chips.push({ label: `Hasta ${params.get('yearTo')}`, href: without('yearTo') });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-2 text-paper-dim" aria-live="polite">
        {result.total === 1 ? '1 título' : `${result.total} títulos`}
      </p>
      {chips.map((c) => (
        <Link
          key={c.href + c.label}
          href={c.href}
          scroll={false}
          className="inline-flex items-center gap-1 rounded-full bg-ink-3 py-1 pl-3 pr-2 text-sm hover:bg-line"
          aria-label={`Quitar filtro ${c.label}`}
        >
          {c.label}
          <X className="size-3.5" aria-hidden />
        </Link>
      ))}
      {chips.length > 1 && (
        <Link href="/explorar" scroll={false} className="text-sm text-paper-dim underline underline-offset-4 hover:text-paper">
          Limpiar filtros
        </Link>
      )}
    </div>
  );
}

function ExploreSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando resultados">
      <div className="skeleton h-11 w-full max-w-xl rounded-full" />
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
