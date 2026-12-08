import { BadgeCheck, CircleDashed, Captions } from 'lucide-react';

export function RightsChip({ label, approved }: { label: string; approved: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ring-1 ${approved ? 'text-paper ring-line' : 'text-paper-dim ring-line/70'}`}
      title={approved ? 'Licencia revisada por un curador' : 'Licencia declarada por la fuente'}
    >
      {approved ? <BadgeCheck className="size-4 text-here" aria-hidden /> : <CircleDashed className="size-4" aria-hidden />}
      {label}
    </span>
  );
}

export function SubtitleChip({ languages }: { languages: string[] }) {
  const names: Record<string, string> = { es: 'Español', en: 'English', pt: 'Português' };
  if (!languages.length) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm text-paper-dim ring-1 ring-line/70">
        <Captions className="size-4" aria-hidden />
        Sin subtítulos confirmados
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm text-paper ring-1 ring-line">
      <Captions className="size-4 text-lamp" aria-hidden />
      Subtítulos: {languages.map((l) => names[l] ?? l).join(', ')}
    </span>
  );
}
