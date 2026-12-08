import { z } from 'zod';
import { dbVersion } from './db';
import { PROVIDER_LABELS } from './providers';
import { CATALOG_MODE, confirmedSubtitleLanguages, DEFAULT_COUNTRY, evidenceForEdition, lookups, resolveAvailability, type Availability } from './rights';
import { normalize } from './text';
import type { Database, Edition, Provider, RightsClass, RightsEvidence, Title, TitleKind } from './types';

export const KIND_LABELS: Record<TitleKind, string> = {
  movie: 'Película',
  short: 'Corto',
  documentary: 'Documental',
  series: 'Serie',
  episode: 'Episodio',
};

export const RIGHTS_LABELS: Record<RightsClass, string> = {
  public_domain_claim: 'Dominio público',
  cc0: 'CC0',
  cc_by: 'CC BY',
  cc_by_sa: 'CC BY-SA',
  cc_by_nc: 'CC BY-NC',
  cc_by_nd: 'CC BY-ND',
  rights_holder_permission: 'Permiso del titular',
  view_only_embeddable: 'Gratis para ver',
  unverified: 'Sin verificar',
};

export const LANGUAGE_LABELS: Record<string, string> = {
  es: 'Español',
  en: 'Inglés',
  pt: 'Portugués',
  de: 'Alemán',
  fr: 'Francés',
  it: 'Italiano',
};

/** Colección o canal de origen de cada ficha. */
export const SOURCE_LABELS: Record<string, string> = {
  blender: 'Blender Studio',
  'ia:feature': 'Internet Archive',
  'ia:silent': 'Cine mudo (Internet Archive)',
  'ia:prelinger': 'Prelinger',
  'yt:dust': 'DUST',
  'yt:shortoftheweek': 'Short of the Week',
  'yt:alter': 'ALTER',
  'yt:crypttv': 'Crypt TV',
  'yt:nfb': 'NFB',
  curado: 'Selección curada',
};

export function sourceOf(t: Title): string {
  if (t.sourceKey) return t.sourceKey;
  if (t.tags.includes('Blender')) return 'blender';
  if (t.tags.includes('Prelinger')) return 'ia:prelinger';
  if (t.tags.includes('cine mudo')) return 'ia:silent';
  if (t.tags.includes('clásico')) return 'ia:feature';
  return 'curado';
}

export const DURATION_BUCKETS = {
  corto: { label: 'Menos de 20 min', test: (m: number) => m < 20 },
  medio: { label: '20 a 70 min', test: (m: number) => m >= 20 && m <= 70 },
  largo: { label: 'Más de 70 min', test: (m: number) => m > 70 },
} as const;

export const SORTS = {
  relevancia: 'Destacados',
  populares: 'Más vistos',
  recientes: 'Agregados recientemente',
  'anio-desc': 'Más nuevos',
  'anio-asc': 'Más antiguos',
  duracion: 'Más cortos primero',
} as const;

const list = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : (Array.isArray(v) ? v : v.split(','))).map((s) => s.trim()).filter(Boolean).slice(0, 60));

const year = z.coerce.number().int().min(1880).max(2100).optional().catch(undefined);

export const catalogQuerySchema = z.object({
  q: z.string().max(120).optional().catch(undefined),
  type: list,
  genre: list,
  decade: list,
  yearFrom: year,
  yearTo: year,
  duration: list,
  language: list,
  subtitles: list,
  provider: list,
  source: list,
  license: list,
  playable: z.enum(['aqui', 'fuente']).optional().catch(undefined),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(2000).optional().catch(undefined),
  pageSize: z.coerce.number().int().min(1).max(60).optional().catch(undefined),
  ids: list,
});

export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

export function parseCatalogQuery(input: URLSearchParams | Record<string, string | string[] | undefined>): CatalogQuery {
  const record: Record<string, string | string[]> = {};
  if (input instanceof URLSearchParams) {
    for (const key of new Set(input.keys())) {
      const all = input.getAll(key);
      record[key] = all.length > 1 ? all : all[0];
    }
  } else {
    for (const [k, v] of Object.entries(input)) if (v !== undefined) record[k] = v;
  }
  return catalogQuerySchema.parse(record);
}

export interface TitleCard {
  id: string;
  slug: string;
  kind: TitleKind;
  kindLabel: string;
  title: string;
  originalTitle?: string;
  year?: number;
  runtimeMinutes?: number;
  genres: string[];
  directors: string[];
  backdropUrl?: string;
  posterUrl?: string;
  posterLowRes: boolean;
  playableHere: boolean;
  availabilityState: Availability['state'];
  providers: string[];
  source: string;
  sourceLabel: string;
  subtitleLanguages: string[];
  rightsClass: RightsClass;
  rightsLabel: string;
  rightsApproved: boolean;
  featured: boolean;
  curated: boolean;
  popularity: number;
  synopsis?: string;
  synopsisLang?: string;
  createdAt: string;
}

interface Indexed {
  title: Title;
  card: TitleCard;
  providerKeys: Provider[];
  haystack: string;
  titleText: string;
}

export function primaryEvidence(db: Database, titleId: string): RightsEvidence | undefined {
  const eds = lookups(db).editionsByTitle.get(titleId) ?? [];
  const primary = eds.find((e) => e.primary) ?? eds[0];
  return primary ? evidenceForEdition(db, primary.id) : undefined;
}

export function rightsLabel(ev: RightsEvidence | undefined): string {
  if (!ev) return 'Sin evidencia';
  return ev.licenseName ?? RIGHTS_LABELS[ev.rightsClass];
}

function toCard(db: Database, t: Title, country: string): { card: TitleCard; providerKeys: Provider[] } {
  const availability = resolveAvailability(db, t, country);
  const ev = primaryEvidence(db, t.id);
  const providerKeys = [...new Set(availability.options.map((o) => o.option.provider))];
  const source = sourceOf(t);
  return {
    providerKeys,
    card: {
      id: t.id,
      slug: t.slug,
      kind: t.kind,
      kindLabel: KIND_LABELS[t.kind],
      title: t.title,
      originalTitle: t.originalTitle,
      year: t.releaseYear,
      runtimeMinutes: t.runtimeMinutes,
      genres: t.genres,
      directors: t.directors,
      backdropUrl: t.backdropUrl,
      posterUrl: t.posterUrl,
      posterLowRes: !!t.posterLowRes,
      playableHere: availability.playableHere,
      availabilityState: availability.state,
      providers: providerKeys.map((p) => PROVIDER_LABELS[p]),
      source,
      sourceLabel: SOURCE_LABELS[source] ?? source,
      subtitleLanguages: confirmedSubtitleLanguages(availability),
      rightsClass: ev?.rightsClass ?? 'unverified',
      rightsLabel: rightsLabel(ev),
      rightsApproved: ev?.reviewStatus === 'approved',
      featured: !!t.featured,
      curated: t.origin !== 'auto',
      popularity: t.popularity ?? 0,
      synopsis: t.synopsis,
      synopsisLang: t.synopsisLang,
      createdAt: t.createdAt,
    },
  };
}

// El índice de búsqueda se arma una vez por versión de la base (miles de fichas).
const indexCache = new WeakMap<Database, { key: string; items: Indexed[] }>();

function index(db: Database, country: string): Indexed[] {
  const key = `${dbVersion()}|${country}|${CATALOG_MODE}|${db.titles.length}`;
  const cached = indexCache.get(db);
  if (cached?.key === key) return cached.items;
  const items = db.titles
    .filter((t) => t.publicationState === 'approved')
    .map((title) => {
      const { card, providerKeys } = toCard(db, title, country);
      const titleText = normalize([title.title, title.originalTitle, ...title.alternateTitles].filter(Boolean).join(' '));
      const haystack = normalize(
        [titleText, title.releaseYear, ...title.directors, ...title.creators, ...title.genres, ...title.tags, ...title.countries, KIND_LABELS[title.kind]].join(' '),
      );
      return { title, card, providerKeys, haystack, titleText };
    });
  indexCache.set(db, { key, items });
  return items;
}

function score(item: Indexed, tokens: string[], phrase: string): number {
  if (!tokens.length) return 0;
  if (!tokens.every((tok) => item.haystack.includes(tok))) return -1;
  let s = 1;
  if (item.titleText === phrase) s += 100;
  else if (item.titleText.startsWith(phrase)) s += 50;
  else if (item.titleText.includes(phrase)) s += 25;
  s += tokens.filter((tok) => item.titleText.includes(tok)).length * 5;
  return s;
}

export const decadeOf = (y?: number) => (y ? `${Math.floor(y / 10) * 10}` : undefined);

function durationBucket(m?: number): keyof typeof DURATION_BUCKETS | undefined {
  if (!m) return undefined;
  return (Object.keys(DURATION_BUCKETS) as (keyof typeof DURATION_BUCKETS)[]).find((k) => DURATION_BUCKETS[k].test(m));
}

export interface Facet {
  value: string;
  label: string;
  count: number;
}

export type FacetKey = 'type' | 'genre' | 'decade' | 'duration' | 'language' | 'subtitles' | 'source' | 'license';

export interface CatalogResult {
  items: TitleCard[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  facets: Record<FacetKey, Facet[]>;
}

/** Destacados: primero lo curado y destacado, después lo más visto. */
const featuredOrder = (a: Indexed, b: Indexed) =>
  Number(b.card.featured) - Number(a.card.featured) ||
  Number(b.card.curated) - Number(a.card.curated) ||
  b.card.popularity - a.card.popularity ||
  a.title.title.localeCompare(b.title.title, 'es');

/** Filtros combinables; cada faceta cuenta sobre el resto de los filtros activos. */
export function queryCatalog(db: Database, query: CatalogQuery, country = DEFAULT_COUNTRY): CatalogResult {
  const items = index(db, country);
  const phrase = normalize(query.q ?? '');
  const tokens = phrase ? phrase.split(' ') : [];

  const tests: Record<FacetKey | 'provider' | 'playable', (i: Indexed) => boolean> = {
    type: (i) => !query.type.length || query.type.includes(i.title.kind),
    genre: (i) => !query.genre.length || query.genre.some((g) => i.title.genres.includes(g)),
    decade: (i) => !query.decade.length || query.decade.includes(decadeOf(i.title.releaseYear) ?? ''),
    duration: (i) => !query.duration.length || query.duration.includes(durationBucket(i.title.runtimeMinutes) ?? ''),
    language: (i) =>
      !query.language.length ||
      query.language.some((l) => (l === 'none' ? i.title.originalLanguages.length === 0 : i.title.originalLanguages.includes(l))),
    subtitles: (i) => !query.subtitles.length || query.subtitles.every((l) => i.card.subtitleLanguages.includes(l)),
    source: (i) => !query.source.length || query.source.includes(i.card.source),
    license: (i) => !query.license.length || query.license.includes(i.card.rightsClass),
    provider: (i) => !query.provider.length || query.provider.some((p) => i.providerKeys.includes(p as Provider)),
    playable: (i) => !query.playable || (query.playable === 'aqui' ? i.card.playableHere : !i.card.playableHere),
  };
  const ids = query.ids.length ? new Set(query.ids) : null;
  const base = (i: Indexed) =>
    (!ids || ids.has(i.title.id) || ids.has(i.title.slug)) &&
    (query.yearFrom === undefined || (i.title.releaseYear ?? 0) >= query.yearFrom) &&
    (query.yearTo === undefined || (i.title.releaseYear ?? 9999) <= query.yearTo);

  const scored = items.map((i) => ({ i, s: score(i, tokens, phrase) })).filter(({ i, s }) => s >= 0 && base(i));
  const keys = Object.keys(tests) as (keyof typeof tests)[];
  const passesExcept = (i: Indexed, skip?: keyof typeof tests) => keys.every((k) => k === skip || tests[k](i));

  const matched = scored.filter(({ i }) => passesExcept(i));
  const sort = query.sort ?? 'relevancia';
  matched.sort((a, b) => {
    const ta = a.i.title;
    const tb = b.i.title;
    switch (sort) {
      case 'populares':
        return b.i.card.popularity - a.i.card.popularity;
      case 'recientes':
        return tb.createdAt.localeCompare(ta.createdAt);
      case 'anio-desc':
        return (tb.releaseYear ?? 0) - (ta.releaseYear ?? 0);
      case 'anio-asc':
        return (ta.releaseYear ?? 9999) - (tb.releaseYear ?? 9999);
      case 'duracion':
        return (ta.runtimeMinutes ?? 9999) - (tb.runtimeMinutes ?? 9999);
      default:
        return b.s - a.s || featuredOrder(a.i, b.i);
    }
  });

  const facetOf = (key: FacetKey, valuesOf: (i: Indexed) => string[], label: (v: string) => string, order?: (a: Facet, b: Facet) => number) => {
    const counts = new Map<string, number>();
    for (const { i } of scored) {
      if (!passesExcept(i, key)) continue;
      for (const v of new Set(valuesOf(i))) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const facets = [...counts].map(([value, count]) => ({ value, count, label: label(value) }));
    return facets.sort(order ?? ((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es')));
  };

  const pageSize = query.pageSize ?? 24;
  const total = matched.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(query.page ?? 1, pages);

  return {
    items: matched.slice((page - 1) * pageSize, page * pageSize).map(({ i }) => i.card),
    total,
    page,
    pageSize,
    pages,
    facets: {
      type: facetOf('type', (i) => [i.title.kind], (v) => KIND_LABELS[v as TitleKind] ?? v),
      genre: facetOf('genre', (i) => i.title.genres, (v) => v),
      source: facetOf('source', (i) => [i.card.source], (v) => SOURCE_LABELS[v] ?? v),
      decade: facetOf('decade', (i) => [decadeOf(i.title.releaseYear) ?? ''].filter(Boolean), (v) => `Años ${v}`, (a, b) => b.value.localeCompare(a.value)),
      duration: facetOf('duration', (i) => [durationBucket(i.title.runtimeMinutes) ?? ''].filter(Boolean), (v) => DURATION_BUCKETS[v as keyof typeof DURATION_BUCKETS].label, (a, b) => Object.keys(DURATION_BUCKETS).indexOf(a.value) - Object.keys(DURATION_BUCKETS).indexOf(b.value)),
      language: facetOf('language', (i) => (i.title.originalLanguages.length ? i.title.originalLanguages : ['none']), (v) => (v === 'none' ? 'Sin diálogos o mudo' : LANGUAGE_LABELS[v] ?? v)),
      subtitles: facetOf('subtitles', (i) => i.card.subtitleLanguages, (v) => LANGUAGE_LABELS[v] ?? v),
      license: facetOf('license', (i) => [i.card.rightsClass], (v) => RIGHTS_LABELS[v as RightsClass] ?? v),
    },
  };
}

export interface TitleView {
  title: Title;
  card: TitleCard;
  availability: Availability;
  editions: { edition: Edition; evidence: RightsEvidence | undefined }[];
  related: TitleCard[];
}

export function getTitleView(db: Database, slug: string, country = DEFAULT_COUNTRY): TitleView | null {
  const title = db.titles.find((t) => t.slug === slug);
  if (!title || (title.publicationState !== 'approved' && title.publicationState !== 'suspended')) return null;
  const availability = resolveAvailability(db, title, country);
  const editions = (lookups(db).editionsByTitle.get(title.id) ?? [])
    .slice()
    .sort((a, b) => Number(!!b.primary) - Number(!!a.primary))
    .map((edition) => ({ edition, evidence: evidenceForEdition(db, edition.id) }));
  const { card } = toCard(db, title, country);
  const related = queryCatalog(db, parseCatalogQuery({ genre: title.genres.slice(0, 2), pageSize: '13' }), country)
    .items.filter((c) => c.id !== title.id)
    .slice(0, 12);
  return { title, card, availability, editions, related };
}

const RAIL_SIZE = 20;

/** Diapositivas del inicio: obras con buena imagen, mezclando fuentes. */
function heroSlides(all: TitleCard[]): TitleCard[] {
  const withImage = all.filter((c) => c.playableHere && (c.backdropUrl || (c.posterUrl && !c.posterLowRes)) && c.synopsis);
  const pick = (pred: (c: TitleCard) => boolean, n: number) => withImage.filter(pred).slice(0, n);
  const slides = [
    ...pick((c) => c.featured, 1),
    ...pick((c) => c.source === 'blender' && !c.featured, 3),
    // Cortos de canales curados, de al menos 6 minutos (no clips ni sketches).
    ...pick((c) => ['yt:dust', 'yt:alter', 'yt:shortoftheweek'].includes(c.source) && (c.runtimeMinutes ?? 0) >= 6, 3),
    ...pick((c) => c.source.startsWith('ia:') && !!c.posterUrl && !c.posterLowRes, 2),
  ];
  return [...new Map(slides.map((s) => [s.id, s])).values()].slice(0, 8);
}

/** Filas del inicio. */
export function homeRails(db: Database, country = DEFAULT_COUNTRY) {
  const all = index(db, country)
    .map((i) => i.card)
    .sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.curated) - Number(a.curated) || b.popularity - a.popularity);
  const byPopularity = [...all].sort((a, b) => b.popularity - a.popularity);
  const take = (items: TitleCard[]) => items.slice(0, RAIL_SIZE);
  const candidates = [
    { key: 'yt', title: 'Cortos nuevos de los canales', href: '/explorar?sort=recientes&source=yt:dust,yt:shortoftheweek,yt:alter,yt:crypttv,yt:nfb', items: take([...all].filter((c) => c.source.startsWith('yt:')).sort((a, b) => b.createdAt.localeCompare(a.createdAt))) },
    { key: 'blender', title: 'Películas abiertas de Blender', href: '/explorar?source=blender', items: take(all.filter((c) => c.source === 'blender')) },
    { key: 'subs-es', title: 'Con subtítulos en español', href: '/explorar?subtitles=es', items: take(all.filter((c) => c.subtitleLanguages.includes('es'))) },
    { key: 'clasicos', title: 'Clásicos más vistos', href: '/explorar?type=movie&sort=populares', items: take(byPopularity.filter((c) => c.kind === 'movie' && (c.year ?? 9999) < 1975)) },
    { key: 'terror', title: 'Terror', href: '/explorar?genre=Terror&sort=populares', items: take(byPopularity.filter((c) => c.genres.includes('Terror'))) },
    { key: 'mudo', title: 'Cine mudo', href: '/explorar?yearTo=1929&sort=populares', items: take(byPopularity.filter((c) => (c.year ?? 9999) <= 1929)) },
    { key: 'scifi', title: 'Ciencia ficción', href: '/explorar?genre=Ciencia%20ficci%C3%B3n&sort=populares', items: take(byPopularity.filter((c) => c.genres.includes('Ciencia ficción'))) },
    { key: 'docs', title: 'Documentales y cine educativo', href: '/explorar?type=documentary&sort=populares', items: take(byPopularity.filter((c) => c.kind === 'documentary')) },
  ];
  // Una fila que repite exactamente a otra anterior no aporta nada.
  const seen = new Set<string>();
  const rails = candidates.filter((r) => {
    const sig = r.items.map((i) => i.id).sort().join();
    if (r.items.length < 3 || seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
  return { slides: heroSlides(all), rails };
}
