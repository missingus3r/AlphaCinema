import { titleKey, type ArchiveDoc, type CopyrightRefs, type WikidataFilm, type YouTubeChannel, type YouTubeVideo } from './map';

// Lectores de cada fuente. Solo leen metadatos públicos; no bajan videos.

const UA = 'AlphaCinema/0.1 (indice de cine abierto; https://github.com/missingus3r/AlphaCinema)';

async function getJson<T>(url: string, init: RequestInit = {}, timeoutMs = 90_000): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return (await res.json()) as T;
}

// ── Internet Archive ─────────────────────────────────────────────────────────

const ARCHIVE_QUERY =
  'mediatype:movies AND (collection:feature_films OR collection:silent_films OR collection:short_films OR collection:prelinger) AND (licenseurl:(*publicdomain*) OR licenseurl:(*creativecommons*))';
const ARCHIVE_FIELDS = 'identifier,title,year,date,publicdate,runtime,creator,licenseurl,downloads,collection,subject,language,description';

/** La API devuelve a veces listas o números donde se espera texto: se normaliza acá. */
function normalizeArchiveDoc(raw: Record<string, unknown>): ArchiveDoc | null {
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const text = (v: unknown) => {
    const x = one(v);
    return x == null ? undefined : String(x);
  };
  const identifier = text(raw.identifier);
  if (!identifier) return null;
  return {
    identifier,
    title: text(raw.title),
    year: text(raw.year),
    date: text(raw.date),
    publicdate: text(raw.publicdate),
    runtime: text(raw.runtime),
    licenseurl: text(raw.licenseurl),
    downloads: Number(one(raw.downloads)) || 0,
    creator: raw.creator as ArchiveDoc['creator'],
    collection: raw.collection as ArchiveDoc['collection'],
    subject: raw.subject as ArchiveDoc['subject'],
    language: raw.language as ArchiveDoc['language'],
    description: raw.description as ArchiveDoc['description'],
  };
}

/** Todo el catálogo con licencia declarada, paginado con la API de scraping (cursor). */
export async function fetchArchiveCatalog(log: (m: string) => void): Promise<ArchiveDoc[]> {
  const items: ArchiveDoc[] = [];
  let cursor: string | undefined;
  do {
    const url = `https://archive.org/services/search/v1/scrape?q=${encodeURIComponent(ARCHIVE_QUERY)}&fields=${ARCHIVE_FIELDS}&count=5000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const page = await getJson<{ items: Record<string, unknown>[]; cursor?: string; total?: number }>(url);
    items.push(...page.items.map(normalizeArchiveDoc).filter((d): d is ArchiveDoc => !!d));
    cursor = page.cursor;
    log(`Internet Archive: ${items.length} ítems leídos`);
  } while (cursor);
  return items;
}

// ── Wikidata ─────────────────────────────────────────────────────────────────

const WIKIDATA_QUERY = `SELECT ?ia ?labelEs ?poster ?image ?imdb ?pd WHERE {
  ?film wdt:P724 ?ia ; wdt:P31 ?type .
  VALUES ?type { wd:Q11424 wd:Q24862 wd:Q226730 wd:Q93204 wd:Q202866 wd:Q17517379 }
  OPTIONAL { ?film rdfs:label ?labelEs FILTER(LANG(?labelEs) = "es") }
  OPTIONAL { ?film wdt:P3383 ?poster }
  OPTIONAL { ?film wdt:P18 ?image }
  OPTIONAL { ?film wdt:P345 ?imdb }
  OPTIONAL { ?film wdt:P6216 ?cs . BIND(?cs = wd:Q19652 AS ?pd) }
}`;

type Binding = Record<string, { value: string } | undefined>;

/** Películas de Wikidata con ID de Internet Archive: título en español, afiche, IMDb y dominio público. */
export async function fetchWikidataFilms(): Promise<Map<string, WikidataFilm>> {
  const data = await getJson<{ results: { bindings: Binding[] } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(WIKIDATA_QUERY)}`,
    { headers: { Accept: 'application/sparql-results+json' } },
    180_000,
  );
  const map = new Map<string, WikidataFilm>();
  for (const b of data.results.bindings) {
    const ia = b.ia?.value;
    if (!ia) continue;
    const prev = map.get(ia) ?? {};
    map.set(ia, {
      labelEs: prev.labelEs ?? b.labelEs?.value,
      // Se prefiere el afiche (P3383) a una imagen cualquiera (P18).
      poster: b.poster?.value ?? prev.poster ?? b.image?.value,
      imdb: prev.imdb ?? b.imdb?.value,
      publicDomain: prev.publicDomain || b.pd?.value === 'true',
    });
  }
  return map;
}

// ── Referencias de derechos ──────────────────────────────────────────────────

const STATUS = { publicDomain: 'Q19652', copyrighted: 'Q50423863' } as const;
const FILM_TYPES = ['Q11424', 'Q24862', 'Q202866'];

async function wikidataByStatus(status: string, type: string): Promise<[string, number][]> {
  const q = `SELECT ?label ?year WHERE {
    ?film wdt:P6216 wd:${status} ; wdt:P31 wd:${type} .
    ?film rdfs:label ?label FILTER(LANG(?label) = "en")
    OPTIONAL { ?film wdt:P577 ?date }
    BIND(YEAR(?date) AS ?year)
  }`;
  const data = await getJson<{ results: { bindings: Binding[] } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`,
    { headers: { Accept: 'application/sparql-results+json' } },
    180_000,
  );
  return data.results.bindings.map((b) => [b.label!.value, Number(b.year?.value) || 0]);
}

/** Lista curada de Wikipedia, con el motivo documentado por película. */
async function wikipediaPublicDomainList(): Promise<Map<string, number>> {
  const data = await getJson<{ parse: { wikitext: string } }>(
    'https://en.wikipedia.org/w/api.php?action=parse&page=List_of_films_in_the_public_domain_in_the_United_States&prop=wikitext&format=json&formatversion=2',
  );
  const map = new Map<string, number>();
  for (const m of data.parse.wikitext.matchAll(/\|''\[\[(?:[^|\]]*\|)?([^\]]+)\]\]''\s*\|\|\s*(\d{4})/g)) map.set(titleKey(m[1]), Number(m[2]));
  return map;
}

/** Títulos que Wikidata y Wikipedia registran como libres o protegidos, para cruzar por título y año. */
export async function fetchCopyrightRefs(log: (m: string) => void): Promise<CopyrightRefs> {
  const index = (rows: [string, number][]) => {
    const map = new Map<string, Set<number>>();
    for (const [label, year] of rows) {
      const key = titleKey(label);
      if (!key) continue;
      const set = map.get(key) ?? new Set<number>();
      set.add(year);
      map.set(key, set);
    }
    return map;
  };
  // Una consulta caída cambiaría qué se acepta: se reintenta y, si falla igual, falla todo.
  const withRetry = async (status: string, type: string) => {
    try {
      return await wikidataByStatus(status, type);
    } catch {
      await new Promise((r) => setTimeout(r, 5_000));
      return wikidataByStatus(status, type);
    }
  };
  const query = async (status: string) => (await Promise.all(FILM_TYPES.map((t) => withRetry(status, t)))).flat();
  const [pd, cr, wikipedia] = await Promise.all([query(STATUS.publicDomain), query(STATUS.copyrighted), wikipediaPublicDomainList()]);
  log(`Referencias: ${pd.length} obras libres y ${cr.length} protegidas en Wikidata, ${wikipedia.size} en la lista de Wikipedia`);
  return { publicDomain: index(pd), copyrighted: index(cr), wikipedia };
}

// ── YouTube ──────────────────────────────────────────────────────────────────

/** Canales que publican cortos con permiso de sus autores. */
export const YOUTUBE_CHANNELS: YouTubeChannel[] = [
  { key: 'dust', name: 'DUST', channelId: 'UC7sDT8jZ76VLV1u__krUutA', url: 'https://www.youtube.com/@watchdust', genres: ['Ciencia ficción'], kind: 'short' },
  { key: 'shortoftheweek', name: 'Short of the Week', channelId: 'UCyp-EzJrdTOd9uNPvmdst-w', url: 'https://www.youtube.com/@shortoftheweek', genres: [], kind: 'short' },
  { key: 'alter', name: 'ALTER', channelId: 'UCMOB6uDg7e-h8OuCw8dK2_Q', url: 'https://www.youtube.com/@watchalter', genres: ['Terror'], kind: 'short' },
  { key: 'crypttv', name: 'Crypt TV', channelId: 'UCpJ6Dn01AqjvFVN2EiK72Ag', url: 'https://www.youtube.com/@CryptTV', genres: ['Terror'], kind: 'short', minSeconds: 300 },
  { key: 'nfb', name: 'NFB', channelId: 'UCeihXBww7ckKsKDF3JX13gA', url: 'https://www.youtube.com/@NFB', genres: [], kind: 'documentary' },
];

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** Sin clave: el feed RSS público trae los últimos 15 videos de cada canal. */
async function fetchFromRss(ch: YouTubeChannel): Promise<YouTubeVideo[]> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.channelId}`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`RSS de ${ch.name}: ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    videoId: e.match(/<yt:videoId>([^<]+)/)?.[1] ?? '',
    title: decode(e.match(/<title>([^<]+)/)?.[1] ?? ''),
    description: decode(e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? ''),
    publishedAt: e.match(/<published>([^<]+)/)?.[1],
    views: Number(e.match(/views="(\d+)"/)?.[1]) || undefined,
    isShort: /youtube\.com\/shorts\//.test(e.match(/<link rel="alternate" href="([^"]+)"/)?.[1] ?? ''),
  })).filter((v) => v.videoId);
}

/** ¿Se puede incrustar? oEmbed responde 401/403 si el dueño lo desactivó. */
async function oembedEmbeddable(videoId: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return true;
    if (res.status === 401 || res.status === 403 || res.status === 404) return false;
    return null;
  } catch {
    return null;
  }
}

const isoDuration = (d?: string) => {
  const m = d?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : undefined;
};

/** Con YOUTUBE_API_KEY: catálogo completo del canal, con duración y permiso de embed. */
async function fetchFromApi(ch: YouTubeChannel, key: string, max: number): Promise<YouTubeVideo[]> {
  const api = (path: string) => getJson<Record<string, unknown>>(`https://www.googleapis.com/youtube/v3/${path}&key=${key}`);
  const uploads = `UU${ch.channelId.slice(2)}`;
  const ids: string[] = [];
  let pageToken = '';
  do {
    const page = (await api(`playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${pageToken ? `&pageToken=${pageToken}` : ''}`)) as {
      items: { contentDetails: { videoId: string } }[];
      nextPageToken?: string;
    };
    ids.push(...page.items.map((i) => i.contentDetails.videoId));
    pageToken = page.nextPageToken ?? '';
  } while (pageToken && ids.length < max);

  const videos: YouTubeVideo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = (await api(`videos?part=snippet,contentDetails,statistics,status&id=${ids.slice(i, i + 50).join(',')}`)) as {
      items: {
        id: string;
        snippet: { title: string; description: string; publishedAt: string };
        contentDetails: { duration: string };
        statistics: { viewCount?: string };
        status: { embeddable: boolean; privacyStatus: string };
      }[];
    };
    for (const v of batch.items) {
      if (v.status.privacyStatus !== 'public') continue;
      videos.push({
        videoId: v.id,
        title: v.snippet.title,
        description: v.snippet.description,
        publishedAt: v.snippet.publishedAt,
        views: Number(v.statistics.viewCount) || undefined,
        durationSeconds: isoDuration(v.contentDetails.duration),
        embeddable: v.status.embeddable,
      });
    }
  }
  return videos;
}

export async function fetchChannelVideos(ch: YouTubeChannel, log: (m: string) => void): Promise<YouTubeVideo[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    const videos = await fetchFromApi(ch, key, Number(process.env.SYNC_YOUTUBE_MAX ?? 500));
    log(`YouTube ${ch.name}: ${videos.length} videos (API)`);
    return videos;
  }
  const videos = await fetchFromRss(ch);
  for (const v of videos) if (!v.isShort) v.embeddable = await oembedEmbeddable(v.videoId);
  log(`YouTube ${ch.name}: ${videos.length} videos recientes (RSS)`);
  return videos;
}
