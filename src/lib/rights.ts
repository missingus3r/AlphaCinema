import { embedUrlFor, safeExternalUrl, safeMediaUrl } from './providers';
import type { Database, Edition, PlaybackOption, RightsEvidence, SubtitleTrack, Title } from './types';

// Regla de selección (sección 3.1), con dos modos:
// - 'abierto' (por defecto): visualizador de todo lo abierto y gratuito. Se reproduce
//   aquí salvo que los derechos estén rechazados, el país excluido explícitamente o el
//   reproductor marcado como roto o restringido.
// - 'estricto': la regla de la especificación para un lanzamiento público. Exige
//   evidencia aprobada por un curador, territorio confirmado y prueba técnica superada.

export type CatalogMode = 'abierto' | 'estricto';
export const DEFAULT_COUNTRY = (process.env.DEFAULT_COUNTRY ?? 'UY').toUpperCase();
export const CATALOG_MODE: CatalogMode = process.env.CATALOG_MODE === 'estricto' ? 'estricto' : 'abierto';

export interface ResolvedOption {
  option: PlaybackOption;
  edition: Edition | undefined;
  evidence: RightsEvidence | undefined;
  /** Modo efectivo después de aplicar derechos y pruebas técnicas. */
  mode: 'embed' | 'html5' | 'external';
  embedUrl?: string;
  mediaUrl?: string;
  externalUrl: string | null;
  subtitles: SubtitleTrack[];
  /** Por qué no se reproduce aquí (si aplica). */
  reason?: string;
}

export interface Availability {
  titleId: string;
  country: string;
  state: 'playable' | 'external' | 'unavailable';
  playableHere: boolean;
  options: ResolvedOption[];
  externalUrl: string | null;
  message?: string;
}

// Índices por id, calculados una vez por base: con miles de fichas, buscar en arrays
// para cada título haría las consultas cuadráticas.
interface Lookups {
  editionsByTitle: Map<string, Edition[]>;
  editionById: Map<string, Edition>;
  playbackByEdition: Map<string, PlaybackOption[]>;
  evidenceByEdition: Map<string, RightsEvidence[]>;
  subtitlesByOption: Map<string, SubtitleTrack[]>;
  sizes: string;
}
const lookupCache = new WeakMap<object, Lookups>();

function group<T, K>(items: T[], key: (t: T) => K | undefined) {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k === undefined) continue;
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export function lookups(db: Pick<Database, 'editions' | 'playback' | 'evidence' | 'subtitles'>): Lookups {
  // Las fichas se modifican en el lugar; solo hay que recalcular si cambió la cantidad.
  const sizes = `${db.editions.length}/${db.playback.length}/${db.evidence.length}/${db.subtitles.length}`;
  const cached = lookupCache.get(db);
  if (cached && cached.sizes === sizes) return cached;
  const fresh: Lookups = {
    editionsByTitle: group(db.editions, (e) => e.titleId),
    editionById: new Map(db.editions.map((e) => [e.id, e])),
    playbackByEdition: group(db.playback, (p) => p.editionId),
    evidenceByEdition: group(db.evidence, (e) => e.editionId),
    subtitlesByOption: group(db.subtitles, (s) => s.playbackOptionId),
    sizes,
  };
  lookupCache.set(db, fresh);
  return fresh;
}

export function evidenceForEdition(db: Pick<Database, 'editions' | 'playback' | 'evidence' | 'subtitles'>, editionId: string): RightsEvidence | undefined {
  const candidates = lookups(db).evidenceByEdition.get(editionId) ?? [];
  return candidates.find((e) => e.reviewStatus === 'approved') ?? candidates[0];
}

export function countryAllowed(scope: RightsEvidence['countryScope'], country: string, allowlist?: string[] | null, mode: CatalogMode = 'estricto'): boolean {
  if (allowlist && allowlist.length && !allowlist.includes(country)) return false;
  if (scope === 'needs_review') return mode === 'abierto';
  return scope.includes('*') || scope.includes(country);
}

export function resolveOption(
  db: Pick<Database, 'editions' | 'playback' | 'evidence' | 'subtitles'>,
  option: PlaybackOption,
  country: string,
  mode: CatalogMode = CATALOG_MODE,
): ResolvedOption {
  const lk = lookups(db);
  const edition = lk.editionById.get(option.editionId);
  const evidence = evidenceForEdition(db, option.editionId);
  const externalUrl = safeExternalUrl(option.canonicalUrl);
  const base = { option, edition, evidence, externalUrl, subtitles: [] as SubtitleTrack[] };
  const strict = mode === 'estricto';

  const rightsOk = strict ? evidence?.reviewStatus === 'approved' : !!evidence && evidence.reviewStatus !== 'rejected';
  const territoryOk = !!evidence && countryAllowed(evidence.countryScope, country, option.countryAllowlist, mode);
  const technicalOk = strict ? option.embedTestStatus === 'passed' : option.embedTestStatus !== 'failed' && option.embedTestStatus !== 'restricted';

  let reason: string | undefined;
  if (!evidence) reason = 'Sin evidencia de derechos registrada para esta edición.';
  else if (evidence.reviewStatus === 'rejected') reason = 'Los derechos de esta edición fueron rechazados.';
  else if (!rightsOk) reason = 'Derechos en revisión: se ofrece solo el enlace a la fuente.';
  else if (!territoryOk) reason = `Sin autorización confirmada para ${country}.`;
  else if (!technicalOk && option.mode !== 'external')
    reason =
      option.embedTestStatus === 'restricted'
        ? 'Este proveedor no permite la reproducción aquí.'
        : option.embedTestStatus === 'failed'
          ? 'El reproductor falló en la última prueba.'
          : 'El reproductor todavía no pasó la prueba técnica.';

  // En modo abierto, «sin determinar» cuenta como permitido; solo un «no» explícito bloquea.
  const allows = (flag: boolean | null | undefined) => (strict ? flag === true : flag !== false);
  const subs = lk.subtitlesByOption.get(option.id) ?? [];

  if (!reason && option.mode === 'embed' && allows(evidence?.embedAuthorized)) {
    const embedUrl = embedUrlFor(option);
    if (embedUrl) {
      const subtitles = subs.filter((s) => s.origin === 'provider_native' && s.syncVerified);
      return { ...base, mode: 'embed', embedUrl, subtitles };
    }
    reason = 'El identificador del reproductor no es válido.';
  }

  if (!reason && option.mode === 'html5' && allows(evidence?.remoteFileStreamingAllowed)) {
    const mediaUrl = safeMediaUrl(option.mediaUrl);
    if (mediaUrl) {
      const subtitles = subs.filter((s) => s.syncVerified && s.format === 'vtt' && !!safeMediaUrl(s.trackUrl));
      return { ...base, mode: 'html5', mediaUrl, subtitles };
    }
    reason = 'El archivo no está en un origen autorizado.';
  }

  if (!reason && option.mode !== 'external') reason = 'La licencia no autoriza este modo de reproducción.';
  return { ...base, mode: 'external', reason };
}

export function resolveAvailability(db: Database, title: Title, country = DEFAULT_COUNTRY, mode: CatalogMode = CATALOG_MODE): Availability {
  const base = { titleId: title.id, country, externalUrl: null as string | null };
  if (title.publicationState === 'suspended') {
    return { ...base, state: 'unavailable', playableHere: false, options: [], message: 'Temporalmente no disponible.' };
  }
  if (title.publicationState !== 'approved') {
    return { ...base, state: 'unavailable', playableHere: false, options: [], message: 'Ficha no publicada.' };
  }

  const lk = lookups(db);
  const editions = lk.editionsByTitle.get(title.id) ?? [];
  const primaryEdition = editions.find((e) => e.primary);
  const options = editions
    .flatMap((e) => lk.playbackByEdition.get(e.id) ?? [])
    .map((p) => resolveOption(db, p, country, mode));

  const rank = (o: ResolvedOption) => (o.mode === 'external' ? 10 : 0) + (o.edition?.id === primaryEdition?.id ? 0 : 1);
  options.sort((a, b) => rank(a) - rank(b));

  const playableHere = options.some((o) => o.mode !== 'external');
  const externalUrl = options.find((o) => o.externalUrl)?.externalUrl ?? null;
  return {
    ...base,
    externalUrl,
    options,
    playableHere,
    state: playableHere ? 'playable' : externalUrl ? 'external' : 'unavailable',
    message: playableHere ? undefined : options[0]?.reason,
  };
}

/** Idiomas de subtítulos confirmados en opciones que realmente se reproducen aquí. */
export function confirmedSubtitleLanguages(availability: Availability): string[] {
  const langs = new Set<string>();
  for (const o of availability.options) if (o.mode !== 'external') o.subtitles.forEach((s) => langs.add(s.language));
  return [...langs].sort();
}
