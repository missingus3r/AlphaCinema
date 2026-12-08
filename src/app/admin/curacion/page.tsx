import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { AdminLogin, AdminPanel, type AdminData } from '@/components/AdminPanel';
import { ADMIN_COOKIE, APPROVAL_CHECKLIST, isValidAdminToken } from '@/lib/admin';
import { RIGHTS_LABELS } from '@/lib/catalog';
import { getSyncMeta, listEvaluations, loadDb, storageLabel, type ArchiveEvaluation } from '@/lib/db';
import { buildEmbed, PROVIDER_LABELS, safeMediaUrl } from '@/lib/providers';

export const metadata = { title: 'Curaduría', robots: { index: false } };

export default function CurationPage(props: PageProps<'/admin/curacion'>) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Curaduría</h1>
      <Suspense fallback={<div className="skeleton mt-6 h-64 rounded-2xl" />}>
        <Curation searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Curation({ searchParams }: { searchParams: PageProps<'/admin/curacion'>['searchParams'] }) {
  if (!process.env.ADMIN_TOKEN) {
    return (
      <p className="mt-6 rounded-xl bg-alert/10 p-5 text-alert ring-1 ring-alert/40">
        El panel está desactivado: falta configurar ADMIN_TOKEN en .env.local.
      </p>
    );
  }
  if (!isValidAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return <AdminLogin />;

  const sp = await searchParams;
  const verdict = (['doubt', 'reject', 'accept'] as const).find((v) => v === sp.evaluacion) ?? 'doubt';
  const page = Math.max(1, Number(sp.pagina) || 1);
  const [db, sync, evaluations] = await Promise.all([loadDb(), getSyncMeta(), listEvaluations(verdict as ArchiveEvaluation['verdict'], 40, (page - 1) * 40)]);
  const titleOf = (id: string) => db.titles.find((t) => t.id === id);
  const data: AdminData = {
    sync,
    evaluations: { verdict, page, ...evaluations },
    storage: storageLabel(),
    totals: { titles: db.titles.length, auto: db.titles.filter((t) => t.origin === 'auto').length },
    checklist: APPROVAL_CHECKLIST,
    rightsLabels: RIGHTS_LABELS,
    pending: db.evidence
      .filter((e) => e.reviewStatus !== 'approved' && e.reviewedBy !== 'importador automático')
      .map((e) => {
        const t = titleOf(e.titleId);
        const edition = db.editions.find((x) => x.id === e.editionId);
        return {
          evidence: e,
          title: t?.title ?? e.titleId,
          slug: t?.slug,
          titleState: t?.publicationState,
          edition: edition?.label,
          options: db.playback
            .filter((p) => p.editionId === e.editionId)
            .map((p) => ({
              id: p.id,
              provider: PROVIDER_LABELS[p.provider],
              mode: p.mode,
              status: p.embedTestStatus,
              lastCheckedAt: p.lastCheckedAt,
              previewUrl: p.mode === 'embed' ? buildEmbed(p.provider, p.providerItemId, p.providerHost) : p.mode === 'html5' ? safeMediaUrl(p.mediaUrl) : null,
              canonicalUrl: p.canonicalUrl,
            })),
        };
      }),
    titles: db.titles
      .filter((t) => t.origin !== 'auto' || t.publicationState !== 'approved')
      .map((t) => ({ id: t.id, slug: t.slug, title: t.title, year: t.releaseYear, state: t.publicationState }))
      .sort((a, b) => a.title.localeCompare(b.title, 'es')),
    reports: db.reports
      .filter((r) => r.status === 'open')
      .map((r) => ({ ...r, title: titleOf(r.titleId)?.title ?? r.titleId })),
    audit: [...db.audit].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40),
  };
  return <AdminPanel data={data} />;
}
