import type {
  Database,
  Edition,
  PlaybackOption,
  RightsEvidence,
  SubtitleTrack,
  Title,
  TitleKind,
} from '@/lib/types';

// Catálogo semilla. Todo lo marcado `approved` se verificó el 2026-11-02:
// - licencias: páginas oficiales de Blender (peach/durian/mango/orange, studio.blender.org)
// - videos de YouTube/Vimeo: oEmbed confirma que el autor es el canal oficial de Blender
// - archivos y subtítulos de Commons: API de Commons (licencia del archivo y TimedText)
// Los clásicos de Internet Archive quedan como «reclamo de dominio público» en revisión:
// se publica la ficha con enlace a la fuente, sin reproducción, hasta que un curador
// resuelva el país (incluido el dominio público pagante de Uruguay).

const VERIFIED = '2026-11-02T12:00:00.000Z';
const BLENDER_ATTRIBUTION = '(CC) Blender Foundation | studio.blender.org';
const COMMONS_TT = 'https://commons.wikimedia.org/w/api.php?action=timedtext&trackformat=vtt&origin=*';

const titles: Title[] = [];
const editions: Edition[] = [];
const evidence: RightsEvidence[] = [];
const playback: PlaybackOption[] = [];
const subtitles: SubtitleTrack[] = [];

interface FilmInput {
  slug: string;
  kind: TitleKind;
  title: string;
  originalTitle?: string;
  alternateTitles?: string[];
  synopsis: string;
  year: number;
  runtime?: number;
  genres: string[];
  tags?: string[];
  countries: string[];
  languages: string[];
  directors: string[];
  creators?: string[];
  imdbId?: string;
  backdropUrl?: string;
  backdropCredit?: string;
  state?: Title['publicationState'];
  featured?: boolean;
  createdAt: string;
}

function film(input: FilmInput): Title {
  const t: Title = {
    id: `t-${input.slug}`,
    slug: input.slug,
    kind: input.kind,
    title: input.title,
    originalTitle: input.originalTitle,
    alternateTitles: input.alternateTitles ?? [],
    synopsis: input.synopsis,
    releaseYear: input.year,
    runtimeMinutes: input.runtime,
    genres: input.genres,
    tags: input.tags ?? [],
    countries: input.countries,
    originalLanguages: input.languages,
    directors: input.directors,
    creators: input.creators ?? [],
    imdbId: input.imdbId,
    backdropUrl: input.backdropUrl,
    backdropCredit: input.backdropCredit,
    publicationState: input.state ?? 'approved',
    featured: input.featured,
    createdAt: input.createdAt,
    updatedAt: VERIFIED,
  };
  titles.push(t);
  return t;
}

function edition(t: Title, key: string, label: string, notes?: string, primary = true): Edition {
  const e: Edition = { id: `e-${t.slug}-${key}`, titleId: t.id, label, notes, primary };
  editions.push(e);
  return e;
}

function rights(t: Title, e: Edition, r: Omit<RightsEvidence, 'id' | 'titleId' | 'editionId'>) {
  evidence.push({ id: `r-${e.id.slice(2)}`, titleId: t.id, editionId: e.id, ...r });
}

function option(e: Edition, key: string, o: Omit<PlaybackOption, 'id' | 'editionId'>): PlaybackOption {
  const p: PlaybackOption = { id: `p-${e.id.slice(2)}-${key}`, editionId: e.id, ...o };
  playback.push(p);
  return p;
}

const youtube = (id: string, passed = true): Omit<PlaybackOption, 'id' | 'editionId'> => ({
  provider: 'youtube',
  mode: 'embed',
  providerItemId: id,
  label: 'YouTube · canal oficial de Blender',
  canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
  captionsManagedByProvider: true,
  playerHasNativeCaptions: false,
  embedTestStatus: passed ? 'passed' : 'untested',
  lastCheckedAt: passed ? VERIFIED : undefined,
});

const archive = (id: string, label = 'Internet Archive', passed = false): Omit<PlaybackOption, 'id' | 'editionId'> => ({
  provider: 'internet_archive',
  mode: 'embed',
  providerItemId: id,
  label,
  canonicalUrl: `https://archive.org/details/${id}`,
  captionsManagedByProvider: true,
  playerHasNativeCaptions: false,
  embedTestStatus: passed ? 'passed' : 'untested',
  lastCheckedAt: passed ? VERIFIED : undefined,
});

/** Archivo de Commons: se usa la versión transcodificada a 720p, no el original 4K. */
function commons(file: string, hashPath: string, passed = true): Omit<PlaybackOption, 'id' | 'editionId'> {
  const f = encodeURIComponent(file);
  return {
    provider: 'wikimedia_commons',
    mode: 'html5',
    providerItemId: `File:${file}`,
    label: 'Wikimedia Commons · 720p con subtítulos',
    canonicalUrl: `https://commons.wikimedia.org/wiki/File:${f}`,
    mediaUrl: `https://upload.wikimedia.org/wikipedia/commons/transcoded/${hashPath}/${f}/${f}.720p.vp9.webm`,
    mediaType: 'video/webm',
    captionsManagedByProvider: false,
    playerHasNativeCaptions: false,
    embedTestStatus: passed ? 'passed' : 'untested',
    lastCheckedAt: passed ? VERIFIED : undefined,
  };
}

function commonsSubs(e: Edition, p: PlaybackOption, file: string, langs: string[]) {
  const labels: Record<string, string> = { es: 'Español', en: 'English', pt: 'Português' };
  for (const lang of langs) {
    subtitles.push({
      id: `s-${p.id.slice(2)}-${lang}`,
      editionId: e.id,
      playbackOptionId: p.id,
      language: lang,
      label: labels[lang] ?? lang,
      origin: 'commons',
      format: 'vtt',
      trackUrl: `${COMMONS_TT}&title=${encodeURIComponent(`File:${file}`)}&lang=${lang}`,
      licenseName: 'CC BY-SA 4.0 (TimedText de Wikimedia Commons)',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: `https://commons.wikimedia.org/wiki/TimedText:${encodeURIComponent(file)}.${lang}.srt`,
      syncVerified: true,
    });
  }
}

const commonsThumb = (hashPath: string, file: string) => {
  const f = encodeURIComponent(file);
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${hashPath}/${f}/1280px--${f}.jpg`;
};
const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;

function blenderRights(licenseName: string, licenseUrl: string, source: string, quote: string, rightsClass: RightsEvidence['rightsClass'] = 'cc_by') {
  return {
    rightsClass,
    licenseName,
    licenseUrl,
    sourceOfClaimUrl: source,
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes: quote,
    rightsHolder: 'Blender Foundation',
    countryScope: ['*'],
    commercialReuseAllowed: true,
    embedAuthorized: true,
    remoteFileStreamingAllowed: true,
    subtitleAdaptationAllowed: rightsClass !== 'cc_by_nd',
    attributionText: BLENDER_ATTRIBUTION,
    reviewStatus: 'approved' as const,
    reviewedBy: 'curaduría PoC',
    reviewedAt: VERIFIED,
    nextReviewAt: '2027-05-02T00:00:00.000Z',
  };
}

// ── Películas abiertas de Blender (CC, aprobadas) ─────────────────────────────

{
  const t = film({
    slug: 'sintel',
    kind: 'short',
    title: 'Sintel',
    synopsis:
      'Una joven recorre montañas, desiertos y ciudades en busca de la cría de dragón que rescató y le arrebataron. Al encontrarla, descubre que el tiempo cambió más de lo que imaginaba.',
    year: 2010,
    runtime: 15,
    genres: ['Animación', 'Fantasía', 'Aventura'],
    tags: ['dragones', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Colin Levy'],
    creators: ['Blender Foundation'],
    imdbId: 'tt1727587',
    backdropUrl: commonsThumb('f/f1', 'Sintel_movie_4K.webm'),
    backdropCredit: `Fotograma de Sintel · ${BLENDER_ATTRIBUTION} · CC BY 3.0`,
    featured: true,
    createdAt: '2026-10-31T10:00:00.000Z',
  });
  const e = edition(t, '2010', 'Original 2010 (Blender Foundation)');
  rights(t, e, blenderRights('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'https://durian.blender.org/about/', '“Sintel” is licensed as Creative Commons Attribution 3.0'));
  option(e, 'yt', youtube('eRsGyueVLvQ'));
  const c = option(e, 'commons', commons('Sintel_movie_4K.webm', 'f/f1'));
  commonsSubs(e, c, 'Sintel_movie_4K.webm', ['es', 'en']);
  option(e, 'ia', archive('Sintel', 'Internet Archive', true));
}

{
  const t = film({
    slug: 'big-buck-bunny',
    kind: 'short',
    title: 'Big Buck Bunny',
    synopsis:
      'Un conejo enorme y bonachón disfruta de una mañana en el bosque hasta que tres roedores abusivos le arruinan el día. La venganza será tan tierna como implacable.',
    year: 2008,
    runtime: 10,
    genres: ['Animación', 'Comedia'],
    tags: ['sin diálogos', 'familia', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: [],
    directors: ['Sacha Goedegebure'],
    creators: ['Blender Foundation'],
    imdbId: 'tt1254207',
    backdropUrl: commonsThumb('c/c0', 'Big_Buck_Bunny_4K.webm'),
    backdropCredit: `Fotograma de Big Buck Bunny · ${BLENDER_ATTRIBUTION} · CC BY 3.0`,
    createdAt: '2026-10-31T10:05:00.000Z',
  });
  const e = edition(t, '2008', 'Original 2008 (Blender Foundation)');
  rights(t, e, blenderRights('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'https://peach.blender.org/about/', 'Everything of the Peach open movie project has been licensed under the Creative Commons Attribution 3.0'));
  option(e, 'yt', youtube('YE7VzlLtp-4'));
  option(e, 'vimeo', {
    provider: 'vimeo',
    mode: 'embed',
    providerItemId: '1084537',
    label: 'Vimeo · cuenta oficial de Blender',
    canonicalUrl: 'https://vimeo.com/1084537',
    captionsManagedByProvider: true,
    playerHasNativeCaptions: false,
    embedTestStatus: 'passed',
    lastCheckedAt: VERIFIED,
  });
  const c = option(e, 'commons', commons('Big_Buck_Bunny_4K.webm', 'c/c0'));
  commonsSubs(e, c, 'Big_Buck_Bunny_4K.webm', ['es', 'en']);
  option(e, 'ia', archive('BigBuckBunny_124', 'Internet Archive', true));
}

{
  const t = film({
    slug: 'tears-of-steel',
    kind: 'short',
    title: 'Tears of Steel',
    synopsis:
      'En una Ámsterdam futurista tomada por robots, un grupo de científicos intenta salvar el mundo reviviendo una ruptura amorosa del pasado. Ciencia ficción con efectos visuales hechos en software libre.',
    year: 2012,
    runtime: 12,
    genres: ['Ciencia ficción', 'Acción'],
    tags: ['robots', 'efectos visuales', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Ian Hubert'],
    creators: ['Blender Foundation'],
    imdbId: 'tt2285752',
    backdropUrl: commonsThumb('1/10', 'Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm'),
    backdropCredit: `Fotograma de Tears of Steel · ${BLENDER_ATTRIBUTION} · CC BY 3.0`,
    createdAt: '2026-10-31T10:10:00.000Z',
  });
  const e = edition(t, '2012', 'Original 2012 (Blender Foundation)');
  rights(t, e, blenderRights('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'https://mango.blender.org/about/', 'Tears of Steel is licensed as Creative Commons Attribution 3.0'));
  option(e, 'yt', youtube('R6MlUcmOul8'));
  const file = 'Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm';
  const c = option(e, 'commons', commons(file, '1/10'));
  commonsSubs(e, c, file, ['en']);
  option(e, 'ia', archive('Tears-of-Steel', 'Internet Archive', true));
}

{
  const t = film({
    slug: 'elephants-dream',
    kind: 'short',
    title: 'Elephants Dream',
    synopsis:
      'Proog guía a Emo por una máquina infinita de cables, puertas y abismos que solo él parece entender. La primera «película abierta» de la historia: todo su material se publicó libre.',
    year: 2006,
    runtime: 11,
    genres: ['Animación', 'Ciencia ficción'],
    tags: ['surrealista', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Bassam Kurdali'],
    creators: ['Blender Foundation', 'Netherlands Media Art Institute'],
    imdbId: 'tt0807840',
    backdropUrl: commonsThumb('a/a2', 'Elephants_Dream_(2006).webm'),
    backdropCredit: 'Fotograma de Elephants Dream · Orange Open Movie Team · CC BY 2.5',
    createdAt: '2026-10-31T10:15:00.000Z',
  });
  const e = edition(t, '2006', 'Original 2006 (Orange Open Movie Project)');
  rights(t, e, {
    ...blenderRights('CC BY 2.5', 'https://creativecommons.org/licenses/by/2.5/', 'https://orange.blender.org/', 'versions of the movie, are available for download under the Creative Commons Attribution 2.5 license'),
    attributionText: '(CC) Orange Open Movie Project / Blender Foundation',
  });
  option(e, 'yt', youtube('TLkA0RELQ1g'));
  const file = 'Elephants_Dream_(2006).webm';
  const c = option(e, 'commons', commons(file, 'a/a2'));
  commonsSubs(e, c, file, ['es', 'en']);
  option(e, 'ia', archive('ElephantsDream', 'Internet Archive', true));

  // Doblaje de un tercero: la licencia del original no se hereda.
  const dub = edition(t, 'castellano', 'Versión doblada al castellano', 'Doblaje subido por un usuario de Internet Archive.', false);
  rights(t, dub, {
    rightsClass: 'unverified',
    sourceOfClaimUrl: 'https://archive.org/details/elephants_dream_voscastellano',
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes:
      'Internet Archive declara CC BY 3.0, pero el doblaje es una obra derivada de un tercero sin autoría ni licencia propias documentadas.',
    countryScope: 'needs_review',
    commercialReuseAllowed: null,
    embedAuthorized: null,
    remoteFileStreamingAllowed: null,
    subtitleAdaptationAllowed: null,
    reviewStatus: 'unverified',
  });
  option(dub, 'ia', archive('elephants_dream_voscastellano', 'Internet Archive · doblaje'));
}

const studio = (slug: string, page = 'about') => `https://studio.blender.org/films/${slug}/pages/${page}/`;

{
  const t = film({
    slug: 'spring',
    kind: 'short',
    title: 'Spring',
    synopsis:
      'Una pastora y su perro enfrentan a los espíritus ancestrales del bosque para que el ciclo de la vida siga girando. Una fábula visual sobre el fin del invierno.',
    year: 2019,
    runtime: 8,
    genres: ['Animación', 'Fantasía'],
    tags: ['sin diálogos', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: [],
    directors: ['Andy Goralczyk'],
    creators: ['Blender Animation Studio'],
    backdropUrl: ytThumb('WhWc3b3KhnY'),
    backdropCredit: `Miniatura oficial de Spring · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-10-31T10:20:00.000Z',
  });
  const e = edition(t, '2019', 'Original 2019 (Blender Animation Studio)');
  rights(t, e, blenderRights('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', studio('spring'), 'Creative Commons Attribution 4.0 license'));
  option(e, 'yt', youtube('WhWc3b3KhnY'));
}

{
  const t = film({
    slug: 'coffee-run',
    kind: 'short',
    title: 'Coffee Run',
    synopsis:
      'Impulsada por la cafeína, una joven corre por la ciudad mientras los recuerdos de una relación terminada la persiguen a cada paso.',
    year: 2020,
    runtime: 3,
    genres: ['Animación', 'Drama'],
    tags: ['sin diálogos', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: [],
    directors: ['Hjalti Hjálmarsson'],
    creators: ['Blender Animation Studio'],
    backdropUrl: ytThumb('PVGeM40dABA'),
    backdropCredit: `Miniatura oficial de Coffee Run · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-10-31T10:25:00.000Z',
  });
  const e = edition(t, '2020', 'Original 2020 (Blender Animation Studio)');
  rights(t, e, blenderRights('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', studio('coffee-run', 'licensing'), 'you can freely reuse and distribute this content, also commercially, as long you include proper attribution'));
  option(e, 'yt', youtube('PVGeM40dABA'));
}

{
  const t = film({
    slug: 'sprite-fright',
    kind: 'short',
    title: 'Sprite Fright',
    synopsis:
      'Un grupo de adolescentes se va de campamento a un bosque británico y descubre que los adorables duendes del lugar no tienen nada de adorables. Terror cómico de los 80.',
    year: 2021,
    runtime: 10,
    genres: ['Animación', 'Terror', 'Comedia'],
    tags: ['película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Matthew Luhn', 'Hjalti Hjálmarsson'],
    creators: ['Blender Animation Studio'],
    backdropUrl: ytThumb('_cMxraX_5RE'),
    backdropCredit: `Miniatura oficial de Sprite Fright · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-10-31T10:30:00.000Z',
  });
  const e = edition(t, '2021', 'Original 2021 (Blender Animation Studio)');
  rights(t, e, {
    ...blenderRights('CC BY (versión declarada: 1.0)', 'https://creativecommons.org/licenses/by/1.0/', studio('sprite-fright'), 'The work of the Sprite Fright project is licensed under the Creative Commons Attribution 1.0 license.'),
    nextReviewAt: '2026-12-01T00:00:00.000Z',
  });
  option(e, 'yt', youtube('_cMxraX_5RE'));
}

{
  const t = film({
    slug: 'agent-327',
    kind: 'short',
    title: 'Agent 327: Operation Barbershop',
    synopsis:
      'El agente secreto 327 investiga una barbería de Ámsterdam que esconde mucho más que tijeras y navajas. Acción y humor basados en el cómic clásico de Martin Lodewijk.',
    year: 2017,
    runtime: 4,
    genres: ['Animación', 'Acción', 'Comedia'],
    tags: ['espías', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Colin Levy', 'Hjalti Hjálmarsson'],
    creators: ['Blender Animation Studio'],
    backdropUrl: ytThumb('mN0zPOpADL4'),
    backdropCredit: `Miniatura oficial de Agent 327 · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-10-31T10:35:00.000Z',
  });
  const e = edition(t, '2017', 'Original 2017 (Blender Animation Studio)');
  rights(t, e, blenderRights('CC BY-ND 2.0', 'https://creativecommons.org/licenses/by-nd/2.0/', studio('agent-327'), 'Agent 327: Operation Barbershop is released under CC-BY-ND license.', 'cc_by_nd'));
  option(e, 'yt', youtube('mN0zPOpADL4'));
}

{
  const t = film({
    slug: 'wing-it',
    kind: 'short',
    title: 'Wing It!',
    synopsis:
      'Un gato y un perro improvisan un cohete con lo que encuentran en el granero. ¿Qué podría salir mal?',
    year: 2023,
    runtime: 4,
    genres: ['Animación', 'Comedia'],
    tags: ['sin diálogos', 'familia', 'película abierta', 'Blender'],
    countries: ['NL'],
    languages: [],
    directors: ['Rik Schutte'],
    creators: ['Blender Studio'],
    backdropUrl: ytThumb('u9lj-c29dxI'),
    backdropCredit: `Miniatura oficial de Wing It! · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-10-31T10:40:00.000Z',
  });
  const e = edition(t, '2023', 'Original 2023 (Blender Studio)');
  rights(t, e, blenderRights('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', studio('wing-it', 'licensing'), 'licensed under the Creative Commons Attribution 4.0 license'));
  option(e, 'yt', youtube('u9lj-c29dxI'));
}

// ── Publicados con derechos sin verificar (se revisan desde el panel) ─────────

{
  const t = film({
    slug: 'cosmos-laundromat',
    kind: 'short',
    title: 'Cosmos Laundromat: First Cycle',
    synopsis:
      'En una isla desolada, la oveja Franck decide terminar con todo, hasta que un vendedor misterioso le ofrece una vida nueva… y otra, y otra.',
    year: 2015,
    runtime: 12,
    genres: ['Animación', 'Comedia', 'Fantasía'],
    tags: ['película abierta', 'Blender'],
    countries: ['NL'],
    languages: ['en'],
    directors: ['Mathieu Auvray'],
    creators: ['Blender Institute'],
    backdropUrl: ytThumb('Y-rmzh0PI3c'),
    backdropCredit: `Miniatura oficial de Cosmos Laundromat · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-11-01T09:00:00.000Z',
  });
  const e = edition(t, '2015', 'First Cycle 2015 (Blender Institute)');
  rights(t, e, {
    rightsClass: 'unverified',
    sourceOfClaimUrl: 'https://gooseberry.blender.org/',
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes:
      'Se presume CC BY como el resto de las películas de Blender, pero no se encontró la página de licencia del proyecto. Falta la cita textual.',
    rightsHolder: 'Blender Foundation',
    countryScope: 'needs_review',
    commercialReuseAllowed: null,
    embedAuthorized: null,
    remoteFileStreamingAllowed: null,
    subtitleAdaptationAllowed: null,
    reviewStatus: 'unverified',
  });
  option(e, 'yt', youtube('Y-rmzh0PI3c', false));
}

{
  const t = film({
    slug: 'charge',
    kind: 'short',
    title: 'Charge',
    synopsis:
      'En un futuro sin energía, un anciano se aferra a la última batería de su casa mientras un robot implacable viene a buscarla.',
    year: 2022,
    runtime: 4,
    genres: ['Animación', 'Ciencia ficción', 'Acción'],
    tags: ['película abierta', 'Blender'],
    countries: ['NL'],
    languages: [],
    directors: ['Hjalti Hjálmarsson'],
    creators: ['Blender Studio'],
    backdropUrl: ytThumb('UXqq0ZvbOnk'),
    backdropCredit: `Miniatura oficial de Charge · ${BLENDER_ATTRIBUTION}`,
    createdAt: '2026-11-01T09:05:00.000Z',
  });
  const e = edition(t, '2022', 'Original 2022 (Blender Studio)');
  rights(t, e, {
    rightsClass: 'unverified',
    sourceOfClaimUrl: 'https://studio.blender.org/films/charge/',
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes: 'La página del film no muestra la licencia en el HTML. Pedir confirmación a foundation@blender.org.',
    rightsHolder: 'Blender Foundation',
    countryScope: 'needs_review',
    commercialReuseAllowed: null,
    embedAuthorized: null,
    remoteFileStreamingAllowed: null,
    subtitleAdaptationAllowed: null,
    reviewStatus: 'unverified',
  });
  option(e, 'yt', youtube('UXqq0ZvbOnk', false));
}

{
  const t = film({
    slug: 'sita-sings-the-blues',
    kind: 'movie',
    title: 'Sita Sings the Blues',
    synopsis:
      'La historia del Ramayana contada con canciones de jazz de los años 20, en paralelo con la ruptura amorosa de la propia directora. Animación hecha por una sola persona.',
    year: 2008,
    runtime: 82,
    genres: ['Animación', 'Musical', 'Comedia'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Nina Paley'],
    imdbId: 'tt1172203',
    createdAt: '2026-11-01T09:10:00.000Z',
  });
  const e = edition(t, '2008', 'Original 2008');
  rights(t, e, {
    rightsClass: 'cc0',
    licenseName: 'CC0 1.0 (declarado)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceOfClaimUrl: 'https://archive.org/details/Sita_Sings_the_Blues',
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes:
      'La autora liberó su obra, pero la banda sonora usa grabaciones de Annette Hanshaw (años 20) con derechos propios. Revisar la música por separado antes de aprobar.',
    rightsHolder: 'Nina Paley',
    countryScope: 'needs_review',
    commercialReuseAllowed: null,
    embedAuthorized: null,
    remoteFileStreamingAllowed: null,
    subtitleAdaptationAllowed: null,
    reviewStatus: 'legal_review',
  });
  option(e, 'ia', archive('Sita_Sings_the_Blues'));
}

// ── Clásicos con reclamo de dominio público (solo enlace a la fuente) ─────────

interface ClassicInput extends Omit<FilmInput, 'createdAt'> {
  archiveId: string;
  notes: string;
}

function classic(input: ClassicInput, order: number) {
  const t = film({ ...input, createdAt: `2026-10-${String(20 + order).padStart(2, '0')}T12:00:00.000Z` });
  const e = edition(t, 'ia', `Copia de Internet Archive (${input.archiveId})`, input.notes);
  rights(t, e, {
    rightsClass: 'public_domain_claim',
    licenseName: 'Reclamo de dominio público (EE. UU.)',
    licenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
    sourceOfClaimUrl: `https://archive.org/details/${input.archiveId}`,
    evidenceCapturedAt: VERIFIED,
    evidenceTextOrNotes:
      'El campo de licencia de Internet Archive es declarativo. Falta revisar la edición (música, intertítulos, restauración) y la aplicación en Uruguay, incluido el dominio público pagante (Ley 9.739, art. 42).',
    countryScope: 'needs_review',
    commercialReuseAllowed: null,
    embedAuthorized: null,
    remoteFileStreamingAllowed: null,
    subtitleAdaptationAllowed: null,
    reviewStatus: 'legal_review',
  });
  return { t, e, ia: option(e, 'ia', archive(input.archiveId)) };
}

const classics: ClassicInput[] = [
  {
    slug: 'nosferatu',
    archiveId: 'Nosferatu_most_complete_version_93_mins.',
    kind: 'movie',
    title: 'Nosferatu',
    originalTitle: 'Nosferatu, eine Symphonie des Grauens',
    alternateTitles: ['Nosferatu, una sinfonía del horror'],
    synopsis:
      'Un agente inmobiliario viaja a los Cárpatos para cerrar una venta con el misterioso conde Orlok, sin saber que lleva la peste y la muerte de regreso a su ciudad.',
    year: 1922,
    runtime: 93,
    genres: ['Terror', 'Expresionismo'],
    tags: ['cine mudo', 'vampiros', 'clásico'],
    countries: ['DE'],
    languages: ['de'],
    directors: ['F. W. Murnau'],
    imdbId: 'tt0013442',
    notes: 'Versión de 93 minutos con intertítulos en inglés.',
  },
  {
    slug: 'el-gabinete-del-doctor-caligari',
    archiveId: 'DasKabinettdesDoktorCaligariTheCabinetofDrCaligari',
    kind: 'movie',
    title: 'El gabinete del doctor Caligari',
    originalTitle: 'Das Cabinet des Dr. Caligari',
    alternateTitles: ['The Cabinet of Dr. Caligari'],
    synopsis:
      'En una feria de pueblo, un hipnotizador exhibe a un sonámbulo que predice el futuro. Poco después empiezan los asesinatos. Decorados torcidos y sombras pintadas: el manifiesto del expresionismo.',
    year: 1920,
    runtime: 76,
    genres: ['Terror', 'Expresionismo'],
    tags: ['cine mudo', 'clásico'],
    countries: ['DE'],
    languages: ['de'],
    directors: ['Robert Wiene'],
    imdbId: 'tt0010323',
    notes: 'La copia dura 51 minutos: no es la versión completa.',
  },
  {
    slug: 'el-fantasma-de-la-opera-1925',
    archiveId: 'ThePhantomoftheOpera',
    kind: 'movie',
    title: 'El fantasma de la ópera',
    originalTitle: 'The Phantom of the Opera',
    synopsis:
      'Bajo la Ópera de París vive un genio desfigurado que se obsesiona con una joven soprano. Lon Chaney y su máscara, en una de las películas de terror más influyentes.',
    year: 1925,
    runtime: 93,
    genres: ['Terror', 'Drama'],
    tags: ['cine mudo', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Rupert Julian'],
    imdbId: 'tt0016220',
    notes: 'Copia de 106 minutos; puede combinar escenas de distintos reestrenos.',
  },
  {
    slug: 'el-mundo-perdido-1925',
    archiveId: 'lost_world',
    kind: 'movie',
    title: 'El mundo perdido',
    originalTitle: 'The Lost World',
    synopsis:
      'Una expedición al Amazonas encuentra una meseta donde sobreviven los dinosaurios. Adaptación de Arthur Conan Doyle con efectos stop-motion de Willis O’Brien.',
    year: 1925,
    genres: ['Aventura', 'Ciencia ficción'],
    tags: ['cine mudo', 'dinosaurios', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Harry O. Hoyt'],
    imdbId: 'tt0016039',
    notes: 'Duración de la copia no documentada.',
  },
  {
    slug: 'el-maquinista-de-la-general',
    archiveId: 'The_General_Buster_Keaton',
    kind: 'movie',
    title: 'El maquinista de La General',
    originalTitle: 'The General',
    synopsis:
      'Durante la Guerra Civil estadounidense, un maquinista persigue a los espías que le robaron su locomotora y, de paso, a su novia. Buster Keaton en su máxima precisión.',
    year: 1926,
    runtime: 79,
    genres: ['Comedia', 'Aventura'],
    tags: ['cine mudo', 'trenes', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Clyde Bruckman', 'Buster Keaton'],
    imdbId: 'tt0017925',
    notes: 'Copia «completa y más nítida» según quien la subió; música sin identificar.',
  },
  {
    slug: 'los-viajes-de-gulliver-1939',
    archiveId: 'gullivers_travels1939',
    kind: 'movie',
    title: 'Los viajes de Gulliver',
    originalTitle: "Gulliver's Travels",
    synopsis:
      'Un náufrago llega a Liliput, donde dos reinos diminutos están por ir a la guerra por una canción de boda. Animación de los estudios Fleischer en Technicolor.',
    year: 1939,
    runtime: 76,
    genres: ['Animación', 'Musical', 'Aventura'],
    tags: ['familia', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Dave Fleischer'],
    imdbId: 'tt0031397',
    notes: 'Copia de 73 minutos.',
  },
  {
    slug: 'luna-nueva',
    archiveId: 'his_girl_friday',
    kind: 'movie',
    title: 'Luna nueva',
    originalTitle: 'His Girl Friday',
    synopsis:
      'Un editor sin escrúpulos hace lo imposible para que su mejor periodista, que además es su exesposa, no se case y cubra una última noticia. Diálogos a velocidad de ametralladora.',
    year: 1940,
    runtime: 92,
    genres: ['Comedia', 'Romance'],
    tags: ['periodismo', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Howard Hawks'],
    imdbId: 'tt0032599',
    notes: 'Copia de 92 minutos.',
  },
  {
    slug: 'detour',
    archiveId: 'Detour',
    kind: 'movie',
    title: 'Detour',
    alternateTitles: ['Desvío'],
    synopsis:
      'Un pianista hace dedo de Nueva York a Los Ángeles y una muerte accidental lo arrastra a una pesadilla de la que no puede salir. Cine negro de bajo presupuesto convertido en culto.',
    year: 1945,
    runtime: 67,
    genres: ['Cine negro', 'Drama'],
    tags: ['clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Edgar G. Ulmer'],
    imdbId: 'tt0037638',
    notes: 'Copia de 67 minutos.',
  },
  {
    slug: 'la-noche-de-los-muertos-vivientes',
    archiveId: 'night_of_the_living_dead_dvd',
    kind: 'movie',
    title: 'La noche de los muertos vivientes',
    originalTitle: 'Night of the Living Dead',
    synopsis:
      'Siete desconocidos se encierran en una granja mientras los muertos se levantan y avanzan. La película que inventó el zombi moderno.',
    year: 1968,
    runtime: 96,
    genres: ['Terror'],
    tags: ['zombis', 'clásico'],
    countries: ['US'],
    languages: ['en'],
    directors: ['George A. Romero'],
    imdbId: 'tt0063350',
    notes: 'Copia de DVD.',
  },
  {
    slug: 'duck-and-cover',
    archiveId: 'DuckandC1951',
    kind: 'documentary',
    title: 'Duck and Cover',
    alternateTitles: ['Agacharse y cubrirse'],
    synopsis:
      'La tortuga Bert enseña a los niños qué hacer si cae una bomba atómica. Película de defensa civil de la Guerra Fría, hoy en el National Film Registry.',
    year: 1951,
    runtime: 9,
    genres: ['Documental', 'Educativo'],
    tags: ['Guerra Fría', 'Prelinger'],
    countries: ['US'],
    languages: ['en'],
    directors: ['Anthony Rizzo'],
    creators: ['Archer Productions', 'Federal Civil Defense Administration'],
    notes: 'Colección Prelinger. Producida para el gobierno de EE. UU.',
  },
  {
    slug: 'about-bananas',
    archiveId: 'AboutBan1935',
    kind: 'documentary',
    title: 'About Bananas',
    alternateTitles: ['Sobre las bananas'],
    synopsis:
      'De la plantación centroamericana al almacén estadounidense: el recorrido industrial de la banana en los años 30, contado con el optimismo de la época.',
    year: 1935,
    runtime: 11,
    genres: ['Documental', 'Educativo'],
    tags: ['industria', 'Prelinger'],
    countries: ['US'],
    languages: ['en'],
    directors: [],
    creators: ['Castle Films'],
    notes: 'Colección Prelinger.',
  },
  {
    slug: 'using-the-bank',
    archiveId: 'Usingthe1947',
    kind: 'documentary',
    title: 'Using the Bank',
    alternateTitles: ['Cómo usar el banco'],
    synopsis:
      'Una familia aprende a abrir una cuenta, depositar y pedir un préstamo. Educación financiera de posguerra, con todo su encanto involuntario.',
    year: 1947,
    runtime: 10,
    genres: ['Documental', 'Educativo'],
    tags: ['dinero', 'Prelinger'],
    countries: ['US'],
    languages: ['en'],
    directors: [],
    creators: ['Encyclopaedia Britannica Films'],
    notes: 'Colección Prelinger.',
  },
];

classics.forEach((c, i) => {
  const { e } = classic(c, i);
  if (c.slug === 'duck-and-cover') {
    // Commons tiene el mismo film con subtítulos en inglés; queda sin probar hasta aprobar derechos.
    const file = 'Duck_and_Cover_(1951).webm';
    const p = option(e, 'commons', commons(file, 'a/af', false));
    commonsSubs(e, p, file, ['en']);
  }
});

export function createSeed(): Database {
  return structuredClone({ titles, editions, evidence, playback, subtitles, reports: [], audit: [] });
}
