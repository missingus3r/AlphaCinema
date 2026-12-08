import { normalize, slugify } from '../text';
import type { Edition, PlaybackOption, RightsEvidence, RightsClass, Title, TitleKind } from '../types';

// Reglas del importador automático. Todo lo que entra solo es un índice: enlaces a
// la fuente, licencia declarada, portada y metadatos; ningún video se copia.

export const AUTO_REVIEWER = 'importador automático';
/** Dominio público en EE. UU. desde el 1/1/2026: obras publicadas hasta 1930 inclusive. */
export const US_PD_LAST_YEAR = new Date().getUTCFullYear() - 96;

export interface ArchiveDoc {
  identifier: string;
  title?: string;
  year?: number | string;
  date?: string;
  /** Fecha de subida a Internet Archive (para no confundirla con la de estreno). */
  publicdate?: string;
  runtime?: string;
  creator?: string | string[];
  licenseurl?: string;
  downloads?: number;
  collection?: string | string[];
  subject?: string | string[];
  language?: string | string[];
  description?: string | string[];
}

export interface WikidataFilm {
  labelEs?: string;
  poster?: string;
  imdb?: string;
  publicDomain?: boolean;
}

export interface Entities {
  titles: Title[];
  editions: Edition[];
  evidence: RightsEvidence[];
  playback: PlaybackOption[];
}

const arr = (v: unknown): string[] => (v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);
const first = (v: unknown) => arr(v)[0]?.trim() ?? '';

// ── Internet Archive ─────────────────────────────────────────────────────────

/** Quita del título lo que no es título: año entre paréntesis, calidad, «[Dubbed]», etc. */
export function cleanArchiveTitle(raw: string): string {
  return raw
    .replace(/\s*[([](?:1[89]\d{2}|20[0-2]\d)[)\]]\s*/g, ' ')
    .replace(/\s*[([][^)\]]*(?:dubbed|subbed|1080p|720p|480p|hd|dvd|rip|remastered|restored|colorized|full movie)[^)\]]*[)\]]/gi, ' ')
    .replace(/\b(?:1080p|720p|480p|4k|hd|full movie|public domain|colori[sz]ed|remastered|restored)\b/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/[\s\-–—]+(?:18[89]\d|19\d{2}|20[0-2]\d)\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:.]+|[\s\-–—:.]+$/g, '')
    .trim();
}

/** Título como texto, aunque la fuente lo mande como lista. */
export const archiveTitle = (doc: ArchiveDoc) => first(doc.title) || doc.identifier;

export function releaseYearOf(doc: ArchiveDoc): number | undefined {
  const t = first(doc.title);
  const fromTitle = t.match(/[([](1[89]\d{2}|20[0-2]\d)[)\]]/)?.[1] ?? [...t.matchAll(/(?:^|[\s_\-–—])(18[89]\d|19\d{2}|20[0-2]\d)(?=$|[\s_\-–—)\]])/g)].at(-1)?.[1];
  if (fromTitle) return Number(fromTitle);
  const y = Number(first(doc.year).slice(0, 4)) || Number(first(doc.date).slice(0, 4));
  // Muchos ítems traen como «año» el de subida: ese no sirve como estreno.
  const uploaded = Number(first(doc.publicdate).slice(0, 4));
  if (y && uploaded && y === uploaded) return undefined;
  return y >= 1880 && y <= 2100 ? y : undefined;
}

export function parseRuntime(raw?: string): number | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  const hms = s.match(/^(\d+):(\d{1,2}):(\d{1,2})/);
  if (hms) return Number(hms[1]) * 60 + Number(hms[2]) + (Number(hms[3]) >= 30 ? 1 : 0);
  const ms = s.match(/^(\d+):(\d{1,2})(?:\.\d+)?$/);
  if (ms) return Math.max(1, Number(ms[1]) + (Number(ms[2]) >= 30 ? 1 : 0));
  const min = s.match(/(\d+)\s*(?:min|minutes|mins)/i) ?? s.match(/^(\d+)$/);
  return min ? Number(min[1]) || undefined : undefined;
}

export function rightsClassFromUrl(url?: unknown): RightsClass {
  const u = first(url).toLowerCase();
  if (u.includes('publicdomain/zero')) return 'cc0';
  if (u.includes('publicdomain')) return 'public_domain_claim';
  if (u.includes('/by-nc')) return 'cc_by_nc';
  if (u.includes('/by-nd')) return 'cc_by_nd';
  if (u.includes('/by-sa')) return 'cc_by_sa';
  if (u.includes('/by/')) return 'cc_by';
  return 'unverified';
}

const LICENSE_NAMES: Record<RightsClass, string> = {
  public_domain_claim: 'Dominio público (declarado)',
  cc0: 'CC0 (declarado)',
  cc_by: 'CC BY (declarado)',
  cc_by_sa: 'CC BY-SA (declarado)',
  cc_by_nc: 'CC BY-NC (declarado)',
  cc_by_nd: 'CC BY-ND (declarado)',
  rights_holder_permission: 'Permiso del titular',
  view_only_embeddable: 'Gratis para ver',
  unverified: 'Sin verificar',
};

/** Referencias externas para evaluar derechos por título y año. */
export interface CopyrightRefs {
  /** Wikidata: obras registradas como de dominio público (título en inglés → años). */
  publicDomain: Map<string, Set<number>>;
  /** Wikidata: obras registradas como protegidas por copyright. */
  copyrighted: Map<string, Set<number>>;
  /** Lista de Wikipedia de películas de dominio público en EE. UU. (título → año). */
  wikipedia: Map<string, number>;
}

/** Clave de comparación de títulos: sin acentos, artículos iniciales ni paréntesis. */
export function titleKey(raw: string): string {
  return normalize(cleanArchiveTitle(raw).replace(/\(.*?\)|\[.*?\]/g, ' ')).replace(/^(the|a|an|el|la|los|las|le|les|der|die|das) /, '');
}

const matchesYear = (years: Set<number> | undefined, year?: number) =>
  !!years && (!year || years.has(0) || [...years].some((y) => Math.abs(y - year) <= 1));

const PIRATE = /dubbed|bluray|blu-ray|brrip|bdrip|webrip|web-dl|x264|x265|hevc|yify|yts|hdcam|netflix|amazon prime|disney\+|hbo max/i;
const PIRATE_UPLOADERS = /koncat/i;
const ADULT = /\b(stag film|fetish|bondage|porn|xxx|nude|nudist|erotic)\b/i;
const NOT_A_FILM_IA = /\b(trailer|teaser|preview|coming attractions?)\b/i;
const US_GOVERNMENT = /\b(united states|u\.s\.|department of|dept\.? of|us army|u\.s\. army|army pictorial|navy|air force|marine corps|nasa|civil defense|federal civil|office of war information|signal corps|joint task force)\b/i;

export type Verdict = 'accept' | 'reject' | 'doubt';
export interface Evaluation {
  verdict: Verdict;
  reason: string;
}

/**
 * Evaluador de derechos para Internet Archive. El campo de licencia lo completa
 * quien sube el video (hay películas comerciales marcadas como CC), así que
 * hace falta una segunda señal para aceptar, y hay señales que alcanzan para
 * rechazar. Lo que no se puede decidir con datos públicos queda como «dudoso».
 */
/** Veredicto de un modelo de IA para un ítem dudoso (ver scripts/review-doubts.mjs). */
export interface AiOpinion {
  verdict: 'free' | 'protected' | 'unknown' | 'not_a_film';
  confidence: number;
  reason: string;
  model: string;
}

export const AI_ACCEPT_CONFIDENCE = 0.7;
export const AI_REJECT_CONFIDENCE = 0.75;

/** La IA solo decide sobre lo dudoso: nunca pisa una aceptación o un rechazo con evidencia. */
export function evaluateArchive(doc: ArchiveDoc, wd?: WikidataFilm, refs?: CopyrightRefs, ai?: AiOpinion): Evaluation {
  const base = evaluateWithoutAi(doc, wd, refs);
  if (base.verdict !== 'doubt' || !ai) return base;
  if (ai.verdict === 'free' && ai.confidence >= AI_ACCEPT_CONFIDENCE) return { verdict: 'accept', reason: `Evaluación con IA (${ai.model}): ${ai.reason}` };
  if (ai.verdict === 'not_a_film') return { verdict: 'reject', reason: `Evaluación con IA (${ai.model}): no es una película. ${ai.reason}` };
  if (ai.verdict === 'protected' && ai.confidence >= AI_REJECT_CONFIDENCE) return { verdict: 'reject', reason: `Evaluación con IA (${ai.model}): ${ai.reason}` };
  return { verdict: 'doubt', reason: `${base.reason} IA: ${ai.reason}` };
}

function evaluateWithoutAi(doc: ArchiveDoc, wd?: WikidataFilm, refs?: CopyrightRefs): Evaluation {
  const reject = (reason: string): Evaluation => ({ verdict: 'reject', reason });
  const accept = (reason: string): Evaluation => ({ verdict: 'accept', reason });
  const rights = rightsClassFromUrl(doc.licenseurl);
  if (rights === 'unverified') return reject('Sin licencia declarada.');

  const title = archiveTitle(doc);
  const creator = arr(doc.creator).join(' ');
  const subjects = arr(doc.subject).join(' ');
  if (PIRATE.test(title) || PIRATE.test(doc.identifier) || PIRATE_UPLOADERS.test(creator))
    return reject('Señales de copia comercial (doblaje, rip de BluRay o plataforma, o subidor con antecedentes).');
  if (ADULT.test(title) || ADULT.test(subjects)) return reject('Contenido adulto: fuera del catálogo.');
  if (NOT_A_FILM_IA.test(title)) return reject('Es un avance, no la obra.');

  if (wd?.publicDomain) return accept('Wikidata registra la obra como de dominio público.');
  if (arr(doc.collection).includes('prelinger')) return accept('Colección Prelinger: archivo curado de cine efímero y educativo.');
  const year = releaseYearOf(doc);
  if (year && year <= US_PD_LAST_YEAR) return accept(`Estrenada en ${year}: dominio público en EE. UU. por antigüedad.`);

  const key = titleKey(title);
  if (refs && key) {
    if (matchesYear(refs.copyrighted.get(key), year)) return reject('Wikidata registra la obra como protegida por copyright.');
    const wp = refs.wikipedia.get(key);
    if (wp && (!year || Math.abs(wp - year) <= 1)) return accept(`Figura en la lista de Wikipedia de películas de dominio público en EE. UU. (${wp}).`);
    if (matchesYear(refs.publicDomain.get(key), year)) return accept('Wikidata registra una obra con el mismo título y año como de dominio público.');
  }
  if (US_GOVERNMENT.test(creator)) return accept('Obra del gobierno de EE. UU.: sin copyright en ese país.');
  if (rights === 'public_domain_claim' && year && year >= 1978) return reject(`Película de ${year} marcada como dominio público: no es posible por antigüedad.`);
  if (year && year >= 1931 && year <= 1963) return { verdict: 'doubt', reason: `De ${year}: es libre solo si nadie renovó el copyright.` };
  if (year && year >= 1964 && year <= 1977) return { verdict: 'doubt', reason: `De ${year}: es libre solo si se publicó sin aviso de copyright.` };
  if (year && year >= 1978) return { verdict: 'doubt', reason: `De ${year}: la licencia CC solo vale si quien la subió es el autor.` };
  return { verdict: 'doubt', reason: 'Sin año de estreno identificable.' };
}

/** Compatibilidad: motivo de aceptación o null. */
export function archiveBasis(doc: ArchiveDoc, wd?: WikidataFilm, refs?: CopyrightRefs): string | null {
  const e = evaluateArchive(doc, wd, refs);
  return e.verdict === 'accept' ? e.reason : null;
}

const GENRE_RULES: [RegExp, string][] = [
  [/horror|scifi_horror|terror|zombie|vampire|monster/i, 'Terror'],
  [/sci[- ]?fi|science fiction|space|alien|robot/i, 'Ciencia ficción'],
  [/comedy|comedia|funny|slapstick/i, 'Comedia'],
  [/noir/i, 'Cine negro'],
  [/western|cowboy/i, 'Western'],
  [/war|wwii|world war|military/i, 'Bélica'],
  [/crime|gangster|detective|mystery/i, 'Policial'],
  [/adventure|jungle|tarzan/i, 'Aventura'],
  [/musical|music/i, 'Musical'],
  [/romance|romantic|love/i, 'Romance'],
  [/animat|cartoon/i, 'Animación'],
  [/documentar|newsreel|educational|industrial|ephemeral|prelinger/i, 'Documental'],
  [/drama/i, 'Drama'],
  [/thriller|suspense/i, 'Suspenso'],
  [/fantasy|fairy/i, 'Fantasía'],
];

export function inferGenres(text: string): string[] {
  const out = new Set<string>();
  for (const [re, g] of GENRE_RULES) if (re.test(text)) out.add(g);
  return [...out].slice(0, 4);
}

const LANGS: Record<string, string> = { eng: 'en', english: 'en', en: 'en', spa: 'es', spanish: 'es', es: 'es', ger: 'de', deu: 'de', german: 'de', fre: 'fr', fra: 'fr', french: 'fr', ita: 'it', italian: 'it', por: 'pt', portuguese: 'pt' };

export function commonsThumb(fileUrl: string, width = 600): string {
  // Wikidata devuelve http://commons.wikimedia.org/wiki/Special:FilePath/Archivo.jpg
  const file = decodeURIComponent(fileUrl.split('/Special:FilePath/')[1] ?? '');
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;
}

const stripHtml = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

function truncate(s: string, max = 520) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, cut.lastIndexOf(' ')))}…`;
}

export interface ArchiveCopy {
  doc: ArchiveDoc;
  wd?: WikidataFilm;
  basis: string;
}

/** Clave para agrupar copias de una misma obra (título normalizado + año). */
export function workKey(title: string, year?: number) {
  return `${normalize(title)}|${year ?? ''}`;
}

const AUTO_DATE = () => new Date().toISOString();

/** Una ficha con todas las copias de la misma obra como ediciones (la más vista primero). */
export function archiveWorkToEntities(copies: ArchiveCopy[], slugTaken: (slug: string) => boolean, attachTo?: Title): Entities {
  const sorted = [...copies].sort((a, b) => (b.doc.downloads ?? 0) - (a.doc.downloads ?? 0));
  const main = sorted[0];
  const raw = archiveTitle(main.doc);
  const cleaned = cleanArchiveTitle(raw) || raw;
  const year = releaseYearOf(main.doc);
  const wd = sorted.find((c) => c.wd?.labelEs || c.wd?.poster)?.wd ?? main.wd;
  const runtime = sorted.map((c) => parseRuntime(first(c.doc.runtime))).find(Boolean);
  const collections = sorted.flatMap((c) => arr(c.doc.collection));
  const subjects = sorted.flatMap((c) => arr(c.doc.subject)).join(' ');
  const isPrelinger = collections.includes('prelinger');
  const silent = collections.includes('silent_films') || /silent/i.test(subjects);
  const genres = inferGenres(`${collections.join(' ')} ${subjects} ${raw}`);
  const kind: TitleKind = isPrelinger || genres.includes('Documental') ? 'documentary' : runtime && runtime < 40 ? 'short' : 'movie';
  const now = AUTO_DATE();

  let title: Title;
  if (attachTo) {
    title = attachTo;
  } else {
    const display = wd?.labelEs && !/^Q\d+$/.test(wd.labelEs) ? wd.labelEs : cleaned;
    let slug = slugify(`${display} ${year ?? ''}`) || slugify(main.doc.identifier);
    if (slugTaken(slug)) slug = `${slug}-${slugify(main.doc.identifier).slice(0, 24)}`;
    const description = stripHtml(first(main.doc.description));
    const languages = silent ? [] : [...new Set(arr(main.doc.language).map((l) => LANGS[l.toLowerCase()]).filter(Boolean))];
    const poster = wd?.poster;
    title = {
      id: `t-ia-${main.doc.identifier}`,
      slug,
      kind,
      title: display,
      originalTitle: display !== cleaned ? cleaned : undefined,
      alternateTitles: [],
      synopsis: description ? truncate(description) : undefined,
      synopsisLang: description ? 'en' : undefined,
      releaseYear: year,
      runtimeMinutes: runtime,
      genres: genres.length ? genres : silent ? ['Cine mudo'] : [],
      tags: [...(silent ? ['cine mudo'] : []), ...(isPrelinger ? ['Prelinger'] : []), 'Internet Archive'],
      countries: [],
      originalLanguages: languages,
      directors: [],
      creators: arr(main.doc.creator).slice(0, 3),
      imdbId: wd?.imdb,
      posterUrl: poster ? commonsThumb(poster) : `https://archive.org/services/img/${encodeURIComponent(main.doc.identifier)}`,
      posterCredit: poster ? 'Imagen de Wikimedia Commons vía Wikidata' : 'Miniatura de Internet Archive',
      posterLowRes: !poster,
      popularity: sorted.reduce((n, c) => n + (c.doc.downloads ?? 0), 0),
      origin: 'auto',
      sourceKey: isPrelinger ? 'ia:prelinger' : silent ? 'ia:silent' : 'ia:feature',
      publicationState: 'approved',
      createdAt: now,
      updatedAt: now,
    };
  }

  const out: Entities = { titles: attachTo ? [] : [title], editions: [], evidence: [], playback: [] };
  sorted.slice(0, 3).forEach((copy, i) => {
    const id = copy.doc.identifier;
    const editionId = `e-ia-${id}`;
    const rightsClass = rightsClassFromUrl(copy.doc.licenseurl);
    out.editions.push({
      id: editionId,
      titleId: title.id,
      label: `Copia de Internet Archive (${id})`,
      notes: copy.doc.runtime ? `Duración de la copia: ${copy.doc.runtime}.` : undefined,
      primary: !attachTo && i === 0,
    });
    out.evidence.push({
      id: `r-ia-${id}`,
      titleId: title.id,
      editionId,
      rightsClass,
      licenseName: LICENSE_NAMES[rightsClass],
      licenseUrl: copy.doc.licenseurl,
      sourceOfClaimUrl: `https://archive.org/details/${id}`,
      evidenceCapturedAt: now,
      evidenceTextOrNotes: `Licencia declarada en Internet Archive por quien subió el video. ${copy.basis}`,
      autoBasis: copy.basis,
      countryScope: 'needs_review',
      commercialReuseAllowed: null,
      embedAuthorized: null,
      remoteFileStreamingAllowed: null,
      subtitleAdaptationAllowed: null,
      reviewStatus: 'legal_review',
      reviewedBy: AUTO_REVIEWER,
      reviewedAt: now,
    });
    out.playback.push({
      id: `p-ia-${id}`,
      editionId,
      provider: 'internet_archive',
      mode: 'embed',
      providerItemId: id,
      label: 'Internet Archive',
      canonicalUrl: `https://archive.org/details/${id}`,
      captionsManagedByProvider: true,
      playerHasNativeCaptions: false,
      embedTestStatus: 'untested',
    });
  });
  return out;
}

// ── YouTube ──────────────────────────────────────────────────────────────────

export interface YouTubeChannel {
  key: string;
  name: string;
  channelId: string;
  url: string;
  genres: string[];
  kind: TitleKind;
  /** Duración mínima para contar como corto (algunos canales mezclan sketches y clips). */
  minSeconds?: number;
}

export interface YouTubeVideo {
  videoId: string;
  title: string;
  description?: string;
  publishedAt?: string;
  views?: number;
  durationSeconds?: number;
  /** Resultado de oEmbed o de status.embeddable. */
  embeddable?: boolean | null;
  isShort?: boolean;
}

const NOT_A_FILM = /\b(trailer|teaser|interview|entrevista|behind the scenes|making of|bts|q&a|podcast|livestream|announcement|compilation|best of|top \d+|recap|reaction)\b|#shorts|\bpromo\b/i;

const YOUTUBE_ADULT = /\b(sex|sexy|porn|nude|naked|onlyfans|strip(per|ping)?)\b/i;

export function isYouTubeFilm(v: YouTubeVideo, ch?: Pick<YouTubeChannel, 'minSeconds'>): boolean {
  if (v.isShort) return false;
  const min = ch?.minSeconds ?? 120;
  if (v.durationSeconds !== undefined && (v.durationSeconds < min || v.durationSeconds > 75 * 60)) return false;
  if (NOT_A_FILM.test(v.title) || YOUTUBE_ADULT.test(v.title)) return false;
  return true;
}

/** «The Reclaimers | Sci-Fi Short Film | DUST» → título «The Reclaimers» y pistas de género. */
export function splitYouTubeTitle(raw: string): { title: string; hint: string } {
  const decoded = raw.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'");
  const parts = decoded.split(/\s+[|│｜]\s+/);
  return { title: parts[0].replace(/^["“”]|["“”]$/g, '').trim(), hint: parts.slice(1).join(' ') };
}

const PROMO_LINE = /https?:\/\/|www\.|subscribe|suscr[ií]b|follow (us|dust|alter)|patreon|instagram|twitter|facebook|tiktok|merch|newsletter|sponsor|^#|^\s*[-–—_=*]{2,}/i;

/** Descripción de YouTube sin enlaces, pedidos de suscripción ni redes sociales. */
export function cleanYouTubeDescription(raw?: string): string | undefined {
  if (!raw) return undefined;
  const text = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !PROMO_LINE.test(l))
    .join(' ')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return text.length >= 20 ? text : undefined;
}

export function youtubeToEntities(v: YouTubeVideo, ch: YouTubeChannel, slugTaken: (slug: string) => boolean): Entities {
  const { title: name, hint } = splitYouTubeTitle(v.title);
  const now = AUTO_DATE();
  const genres = [...new Set([...inferGenres(hint), ...ch.genres])].slice(0, 3);
  const minutes = v.durationSeconds ? Math.max(1, Math.round(v.durationSeconds / 60)) : undefined;
  const year = v.publishedAt ? Number(v.publishedAt.slice(0, 4)) : undefined;
  let slug = slugify(`${name} ${ch.key}`);
  if (slugTaken(slug)) slug = `${slug}-${v.videoId.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const titleId = `t-yt-${v.videoId}`;
  const editionId = `e-yt-${v.videoId}`;
  const cleaned = cleanYouTubeDescription(v.description);
  const description = cleaned ? truncate(stripHtml(cleaned), 420) : undefined;
  return {
    titles: [
      {
        id: titleId,
        slug,
        kind: /documentar/i.test(hint) ? 'documentary' : ch.kind,
        title: name,
        alternateTitles: [],
        synopsis: description,
        synopsisLang: description ? 'en' : undefined,
        releaseYear: year,
        runtimeMinutes: minutes,
        genres,
        tags: [ch.name, 'YouTube'],
        countries: [],
        originalLanguages: [],
        directors: [],
        creators: [ch.name],
        backdropUrl: `https://i.ytimg.com/vi/${v.videoId}/maxresdefault.jpg`,
        backdropCredit: `Miniatura oficial publicada por ${ch.name} en YouTube`,
        posterUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
        posterCredit: `Miniatura oficial de ${ch.name}`,
        popularity: v.views,
        origin: 'auto',
        sourceKey: `yt:${ch.key}`,
        publicationState: 'approved',
        createdAt: v.publishedAt ?? now,
        updatedAt: now,
      },
    ],
    editions: [{ id: editionId, titleId, label: `Publicado por ${ch.name}`, primary: true }],
    evidence: [
      {
        id: `r-yt-${v.videoId}`,
        titleId,
        editionId,
        rightsClass: 'view_only_embeddable',
        licenseName: `Gratis para ver: publicado por ${ch.name}`,
        sourceOfClaimUrl: ch.url,
        evidenceCapturedAt: now,
        evidenceTextOrNotes: `El canal ${ch.name} publica el corto en YouTube con el embed habilitado. Se puede ver, no redistribuir.`,
        autoBasis: `Canal oficial del distribuidor (${ch.name}).`,
        rightsHolder: ch.name,
        countryScope: 'needs_review',
        commercialReuseAllowed: false,
        embedAuthorized: v.embeddable === false ? false : null,
        remoteFileStreamingAllowed: false,
        subtitleAdaptationAllowed: false,
        reviewStatus: 'legal_review',
        reviewedBy: AUTO_REVIEWER,
        reviewedAt: now,
      },
    ],
    playback: [
      {
        id: `p-yt-${v.videoId}`,
        editionId,
        provider: 'youtube',
        mode: 'embed',
        providerItemId: v.videoId,
        label: `YouTube · ${ch.name}`,
        canonicalUrl: `https://www.youtube.com/watch?v=${v.videoId}`,
        captionsManagedByProvider: true,
        playerHasNativeCaptions: false,
        embedTestStatus: v.embeddable === true ? 'passed' : v.embeddable === false ? 'restricted' : 'untested',
        lastCheckedAt: v.embeddable == null ? undefined : now,
      },
    ],
  };
}
