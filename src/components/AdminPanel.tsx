'use client';

import { ExternalLink, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { AuditEntry, EmbedTestStatus, PublicationState, Report, RightsClass, RightsEvidence } from '@/lib/types';

export interface AdminData {
  evaluations: {
    verdict: 'doubt' | 'reject' | 'accept';
    page: number;
    total: number;
    items: { id: string; title: string; year?: number; licenseurl?: string; downloads?: number; reason: string }[];
  };
  sync: { running: boolean; startedAt?: string; finishedAt?: string; counts?: Record<string, number>; error?: string };
  storage: string;
  totals: { titles: number; auto: number };
  checklist: Record<string, string>;
  rightsLabels: Record<RightsClass, string>;
  pending: {
    evidence: RightsEvidence;
    title: string;
    slug?: string;
    titleState?: PublicationState;
    edition?: string;
    options: { id: string; provider: string; mode: string; status: EmbedTestStatus; lastCheckedAt?: string; previewUrl: string | null; canonicalUrl: string }[];
  }[];
  titles: { id: string; slug: string; title: string; year?: number; state: PublicationState }[];
  reports: (Report & { title: string })[];
  audit: AuditEntry[];
}

const STATE_LABELS: Record<PublicationState, string> = { draft: 'Borrador', review: 'En revisión', approved: 'Publicado', suspended: 'Suspendido' };
const REVIEW_LABELS: Record<RightsEvidence['reviewStatus'], string> = {
  unverified: 'sin verificar',
  legal_review: 'en revisión legal',
  approved: 'aprobados',
  rejected: 'rechazados',
};
const TEST_LABELS: Record<EmbedTestStatus, string> = { untested: 'sin probar', passed: 'funciona', failed: 'falla', restricted: 'restringido' };
const REPORT_KINDS: Record<Report['kind'], string> = {
  broken_player: 'No se reproduce',
  wrong_metadata: 'Dato incorrecto',
  rights_claim: 'Reclamo de derechos',
  other: 'Otro',
};

async function send(body: unknown): Promise<string | null> {
  const res = await fetch('/api/admin/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return 'Sin conexión con el servidor.';
  if (res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return [data.error, data.issues?.length ? `Falta: ${data.issues.join(', ')}` : ''].filter(Boolean).join('. ');
}

export function AdminLogin() {
  const router = useRouter();
  const [error, setError] = useState('');
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = new FormData(e.currentTarget).get('token');
    const res = await fetch('/api/admin/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
    if (res.ok) router.refresh();
    else setError(res.status === 429 ? 'Demasiados intentos. Espera un minuto.' : 'Clave incorrecta.');
  }
  return (
    <form onSubmit={onSubmit} className="mt-6 max-w-sm space-y-3">
      <label className="block">
        <span className="text-paper-dim">Clave de administración (ADMIN_TOKEN)</span>
        <input name="token" type="password" required autoComplete="current-password" className="mt-1 h-11 w-full rounded-lg border border-line bg-ink-2 px-3 focus:border-lamp/70 focus:outline-none" />
      </label>
      {error && <p role="alert" className="text-alert">{error}</p>}
      <button className="h-11 rounded-full bg-lamp px-5 font-semibold text-ink">Entrar</button>
    </form>
  );
}

export function AdminPanel({ data }: { data: AdminData }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const act = async (body: unknown, okText: string) => {
    const error = await send(body);
    setMessage(error ? { ok: false, text: error } : { ok: true, text: okText });
    if (!error) router.refresh();
    return !error;
  };

  return (
    <div className="mt-6 space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-paper-dim">
          {data.pending.length} evidencias curadas pendientes · {data.reports.length} reportes abiertos
        </p>
        <button
          type="button"
          onClick={async () => {
            await fetch('/api/admin/session', { method: 'DELETE' });
            router.refresh();
          }}
          className="inline-flex items-center gap-2 text-sm text-paper-dim hover:text-paper"
        >
          <LogOut className="size-4" aria-hidden />
          Salir
        </button>
      </div>

      {message && (
        <p role="status" className={`sticky top-20 z-10 rounded-lg px-4 py-3 ring-1 ${message.ok ? 'bg-here/10 text-here ring-here/40' : 'bg-alert/10 text-alert ring-alert/40'}`}>
          {message.text}
        </p>
      )}

      <Section title="Sincronización automática">
        <div className="rounded-2xl border border-line/70 bg-ink-2 p-5">
          <p>
            {data.totals.titles} fichas en {data.storage}, {data.totals.auto} traídas automáticamente.{' '}
            {data.sync.running
              ? `Sincronizando desde ${new Date(data.sync.startedAt!).toLocaleTimeString('es-UY')}…`
              : data.sync.finishedAt
                ? `Última sincronización: ${new Date(data.sync.finishedAt).toLocaleString('es-UY')}.`
                : 'Todavía no se sincronizó.'}
          </p>
          {data.sync.counts && (
            <p className="mt-2 text-sm text-paper-dim">
              {Object.entries(data.sync.counts)
                .map(([k, v]) => `${k.replaceAll('_', ' ')}: ${v}`)
                .join(' · ')}
            </p>
          )}
          {data.sync.error && <p className="mt-2 text-sm text-alert">{data.sync.error}</p>}
          <p className="mt-2 text-sm text-paper-dim">
            Corre sola al arrancar el servidor y una vez por día. Lee Internet Archive, Wikidata y los canales de YouTube.
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              disabled={data.sync.running}
              onClick={() => act({ action: 'sync' }, 'Sincronización iniciada. Tarda un par de minutos: recarga esta página para ver el resultado.')}
              className="h-10 rounded-full bg-lamp px-5 font-semibold text-ink disabled:opacity-50"
            >
              Sincronizar ahora
            </button>
            <button type="button" onClick={() => router.refresh()} className="h-10 rounded-full px-5 ring-1 ring-line hover:ring-paper-dim">
              Actualizar estado
            </button>
          </div>
        </div>
      </Section>

      <Section title="Evaluación de Internet Archive">
        <p className="mb-3 max-w-3xl text-sm text-paper-dim">
          Cada ítem con licencia declarada pasa por el evaluador: entra si tiene una segunda señal (Wikidata, Wikipedia, Prelinger,
          antigüedad o gobierno de EE. UU.), se rechaza si hay señales de copia comercial, y si no, queda dudoso.
        </p>
        <nav className="flex flex-wrap gap-2" aria-label="Veredicto">
          {(
            [
              ['doubt', 'Dudosos'],
              ['reject', 'Rechazados'],
              ['accept', 'Aceptados'],
            ] as const
          ).map(([v, label]) => (
            <a
              key={v}
              href={`/admin/curacion?evaluacion=${v}`}
              aria-current={data.evaluations.verdict === v ? 'page' : undefined}
              className="rounded-full px-3.5 py-1.5 text-sm ring-1 ring-line aria-[current=page]:bg-paper aria-[current=page]:text-ink"
            >
              {label}
            </a>
          ))}
        </nav>
        <p className="mt-3 text-sm text-paper-dim">
          {data.evaluations.total} ítems, más vistos primero. Página {data.evaluations.page}.
        </p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-paper-dim">
              <tr>
                <th className="py-2 font-normal">Título</th>
                <th className="py-2 font-normal">Año</th>
                <th className="py-2 font-normal">Descargas</th>
                <th className="py-2 font-normal">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {data.evaluations.items.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-3">
                    <a href={`https://archive.org/details/${encodeURIComponent(e.id)}`} target="_blank" rel="noopener noreferrer" className="hover:text-lamp hover:underline">
                      {e.title}
                    </a>
                  </td>
                  <td className="py-2 pr-3">{e.year ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{e.downloads ?? 0}</td>
                  <td className="py-2 text-paper-dim">{e.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex gap-3 text-sm">
          {data.evaluations.page > 1 && (
            <a href={`/admin/curacion?evaluacion=${data.evaluations.verdict}&pagina=${data.evaluations.page - 1}`} className="underline underline-offset-4">
              Anteriores
            </a>
          )}
          {data.evaluations.page * 40 < data.evaluations.total && (
            <a href={`/admin/curacion?evaluacion=${data.evaluations.verdict}&pagina=${data.evaluations.page + 1}`} className="underline underline-offset-4">
              Siguientes
            </a>
          )}
        </div>
      </Section>

      <Section title="Importar desde Internet Archive">
        <form
          className="flex flex-wrap gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const input = String(new FormData(form).get('input') ?? '');
            if (await act({ action: 'import_archive', input }, 'Importado como borrador. Revisa sus derechos abajo.')) form.reset();
          }}
        >
          <label className="min-w-0 flex-1 basis-72">
            <span className="sr-only">Identificador o URL de Internet Archive</span>
            <input name="input" required placeholder="https://archive.org/details/… o identificador" className="h-11 w-full rounded-lg border border-line bg-ink-2 px-3 focus:border-lamp/70 focus:outline-none" />
          </label>
          <button className="h-11 rounded-full px-5 ring-1 ring-line hover:ring-paper-dim">Importar borrador</button>
        </form>
        <p className="mt-2 text-sm text-paper-dim">Solo consulta archive.org/metadata. Nunca publica ni aprueba derechos por sí solo.</p>
      </Section>

      <Section title="Derechos pendientes">
        <div className="space-y-6">
          {data.pending.map((p) => (
            <PendingCard key={p.evidence.id} item={p} data={data} act={act} />
          ))}
          {!data.pending.length && <p className="text-paper-dim">No hay evidencias pendientes.</p>}
        </div>
      </Section>

      <Section title="Reportes abiertos">
        <ul className="space-y-3">
          {data.reports.map((r) => (
            <li key={r.id} className="rounded-xl border border-line/70 bg-ink-2 p-4">
              <p className="font-semibold">
                {r.title}: {REPORT_KINDS[r.kind]}
              </p>
              <p className="mt-1 whitespace-pre-line text-paper-dim">{r.message}</p>
              {r.contact && <p className="mt-1 text-sm text-paper-dim">Contacto: {r.contact}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <SmallButton onClick={() => act({ action: 'set_title_state', titleId: r.titleId, state: 'suspended', notes: `Reporte ${r.id}` }, 'Título suspendido.')}>Suspender título</SmallButton>
                <SmallButton onClick={() => act({ action: 'resolve_report', reportId: r.id, status: 'resolved' }, 'Reporte resuelto.')}>Marcar resuelto</SmallButton>
                <SmallButton onClick={() => act({ action: 'resolve_report', reportId: r.id, status: 'dismissed' }, 'Reporte descartado.')}>Descartar</SmallButton>
              </div>
            </li>
          ))}
          {!data.reports.length && <p className="text-paper-dim">No hay reportes abiertos.</p>}
        </ul>
      </Section>

      <Section title="Publicación (curadas, borradores y suspendidas)">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="text-paper-dim">
              <tr>
                <th className="py-2 font-normal">Título</th>
                <th className="py-2 font-normal">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {data.titles.map((t) => (
                <tr key={t.id}>
                  <td className="py-2">
                    {t.title} {t.year && <span className="text-paper-dim">({t.year})</span>}
                  </td>
                  <td className="py-2">
                    <label>
                      <span className="sr-only">Estado de {t.title}</span>
                      <select
                        value={t.state}
                        onChange={(e) => act({ action: 'set_title_state', titleId: t.id, state: e.target.value }, `«${t.title}»: ${STATE_LABELS[e.target.value as PublicationState]}.`)}
                        className="h-9 rounded-lg border border-line bg-ink-2 px-2"
                      >
                        {Object.entries(STATE_LABELS).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Registro de auditoría">
        <ol className="space-y-1 text-sm text-paper-dim">
          {data.audit.map((a) => (
            <li key={a.id}>
              <time dateTime={a.at}>{new Date(a.at).toLocaleString('es-UY')}</time>: {a.action} en {a.targetId}
              {a.detail && ` (${a.detail})`}
            </li>
          ))}
          {!data.audit.length && <li>Sin cambios todavía.</li>}
        </ol>
      </Section>
    </div>
  );
}

function PendingCard({ item, data, act }: { item: AdminData['pending'][number]; data: AdminData; act: (b: unknown, ok: string) => Promise<boolean> }) {
  const ev = item.evidence;
  const [preview, setPreview] = useState<string | null>(null);
  const previewOption = item.options.find((o) => o.id === preview);

  return (
    <article className="rounded-2xl border border-line/70 bg-ink-2 p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{item.title}</h3>
          <p className="text-sm text-paper-dim">
            {item.edition}. Ficha: {STATE_LABELS[item.titleState ?? 'draft'].toLowerCase()}. Derechos: {REVIEW_LABELS[ev.reviewStatus]}.
          </p>
        </div>
        <a href={ev.sourceOfClaimUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-source hover:underline">
          Fuente de la declaración <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </header>
      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-paper-dim">{ev.evidenceTextOrNotes}</p>

      <div className="mt-4 space-y-2">
        {item.options.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-40">
              {o.provider} ({o.mode}): <strong>{TEST_LABELS[o.status]}</strong>
            </span>
            {o.previewUrl && <SmallButton onClick={() => setPreview(preview === o.id ? null : o.id)}>{preview === o.id ? 'Cerrar prueba' : 'Probar'}</SmallButton>}
            <SmallButton onClick={() => act({ action: 'set_playback_test', playbackId: o.id, status: 'passed' }, 'Prueba técnica: funciona.')}>Funciona</SmallButton>
            <SmallButton onClick={() => act({ action: 'set_playback_test', playbackId: o.id, status: 'failed', notes: 'Falla en la prueba manual' }, 'Prueba técnica: falla.')}>Falla</SmallButton>
            <SmallButton onClick={() => act({ action: 'set_playback_test', playbackId: o.id, status: 'restricted', notes: 'El proveedor bloquea el embed' }, 'Marcado como restringido.')}>Restringido</SmallButton>
          </div>
        ))}
      </div>
      {previewOption?.previewUrl && (
        <div className="mt-4 aspect-video max-w-xl overflow-hidden rounded-xl bg-black">
          {previewOption.mode === 'html5' ? (
            <video src={previewOption.previewUrl} controls preload="metadata" className="size-full" />
          ) : (
            <iframe src={previewOption.previewUrl} title={`Prueba de ${item.title}`} className="size-full" allow="encrypted-media; fullscreen" allowFullScreen />
          )}
        </div>
      )}

      <form
        className="mt-5 space-y-4 border-t border-line/60 pt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const checklist = Object.fromEntries(Object.keys(data.checklist).map((k) => [k, f.get(k) === 'on']));
          const scope = String(f.get('scope') ?? '')
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
          await act(
            {
              action: 'approve_evidence',
              evidenceId: ev.id,
              rightsClass: f.get('rightsClass') || undefined,
              embedAuthorized: f.get('embed') === 'on',
              remoteFileStreamingAllowed: f.get('stream') === 'on',
              countryScope: scope,
              notes: f.get('notes') || undefined,
              checklist,
            },
            `Derechos aprobados para «${item.title}». Si la ficha no está publicada, publícala abajo.`,
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="text-paper-dim">Clase de derechos</span>
            <select name="rightsClass" defaultValue={ev.rightsClass === 'unverified' ? '' : ev.rightsClass} className="mt-1 h-10 w-full rounded-lg border border-line bg-ink px-2">
              <option value="">Elegir…</option>
              {Object.entries(data.rightsLabels)
                .filter(([v]) => v !== 'unverified')
                .map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="text-paper-dim">Territorios (códigos separados por coma, * = todos)</span>
            <input name="scope" required defaultValue="UY" className="mt-1 h-10 w-full rounded-lg border border-line bg-ink px-3" />
          </label>
        </div>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="embed" className="accent-[var(--color-lamp)]" /> Autoriza embed del player oficial
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="stream" className="accent-[var(--color-lamp)]" /> Autoriza reproducir el archivo (HTML5)
          </label>
        </div>
        <fieldset className="grid gap-1.5 text-sm sm:grid-cols-2">
          <legend className="mb-1 text-paper-dim">Checklist de aprobación (obligatoria)</legend>
          {Object.entries(data.checklist).map(([k, label]) => (
            <label key={k} className="flex items-start gap-2">
              <input type="checkbox" name={k} className="mt-1 accent-[var(--color-lamp)]" />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="block text-sm">
          <span className="text-paper-dim">Notas de la decisión</span>
          <textarea name="notes" rows={2} className="mt-1 w-full rounded-lg border border-line bg-ink p-3" />
        </label>
        <div className="flex flex-wrap gap-3">
          <button className="h-10 rounded-full bg-here px-5 font-semibold text-ink">Aprobar derechos</button>
          <button
            type="button"
            onClick={(e) => {
              const notes = (e.currentTarget.form?.elements.namedItem('notes') as HTMLTextAreaElement | null)?.value ?? '';
              act({ action: 'reject_evidence', evidenceId: ev.id, notes: notes || 'Rechazado sin nota' }, 'Evidencia rechazada.');
            }}
            className="h-10 rounded-full px-5 text-alert ring-1 ring-alert/50"
          >
            Rechazar
          </button>
        </div>
      </form>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="marquee mb-4 text-4xl">{title}</h2>
      {children}
    </section>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-8 rounded-full px-3 text-sm ring-1 ring-line hover:ring-paper-dim">
      {children}
    </button>
  );
}
