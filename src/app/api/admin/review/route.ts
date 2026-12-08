import { cookies } from 'next/headers';
import { ADMIN_COOKIE, applyReview, isValidAdminToken, ReviewError, reviewActionSchema, sameOrigin } from '@/lib/admin';
import { jsonError } from '@/lib/http';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError('Origen no permitido', 403);
  if (!isValidAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return jsonError('No autorizado', 401);
  const parsed = reviewActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Pedido inválido', issues: parsed.error.issues.map((i) => i.path.join('.') || i.message) }, { status: 400 });
  }
  try {
    return Response.json({ ok: true, result: await applyReview(parsed.data) });
  } catch (err) {
    if (err instanceof ReviewError) return jsonError(err.message, err.status);
    throw err;
  }
}
