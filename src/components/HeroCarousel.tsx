'use client';

import { Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FavoriteButton } from './FavoriteButton';
import { Img } from './Img';

export interface HeroSlide {
  slug: string;
  title: string;
  meta: string;
  synopsis?: string;
  synopsisLang?: string;
  backdropUrl?: string;
  posterUrl?: string;
  sourceLabel: string;
  rightsLabel: string;
}

const INTERVAL_MS = 8000;

/** Portada rotativa del inicio. Gira sola salvo que la persona prefiera menos movimiento. */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const hovering = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (paused || reduced || slides.length < 2) return;
    const id = setInterval(() => {
      if (!hovering.current && document.visibilityState === 'visible') setIndex((i) => (i + 1) % slides.length);
    }, INTERVAL_MS);
    return () => clearInterval(id);
  }, [paused, reduced, slides.length]);

  if (!slides.length) return null;
  const s = slides[index];

  return (
    <section
      className="relative isolate overflow-hidden"
      aria-roledescription="carrusel"
      aria-label="Destacados"
      onMouseEnter={() => (hovering.current = true)}
      onMouseLeave={() => (hovering.current = false)}
      onFocus={() => (hovering.current = true)}
      onBlur={() => (hovering.current = false)}
    >
      {/* Fondos apilados: cambia la opacidad, así el cambio es un fundido. */}
      {slides.map((slide, i) => (
        <div key={slide.slug} aria-hidden className={`absolute inset-0 -z-20 motion-safe:transition-opacity motion-safe:duration-1000 ${i === index ? 'opacity-100' : 'opacity-0'}`}>
          {slide.backdropUrl ? (
            <Img src={slide.backdropUrl} loading={i === 0 ? 'eager' : 'lazy'} className="size-full object-cover object-[70%_center]" />
          ) : slide.posterUrl ? (
            <Img src={slide.posterUrl} loading="lazy" className="size-full scale-110 object-cover opacity-50 blur-2xl" />
          ) : null}
        </div>
      ))}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/80 to-ink/10" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-ink to-transparent" />

      <div className="mx-auto flex min-h-[min(78vh,720px)] max-w-7xl items-end gap-10 px-4 pb-14 pt-24 md:px-6 md:pb-16">
        <div key={s.slug} className="min-w-0 flex-1">
          <p className="text-paper-dim">{s.meta}</p>
          <h1 className="marquee marquee-on mt-3 max-w-3xl text-[clamp(3.6rem,12vw,9.5rem)] uppercase text-paper">{s.title}</h1>
          {s.synopsis && (
            <p className="mt-5 line-clamp-3 max-w-xl text-lg leading-relaxed text-paper/90" lang={s.synopsisLang}>
              {s.synopsis}
            </p>
          )}
          <p className="mt-4 text-sm text-paper-dim">
            {s.sourceLabel}. {s.rightsLabel}.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href={`/titulo/${s.slug}`}
              className="inline-flex h-12 items-center gap-2 rounded-full bg-lamp px-6 font-semibold text-ink shadow-[0_0_40px_-8px] shadow-lamp/60 hover:bg-[#f6c46a]"
            >
              <Play className="size-5" fill="currentColor" aria-hidden />
              Ver ahora
            </Link>
            <FavoriteButton slug={s.slug} title={s.title} />
          </div>
        </div>
        {!s.backdropUrl && s.posterUrl && (
          <div className="hidden w-60 shrink-0 overflow-hidden rounded-lg shadow-2xl shadow-black/70 ring-1 ring-white/10 lg:block">
            <Img src={s.posterUrl} className="w-full" />
          </div>
        )}
      </div>

      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-4 mx-auto flex max-w-7xl items-center gap-3 px-4 md:px-6">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Reanudar la rotación' : 'Pausar la rotación'}
            className="grid size-7 place-items-center rounded-full text-paper-dim ring-1 ring-line hover:text-paper"
          >
            {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
          </button>
          <div className="flex gap-1.5">
            {slides.map((slide, i) => (
              <button
                key={slide.slug}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Mostrar ${slide.title}`}
                aria-current={i === index}
                className="h-1.5 w-6 rounded-full bg-paper/25 hover:bg-paper/50 aria-[current=true]:w-10 aria-[current=true]:bg-lamp motion-safe:transition-all"
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
