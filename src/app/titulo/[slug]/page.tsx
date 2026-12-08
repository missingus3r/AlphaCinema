import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Attribution } from '@/components/Attribution';
import { RightsChip, SubtitleChip } from '@/components/Chips';
import { FavoriteButton } from '@/components/FavoriteButton';
import { Player, type PlayerOption } from '@/components/Player';
import { Rail } from '@/components/Rail';
import { ReportButton } from '@/components/ReportButton';
import { Tabs } from '@/components/Tabs';
import { getTitleView, KIND_LABELS, LANGUAGE_LABELS, RIGHTS_LABELS } from '@/lib/catalog';
import { loadDb } from '@/lib/db';
import { PROVIDER_LABELS } from '@/lib/providers';
import { confirmedSubtitleLanguages } from '@/lib/rights';
import { formatRuntime } from '@/lib/text';

// Una sola página por obra: reproductor arriba, licencia, créditos y ficha debajo.

export default function TitlePage(props: PageProps<'/titulo/[slug]'>) {
  return (
    <Suspense fallback={<TitleSkeleton />}>
      <Title params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

export async function generateMetadata(props: PageProps<'/titulo/[slug]'>) {
  const { slug } = await props.params;
  const view = getTitleView(await loadDb(), slug);
  return view ? { title: view.title.title, description: view.title.synopsis } : { title: 'Título no encontrado' };
}

const TEST_LABELS = { untested: 'sin probar', passed: 'probado', failed: 'falló', restricted: 'restringido por el proveedor' };
const REVIEW_LABELS = { unverified: 'sin verificar', legal_review: 'en revisión legal', approved: 'aprobada', rejected: 'rechazada' };

async function Title({ params, searchParams }: Pick<PageProps<'/titulo/[slug]'>, 'params' | 'searchParams'>) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const view = getTitleView(await loadDb(), slug);
  if (!view) notFound();
  const { title: t, card, availability, editions, related } = view;
  const runtime = formatRuntime(t.runtimeMinutes);
  const subs = confirmedSubtitleLanguages(availability);
  const suspended = t.publicationState === 'suspended';

  const options: PlayerOption[] = availability.options.map((o) => ({
    id: o.option.id,
    providerLabel: PROVIDER_LABELS[o.option.provider],
    editionLabel: o.edition?.label,
    mode: o.mode,
    embedUrl: o.embedUrl,
    mediaUrl: o.mediaUrl,
    mediaType: o.option.mediaType,
    externalUrl: o.externalUrl,
    subtitles: o.subtitles.map((s) => ({ language: s.language, label: s.label, url: s.trackUrl })),
  }));
  const initialId = typeof sp.opcion === 'string' ? sp.opcion : undefined;
  // La atribución corresponde a la edición que se reproduce (o a la principal, si solo hay enlace).
  const current =
    availability.options.find((o) => o.option.id === initialId && o.mode !== 'external') ??
    availability.options.find((o) => o.mode !== 'external') ??
    availability.options[0];
  const subtitleCredit = availability.options.flatMap((o) => (o.mode === 'html5' ? o.subtitles : []))[0];

  const meta = [
    { k: 'Título original', v: t.originalTitle },
    { k: 'También conocida como', v: t.alternateTitles.join(', ') },
    { k: 'Año', v: t.releaseYear },
    { k: 'Duración', v: runtime },
    { k: 'Tipo', v: KIND_LABELS[t.kind] },
    { k: 'Géneros', v: t.genres.join(', ') },
    { k: 'Dirección', v: t.directors.join(', ') },
    { k: 'Producción', v: t.creators.join(', ') },
    { k: 'País', v: t.countries.join(', ') },
    { k: 'Idioma original', v: t.originalLanguages.map((l) => LANGUAGE_LABELS[l] ?? l).join(', ') || 'Sin diálogos' },
  ].filter((m) => m.v);

  return (
    <>
      <article className="mx-auto max-w-6xl px-4 pt-6 md:px-6 md:pt-8">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="marquee text-[clamp(2.6rem,7vw,5rem)] uppercase">{t.title}</h1>
            <p className="mt-2 text-paper-dim">
              {[t.releaseYear, runtime, t.genres.slice(0, 3).join(', '), t.directors.length ? `dirigida por ${t.directors.join(' y ')}` : null]
                .filter(Boolean)
                .join('   ·   ')}
            </p>
          </div>
          <FavoriteButton slug={t.slug} title={t.title} />
        </header>

        <div className="mt-5">
          {suspended ? (
            <p className="rounded-2xl bg-alert/10 p-6 text-alert ring-1 ring-alert/40">
              Temporalmente no disponible mientras revisamos sus derechos.
            </p>
          ) : (
            <Player
              title={t.title}
              options={options}
              initialId={initialId}
              backdropUrl={t.backdropUrl}
              posterUrl={t.posterUrl}
              message={availability.playableHere ? undefined : availability.message}
            />
          )}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div>
            <div className="flex flex-wrap gap-2">
              <RightsChip label={card.rightsLabel} approved={card.rightsApproved} />
              <SubtitleChip languages={subs} />
            </div>
            {t.synopsis && (
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-paper/90" lang={t.synopsisLang}>
                {t.synopsis}
              </p>
            )}
            {t.synopsisLang && t.synopsisLang !== 'es' && <p className="mt-2 text-sm text-paper-dim">Sinopsis original de la fuente, sin traducir.</p>}
          </div>

          <aside aria-labelledby="licencia" className="h-fit rounded-2xl border border-line/70 bg-ink-2 p-5">
            <h2 id="licencia" className="font-semibold">
              Licencia y créditos
            </h2>
            <div className="mt-2">
              <Attribution evidence={current?.evidence} country={availability.country} />
            </div>
            {subtitleCredit && (
              <p className="mt-3 border-t border-line/60 pt-3 text-sm text-paper-dim">
                Subtítulos de la comunidad de Wikimedia Commons, bajo{' '}
                <a href={subtitleCredit.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-paper">
                  {subtitleCredit.licenseName}
                </a>
                . Se activan en el reproductor de Commons.
              </p>
            )}
            <div className="mt-4 border-t border-line/60 pt-4">
              <ReportButton slug={t.slug} title={t.title} />
            </div>
          </aside>
        </div>

        <div className="mt-10">
          <Tabs
            tabs={[
              {
                key: 'detalles',
                label: 'Detalles',
                content: (
                  <dl className="grid max-w-3xl gap-x-8 gap-y-4 sm:grid-cols-[12rem_1fr]">
                    {meta.map((m) => (
                      <div key={m.k} className="contents">
                        <dt className="text-paper-dim">{m.k}</dt>
                        <dd>{m.v}</dd>
                      </div>
                    ))}
                    {t.imdbId && (
                      <div className="contents">
                        <dt className="text-paper-dim">Bases externas</dt>
                        <dd>
                          <a
                            href={`https://www.imdb.com/title/${t.imdbId}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline underline-offset-4 hover:text-lamp"
                          >
                            Ficha en IMDb
                          </a>
                        </dd>
                      </div>
                    )}
                  </dl>
                ),
              },
              {
                key: 'derechos',
                label: 'Derechos y fuentes',
                content: (
                  <div className="max-w-3xl space-y-6">
                    <p className="text-paper-dim">
                      Cada edición tiene sus propios derechos: una restauración, un doblaje o unos subtítulos no heredan la licencia
                      del original.
                    </p>
                    {editions.map(({ edition, evidence }) => (
                      <section key={edition.id} className="rounded-xl border border-line/70 bg-ink-2 p-5">
                        <h3 className="font-semibold">{edition.label}</h3>
                        {edition.notes && <p className="mt-1 text-sm text-paper-dim">{edition.notes}</p>}
                        {evidence && (
                          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
                            <dt className="text-paper-dim">Clase de derechos</dt>
                            <dd>{evidence.licenseName ?? RIGHTS_LABELS[evidence.rightsClass]}</dd>
                            <dt className="text-paper-dim">Estado</dt>
                            <dd>{REVIEW_LABELS[evidence.reviewStatus]}</dd>
                            <dt className="text-paper-dim">Evidencia</dt>
                            <dd className="whitespace-pre-line">{evidence.evidenceTextOrNotes}</dd>
                            <dt className="text-paper-dim">Fuente de la declaración</dt>
                            <dd>
                              <a href={evidence.sourceOfClaimUrl} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-4 hover:text-lamp">
                                {evidence.sourceOfClaimUrl}
                              </a>
                            </dd>
                            <dt className="text-paper-dim">Embed autorizado</dt>
                            <dd>{evidence.embedAuthorized === null ? 'sin determinar' : evidence.embedAuthorized ? 'sí' : 'no'}</dd>
                          </dl>
                        )}
                        <ul className="mt-4 space-y-1 border-t border-line/60 pt-3 text-sm text-paper-dim">
                          {availability.options
                            .filter((o) => o.edition?.id === edition.id)
                            .map((o) => (
                              <li key={o.option.id}>
                                {o.externalUrl ? (
                                  <a href={o.externalUrl} target="_blank" rel="noopener noreferrer" className="text-paper underline-offset-4 hover:underline">
                                    {PROVIDER_LABELS[o.option.provider]}
                                  </a>
                                ) : (
                                  PROVIDER_LABELS[o.option.provider]
                                )}
                                : reproductor {TEST_LABELS[o.option.embedTestStatus]}
                                {o.option.lastCheckedAt && ` el ${new Date(o.option.lastCheckedAt).toLocaleDateString('es-UY')}`}
                                {o.reason && `. ${o.reason}`}
                              </li>
                            ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ),
              },
            ]}
          />
        </div>
      </article>
      {related.length > 0 && (
        <div className="mt-16 pb-16">
          <Rail title="Del mismo estilo" items={related} />
        </div>
      )}
    </>
  );
}

function TitleSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-6" aria-busy="true" aria-label="Cargando película">
      <div className="skeleton h-16 w-2/3 rounded" />
      <div className="skeleton mt-3 h-5 w-72 rounded" />
      <div className="skeleton mt-6 aspect-video rounded-2xl" />
    </div>
  );
}
