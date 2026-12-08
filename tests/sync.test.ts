import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchiveDoc, WikidataFilm, YouTubeVideo } from '@/lib/sync/map';

// Las fuentes externas se reemplazan por datos fijos: el test no sale a la red.
const fake = vi.hoisted(() => ({
  archive: [] as ArchiveDoc[],
  wikidata: new Map<string, WikidataFilm>(),
  youtube: [] as YouTubeVideo[],
}));
vi.mock('@/lib/sync/sources', async (orig) => {
  const real = await orig<typeof import('@/lib/sync/sources')>();
  return {
    ...real,
    YOUTUBE_CHANNELS: real.YOUTUBE_CHANNELS.slice(0, 1),
    fetchArchiveCatalog: async () => fake.archive,
    fetchWikidataFilms: async () => fake.wikidata,
    fetchCopyrightRefs: async () => ({ publicDomain: new Map(), copyrighted: new Map(), wikipedia: new Map([['scarlet street', 1945]]) }),
    fetchChannelVideos: async () => fake.youtube,
  };
});

import { createSeed } from '@/data/seed';
import { parseCatalogQuery, queryCatalog } from '@/lib/catalog';
import { loadDb, resetMemoryDb, setMemoryAiReviews } from '@/lib/db';
import { resolveAvailability } from '@/lib/rights';
import {
  archiveBasis,
  archiveWorkToEntities,
  cleanArchiveTitle,
  cleanYouTubeDescription,
  evaluateArchive,
  isYouTubeFilm,
  parseRuntime,
  releaseYearOf,
  rightsClassFromUrl,
  splitYouTubeTitle,
} from '@/lib/sync/map';
import { runSync } from '@/lib/sync/run';

const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';
const PD = 'http://creativecommons.org/licenses/publicdomain/';

describe('reglas del importador', () => {
  it('descarta una película comercial marcada como CC por quien la subió', () => {
    const tigerCage: ArchiveDoc = { identifier: 'tiger-cage', title: 'Tiger Cage (1988) [Dubbed]', year: 2026, licenseurl: CC_BY, collection: ['feature_films'] };
    expect(archiveBasis(tigerCage)).toBeNull();
  });
  it('acepta con una segunda señal: antigüedad, Prelinger o Wikidata', () => {
    expect(archiveBasis({ identifier: 'a', title: 'The Lost World', year: 1925, licenseurl: PD })).toMatch(/1925/);
    expect(archiveBasis({ identifier: 'b', title: 'Duck and Cover', year: 1951, licenseurl: PD, collection: ['prelinger'] })).toMatch(/Prelinger/);
    expect(archiveBasis({ identifier: 'c', title: 'His Girl Friday', year: 1940, licenseurl: PD }, { publicDomain: true })).toMatch(/Wikidata/);
    expect(archiveBasis({ identifier: 'd', title: 'His Girl Friday', year: 1940, licenseurl: PD })).toBeNull();
    expect(archiveBasis({ identifier: 'e', title: 'Sin licencia', year: 1920 })).toBeNull();
  });
  it('evaluador: rechaza piratería y modernas, acepta con referencias y deja dudas', () => {
    const refs = {
      publicDomain: new Map([['carnival of souls', new Set([1962])]]),
      copyrighted: new Map([['duel on the mississippi', new Set([1955])]]),
      wikipedia: new Map([['scarlet street', 1945]]),
    };
    const ev = (doc: Partial<ArchiveDoc>) => evaluateArchive({ identifier: 'x', licenseurl: PD, ...doc } as ArchiveDoc, undefined, refs);
    expect(ev({ title: 'The Executioner', creator: 'KonCategoryIII', licenseurl: CC_BY }).verdict).toBe('reject');
    expect(ev({ title: 'Astro Boy (2009)', creator: 'Imagi Studios' }).reason).toMatch(/2009/);
    expect(ev({ title: 'Some Film 1080p BluRay x264' }).verdict).toBe('reject');
    expect(ev({ title: 'Beast From Haunted Cave - Trailer' }).verdict).toBe('reject');
    expect(ev({ title: 'Scarlet Street 1945 HD' })).toMatchObject({ verdict: 'accept', reason: expect.stringMatching(/Wikipedia/) });
    expect(ev({ title: 'Carnival of Souls (1962)' }).verdict).toBe('accept');
    expect(ev({ title: 'Duel on the Mississippi (1955)' }).verdict).toBe('reject');
    expect(ev({ title: 'Operation IVY', year: 1952, creator: 'Joint Task Force 132' }).verdict).toBe('accept');
    expect(ev({ title: 'Man from Music Mountain', year: 1938 }).verdict).toBe('doubt');
    expect(ev({ title: 'Mystery Reel' }).reason).toMatch(/Sin año/);
    expect(ev({ title: 'No license', licenseurl: undefined }).verdict).toBe('reject');
  });
  it('la IA solo decide sobre los dudosos, con umbrales de confianza', () => {
    const doubtful = { identifier: 'jb', title: 'Jungle Book', year: 1942, licenseurl: PD } as ArchiveDoc;
    const ai = (verdict: 'free' | 'protected' | 'unknown' | 'not_a_film', confidence: number) => ({ verdict, confidence, reason: 'motivo', model: 'haiku' });
    expect(evaluateArchive(doubtful, undefined, undefined, ai('free', 0.7)).verdict).toBe('accept');
    expect(evaluateArchive(doubtful, undefined, undefined, ai('free', 0.5)).verdict).toBe('doubt');
    expect(evaluateArchive(doubtful, undefined, undefined, ai('protected', 0.6)).verdict).toBe('doubt');
    expect(evaluateArchive(doubtful, undefined, undefined, ai('protected', 0.9)).verdict).toBe('reject');
    expect(evaluateArchive(doubtful, undefined, undefined, ai('not_a_film', 0.3)).verdict).toBe('reject');
    // Un rechazo con evidencia no lo cambia la IA.
    const pirate = { identifier: 'p', title: 'Movie [Dubbed]', licenseurl: PD } as ArchiveDoc;
    expect(evaluateArchive(pirate, undefined, undefined, ai('free', 1)).verdict).toBe('reject');
  });
  it('limpia títulos y lee años y duraciones', () => {
    expect(cleanArchiveTitle('Dynamite-1949')).toBe('Dynamite');
    expect(releaseYearOf({ identifier: 'y', title: 'Forced Landing 1941' })).toBe(1941);
    expect(releaseYearOf({ identifier: 'z', title: 'Algo', year: 2017, publicdate: '2017-03-01' })).toBeUndefined();
    expect(cleanArchiveTitle('Nosferatu (1922) [1080p] Full Movie')).toBe('Nosferatu');
    expect(releaseYearOf({ identifier: 'x', title: 'Detour (1945)', year: 2019 })).toBe(1945);
    expect(parseRuntime('1:33:13')).toBe(93);
    expect(parseRuntime('9:15')).toBe(9);
    expect(parseRuntime('67 min')).toBe(67);
    expect(rightsClassFromUrl('http://creativecommons.org/publicdomain/zero/1.0/')).toBe('cc0');
    expect(rightsClassFromUrl('https://creativecommons.org/licenses/by-nc/4.0/')).toBe('cc_by_nc');
  });
  it('agrupa copias de una obra en una ficha, la más vista primero', () => {
    const copies = [
      { doc: { identifier: 'nos-a', title: 'Nosferatu (1922)', downloads: 10, licenseurl: PD, collection: ['silent_films'] }, basis: 'x' },
      { doc: { identifier: 'nos-b', title: 'Nosferatu (1922) HD', downloads: 500, licenseurl: PD, collection: ['silent_films'] }, basis: 'x' },
    ];
    const ents = archiveWorkToEntities(copies, () => false);
    expect(ents.titles).toHaveLength(1);
    expect(ents.editions.map((e) => e.id)).toEqual(['e-ia-nos-b', 'e-ia-nos-a']);
    expect(ents.editions[0].primary).toBe(true);
    expect(ents.titles[0].posterUrl).toBe('https://archive.org/services/img/nos-b');
    expect(ents.titles[0].posterLowRes).toBe(true);
    expect(ents.titles[0].originalLanguages).toEqual([]);
  });
  it('limpia descripciones de YouTube', () => {
    const raw = 'Subscribe to DUST on YouTube: http://bit.ly/x 👽\nA romantic hike takes a dark turn.\nFollow us on Instagram\n#scifi';
    expect(cleanYouTubeDescription(raw)).toBe('A romantic hike takes a dark turn.');
    expect(cleanYouTubeDescription('http://only.link')).toBeUndefined();
  });
  it('filtra avances, entrevistas y Shorts de YouTube', () => {
    expect(isYouTubeFilm({ videoId: 'a', title: 'Hivemind | Sci-Fi Short Film | DUST' })).toBe(true);
    expect(isYouTubeFilm({ videoId: 'b', title: 'BREAD WILL WALK Interview' })).toBe(false);
    expect(isYouTubeFilm({ videoId: 'c', title: 'Watch this', isShort: true })).toBe(false);
    expect(isYouTubeFilm({ videoId: 'd', title: 'Algo', durationSeconds: 45 })).toBe(false);
    expect(splitYouTubeTitle('The Reclaimers | Sci-Fi Short Film | DUST')).toEqual({ title: 'The Reclaimers', hint: 'Sci-Fi Short Film DUST' });
  });
});

describe('modo abierto', () => {
  it('reproduce aquí lo que en modo estricto sería solo enlace', () => {
    const db = createSeed();
    const nosferatu = db.titles.find((t) => t.slug === 'nosferatu')!;
    expect(resolveAvailability(db, nosferatu, 'UY', 'estricto').playableHere).toBe(false);
    expect(resolveAvailability(db, nosferatu, 'UY', 'abierto').playableHere).toBe(true);
  });
  it('respeta un rechazo de derechos o una prueba técnica fallida', () => {
    const db = createSeed();
    const nosferatu = db.titles.find((t) => t.slug === 'nosferatu')!;
    db.evidence.find((e) => e.titleId === nosferatu.id)!.reviewStatus = 'rejected';
    expect(resolveAvailability(db, nosferatu, 'UY', 'abierto').playableHere).toBe(false);
    const sintel = db.titles.find((t) => t.slug === 'charge')!;
    db.playback.find((p) => p.id === 'p-charge-2022-yt')!.embedTestStatus = 'failed';
    expect(resolveAvailability(db, sintel, 'UY', 'abierto').playableHere).toBe(false);
  });
});

describe('sincronización', () => {
  beforeEach(() => {
    resetMemoryDb();
    fake.archive = [
      { identifier: 'carriage', title: 'The Phantom Carriage (1921)', downloads: 900, licenseurl: PD, collection: ['silent_films'], description: '<b>Ghosts</b> on New Year’s Eve.' },
      { identifier: 'carriage-copy', title: 'The Phantom Carriage (1921) HD', downloads: 50, licenseurl: PD, collection: ['silent_films'] },
      // Ya existe curada como «El mundo perdido»: se suma como edición, no como ficha nueva.
      { identifier: 'lost-1925', title: 'The Lost World (1925)', downloads: 300, licenseurl: PD, collection: ['feature_films'] },
      { identifier: 'tiger-cage', title: 'Tiger Cage (1988) [Dubbed]', year: 2026, licenseurl: CC_BY, collection: ['feature_films'] },
      { identifier: 'gf', title: 'His Girl Friday', year: 1940, downloads: 5000, licenseurl: PD, collection: ['feature_films'] },
      // Ya está en la semilla (Nosferatu curado): no se duplica.
      { identifier: 'Nosferatu_most_complete_version_93_mins.', title: 'Nosferatu', year: 1922, licenseurl: PD, collection: ['silent_films'] },
    ];
    fake.wikidata = new Map([['gf', { labelEs: 'Luna nueva', publicDomain: true, poster: 'http://commons.wikimedia.org/wiki/Special:FilePath/His%20Girl%20Friday.jpg' }]]);
    fake.youtube = [
      { videoId: 'AAAAAAAAAAA', title: 'Hivemind Deluxe | Sci-Fi Short Film | DUST', publishedAt: '2026-10-30T00:00:00Z', embeddable: true },
      { videoId: 'BBBBBBBBBBB', title: 'Some teaser', isShort: true },
    ];
  });

  it('importa solo lo aceptado, suma copias como ediciones y pone portada a todo', async () => {
    const { counts } = await runSync(() => {});
    const db = await loadDb();
    const auto = db.titles.filter((t) => t.origin === 'auto');
    expect(auto.map((t) => t.title).sort()).toEqual(['Hivemind Deluxe', 'The Phantom Carriage']);
    expect(counts.evaluacion_rechazados).toBe(1);
    expect(counts.evaluacion_aceptados).toBe(4);

    // His Girl Friday ya existe curada como «Luna nueva»: la copia se suma como edición.
    const curated = db.titles.find((t) => t.slug === 'luna-nueva')!;
    expect(db.editions.some((e) => e.titleId === curated.id && e.id === 'e-ia-gf')).toBe(true);
    expect(curated.posterUrl).toContain('commons.wikimedia.org/wiki/Special:FilePath/');

    const lostWorld = db.titles.find((t) => t.slug === 'el-mundo-perdido-1925')!;
    expect(db.editions.some((e) => e.titleId === lostWorld.id && e.id === 'e-ia-lost-1925')).toBe(true);

    const carriage = auto.find((t) => t.title === 'The Phantom Carriage')!;
    expect(db.editions.filter((e) => e.titleId === carriage.id)).toHaveLength(2);
    expect(carriage.synopsis).toBe('Ghosts on New Year’s Eve.');
    expect(carriage.genres).toEqual(['Cine mudo']);

    for (const t of db.titles.filter((x) => x.publicationState === 'approved')) expect(t.posterUrl ?? t.backdropUrl).toBeTruthy();

    const short = auto.find((t) => t.sourceKey === 'yt:dust')!;
    const av = resolveAvailability(db, short, 'UY', 'abierto');
    expect(av.options[0].embedUrl).toMatch(/youtube-nocookie\.com\/embed\/AAAAAAAAAAA/);
  });

  it('aplica los veredictos guardados de la IA en la sincronización', async () => {
    fake.archive.push({ identifier: 'ghoul', title: 'The Ghoul (1933)', licenseurl: PD, collection: ['feature_films'], downloads: 10 });
    setMemoryAiReviews([{ id: 'ghoul', verdict: 'free', confidence: 0.85, reason: 'Copyright no renovado.', model: 'haiku', reviewedAt: '2026-11-02' }]);
    const { counts } = await runSync(() => {});
    const db = await loadDb();
    expect(db.titles.some((t) => t.title === 'The Ghoul')).toBe(true);
    expect(db.evidence.find((e) => e.id === 'r-ia-ghoul')?.autoBasis).toMatch(/IA/);
    expect(counts.evaluacion_aceptados).toBe(5);
  });

  it('retira a borrador lo que la fuente ya no aporta', async () => {
    await runSync(() => {});
    fake.youtube = [];
    const { counts } = await runSync(() => {});
    const db = await loadDb();
    expect(counts.retirados).toBe(1);
    expect(db.titles.find((t) => t.id === 't-yt-AAAAAAAAAAA')?.publicationState).toBe('draft');
  });

  it('una segunda corrida no duplica y respeta lo que decidió un curador', async () => {
    await runSync(() => {});
    let db = await loadDb();
    const lost = db.titles.find((t) => t.title === 'The Phantom Carriage')!;
    lost.publicationState = 'suspended';
    const before = db.titles.length;
    await runSync(() => {});
    db = await loadDb();
    expect(db.titles.length).toBe(before);
    expect(db.titles.find((t) => t.id === lost.id)!.publicationState).toBe('suspended');
    expect(queryCatalog(db, parseCatalogQuery({ q: 'phantom carriage' })).total).toBe(0);
  });
});
