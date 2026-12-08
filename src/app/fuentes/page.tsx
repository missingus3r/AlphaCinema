import { SOURCES } from '@/lib/sources';

export const metadata = { title: 'Fuentes y licencias' };

const STATUS_STYLE = {
  activa: 'text-here ring-here/40',
  'solo enlace': 'text-source ring-source/40',
  'en evaluación': 'text-paper-dim ring-line',
};

export default function SourcesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-8 md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Fuentes y licencias</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-paper/90">
        AlphaCinema no guarda ni retransmite películas. Muestra el reproductor oficial de cada fuente cuando la licencia y la
        plataforma lo permiten, y si no, te lleva a la fuente.
      </p>

      <section aria-labelledby="como" className="mt-12">
        <h2 id="como" className="marquee text-4xl">
          Cómo se arma el catálogo
        </h2>
        <ul className="mt-5 space-y-3 leading-relaxed text-paper-dim">
          <li>
            <strong className="text-paper">Se actualiza solo.</strong> Todos los días se leen Internet Archive, Wikidata y los
            canales de cortos de YouTube. Cada obra se ve con el reproductor oficial de su fuente, dentro de AlphaCinema.
          </li>
          <li>
            <strong className="text-paper">Dos señales, no una.</strong> En Internet Archive cualquiera puede marcar un video como
            «libre». Por eso solo entra lo que además tiene otra señal: Wikidata lo registra como dominio público, pertenece a
            la colección curada Prelinger o se estrenó antes de 1931.
          </li>
          <li>
            <strong className="text-paper">Gratis para ver no es lo mismo que dominio público</strong>, ni que poder redistribuir.
            Los cortos de DUST, ALTER o Short of the Week se pueden ver gratis porque sus distribuidores los publican, pero
            siguen teniendo dueño.
          </li>
          <li>
            <strong className="text-paper">Cada edición tiene sus derechos.</strong> Una restauración, una banda sonora nueva, un
            doblaje o unos subtítulos pueden tener una licencia distinta a la del original. Cada ficha muestra la licencia
            declarada y si un curador la revisó.
          </li>
        </ul>
      </section>

      <section aria-labelledby="lista" className="mt-14">
        <h2 id="lista" className="marquee text-4xl">
          Las fuentes
        </h2>
        <ul className="mt-5 divide-y divide-line/60 border-y border-line/60">
          {SOURCES.map((s) => (
            <li key={s.key} className="grid gap-2 py-5 md:grid-cols-[14rem_1fr_auto] md:gap-6">
              <div>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-lamp">
                  {s.name}
                </a>
                <p className="text-sm text-paper-dim">Prioridad {s.priority}</p>
              </div>
              <div className="text-paper-dim">
                <p className="text-paper">{s.content}</p>
                <p className="mt-1 text-sm">
                  {s.rightsNote}{' '}
                  <a href={s.rightsUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-paper">
                    Condiciones
                  </a>
                </p>
              </div>
              <span className={`h-fit w-fit rounded-full px-3 py-1 text-sm ring-1 ${STATUS_STYLE[s.status]}`}>{s.status}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-paper-dim">
          No usamos como material libre los catálogos de Pluto TV, Tubi, Plex, Netflix y otros servicios: que algo se vea gratis
          no autoriza a incrustarlo.
        </p>
      </section>

      <section aria-labelledby="reclamos" className="mt-14 rounded-2xl border border-line/70 bg-ink-2 p-6">
        <h2 id="reclamos" className="marquee text-4xl">
          Reclamos de derechos
        </h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-paper-dim">
          Si tienes derechos sobre una obra del catálogo, usa «Reportar un problema o reclamar derechos» en su ficha. Un curador
          suspende la reproducción mientras revisa el caso y la evidencia queda guardada.
        </p>
      </section>
    </div>
  );
}
