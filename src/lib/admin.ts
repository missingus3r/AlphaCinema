import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { updateDb } from './db';
import { archiveMetadataUrl, parseArchiveInput } from './providers';
import { slugify } from './text';
import type { AuditEntry, Database, PublicationState } from './types';

export const ADMIN_COOKIE = 'oc_admin';

/** Compara en tiempo constante contra ADMIN_TOKEN. Sin token configurado, no hay admin. */
export function isValidAdminToken(candidate: string | undefined): boolean {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected || !candidate) return false;
  const a = createHash('sha256').update(candidate).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Defensa CSRF básica para POST: el Origin tiene que ser el propio sitio. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

// Checklist de aprobación por obra/edición (sección 9.5).
export const APPROVAL_CHECKLIST = {
  canonicalSource: 'Fuente canónica y titular identificados',
  licenseReviewed: 'Licencia o permiso textual revisado, con fecha',
  territories: 'Territorios contemplados (incluido el dominio público pagante en Uruguay)',
  editionRights: 'Derechos de la edición revisados (música, restauración, doblaje, subtítulos)',
  imageRights: 'Derechos de imagen y sinopsis evaluados',
  embedAllowed: 'Embed oficial permitido o archivo autorizado',
  playbackTested: 'Reproducción probada en Android y escritorio, con alternativa',
  attribution: 'Atribución visible y créditos intactos',
  noHiddenRestrictions: 'Sin paywall, DRM ni geobloqueo ocultos',
  decisionLogged: 'Curador y fecha de la decisión registrados',
} as const;

const checklist = z.object(
  Object.fromEntries(Object.keys(APPROVAL_CHECKLIST).map((k) => [k, z.literal(true)])) as Record<
    keyof typeof APPROVAL_CHECKLIST,
    z.ZodLiteral<true>
  >,
);

const country = z.string().regex(/^(\*|[A-Z]{2})$/);

export const reviewActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve_evidence'),
    evidenceId: z.string().max(200),
    rightsClass: z
      .enum(['public_domain_claim', 'cc0', 'cc_by', 'cc_by_sa', 'cc_by_nc', 'cc_by_nd', 'rights_holder_permission', 'view_only_embeddable'])
      .optional(),
    embedAuthorized: z.boolean(),
    remoteFileStreamingAllowed: z.boolean(),
    countryScope: z.array(country).min(1).max(60),
    notes: z.string().max(2000).optional(),
    checklist,
  }),
  z.object({ action: z.literal('reject_evidence'), evidenceId: z.string().max(200), notes: z.string().min(3).max(2000) }),
  z.object({
    action: z.literal('set_title_state'),
    titleId: z.string().max(200),
    state: z.enum(['draft', 'review', 'approved', 'suspended']),
    notes: z.string().max(2000).optional(),
  }),
  z.object({
    action: z.literal('set_playback_test'),
    playbackId: z.string().max(200),
    status: z.enum(['untested', 'passed', 'failed', 'restricted']),
    notes: z.string().max(2000).optional(),
  }),
  z.object({ action: z.literal('resolve_report'), reportId: z.string().max(200), status: z.enum(['resolved', 'dismissed']) }),
  z.object({ action: z.literal('import_archive'), input: z.string().max(300) }),
  z.object({ action: z.literal('sync') }),
]);

export type ReviewAction = z.infer<typeof reviewActionSchema>;

export class ReviewError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function audit(db: Database, entry: Omit<AuditEntry, 'id' | 'at' | 'actor'>) {
  db.audit.unshift({ id: randomUUID(), at: new Date().toISOString(), actor: 'admin', ...entry });
}

/** Aplica una decisión de curaduría. Nunca borra: todo queda en el registro de auditoría. */
export async function applyReview(action: ReviewAction, fetcher: typeof fetch = fetch) {
  if (action.action === 'import_archive') return importArchive(action.input, fetcher);
  if (action.action === 'sync') {
    // Tarda uno o dos minutos: corre en segundo plano y el panel muestra el estado.
    const { runSync, syncInProgress } = await import('./sync/run');
    if (syncInProgress()) return { started: false, message: 'Ya hay una sincronización en curso.' };
    void runSync().catch((err) => console.error('[sync] falló:', err));
    return { started: true };
  }

  return updateDb((db) => {
    const now = new Date().toISOString();
    switch (action.action) {
      case 'approve_evidence': {
        const ev = db.evidence.find((e) => e.id === action.evidenceId);
        if (!ev) throw new ReviewError('Evidencia inexistente', 404);
        const rightsClass = action.rightsClass ?? ev.rightsClass;
        if (rightsClass === 'unverified')
          throw new ReviewError('Primero hay que clasificar la licencia: «sin verificar» no se puede aprobar.');
        Object.assign(ev, {
          rightsClass,
          reviewStatus: 'approved',
          embedAuthorized: action.embedAuthorized,
          remoteFileStreamingAllowed: action.remoteFileStreamingAllowed,
          countryScope: action.countryScope,
          reviewedBy: 'admin',
          reviewedAt: now,
          evidenceTextOrNotes: action.notes ? `${ev.evidenceTextOrNotes}\n\n[${now.slice(0, 10)}] ${action.notes}` : ev.evidenceTextOrNotes,
        });
        audit(db, { action: 'approve_evidence', targetType: 'evidence', targetId: ev.id, detail: `Territorios: ${action.countryScope.join(', ')}` });
        return ev;
      }
      case 'reject_evidence': {
        const ev = db.evidence.find((e) => e.id === action.evidenceId);
        if (!ev) throw new ReviewError('Evidencia inexistente', 404);
        Object.assign(ev, { reviewStatus: 'rejected', reviewedBy: 'admin', reviewedAt: now, embedAuthorized: false, remoteFileStreamingAllowed: false });
        audit(db, { action: 'reject_evidence', targetType: 'evidence', targetId: ev.id, detail: action.notes });
        return ev;
      }
      case 'set_title_state': {
        const t = db.titles.find((x) => x.id === action.titleId);
        if (!t) throw new ReviewError('Título inexistente', 404);
        const previous = t.publicationState;
        t.publicationState = action.state as PublicationState;
        t.updatedAt = now;
        audit(db, { action: `title_${previous}_to_${action.state}`, targetType: 'title', targetId: t.id, detail: action.notes });
        return t;
      }
      case 'set_playback_test': {
        const p = db.playback.find((x) => x.id === action.playbackId);
        if (!p) throw new ReviewError('Opción de reproducción inexistente', 404);
        p.embedTestStatus = action.status;
        p.lastCheckedAt = now;
        p.failureReason = action.status === 'passed' ? undefined : action.notes;
        audit(db, { action: `playback_${action.status}`, targetType: 'playback', targetId: p.id, detail: action.notes });
        return p;
      }
      case 'resolve_report': {
        const r = db.reports.find((x) => x.id === action.reportId);
        if (!r) throw new ReviewError('Reporte inexistente', 404);
        r.status = action.status;
        audit(db, { action: `report_${action.status}`, targetType: 'report', targetId: r.id });
        return r;
      }
    }
  });
}

/**
 * Importa una ficha desde Internet Archive como borrador. El servidor solo consulta
 * archive.org/metadata/{id}; nunca publica, nunca aprueba derechos.
 */
async function importArchive(input: string, fetcher: typeof fetch) {
  const id = parseArchiveInput(input);
  if (!id) throw new ReviewError('Solo se aceptan identificadores o URLs https://archive.org/details/…');
  const res = await fetcher(archiveMetadataUrl(id), { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ReviewError(`Internet Archive respondió ${res.status}`, 502);
  const data = (await res.json()) as { metadata?: Record<string, unknown> };
  const m = data.metadata;
  if (!m || m.mediatype !== 'movies') throw new ReviewError('El ítem no existe o no es un video.');

  const str = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v)).trim();
  const titleText = str(m.title).slice(0, 200) || id;
  const yearMatch = str(m.year || m.date).match(/\d{4}/);
  const runtime = str(m.runtime).match(/^(?:(\d+):)?(\d+):(\d+)$/);
  const minutes = runtime ? Number(runtime[1] ?? 0) * 60 + Number(runtime[2]) : Number.parseInt(str(m.runtime)) || undefined;

  return updateDb((db) => {
    if (db.playback.some((p) => p.provider === 'internet_archive' && p.providerItemId === id))
      throw new ReviewError('Ese ítem ya está en el catálogo.', 409);
    const now = new Date().toISOString();
    let slug = slugify(titleText) || slugify(id);
    if (db.titles.some((t) => t.slug === slug)) slug = `${slug}-${slugify(id).slice(0, 20)}`;
    const titleId = `t-${slug}`;
    const editionId = `e-${slug}-ia`;
    db.titles.push({
      id: titleId,
      slug,
      kind: minutes && minutes < 40 ? 'short' : 'movie',
      title: titleText,
      alternateTitles: [],
      synopsis: str(m.description).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 600) || undefined,
      releaseYear: yearMatch ? Number(yearMatch[0]) : undefined,
      runtimeMinutes: minutes,
      genres: [],
      tags: ['importado'],
      countries: [],
      originalLanguages: [],
      directors: str(m.director) ? [str(m.director)] : [],
      creators: str(m.creator) ? [str(m.creator)] : [],
      publicationState: 'draft',
      createdAt: now,
      updatedAt: now,
    });
    db.editions.push({ id: editionId, titleId, label: `Copia de Internet Archive (${id})`, primary: true });
    db.evidence.push({
      id: `r-${slug}-ia`,
      titleId,
      editionId,
      rightsClass: 'unverified',
      licenseName: str(m.licenseurl) ? `Declarado en IA: ${str(m.licenseurl)}` : undefined,
      sourceOfClaimUrl: `https://archive.org/details/${id}`,
      evidenceCapturedAt: now,
      evidenceTextOrNotes: 'Importado automáticamente. El campo de licencia de Internet Archive es solo una pista.',
      countryScope: 'needs_review',
      commercialReuseAllowed: null,
      embedAuthorized: null,
      remoteFileStreamingAllowed: null,
      subtitleAdaptationAllowed: null,
      reviewStatus: 'unverified',
    });
    db.playback.push({
      id: `p-${slug}-ia`,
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
    audit(db, { action: 'import_archive', targetType: 'title', targetId: titleId, detail: id });
    return db.titles.at(-1)!;
  });
}
