import { z } from 'zod';
import { currentMongoUri, pingMongo, probeMongo, storageLabel, switchMongoUri } from '@/lib/db';
import { envSafeValue, setEnvVar } from '@/lib/envFile';
import { jsonError } from '@/lib/http';
import { isLocalRequest, peerHeaderReady } from '@/lib/localOnly';

// Ajustes de la base: solo desde esta PC. Devuelve la URI completa (la
// pantalla la muestra tapada), así que nunca responde a otra máquina.

const NOT_LOCAL = 'Solo se puede usar desde esta PC (http://localhost:3240/ajustes).';
// Todavía no se puede saber de dónde viene el pedido: la página reintenta.
const STARTING = () => jsonError('El servidor recién arranca: probá de nuevo en un segundo.', 503);

export async function GET(request: Request) {
  if (!peerHeaderReady(request)) return STARTING();
  if (!isLocalRequest(request)) return jsonError(NOT_LOCAL, 403);
  return Response.json({ uri: currentMongoUri(), storage: storageLabel(), status: await pingMongo() });
}

const schema = z.object({ action: z.enum(['test', 'save']), uri: z.string().trim().min(1).max(2000) });

export async function POST(request: Request) {
  if (!peerHeaderReady(request)) return STARTING();
  if (!isLocalRequest(request, { needOrigin: true })) return jsonError(NOT_LOCAL, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError('Falta la URI.', 400);
  const { action, uri } = parsed.data;
  if (action === 'save') {
    const problem = envSafeValue(uri);
    if (problem) return Response.json({ ok: false, error: problem });
  }
  // Se guarda solo si conecta: una URI mala no deja al sitio sin índice.
  const result = await probeMongo(uri);
  if (action === 'test' || !result.ok) return Response.json(result);
  try {
    await setEnvVar('MONGODB_URI', uri);
  } catch (err) {
    return Response.json({ ok: false, error: `no se pudo guardar .env.local: ${(err as Error).message}` });
  }
  await switchMongoUri(uri);
  console.log('[ajustes] MONGODB_URI cambiada; reconectado');
  return Response.json({ ...result, saved: true });
}
