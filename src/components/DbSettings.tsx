'use client';

import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

type Probe = { ok: true; ms: number; saved?: boolean } | { ok: false; error: string };
interface DbInfo {
  uri: string;
  storage: string;
  status: Probe | null;
}

/** [inicio, fin) de la contraseña dentro de la URI, o null si no tiene. */
function passSpan(u: string): [number, number] | null {
  const scheme = u.indexOf('://');
  if (scheme < 0) return null;
  const colon = u.indexOf(':', scheme + 3);
  const at = u.lastIndexOf('@');
  return colon >= 0 && colon < at ? [colon + 1, at] : null;
}
const mask = (u: string) => {
  const s = passSpan(u);
  return s ? u.slice(0, s[0]) + '•'.repeat(s[1] - s[0]) + u.slice(s[1]) : u;
};

/** Estado de la base, probar la conexión y cambiar la URI (solo desde esta PC). */
export function DbSettings() {
  const [info, setInfo] = useState<DbInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [uri, setUri] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    let res = await fetch('/api/ajustes/db', { cache: 'no-store' }).catch(() => null);
    // Recién levantado el servidor responde 503 una vez: se reintenta solo.
    for (let i = 0; res?.status === 503 && i < 5; i++) {
      await new Promise((r) => setTimeout(r, 400));
      res = await fetch('/api/ajustes/db', { cache: 'no-store' }).catch(() => null);
    }
    if (!res) return setLoadError('Sin conexión con el servidor.');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setLoadError(data.error ?? `El servidor respondió ${res.status}.`);
    setInfo(data as DbInfo);
    setUri((data as DbInfo).uri);
    setShown(false);
  }, []);

  useEffect(() => {
    // Primera carga al montar; load() solo actualiza el estado cuando llega la respuesta.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function onChange(v: string) {
    setResult(null);
    if (shown || !v.includes('•')) return setUri(v);
    // Se editó fuera de la contraseña: vuelve la real en lugar de los puntos.
    // Si se tocaron los puntos, se muestra para editarla a la vista.
    const span = passSpan(uri);
    const runs = v.match(/•+/g) ?? [];
    if (span && runs.length === 1 && runs[0].length === span[1] - span[0]) {
      setUri(v.replace(/•+/, uri.slice(span[0], span[1])));
    } else {
      setShown(true);
      setResult({ ok: false, text: 'Para cambiar la contraseña, editala a la vista.' });
    }
  }

  async function run(action: 'test' | 'save') {
    setBusy(action);
    setResult(null);
    const res = await fetch('/api/ajustes/db', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, uri: uri.trim() }),
    }).catch(() => null);
    const data = res ? ((await res.json().catch(() => ({}))) as Probe & { error?: string }) : null;
    setBusy(null);
    if (!res || !data) return setResult({ ok: false, text: 'Sin conexión con el servidor.' });
    if (!res.ok) return setResult({ ok: false, text: data.error ?? `El servidor respondió ${res.status}.` });
    if (data.ok) {
      setResult({ ok: true, text: `${action === 'save' ? 'Guardada y conectada' : 'Conecta bien'} · ${data.ms} ms` });
      if (action === 'save') void load();
    } else {
      setResult({ ok: false, text: `No conecta: ${data.error}${action === 'save' ? ' (no se guardó)' : ''}` });
    }
  }

  if (loadError) return <p className="mt-6 rounded-xl bg-alert/10 p-5 text-alert ring-1 ring-alert/40">{loadError}</p>;
  if (!info) return <div className="skeleton mt-6 h-48 rounded-2xl" />;

  const status = info.status;
  return (
    <section aria-labelledby="db" className="mt-8 max-w-3xl space-y-4 rounded-2xl bg-ink-2/60 p-5 ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="db" className="marquee text-3xl">
          Base de datos
        </h2>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 text-sm text-paper-dim hover:text-paper">
          <RefreshCw className="size-4" aria-hidden />
          Volver a verificar
        </button>
      </div>
      <p role="status" className={status ? (status.ok ? 'font-semibold text-here' : 'font-semibold text-alert') : 'text-paper-dim'}>
        {status == null
          ? `Sin MongoDB: el índice se guarda en ${info.storage}.`
          : status.ok
            ? `Conectada a MongoDB · ping ${status.ms} ms`
            : `Sin conexión: ${status.error}`}
      </p>

      <label className="block">
        <span className="text-paper-dim">
          URI de MongoDB (<code>MONGODB_URI</code> en .env.local)
        </span>
        <span className="mt-1 flex gap-2">
          <input
            value={shown ? uri : mask(uri)}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => !shown && e.currentTarget.select()}
            spellCheck={false}
            autoComplete="off"
            placeholder="mongodb+srv://usuario:contraseña@cluster.xxxxx.mongodb.net/alphacinema"
            className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-ink-2 px-3 font-mono text-sm focus:border-lamp/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? 'Ocultar contraseña' : 'Ver contraseña'}
            className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm text-paper-dim ring-1 ring-line hover:text-paper"
          >
            {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            {shown ? 'Ocultar' : 'Ver'}
          </button>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!!busy || !uri.trim()}
          onClick={() => void run('test')}
          className="h-11 rounded-full px-5 font-semibold ring-1 ring-line hover:ring-lamp/60 disabled:opacity-50"
        >
          {busy === 'test' ? 'Probando…' : 'Probar conexión'}
        </button>
        <button
          type="button"
          disabled={!!busy || !uri.trim()}
          onClick={() => void run('save')}
          className="h-11 rounded-full bg-lamp px-5 font-semibold text-ink disabled:opacity-50"
        >
          {busy === 'save' ? 'Guardando…' : 'Guardar y conectar'}
        </button>
      </div>
      {result && (
        <p role="alert" className={result.ok ? 'font-semibold text-here' : 'text-alert'}>
          {result.text}
        </p>
      )}
      <p className="text-sm text-paper-dim">
        «Guardar y conectar» prueba la URI primero y solo la guarda si conecta. Se cambia en caliente, sin reiniciar el
        servidor. Esta página solo responde a esta PC.
      </p>
    </section>
  );
}
