import { getTitleView } from '@/lib/catalog';
import { loadDb } from '@/lib/db';
import { countryFrom, jsonError } from '@/lib/http';

export async function GET(request: Request, ctx: RouteContext<'/api/titles/[slug]'>) {
  const { slug } = await ctx.params;
  const view = getTitleView(await loadDb(), slug, countryFrom(new URL(request.url)));
  if (!view) return jsonError('Título no encontrado', 404);
  const { title, card, editions, related } = view;
  return Response.json({ title, card, editions, related });
}
