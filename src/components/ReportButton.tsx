'use client';

import { Flag, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';

const KINDS = [
  { value: 'broken_player', label: 'El video no se reproduce' },
  { value: 'wrong_metadata', label: 'Hay un dato incorrecto' },
  { value: 'rights_claim', label: 'Reclamo de derechos de autor' },
  { value: 'other', label: 'Otro problema' },
];

export function ReportButton({ slug, title }: { slug: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setState('sending');
    const res = await fetch('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug,
        kind: data.get('kind'),
        message: data.get('message'),
        contact: data.get('contact') || undefined,
      }),
    }).catch(() => null);
    if (res?.ok) return setState('sent');
    setError(res?.status === 429 ? 'Enviaste varios reportes seguidos. Prueba de nuevo en un minuto.' : 'No se pudo enviar. Revisa que la descripción tenga al menos 5 letras.');
    setState('error');
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setState('idle');
          dialog.current?.showModal();
        }}
        className="inline-flex items-center gap-2 text-sm text-paper-dim underline-offset-4 hover:text-paper hover:underline"
      >
        <Flag className="size-4" aria-hidden />
        Reportar un problema o reclamar derechos
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="report-title"
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-ink-2 p-0 text-paper backdrop:bg-black/70"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id="report-title" className="marquee text-3xl">
              Reportar «{title}»
            </h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar" className="rounded-full p-1 text-paper-dim hover:text-paper">
              <X className="size-5" />
            </button>
          </div>
          {state === 'sent' ? (
            <div className="mt-4 space-y-4">
              <p>Reporte enviado. Un curador lo revisa y, si es un reclamo de derechos, suspende la reproducción mientras tanto.</p>
              <button type="button" onClick={() => dialog.current?.close()} className="h-11 rounded-full bg-lamp px-5 font-semibold text-ink">
                Listo
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="mt-4 space-y-4">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm text-paper-dim">Qué pasa</legend>
                {KINDS.map((k, i) => (
                  <label key={k.value} className="flex items-center gap-3">
                    <input type="radio" name="kind" value={k.value} defaultChecked={i === 0} className="accent-[var(--color-lamp)]" />
                    {k.label}
                  </label>
                ))}
              </fieldset>
              <label className="block">
                <span className="text-sm text-paper-dim">Descripción</span>
                <textarea name="message" required minLength={5} maxLength={2000} rows={4} className="mt-1 w-full rounded-lg border border-line bg-ink p-3 focus:border-lamp/70 focus:outline-none" />
              </label>
              <label className="block">
                <span className="text-sm text-paper-dim">Contacto (opcional, para responderte)</span>
                <input name="contact" maxLength={200} className="mt-1 h-11 w-full rounded-lg border border-line bg-ink px-3 focus:border-lamp/70 focus:outline-none" />
              </label>
              {state === 'error' && <p role="alert" className="text-sm text-alert">{error}</p>}
              <button type="submit" disabled={state === 'sending'} className="h-11 rounded-full bg-lamp px-5 font-semibold text-ink disabled:opacity-60">
                {state === 'sending' ? 'Enviando…' : 'Enviar reporte'}
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
