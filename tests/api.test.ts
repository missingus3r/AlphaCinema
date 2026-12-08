import { beforeEach, describe, expect, it, vi } from 'vitest';

// Las rutas usan cookies() de Next; en tests se reemplaza por un almacén simple.
const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => cookieJar.set(name, value),
    delete: (name: string) => cookieJar.delete(name),
  }),
}));

import { GET as catalogGET } from '@/app/api/catalog/route';
import { POST as reviewPOST } from '@/app/api/admin/review/route';
import { POST as reportPOST } from '@/app/api/report/route';
import { GET as availabilityGET } from '@/app/api/titles/[slug]/availability/route';
import { GET as titleGET } from '@/app/api/titles/[slug]/route';
import { APPROVAL_CHECKLIST } from '@/lib/admin';
import { loadDb, resetMemoryDb } from '@/lib/db';

const BASE = 'http://localhost:3240';
const ctx = <T extends object>(params: T) => ({ params: Promise.resolve(params) }) as never;
const post = (path: string, body: unknown, origin = BASE) =>
  new Request(`${BASE}${path}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const fullChecklist = Object.fromEntries(Object.keys(APPROVAL_CHECKLIST).map((k) => [k, true]));

beforeEach(() => {
  resetMemoryDb();
  cookieJar.clear();
});

describe('API pública', () => {
  it('el catálogo solo expone fichas aprobadas', async () => {
    const res = await catalogGET(new Request(`${BASE}/api/catalog?pageSize=60`));
    const body = await res.json();
    const db = await loadDb();
    const approved = new Set(db.titles.filter((t) => t.publicationState === 'approved').map((t) => t.slug));
    expect(body.total).toBe(approved.size);
    for (const item of body.items) expect(approved.has(item.slug)).toBe(true);
  });

  it('un título que vuelve a revisión responde 404', async () => {
    cookieJar.set('oc_admin', 'test-token');
    await reviewPOST(post('/api/admin/review', { action: 'set_title_state', titleId: 't-cosmos-laundromat', state: 'review' }));
    const res = await titleGET(new Request(`${BASE}/api/titles/cosmos-laundromat`), ctx({ slug: 'cosmos-laundromat' }));
    expect(res.status).toBe(404);
  });

  it('la disponibilidad trae el player oficial y el enlace a la fuente', async () => {
    const res = await availabilityGET(new Request(`${BASE}/api/titles/sintel/availability`), ctx({ slug: 'sintel' }));
    const body = await res.json();
    expect(body.playableHere).toBe(true);
    const yt = body.options.find((o: { provider: string }) => o.provider === 'youtube');
    expect(yt.embedUrl).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\//);
    expect(yt.externalUrl).toBe('https://www.youtube.com/watch?v=eRsGyueVLvQ');
    const commons = body.options.find((o: { provider: string }) => o.provider === 'wikimedia_commons');
    expect(commons.subtitles.map((s: { language: string }) => s.language)).toEqual(['es', 'en']);
  });

  it('un título sin player aprobado ofrece solo el enlace externo', async () => {
    const res = await availabilityGET(new Request(`${BASE}/api/titles/nosferatu/availability`), ctx({ slug: 'nosferatu' }));
    const body = await res.json();
    expect(body.state).toBe('external');
    expect(body.options.every((o: { embedUrl?: string; mode: string }) => !o.embedUrl && o.mode === 'external')).toBe(true);
  });

  it('acepta reportes y limita el ritmo', async () => {
    const send = () =>
      reportPOST(post('/api/report', { slug: 'sintel', kind: 'broken_player', message: 'No carga el video' }));
    expect((await send()).status).toBe(201);
    for (let i = 0; i < 5; i++) await send();
    expect((await send()).status).toBe(429);
  });
});

describe('curaduría', () => {
  it('rechaza pedidos sin sesión o de otro origen', async () => {
    expect((await reviewPOST(post('/api/admin/review', { action: 'set_title_state', titleId: 't-sintel', state: 'suspended' }))).status).toBe(401);
    cookieJar.set('oc_admin', 'test-token');
    expect(
      (await reviewPOST(post('/api/admin/review', { action: 'set_title_state', titleId: 't-sintel', state: 'suspended' }, 'https://evil.example'))).status,
    ).toBe(403);
  });

  it('suspende un título sin borrar su historial ni la evidencia', async () => {
    cookieJar.set('oc_admin', 'test-token');
    const res = await reviewPOST(post('/api/admin/review', { action: 'set_title_state', titleId: 't-sintel', state: 'suspended', notes: 'Reclamo' }));
    expect(res.status).toBe(200);
    const db = await loadDb();
    expect(db.titles.find((t) => t.id === 't-sintel')?.publicationState).toBe('suspended');
    expect(db.evidence.some((e) => e.titleId === 't-sintel')).toBe(true);
    expect(db.audit[0]).toMatchObject({ targetId: 't-sintel', action: 'title_approved_to_suspended' });
    const av = await (await availabilityGET(new Request(`${BASE}/api/titles/sintel/availability`), ctx({ slug: 'sintel' }))).json();
    expect(av.state).toBe('unavailable');
  });

  it('aprobar exige la checklist completa y una licencia clasificada', async () => {
    cookieJar.set('oc_admin', 'test-token');
    const base = { action: 'approve_evidence', evidenceId: 'r-nosferatu-ia', embedAuthorized: true, remoteFileStreamingAllowed: false, countryScope: ['UY'] };
    expect((await reviewPOST(post('/api/admin/review', { ...base, checklist: { ...fullChecklist, territories: false } }))).status).toBe(400);
    const unverified = { ...base, evidenceId: 'r-charge-2022', checklist: fullChecklist };
    expect((await reviewPOST(post('/api/admin/review', unverified))).status).toBe(400);
    expect((await reviewPOST(post('/api/admin/review', { ...base, checklist: fullChecklist }))).status).toBe(200);
    // Con derechos aprobados pero sin prueba técnica, sigue sin reproducirse aquí.
    let av = await (await availabilityGET(new Request(`${BASE}/api/titles/nosferatu/availability`), ctx({ slug: 'nosferatu' }))).json();
    expect(av.playableHere).toBe(false);
    await reviewPOST(post('/api/admin/review', { action: 'set_playback_test', playbackId: 'p-nosferatu-ia-ia', status: 'passed' }));
    av = await (await availabilityGET(new Request(`${BASE}/api/titles/nosferatu/availability`), ctx({ slug: 'nosferatu' }))).json();
    expect(av.playableHere).toBe(true);
    expect(av.options[0].embedUrl).toBe('https://archive.org/embed/Nosferatu_most_complete_version_93_mins.');
  });

  it('el importador no hace fetch a URLs arbitrarias', async () => {
    cookieJar.set('oc_admin', 'test-token');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await reviewPOST(post('/api/admin/review', { action: 'import_archive', input: 'http://127.0.0.1:8080/details/x' }));
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
