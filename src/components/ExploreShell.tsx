'use client';

import { Search, SlidersHorizontal, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { Facet } from '@/lib/catalog';

type Groups = { key: string; label: string; facets: Facet[]; single?: boolean }[];

const Ctx = createContext<{ toggle: (key: string, value: string, single?: boolean) => void; set: (key: string, value?: string) => void; params: URLSearchParams } | null>(null);
const useExplore = () => useContext(Ctx)!;

/** Estado de filtros en la URL: se puede compartir, recargar y volver atrás. */
export function ExploreShell({ groups, sorts, children }: { groups: Groups; sorts: Record<string, string>; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  const [pending, startTransition] = useTransition();
  const sheet = useRef<HTMLDialogElement>(null);

  const go = (next: URLSearchParams) => {
    next.delete('page');
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const set = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    go(next);
  };
  const toggle = (key: string, value: string, single?: boolean) => {
    const current = (params.get(key) ?? '').split(',').filter(Boolean);
    const has = current.includes(value);
    const values = single ? (has ? [] : [value]) : has ? current.filter((v) => v !== value) : [...current, value];
    set(key, values.join(','));
  };

  const activeCount = groups.reduce((n, g) => n + (params.get(g.key)?.split(',').filter(Boolean).length ?? 0), 0) + (params.get('yearFrom') ? 1 : 0) + (params.get('yearTo') ? 1 : 0);

  return (
    <Ctx.Provider value={{ toggle, set, params }}>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox />
        <button
          type="button"
          onClick={() => sheet.current?.showModal()}
          className="inline-flex h-11 items-center gap-2 rounded-full px-4 ring-1 ring-line lg:hidden"
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filtros{activeCount > 0 && <span className="rounded-full bg-lamp px-1.5 text-xs font-semibold text-ink">{activeCount}</span>}
        </button>
        <label className="ml-auto flex items-center gap-2 text-sm text-paper-dim">
          Ordenar por
          <select
            value={params.get('sort') ?? 'relevancia'}
            onChange={(e) => set('sort', e.target.value === 'relevancia' ? undefined : e.target.value)}
            className="h-11 rounded-full border border-line bg-ink-2 px-3 text-paper focus:border-lamp/70 focus:outline-none"
          >
            {Object.entries(sorts).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[15rem_1fr]">
        <aside aria-label="Filtros" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]">
            <FilterGroups groups={groups} />
          </div>
        </aside>
        <div aria-busy={pending} className={`motion-safe:transition-opacity ${pending ? 'opacity-50' : ''}`}>
          {children}
        </div>
      </div>

      <dialog
        ref={sheet}
        aria-label="Filtros"
        className="mb-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl border-t border-line bg-ink-2 p-0 text-paper backdrop:bg-black/70 lg:hidden"
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-line/70 bg-ink-2 px-5 py-4">
          <h2 className="marquee text-3xl">Filtros</h2>
          <button type="button" onClick={() => sheet.current?.close()} aria-label="Cerrar filtros" className="rounded-full p-1.5 ring-1 ring-line">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-5 py-4">
          <FilterGroups groups={groups} />
        </div>
        <div className="sticky bottom-0 border-t border-line/70 bg-ink-2 p-4">
          <button type="button" onClick={() => sheet.current?.close()} className="h-12 w-full rounded-full bg-lamp font-semibold text-ink">
            Ver resultados
          </button>
        </div>
      </dialog>
    </Ctx.Provider>
  );
}

function SearchBox() {
  const { set, params } = useExplore();
  const initial = params.get('q') ?? '';
  const [value, setValue] = useState(initial);
  const last = useRef(initial);

  useEffect(() => {
    if (value === last.current) return;
    const id = setTimeout(() => {
      last.current = value;
      set('q', value.trim() || undefined);
    }, 250);
    return () => clearTimeout(id);
  });

  return (
    <div className="relative min-w-0 flex-1 basis-64">
      <label htmlFor="explore-q" className="sr-only">
        Buscar
      </label>
      <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-paper-dim" aria-hidden />
      <input
        id="explore-q"
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Título, director, año, país…"
        className="h-11 w-full rounded-full border border-line bg-ink-2 pl-10 pr-4 placeholder:text-paper-dim/80 focus:border-lamp/70 focus:outline-none"
      />
    </div>
  );
}

function FilterGroups({ groups }: { groups: Groups }) {
  const { toggle, set, params } = useExplore();
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const active = (params.get(g.key) ?? '').split(',');
        if (!g.facets.length) return null;
        return (
          <fieldset key={g.key}>
            <legend className="mb-2 font-semibold">{g.label}</legend>
            <div className="flex flex-wrap gap-2">
              {g.facets.map((f) => {
                const checked = active.includes(f.value);
                return (
                  <label key={f.value} className="cursor-pointer">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={checked}
                      onChange={() => toggle(g.key, f.value, g.single)}
                    />
                    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm text-paper-dim ring-1 ring-line hover:text-paper peer-checked:bg-paper peer-checked:text-ink peer-checked:ring-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lamp">
                      {f.label}
                      <span className="opacity-60">{f.count}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      <fieldset>
        <legend className="mb-2 font-semibold">Años</legend>
        <div className="flex items-center gap-2">
          {(['yearFrom', 'yearTo'] as const).map((k) => (
            <label key={k} className="flex-1">
              <span className="sr-only">{k === 'yearFrom' ? 'Desde el año' : 'Hasta el año'}</span>
              <input
                type="number"
                inputMode="numeric"
                min={1880}
                max={2100}
                placeholder={k === 'yearFrom' ? 'Desde' : 'Hasta'}
                defaultValue={params.get(k) ?? ''}
                onBlur={(e) => set(k, /^\d{4}$/.test(e.target.value) ? e.target.value : undefined)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                className="h-10 w-full rounded-lg border border-line bg-ink px-3 focus:border-lamp/70 focus:outline-none"
              />
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
