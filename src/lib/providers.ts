import origins from './origins.json';
import type { PlaybackOption, Provider } from './types';

// Adaptadores de proveedores (sección 3.2). La app nunca acepta HTML ni URLs de
// iframe de terceros: solo IDs validados, y la URL del player se deriva acá.

export const PEERTUBE_ALLOWED_HOSTS: string[] = (process.env.PEERTUBE_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

/** Orígenes de reproductores que la CSP deja cargar en un iframe (compartido con next.config). */
export const FRAME_ORIGINS = [...origins.frame, ...PEERTUBE_ALLOWED_HOSTS.map((h) => `https://${h}`)];

/** Orígenes de archivos para <video>/<track> con hotlink autorizado. */
export const MEDIA_ORIGINS = origins.media;

export const PROVIDER_LABELS: Record<Provider, string> = {
  internet_archive: 'Internet Archive',
  vimeo: 'Vimeo',
  youtube: 'YouTube',
  peertube: 'PeerTube',
  wikimedia_commons: 'Wikimedia Commons',
  open_images: 'Open Images',
  nfb: 'NFB',
  loc: 'Library of Congress',
  europeana: 'Europeana',
  nasa: 'NASA',
  external: 'Sitio externo',
};

const IA_ID = /^[a-zA-Z0-9_.-]{1,150}$/;
const YOUTUBE_ID = /^[\w-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function buildEmbed(
  provider: Provider,
  id: string,
  host?: string,
  peertubeHosts: string[] = PEERTUBE_ALLOWED_HOSTS,
): string | null {
  switch (provider) {
    case 'internet_archive':
      return IA_ID.test(id) && !id.includes('..') ? `https://archive.org/embed/${encodeURIComponent(id)}` : null;
    case 'youtube':
      return YOUTUBE_ID.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&hl=es&cc_lang_pref=es`
        : null;
    case 'vimeo':
      return VIMEO_ID.test(id) ? `https://player.vimeo.com/video/${id}?dnt=1` : null;
    case 'peertube': {
      if (!UUID.test(id) || !host) return null;
      const hostname = host.toLowerCase();
      if (!peertubeHosts.includes(hostname) || !isPublicHostname(hostname)) return null;
      return `https://${hostname}/videos/embed/${id}`;
    }
    default:
      // Otras fuentes: solo enlace externo aprobado por un curador.
      return null;
  }
}

/** Para <video>: solo https y solo orígenes de la lista. */
export function safeMediaUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const url = parseHttps(raw);
  if (!url || !MEDIA_ORIGINS.includes(url.origin)) return null;
  return url.toString();
}

/** Enlaces «Ver en la fuente»: https, host público, sin credenciales en la URL. */
export function safeExternalUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const url = parseHttps(raw);
  if (!url || !isPublicHostname(url.hostname)) return null;
  return url.toString();
}

function parseHttps(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

/** Rechaza loopback, IPs literales, nombres locales y redes privadas. */
export function isPublicHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || !h.includes('.')) return false;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^[\d.]+$/.test(h) || h.includes(':')) return false; // IPv4 o IPv6 literal
  return true;
}

export function embedUrlFor(option: PlaybackOption): string | null {
  if (option.mode !== 'embed') return null;
  return buildEmbed(option.provider, option.providerItemId, option.providerHost);
}

/**
 * Importador de curaduría: acepta un identificador de Internet Archive o una URL
 * archive.org/details/… y devuelve el ID. Cualquier otro host se rechaza, así el
 * servidor nunca hace fetch a una URL que eligió el usuario (no SSRF).
 */
export function parseArchiveInput(input: string): string | null {
  const value = input.trim();
  if (IA_ID.test(value) && !value.includes('..')) return value;
  const url = parseHttps(value);
  if (!url || (url.hostname !== 'archive.org' && url.hostname !== 'www.archive.org')) return null;
  const match = url.pathname.match(/^\/(?:details|embed)\/([^/]+)\/?$/);
  if (!match) return null;
  const id = decodeURIComponent(match[1]);
  return IA_ID.test(id) && !id.includes('..') ? id : null;
}

export function archiveMetadataUrl(id: string): string {
  if (!IA_ID.test(id)) throw new Error('Identificador de Internet Archive inválido');
  return `https://archive.org/metadata/${encodeURIComponent(id)}`;
}
