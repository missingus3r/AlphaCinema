'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TitleCard } from '@/lib/catalog';
import { useMyList } from './FavoriteButton';
import { CardSkeleton, MediaCard } from './MediaCard';

export function MyList() {
  const slugs = useMyList();
  const key = slugs.join(',');
  const [data, setData] = useState<{ key: string; items: TitleCard[] } | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    fetch(`/api/catalog?pageSize=60&ids=${encodeURIComponent(key)}`)
      .then((r) => r.json())
      .then((res: { items: TitleCard[] }) => {
        if (cancelled) return;
        // Respeta el orden en que se guardaron.
        const bySlug = new Map(res.items.map((i) => [i.slug, i]));
        setData({ key, items: key.split(',').flatMap((s) => bySlug.get(s) ?? []) });
      })
      .catch(() => !cancelled && setData({ key, items: [] }));
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (!slugs.length) {
    return (
      <div className="mt-8 rounded-2xl border border-dashed border-line p-10 text-center">
        <p className="text-lg">Tu lista está vacía.</p>
        <p className="mt-1 text-paper-dim">Toca «Guardar» en cualquier ficha para tenerla a mano acá.</p>
        <Link href="/explorar" className="mt-5 inline-flex h-11 items-center rounded-full bg-lamp px-5 font-semibold text-ink">
          Explorar el catálogo
        </Link>
      </div>
    );
  }

  const items = data?.key === key ? data.items : null;
  return (
    <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 xl:grid-cols-4" aria-busy={!items}>
      {items
        ? items.map((card) => (
            <li key={card.id}>
              <MediaCard card={card} />
            </li>
          ))
        : slugs.map((s) => (
            <li key={s}>
              <CardSkeleton />
            </li>
          ))}
    </ul>
  );
}
