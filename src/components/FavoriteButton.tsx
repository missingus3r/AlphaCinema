'use client';

import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useSyncExternalStore } from 'react';

// Mi lista sin cuenta: vive en localStorage del navegador (MVP 2 de la especificación).
const KEY = 'opencinema:mi-lista';
const listeners = new Set<() => void>();

function read(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

let snapshot: string[] | null = null;
function getSnapshot() {
  return (snapshot ??= read());
}

export function setList(next: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* modo privado o almacenamiento bloqueado: la lista dura lo que dure la pestaña */
  }
  snapshot = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      snapshot = null;
      cb();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

const EMPTY: string[] = [];
export function useMyList() {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

export function FavoriteButton({ slug, title }: { slug: string; title: string }) {
  const list = useMyList();
  const saved = list.includes(slug);
  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={() => setList(saved ? list.filter((s) => s !== slug) : [slug, ...list])}
      className="inline-flex h-12 items-center gap-2 rounded-full bg-paper/10 px-5 font-medium text-paper ring-1 ring-paper/20 hover:bg-paper/15 aria-pressed:text-lamp aria-pressed:ring-lamp/50"
    >
      {saved ? <BookmarkCheck className="size-5" aria-hidden /> : <Bookmark className="size-5" aria-hidden />}
      {saved ? 'Guardada' : 'Guardar'}
      <span className="sr-only"> {title} en Mi lista</span>
    </button>
  );
}
