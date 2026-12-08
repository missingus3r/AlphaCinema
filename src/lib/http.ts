import { DEFAULT_COUNTRY } from './rights';

export function countryFrom(url: URL): string {
  const c = url.searchParams.get('country')?.toUpperCase();
  return c && /^[A-Z]{2}$/.test(c) ? c : DEFAULT_COUNTRY;
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/** Límite de pedidos en memoria por IP (suficiente para la PoC, no para varias instancias). */
const hits = new Map<string, number[]>();
export function rateLimited(request: Request, limit = 5, windowMs = 60_000): boolean {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > limit;
}
