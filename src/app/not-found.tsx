import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto grid min-h-[60vh] max-w-xl place-items-center px-4 text-center">
      <div>
        <p className="marquee text-8xl text-lamp">404</p>
        <h1 className="mt-2 text-xl">Esta página no está en el catálogo.</h1>
        <p className="mt-2 text-paper-dim">Puede que el título se haya retirado o que el enlace esté mal escrito.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/explorar" className="inline-flex h-11 items-center rounded-full bg-lamp px-5 font-semibold text-ink">
            Buscar en el catálogo
          </Link>
          <Link href="/" className="inline-flex h-11 items-center rounded-full px-5 ring-1 ring-line">
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
