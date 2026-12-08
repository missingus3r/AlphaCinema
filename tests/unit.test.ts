import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { parseCatalogQuery, queryCatalog } from '@/lib/catalog';
import { buildEmbed, isPublicHostname, parseArchiveInput, safeExternalUrl, safeMediaUrl } from '@/lib/providers';
import { countryAllowed, resolveAvailability } from '@/lib/rights';
import { normalize } from '@/lib/text';

const q = (params: Record<string, string>) => queryCatalog(createSeed(), parseCatalogQuery({ pageSize: '60', ...params }));
const slugs = (params: Record<string, string>) => q(params).items.map((i) => i.slug);
const sorted = (params: Record<string, string>) => slugs(params).sort();

describe('normalización de texto', () => {
  it('quita acentos, mayúsculas y signos', () => {
    expect(normalize('El Gabinete del Doctor Cáligari!')).toBe('el gabinete del doctor caligari');
    expect(normalize('  Wing   It!  ')).toBe('wing it');
  });
});

describe('búsqueda', () => {
  it('encuentra «sintel» sin importar mayúsculas', () => {
    expect(slugs({ q: 'SINTEL' })[0]).toBe('sintel');
    expect(slugs({ q: 'sintel' })[0]).toBe('sintel');
  });
  it('tolera acentos y busca por título original y director', () => {
    expect(slugs({ q: 'gabinete caligari' })).toContain('el-gabinete-del-doctor-caligari');
    expect(slugs({ q: 'Murnáu' })).toEqual(['nosferatu']);
    expect(slugs({ q: 'his girl friday' })).toEqual(['luna-nueva']);
  });
  it('no muestra títulos en revisión ni borradores', () => {
    const db = createSeed();
    db.titles.find((t) => t.slug === 'cosmos-laundromat')!.publicationState = 'review';
    db.titles.find((t) => t.slug === 'sita-sings-the-blues')!.publicationState = 'draft';
    const found = (q: string) => queryCatalog(db, parseCatalogQuery({ q })).items.map((i) => i.slug);
    expect(found('cosmos')).toEqual([]);
    expect(found('sita')).toEqual([]);
    expect(found('charge')).toEqual(['charge']);
  });
});

describe('filtros', () => {
  it('«Reproducir aquí» solo devuelve derechos aprobados y prueba técnica superada', () => {
    const db = createSeed();
    const res = queryCatalog(db, parseCatalogQuery({ playable: 'aqui', pageSize: '60' }));
    expect(res.total).toBeGreaterThan(0);
    for (const card of res.items) {
      expect(card.rightsApproved).toBe(true);
      const av = resolveAvailability(db, db.titles.find((t) => t.id === card.id)!);
      expect(av.options.some((o) => o.mode !== 'external' && o.option.embedTestStatus === 'passed')).toBe(true);
    }
    expect(res.items.map((i) => i.slug)).not.toContain('nosferatu');
  });
  it('combina tipo, década y subtítulos', () => {
    expect(sorted({ type: 'short', decade: '2000' })).toEqual(['big-buck-bunny', 'elephants-dream']);
    expect(sorted({ subtitles: 'es' })).toEqual(['big-buck-bunny', 'elephants-dream', 'sintel']);
    expect(slugs({ subtitles: 'es', decade: '2010' })).toEqual(['sintel']);
  });
  it('sin subtítulos en español no aparece en el filtro de español', () => {
    expect(slugs({ subtitles: 'es' })).not.toContain('tears-of-steel');
    expect(slugs({ subtitles: 'en' })).toContain('tears-of-steel');
  });
  it('rango de años, duración e idioma', () => {
    expect(sorted({ yearFrom: '1940', yearTo: '1950' })).toEqual(['detour', 'luna-nueva', 'using-the-bank']);
    expect(sorted({ duration: 'largo', language: 'de' })).toEqual(['el-gabinete-del-doctor-caligari', 'nosferatu']);
    expect(slugs({ language: 'none' })).toContain('big-buck-bunny');
  });
  it('las facetas cuentan sobre los demás filtros activos', () => {
    const res = q({ type: 'documentary' });
    expect(res.total).toBe(3);
    const types = Object.fromEntries(res.facets.type.map((f) => [f.value, f.count]));
    expect(types.documentary).toBe(3);
    expect(types.short).toBeGreaterThan(0);
  });
  it('ignora valores inválidos en la URL', () => {
    expect(() => q({ yearFrom: 'abc', sort: 'hack', page: '-4' })).not.toThrow();
  });
});

describe('proveedores', () => {
  it('construye URLs oficiales solo con IDs válidos', () => {
    expect(buildEmbed('youtube', 'eRsGyueVLvQ')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/eRsGyueVLvQ\?/);
    expect(buildEmbed('youtube', 'x"><script>')).toBeNull();
    expect(buildEmbed('vimeo', '1084537')).toBe('https://player.vimeo.com/video/1084537?dnt=1');
    expect(buildEmbed('vimeo', '../../evil')).toBeNull();
    expect(buildEmbed('internet_archive', 'Sintel')).toBe('https://archive.org/embed/Sintel');
    expect(buildEmbed('internet_archive', '../x')).toBeNull();
    expect(buildEmbed('external', 'https://evil.example')).toBeNull();
  });
  it('PeerTube exige instancia de la allowlist y UUID', () => {
    const uuid = '9c9de5e8-0a1e-484a-b099-e80766180a6d';
    expect(buildEmbed('peertube', uuid, 'framatube.org', ['framatube.org'])).toBe(`https://framatube.org/videos/embed/${uuid}`);
    expect(buildEmbed('peertube', uuid, 'evil.org', ['framatube.org'])).toBeNull();
    expect(buildEmbed('peertube', uuid, '127.0.0.1', ['127.0.0.1'])).toBeNull();
    expect(buildEmbed('peertube', 'no-uuid', 'framatube.org', ['framatube.org'])).toBeNull();
  });
  it('rechaza hosts internos y esquemas no https', () => {
    expect(isPublicHostname('127.0.0.1')).toBe(false);
    expect(isPublicHostname('localhost')).toBe(false);
    expect(isPublicHostname('[::1]')).toBe(false);
    expect(isPublicHostname('archive.org')).toBe(true);
    expect(safeExternalUrl('http://archive.org/details/x')).toBeNull();
    expect(safeExternalUrl('https://user:pw@archive.org/')).toBeNull();
    expect(safeMediaUrl('https://evil.example/movie.mp4')).toBeNull();
    expect(safeMediaUrl('https://upload.wikimedia.org/a.webm')).toBe('https://upload.wikimedia.org/a.webm');
  });
  it('el importador solo acepta Internet Archive', () => {
    expect(parseArchiveInput('http://127.0.0.1/details/x')).toBeNull();
    expect(parseArchiveInput('https://127.0.0.1/details/x')).toBeNull();
    expect(parseArchiveInput('https://evil.org/details/Sintel')).toBeNull();
    expect(parseArchiveInput('https://archive.org/details/Sintel')).toBe('Sintel');
    expect(parseArchiveInput('DuckandC1951')).toBe('DuckandC1951');
  });
});

describe('derechos por edición y territorio', () => {
  it('una edición sin evidencia aprobada no se reproduce aunque el original sí', () => {
    const db = createSeed();
    const av = resolveAvailability(db, db.titles.find((t) => t.slug === 'elephants-dream')!);
    const dub = av.options.find((o) => o.option.providerItemId === 'elephants_dream_voscastellano')!;
    expect(dub.mode).toBe('external');
    expect(av.playableHere).toBe(true);
  });
  it('un reclamo de dominio público en revisión ofrece solo la fuente', () => {
    const db = createSeed();
    const av = resolveAvailability(db, db.titles.find((t) => t.slug === 'nosferatu')!);
    expect(av.state).toBe('external');
    expect(av.externalUrl).toMatch(/^https:\/\/archive\.org\/details\//);
    expect(av.options.every((o) => !o.embedUrl)).toBe(true);
  });
  it('la licencia CC BY trae atribución y enlace a la licencia', () => {
    const db = createSeed();
    const av = resolveAvailability(db, db.titles.find((t) => t.slug === 'sintel')!);
    expect(av.options[0].evidence?.attributionText).toContain('Blender Foundation');
    expect(av.options[0].evidence?.licenseUrl).toContain('creativecommons.org');
  });
  it('restricciones territoriales', () => {
    expect(countryAllowed(['*'], 'UY')).toBe(true);
    expect(countryAllowed(['AR'], 'UY')).toBe(false);
    expect(countryAllowed('needs_review', 'UY')).toBe(false);
    expect(countryAllowed(['*'], 'UY', ['AR'])).toBe(false);
  });
  it('un título suspendido bloquea la reproducción', () => {
    const db = createSeed();
    const t = db.titles.find((x) => x.slug === 'sintel')!;
    t.publicationState = 'suspended';
    const av = resolveAvailability(db, t);
    expect(av.state).toBe('unavailable');
    expect(av.message).toBe('Temporalmente no disponible.');
  });
});
