import Link from 'next/link';
import type { TitleCard } from '@/lib/catalog';
import { CardSkeleton, MediaCard } from './MediaCard';

export function Rail({ title, href, items }: { title: string; href?: string; items: TitleCard[] }) {
  const id = `rail-${title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="mt-10 first:mt-0">
      <div className="mx-auto flex max-w-7xl items-baseline justify-between gap-4 px-4 md:px-6">
        <h2 id={id} className="marquee text-[1.9rem] md:text-[2.3rem]">
          {title}
        </h2>
        {href && (
          <Link href={href} className="shrink-0 text-sm text-paper-dim underline-offset-4 hover:text-lamp hover:underline">
            Ver todo
          </Link>
        )}
      </div>
      <ul className="rail mt-4 flex gap-3 overflow-x-auto px-4 pb-2 md:gap-4 md:px-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]">
        {items.map((card) => (
          <li key={card.id} className="w-[72vw] shrink-0 sm:w-80">
            <MediaCard card={card} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RailSkeleton() {
  return (
    <div className="mt-10" aria-hidden>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <div className="skeleton h-8 w-56 rounded" />
      </div>
      <div className="mt-4 flex gap-4 overflow-hidden px-4 md:px-6">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="w-[72vw] shrink-0 sm:w-80">
            <CardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}
