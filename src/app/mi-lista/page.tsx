import { MyList } from '@/components/MyList';

export const metadata = { title: 'Mi lista' };

export default function MyListPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Mi lista</h1>
      <p className="mt-2 max-w-xl text-paper-dim">Se guarda solo en este navegador. No hace falta crear una cuenta.</p>
      <MyList />
    </div>
  );
}
