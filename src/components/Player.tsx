'use client';

import { AlertTriangle, ExternalLink, Play } from 'lucide-react';
import { useState } from 'react';
import { Img } from './Img';

export interface PlayerOption {
  id: string;
  providerLabel: string;
  editionLabel?: string;
  mode: 'embed' | 'html5' | 'external';
  embedUrl?: string;
  mediaUrl?: string;
  mediaType?: string;
  externalUrl: string | null;
  subtitles: { language: string; label: string; url?: string }[];
}

const PRIVACY: Record<string, string> = {
  YouTube: 'YouTube (modo sin cookies de Google) puede registrar tu IP y uso.',
  Vimeo: 'Vimeo carga su reproductor con la opción «no rastrear».',
  'Internet Archive': 'Internet Archive carga su propio reproductor.',
  'Wikimedia Commons': 'El archivo y los subtítulos se cargan desde Wikimedia.',
};

/**
 * Reproductor: iframe del player oficial o <video> con archivo autorizado.
 * Nada de terceros se carga hasta que la persona toca «Reproducir».
 */
export function Player({
  title,
  options,
  initialId,
  backdropUrl,
  posterUrl,
  message,
}: {
  title: string;
  options: PlayerOption[];
  initialId?: string;
  backdropUrl?: string;
  posterUrl?: string;
  /** Motivo por el que no se reproduce aquí, cuando no hay opción reproducible. */
  message?: string;
}) {
  const playable = options.filter((o) => o.mode !== 'external');
  const [selectedId, setSelectedId] = useState(playable.find((o) => o.id === initialId)?.id ?? playable[0]?.id);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const selected = playable.find((o) => o.id === selectedId);
  const external = selected?.externalUrl ?? options.find((o) => o.externalUrl)?.externalUrl ?? null;

  if (!selected) {
    return (
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-ink-2 p-6 text-center ring-1 ring-line">
        {backdropUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- origen permitido por CSP
          <img src={backdropUrl} alt="" className="absolute inset-0 size-full object-cover opacity-25" />
        )}
        <div className="relative max-w-md">
          <p className="text-lg">Este título se ve en su sitio original.</p>
          {message && <p className="mt-2 text-sm text-paper-dim">{message}</p>}
          {external && (
            <a href={external} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-source px-6 font-semibold text-ink hover:brightness-110">
              <ExternalLink className="size-5" aria-hidden />
              Ver en la fuente
            </a>
          )}
        </div>
      </div>
    );
  }

  const choose = (id: string) => {
    setSelectedId(id);
    setFailed(false);
  };

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
        {!started ? (
          <button
            type="button"
            onClick={() => setStarted(true)}
            className="group absolute inset-0 grid place-items-center text-left"
            aria-label={`Reproducir ${title} desde ${selected.providerLabel}`}
          >
            {backdropUrl ? (
              <Img src={backdropUrl} className="absolute inset-0 size-full object-cover opacity-50" />
            ) : posterUrl ? (
              <>
                <Img src={posterUrl} className="absolute inset-0 size-full scale-125 object-cover opacity-40 blur-2xl" />
                <Img src={posterUrl} className="absolute inset-y-[8%] left-1/2 h-[84%] -translate-x-1/2 object-contain opacity-80" />
              </>
            ) : null}
            <span className="relative grid size-20 place-items-center rounded-full bg-lamp text-ink shadow-[0_0_60px_-6px] shadow-lamp/70 motion-safe:transition-transform group-hover:scale-105">
              <Play className="ml-1 size-9" fill="currentColor" aria-hidden />
            </span>
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-5 pb-4 pt-10 text-sm text-paper/85">
              {PRIVACY[selected.providerLabel] ?? 'Se cargará el reproductor de la fuente.'}
            </span>
          </button>
        ) : failed ? (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div>
              <AlertTriangle className="mx-auto size-8 text-alert" aria-hidden />
              <p className="mt-3 text-lg">Este proveedor no permite la reproducción aquí en este momento.</p>
              {external && (
                <a href={external} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-source px-5 font-semibold text-ink">
                  <ExternalLink className="size-4" aria-hidden />
                  Ver en la fuente original
                </a>
              )}
            </div>
          </div>
        ) : selected.mode === 'embed' && selected.embedUrl ? (
          <iframe
            key={selected.id}
            src={`${selected.embedUrl}${selected.embedUrl.includes('?') ? '&' : '?'}autoplay=1`}
            title={`Reproducir ${title}`}
            className="absolute inset-0 size-full"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <video
            key={selected.id}
            controls
            autoPlay
            playsInline
            preload="metadata"
            crossOrigin="anonymous"
            className="absolute inset-0 size-full"
            onError={() => setFailed(true)}
          >
            <source src={selected.mediaUrl} type={selected.mediaType} onError={() => setFailed(true)} />
            {selected.subtitles.map((s, i) => (
              <track key={s.language} kind="subtitles" src={s.url} srcLang={s.language} label={s.label} default={s.language === 'es' || (i === 0 && !selected.subtitles.some((x) => x.language === 'es'))} />
            ))}
          </video>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {playable.length > 1 ? (
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Elegir reproductor</legend>
            {playable.map((o) => {
              // Varias copias de la misma fuente se numeran; la edición queda en el título.
              const same = playable.filter((x) => x.providerLabel === o.providerLabel);
              const label = same.length > 1 ? `${o.providerLabel} ${same.indexOf(o) + 1}` : o.providerLabel;
              return (
              <label key={o.id} className="cursor-pointer" title={o.editionLabel}>
                <input type="radio" name="player" value={o.id} checked={o.id === selectedId} onChange={() => choose(o.id)} className="peer sr-only" aria-label={o.editionLabel ? `${label}: ${o.editionLabel}` : label} />
                <span className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm text-paper-dim ring-1 ring-line peer-checked:bg-paper peer-checked:text-ink peer-checked:ring-paper peer-focus-visible:outline-2 peer-focus-visible:outline-lamp">
                  {label}
                  {o.subtitles.length > 0 && <span className="opacity-70">subtítulos {o.subtitles.map((s) => s.language).join('/')}</span>}
                </span>
              </label>
              );
            })}
          </fieldset>
        ) : (
          <span className="text-sm text-paper-dim">Reproductor: {selected.providerLabel}</span>
        )}
        {external && (
          <a href={external} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-paper-dim hover:text-paper">
            <ExternalLink className="size-4" aria-hidden />
            Abrir en la fuente
          </a>
        )}
      </div>
    </div>
  );
}
