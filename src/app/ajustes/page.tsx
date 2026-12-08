import { DbSettings } from '@/components/DbSettings';

export const metadata = { title: 'Ajustes', robots: { index: false } };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 md:px-6">
      <h1 className="marquee text-[clamp(2.8rem,8vw,5rem)]">Ajustes</h1>
      <p className="mt-2 text-paper-dim">Solo desde esta PC.</p>
      <DbSettings />
    </div>
  );
}
