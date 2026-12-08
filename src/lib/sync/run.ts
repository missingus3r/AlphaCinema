import { randomUUID } from 'node:crypto';
import { getSyncMeta, loadAiReviews, loadDb, saveEvaluations, setSyncMeta, upsertMany, type ArchiveEvaluation } from '../db';
import type { Database, Edition, PlaybackOption, RightsEvidence, Title } from '../types';
import {
  archiveTitle,
  evaluateArchive,
  archiveWorkToEntities,
  AUTO_REVIEWER,
  cleanArchiveTitle,
  commonsThumb,
  isYouTubeFilm,
  releaseYearOf,
  workKey,
  youtubeToEntities,
  type AiOpinion,
  type ArchiveCopy,
  type CopyrightRefs,
  type Entities,
  type WikidataFilm,
} from './map';
import { fetchArchiveCatalog, fetchChannelVideos, fetchCopyrightRefs, fetchWikidataFilms, YOUTUBE_CHANNELS } from './sources';

// Sincronización automática del índice. Corre sola al arrancar el servidor (si la
// última tiene más de SYNC_INTERVAL_HOURS) y después cada hora revisa si toca otra.

const g = globalThis as unknown as { __ocSync?: Promise<SyncResult>; __ocSyncScheduled?: boolean };

export interface SyncResult {
  counts: Record<string, number>;
  errors: string[];
}

export function runSync(log: (m: string) => void = (m) => console.log(`[sync] ${m}`)): Promise<SyncResult> {
  g.__ocSync ??= doSync(log).finally(() => {
    g.__ocSync = undefined;
  });
  return g.__ocSync;
}

export const syncInProgress = () => !!g.__ocSync;

async function doSync(log: (m: string) => void): Promise<SyncResult> {
  const startedAt = new Date().toISOString();
  await setSyncMeta({ running: true, startedAt });
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  try {
    const [archive, wikidata, references, ...channels] = await Promise.allSettled([
      fetchArchiveCatalog(log),
      fetchWikidataFilms(),
      fetchCopyrightRefs(log),
      ...YOUTUBE_CHANNELS.map((ch) => fetchChannelVideos(ch, log)),
    ]);
    const wd = wikidata.status === 'fulfilled' ? wikidata.value : new Map<string, WikidataFilm>();
    if (wikidata.status === 'rejected') errors.push(`Wikidata: ${String(wikidata.reason)}`);
    const refs = references.status === 'fulfilled' ? references.value : undefined;
    if (references.status === 'rejected') errors.push(`Referencias de derechos: ${String(references.reason)}`);
    log(`Wikidata: ${wd.size} películas con ID de Internet Archive`);

    const db = await loadDb();
    const out = emptyEntities();
    const state = indexDb(db);

    let evaluations: ArchiveEvaluation[] = [];
    const ai = await loadAiReviews().catch(() => new Map());
    if (archive.status === 'fulfilled') evaluations = mergeArchive(archive.value, wd, refs, ai, state, out, counts);
    else errors.push(`Internet Archive: ${String(archive.reason)}`);

    channels.forEach((res, i) => {
      const ch = YOUTUBE_CHANNELS[i];
      if (res.status === 'rejected') return errors.push(`${ch.name}: ${String(res.reason)}`);
      let n = 0;
      for (const video of res.value.filter((v) => isYouTubeFilm(v, ch))) {
        const ents = youtubeToEntities(video, ch, state.slugTaken);
        adoptExisting(ents, state, state.titlesById.get(ents.titles[0].id));
        push(out, ents, state);
        n++;
      }
      counts[`youtube_${ch.key}`] = n;
    });

    // Retiro: lo automático que esta corrida ya no produjo pasa a borrador (no se borra).
    // Solo para fuentes que respondieron bien, así un error de red no esconde un canal entero.
    const okSources = new Set<string>();
    // Sin las referencias completas, lo aceptado cambia: ese día no se retira nada de Internet Archive.
    if (archive.status === 'fulfilled' && wikidata.status === 'fulfilled' && references.status === 'fulfilled') okSources.add('ia');
    channels.forEach((res, i) => res.status === 'fulfilled' && okSources.add(`yt:${YOUTUBE_CHANNELS[i].key}`));
    const produced = new Set(out.titles.map((t) => t.id));
    let retired = 0;
    for (const t of db.titles) {
      if (t.origin !== 'auto' || t.publicationState !== 'approved' || produced.has(t.id)) continue;
      const source = t.sourceKey?.startsWith('ia:') ? 'ia' : t.sourceKey;
      if (!source || !okSources.has(source)) continue;
      out.titles.push({ ...t, publicationState: 'draft', updatedAt: new Date().toISOString() });
      retired++;
    }
    counts.retirados = retired;

    counts.posters_curados = enrichCurated(db, wd, out);
    counts.fichas = out.titles.length;
    counts.ediciones = out.editions.length;

    await upsertMany({
      ...out,
      audit: [
        {
          id: randomUUID(),
          at: new Date().toISOString(),
          actor: AUTO_REVIEWER,
          action: 'sync',
          targetType: 'title',
          targetId: '*',
          detail: Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(', '),
        },
      ],
    });
    if (evaluations.length) await saveEvaluations(evaluations);
    log(`Listo: ${JSON.stringify(counts)}${errors.length ? ` · errores: ${errors.join(' | ')}` : ''}`);
    await setSyncMeta({ running: false, startedAt, finishedAt: new Date().toISOString(), counts, error: errors.join(' | ') || undefined });
    return { counts, errors };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await setSyncMeta({ running: false, startedAt, finishedAt: new Date().toISOString(), counts, error: message });
    throw err;
  }
}

// ── Estado y fusión ──────────────────────────────────────────────────────────

interface State {
  titlesById: Map<string, Title>;
  editionsById: Map<string, Edition>;
  evidenceById: Map<string, RightsEvidence>;
  playbackById: Map<string, PlaybackOption>;
  slugs: Set<string>;
  slugTaken: (slug: string) => boolean;
  /** Identificadores de Internet Archive que ya usa una ficha curada (semilla o importación manual). */
  curatedArchiveIds: Set<string>;
  /** Fichas curadas por título+año, para sumarles copias como ediciones. */
  curatedByWork: Map<string, Title>;
}

function indexDb(db: Database): State {
  const slugs = new Set(db.titles.map((t) => t.slug));
  const curatedEditions = new Set(db.editions.filter((e) => !e.id.startsWith('e-ia-') && !e.id.startsWith('e-yt-')).map((e) => e.id));
  const curatedByWork = new Map<string, Title>();
  for (const t of db.titles) {
    if (t.origin === 'auto') continue;
    for (const name of [t.title, t.originalTitle, ...t.alternateTitles]) if (name) curatedByWork.set(workKey(name, t.releaseYear), t);
  }
  return {
    titlesById: new Map(db.titles.map((t) => [t.id, t])),
    editionsById: new Map(db.editions.map((e) => [e.id, e])),
    evidenceById: new Map(db.evidence.map((e) => [e.id, e])),
    playbackById: new Map(db.playback.map((p) => [p.id, p])),
    slugs,
    slugTaken: (slug) => slugs.has(slug),
    curatedArchiveIds: new Set(
      db.playback.filter((p) => p.provider === 'internet_archive' && curatedEditions.has(p.editionId)).map((p) => p.providerItemId),
    ),
    curatedByWork,
  };
}

const emptyEntities = (): Entities => ({ titles: [], editions: [], evidence: [], playback: [] });

function mergeArchive(
  docs: Awaited<ReturnType<typeof fetchArchiveCatalog>>,
  wd: Map<string, WikidataFilm>,
  refs: CopyrightRefs | undefined,
  ai: Map<string, AiOpinion>,
  state: State,
  out: Entities,
  counts: Record<string, number>,
): ArchiveEvaluation[] {
  const groups = new Map<string, ArchiveCopy[]>();
  const evaluations: ArchiveEvaluation[] = [];
  const now = new Date().toISOString();
  let accepted = 0;
  let curated = 0;
  for (const doc of docs) {
    if (state.curatedArchiveIds.has(doc.identifier)) {
      curated++;
      continue;
    }
    const film = wd.get(doc.identifier);
    const evaluation = evaluateArchive(doc, film, refs, ai.get(doc.identifier));
    evaluations.push({
      id: doc.identifier,
      title: archiveTitle(doc),
      year: releaseYearOf(doc),
      licenseurl: doc.licenseurl,
      downloads: doc.downloads,
      creator: [doc.creator].flat().filter(Boolean).slice(0, 3).join(', ') || undefined,
      collections: [doc.collection].flat().filter((c): c is string => typeof c === 'string' && !c.startsWith('fav-')).slice(0, 6),
      verdict: evaluation.verdict,
      reason: evaluation.reason,
      evaluatedAt: now,
    });
    const verdictKey = `evaluacion_${evaluation.verdict === 'accept' ? 'aceptados' : evaluation.verdict === 'reject' ? 'rechazados' : 'dudosos'}`;
    counts[verdictKey] = (counts[verdictKey] ?? 0) + 1;
    if (evaluation.verdict !== 'accept') continue;
    accepted++;
    const basis = evaluation.reason;
    const key = workKey(cleanArchiveTitle(archiveTitle(doc)), releaseYearOf(doc));
    const list = groups.get(key);
    if (list) list.push({ doc, wd: film, basis });
    else groups.set(key, [{ doc, wd: film, basis }]);
  }
  counts.archive_leidos = docs.length;
  counts.archive_aceptados = accepted;
  counts.archive_ya_curados = curated;

  for (const [key, copies] of groups) {
    // ¿Alguna copia ya tenía ficha? Se mantiene esa (id, slug y estado estables entre corridas).
    const previous = copies.map((c) => state.editionsById.get(`e-ia-${c.doc.identifier}`)?.titleId).find(Boolean);
    const curatedTitle = state.curatedByWork.get(key);
    const existing = previous ? state.titlesById.get(previous) : undefined;
    const attachTo = curatedTitle ?? (existing && existing.origin !== 'auto' ? existing : undefined);
    const ents = archiveWorkToEntities(copies, state.slugTaken, attachTo);
    if (!attachTo) adoptExisting(ents, state, existing);
    push(out, ents, state);
  }
  return evaluations;
}

/** Conserva id, slug y decisiones de curaduría de una ficha automática anterior. */
function adoptExisting(ents: Entities, state: State, existing: Title | undefined) {
  const t = ents.titles[0];
  if (!t || !existing) return;
  const oldId = t.id;
  Object.assign(t, {
    id: existing.id,
    slug: existing.slug,
    // Un borrador automático (retirado antes) vuelve si la fuente lo vuelve a aportar;
    // lo que un curador suspendió sigue suspendido.
    publicationState: existing.publicationState === 'draft' ? 'approved' : existing.publicationState,
    featured: existing.featured,
    createdAt: existing.createdAt,
  });
  for (const e of [...ents.editions, ...ents.evidence]) if (e.titleId === oldId) e.titleId = existing.id;
}

function push(out: Entities, ents: Entities, state: State) {
  for (const t of ents.titles) {
    state.slugs.add(t.slug);
    state.titlesById.set(t.id, t);
    out.titles.push(t);
  }
  out.editions.push(...ents.editions);
  for (const ev of ents.evidence) {
    // Si un curador ya revisó esta evidencia, su decisión manda.
    const prev = state.evidenceById.get(ev.id);
    out.evidence.push(prev && prev.reviewedBy !== AUTO_REVIEWER ? prev : ev);
  }
  for (const p of ents.playback) {
    const prev = state.playbackById.get(p.id);
    // Una prueba manual o anterior no se pisa con «sin probar».
    out.playback.push(prev && p.embedTestStatus === 'untested' && prev.embedTestStatus !== 'untested' ? { ...p, embedTestStatus: prev.embedTestStatus, lastCheckedAt: prev.lastCheckedAt, failureReason: prev.failureReason } : p);
  }
}

/** Portadas para las fichas curadas que no tienen: afiche de Wikidata o miniatura de Internet Archive. */
function enrichCurated(db: Database, wd: Map<string, WikidataFilm>, out: Entities): number {
  let n = 0;
  // Incluye las copias recién sumadas en esta corrida (todavía no están en la base).
  const editionTitle = new Map([...db.editions, ...out.editions].map((e) => [e.id, e.titleId]));
  const allPlayback = [...db.playback, ...out.playback];
  for (const t of db.titles) {
    if (t.origin === 'auto' || t.posterUrl) continue;
    const iaIds = allPlayback.filter((p) => p.provider === 'internet_archive' && editionTitle.get(p.editionId) === t.id).map((p) => p.providerItemId);
    const poster = iaIds.map((id) => wd.get(id)?.poster).find(Boolean);
    if (poster) Object.assign(t, { posterUrl: commonsThumb(poster), posterCredit: 'Imagen de Wikimedia Commons vía Wikidata', posterLowRes: false });
    else if (iaIds[0]) Object.assign(t, { posterUrl: `https://archive.org/services/img/${encodeURIComponent(iaIds[0])}`, posterCredit: 'Miniatura de Internet Archive', posterLowRes: true });
    else continue;
    out.titles.push(t);
    n++;
  }
  return n;
}

// ── Programación automática ──────────────────────────────────────────────────

export function scheduleSync() {
  if (g.__ocSyncScheduled) return;
  g.__ocSyncScheduled = true;
  const intervalMs = Number(process.env.SYNC_INTERVAL_HOURS ?? 24) * 3_600_000;
  const check = async () => {
    try {
      const meta = await getSyncMeta();
      const last = meta.finishedAt ? Date.parse(meta.finishedAt) : 0;
      const stale = meta.running && meta.startedAt && Date.now() - Date.parse(meta.startedAt) > 3_600_000;
      if ((!meta.running || stale) && Date.now() - last >= intervalMs) await runSync();
    } catch (err) {
      console.error('[sync] falló:', err);
    }
  };
  setTimeout(check, 5_000);
  setInterval(check, 3_600_000).unref?.();
}
