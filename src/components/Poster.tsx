import { hashString } from '@/lib/text';
import { Img } from './Img';

// Portada de una obra. Con imagen: la imagen entera (sin recortes) sobre una copia
// desenfocada que llena el marco, así afiches verticales, miniaturas 4:3 y fotogramas
// 16:9 conviven en la misma grilla. Sin imagen: afiche tipográfico propio.
const PALETTES = [
  { bg: '#1d3b3a', ink: '#f2e3c4', rule: '#e0a84a' },
  { bg: '#3a1c22', ink: '#f4dccb', rule: '#d98d6c' },
  { bg: '#1c2541', ink: '#e8e2d0', rule: '#9fb6e0' },
  { bg: '#2f3320', ink: '#eee6c8', rule: '#c6b45a' },
  { bg: '#2e1f3a', ink: '#efe1f2', rule: '#b9a8e0' },
  { bg: '#3b2a17', ink: '#f6e7cc', rule: '#f0b44c' },
];

interface PosterProps {
  title: string;
  year?: number;
  credit?: string;
  /** Imagen que llena el marco (fotograma 16:9). */
  imageUrl?: string;
  /** Imagen de cualquier proporción: se muestra entera sobre fondo desenfocado. */
  posterUrl?: string;
  shape: 'portrait' | 'landscape';
  className?: string;
  priority?: boolean;
}

export function Poster({ title, year, credit, imageUrl, posterUrl, shape, className = '', priority }: PosterProps) {
  const ratio = shape === 'portrait' ? 'aspect-[2/3]' : 'aspect-video';
  const loading = priority ? 'eager' : 'lazy';

  // El afiche tipográfico queda debajo: si la imagen no carga, se ve él y no un hueco.
  if (imageUrl) {
    return (
      <div className={`relative overflow-hidden bg-ink-3 ${ratio} ${className}`}>
        <TypePoster title={title} year={year} credit={credit} shape={shape} className="absolute inset-0" />
        <Img src={imageUrl} loading={loading} className="absolute inset-0 size-full object-cover" />
      </div>
    );
  }

  if (posterUrl) {
    return (
      <div className={`relative overflow-hidden bg-ink-3 ${ratio} ${className}`}>
        <TypePoster title={title} year={year} credit={credit} shape={shape} className="absolute inset-0" />
        <Img src={posterUrl} loading={loading} className="absolute inset-0 size-full scale-125 object-cover blur-xl" />
        <div className="absolute inset-0 bg-ink/40" />
        <Img src={posterUrl} loading={loading} className="absolute inset-0 size-full object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.6)]" />
      </div>
    );
  }

  return <TypePoster title={title} year={year} credit={credit} shape={shape} className={`${ratio} ${className}`} />;
}

function TypePoster({ title, year, credit, shape, className = '' }: Pick<PosterProps, 'title' | 'year' | 'credit' | 'shape' | 'className'>) {
  const h = hashString(title);
  const p = PALETTES[h % PALETTES.length];
  const words = title.split(/\s+/);
  const long = title.length > 22;
  return (
    <div
      className={`grain flex flex-col overflow-hidden ${className.includes('absolute') ? '' : 'relative'} ${className}`}
      style={{
        background: `radial-gradient(120% 90% at ${20 + (h % 60)}% 10%, ${p.bg} 0%, color-mix(in srgb, ${p.bg} 55%, black) 100%)`,
        color: p.ink,
        containerType: 'inline-size',
      }}
      aria-hidden
    >
      <div className="h-1.5 w-full" style={{ background: p.rule }} />
      <div className={`flex flex-1 flex-col justify-end ${shape === 'portrait' ? 'p-[9%]' : 'p-[6%]'}`}>
        <span
          className={`marquee uppercase ${shape === 'portrait' ? (long ? 'text-[clamp(1.1rem,13cqw,2.4rem)]' : 'text-[clamp(1.4rem,17cqw,3.2rem)]') : 'text-[clamp(1.2rem,9cqw,2.6rem)]'}`}
        >
          {words.map((w, i) => (
            <span key={i} className="block">
              {w}
            </span>
          ))}
        </span>
        <span className="mt-3 flex items-center gap-2 text-[0.7rem] opacity-80">
          <span className="h-px flex-1" style={{ background: p.rule }} />
          {year}
        </span>
        {credit && <span className="mt-1 truncate text-[0.7rem] opacity-70">{credit}</span>}
      </div>
    </div>
  );
}
