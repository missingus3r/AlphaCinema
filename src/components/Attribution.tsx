import type { RightsEvidence } from '@/lib/types';

const date = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('es-UY', { day: 'numeric', month: 'long', year: 'numeric' }) : 'sin fecha';

/** Atribución exigida por la licencia: autor, licencia con enlace, fuente y fecha de verificación. */
export function Attribution({ evidence, country }: { evidence?: RightsEvidence; country: string }) {
  if (!evidence) return <p className="text-paper-dim">Esta edición no tiene evidencia de derechos registrada.</p>;
  const territory =
    evidence.countryScope === 'needs_review'
      ? 'territorio pendiente de revisión'
      : evidence.countryScope.includes('*')
        ? 'sin límite territorial en la licencia'
        : `autorizado en ${evidence.countryScope.join(', ')}`;
  return (
    <div className="text-sm leading-relaxed text-paper-dim">
      {evidence.attributionText && <p className="text-paper">{evidence.attributionText}</p>}
      <p>
        {evidence.licenseUrl ? (
          <a href={evidence.licenseUrl} target="_blank" rel="noopener noreferrer" className="text-paper underline underline-offset-4 hover:text-lamp">
            {evidence.licenseName ?? evidence.rightsClass}
          </a>
        ) : (
          (evidence.licenseName ?? evidence.rightsClass)
        )}
        {evidence.rightsHolder && <> de {evidence.rightsHolder}</>}.{' '}
        <a href={evidence.sourceOfClaimUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-paper">
          Ver la declaración original
        </a>
        .
      </p>
      <p>
        Verificado el {date(evidence.reviewedAt ?? evidence.evidenceCapturedAt)} para {country}: {territory}.
      </p>
    </div>
  );
}
