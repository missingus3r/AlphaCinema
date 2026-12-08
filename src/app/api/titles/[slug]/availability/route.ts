import { getTitleView } from '@/lib/catalog';
import { loadDb } from '@/lib/db';
import { countryFrom, jsonError } from '@/lib/http';

export async function GET(request: Request, ctx: RouteContext<'/api/titles/[slug]/availability'>) {
  const { slug } = await ctx.params;
  const view = getTitleView(await loadDb(), slug, countryFrom(new URL(request.url)));
  if (!view) return jsonError('Título no encontrado', 404);
  const { availability } = view;
  return Response.json({
    state: availability.state,
    playableHere: availability.playableHere,
    country: availability.country,
    message: availability.message,
    externalUrl: availability.externalUrl,
    options: availability.options.map((o) => ({
      id: o.option.id,
      provider: o.option.provider,
      label: o.option.label,
      edition: o.edition?.label,
      mode: o.mode,
      embedUrl: o.embedUrl,
      mediaUrl: o.mediaUrl,
      externalUrl: o.externalUrl,
      subtitles: o.subtitles.map((s) => ({ language: s.language, label: s.label, url: s.trackUrl, license: s.licenseName })),
      lastCheckedAt: o.option.lastCheckedAt,
      reason: o.reason,
    })),
  });
}
