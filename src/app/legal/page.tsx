export const metadata = { title: 'Aviso legal' };

export default function LegalPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 leading-relaxed md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Aviso legal</h1>
      <div className="mt-6 space-y-5 text-paper/90">
        <p>
          AlphaCinema es una prueba de concepto. No aloja, copia ni retransmite videos: incrusta el reproductor oficial de cada
          plataforma cuando la licencia lo permite, o enlaza a la fuente original.
        </p>
        <p>
          Antes de un lanzamiento público en Uruguay hace falta una revisión jurídica, en particular sobre el dominio público
          pagante (Ley 9.739, art. 42 y Decreto 154/004, art. 22) y las autorizaciones por territorio.
        </p>
        <h2 className="marquee pt-4 text-3xl">Privacidad</h2>
        <p>
          Los reproductores de terceros (YouTube, Vimeo, Internet Archive, Wikimedia) se cargan recién cuando tocas «Reproducir».
          A partir de ese momento, esos servicios reciben tu dirección IP y pueden guardar cookies según sus propias políticas.
          «Mi lista» se guarda solo en tu navegador.
        </p>
        <h2 className="marquee pt-4 text-3xl">Datos y marcas</h2>
        <p>
          Los enlaces a IMDb son solo enlaces: no mostramos calificaciones, fotos ni textos de IMDb. Las sinopsis son propias. Las
          imágenes que se muestran son fotogramas o miniaturas oficiales de obras con licencia Creative Commons; el resto de los
          afiches los genera AlphaCinema.
        </p>
      </div>
    </div>
  );
}
