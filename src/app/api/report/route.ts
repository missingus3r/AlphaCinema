import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { updateDb } from '@/lib/db';
import { jsonError, rateLimited } from '@/lib/http';

const schema = z.object({
  slug: z.string().max(200),
  kind: z.enum(['broken_player', 'wrong_metadata', 'rights_claim', 'other']),
  message: z.string().trim().min(5).max(2000),
  contact: z.string().trim().max(200).optional(),
});

export async function POST(request: Request) {
  if (rateLimited(request)) return jsonError('Demasiados reportes seguidos. Prueba en un minuto.', 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError('Datos del reporte incompletos.', 400);
  const { slug, kind, message, contact } = parsed.data;
  const report = await updateDb((db) => {
    const title = db.titles.find((t) => t.slug === slug);
    if (!title) return null;
    const r = { id: randomUUID(), titleId: title.id, kind, message, contact, createdAt: new Date().toISOString(), status: 'open' as const };
    db.reports.unshift(r);
    return r;
  });
  if (!report) return jsonError('Título no encontrado', 404);
  return Response.json({ ok: true, id: report.id }, { status: 201 });
}
