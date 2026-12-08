import Link from 'next/link';
import type { TitleCard } from '@/lib/catalog';
import { formatRuntime } from '@/lib/text';
import { Poster } from './Poster';

/** Tarjeta 16:9: el fotograma llena el marco; un afiche se muestra entero. */
export function MediaCard({ card }: { card: TitleCard }) {
  const runtime = formatRuntime(card.runtimeMinutes);
  // Las miniaturas 16:9 de YouTube (posterUrl) son más livianas que el fondo grande.
  const fill = card.source.startsWith('yt:') ? undefined : card.backdropUrl;
  return (
    <Link href={`/titulo/${card.slug}`} className="group block rounded-lg focus-visible:outline-offset-4" aria-label={`${card.title}${card.year ? `, ${card.year}` : ''}`}>
      <div className="relative overflow-hidden rounded-lg ring-1 ring-white/5">
        <Poster
          shape="landscape"
          title={card.title}
          year={card.year}
          credit={card.directors[0] ?? card.sourceLabel}
          imageUrl={fill}
          posterUrl={fill ? undefined : card.posterUrl}
          className="motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[var(--ease-out-quart)] group-hover:scale-[1.03]"
        />
      </div>
      <div className="mt-2.5 px-0.5">
        <h3 className="line-clamp-1 font-medium text-paper group-hover:text-lamp">{card.title}</h3>
        <p className="mt-0.5 line-clamp-1 text-sm text-paper-dim">{[card.year, runtime, card.sourceLabel].filter(Boolean).join('  ·  ')}</p>
      </div>
    </Link>
  );
}

export function CardSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton aspect-video rounded-lg" />
      <div className="skeleton mt-3 h-4 w-3/4 rounded" />
      <div className="skeleton mt-2 h-3 w-1/2 rounded" />
    </div>
  );
}
