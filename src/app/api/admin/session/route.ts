import { cookies } from 'next/headers';
import { ADMIN_COOKIE, isValidAdminToken, sameOrigin } from '@/lib/admin';
import { jsonError, rateLimited } from '@/lib/http';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError('Origen no permitido', 403);
  if (rateLimited(request, 10)) return jsonError('Demasiados intentos', 429);
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === 'string' ? body.token : undefined;
  if (!isValidAdminToken(token)) return jsonError('Clave incorrecta', 401);
  (await cookies()).set(ADMIN_COOKIE, token!, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return jsonError('Origen no permitido', 403);
  (await cookies()).delete(ADMIN_COOKIE);
  return Response.json({ ok: true });
}
