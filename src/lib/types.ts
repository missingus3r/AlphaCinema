// Modelo de datos de la PoC (sección 5 de la especificación).
// Regla central: ver gratis ≠ dominio público ≠ redistribuir ≠ embeber.
// Cada una de esas condiciones se guarda por separado y por edición.

export type TitleKind = 'movie' | 'short' | 'documentary' | 'series' | 'episode';
export type PublicationState = 'draft' | 'review' | 'approved' | 'suspended';

export interface Title {
  id: string;
  slug: string;
  kind: TitleKind;
  title: string;
  originalTitle?: string;
  alternateTitles: string[];
  synopsis?: string;
  releaseYear?: number;
  runtimeMinutes?: number;
  genres: string[];
  tags: string[];
  countries: string[];
  originalLanguages: string[];
  directors: string[];
  creators: string[];
  imdbId?: string;
  wikidataId?: string;
  /** Imagen 16:9 con derechos documentados; si falta se genera un placeholder propio. */
  backdropUrl?: string;
  backdropCredit?: string;
  /** Portada (afiche o miniatura de la fuente), de cualquier proporción. */
  posterUrl?: string;
  posterCredit?: string;
  /** Miniatura chica (p. ej. 180 px de Internet Archive): se muestra sobre fondo desenfocado. */
  posterLowRes?: boolean;
  /** Idioma de la sinopsis cuando viene de la fuente y no está traducida. */
  synopsisLang?: string;
  /** Señal de popularidad de la fuente (descargas, vistas) para ordenar. */
  popularity?: number;
  /** De dónde salió la ficha: semilla curada, sincronización automática o importación manual. */
  origin?: 'seed' | 'auto' | 'import';
  /** Colección o canal de origen, p. ej. 'ia:prelinger' o 'yt:DUST'. */
  sourceKey?: string;
  publicationState: PublicationState;
  featured?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Una misma obra puede tener original, restauración, doblaje… cada una con derechos propios. */
export interface Edition {
  id: string;
  titleId: string;
  label: string;
  notes?: string;
  /** Edición que se ofrece primero en la ficha. */
  primary?: boolean;
}

export type RightsClass =
  | 'public_domain_claim'
  | 'cc0'
  | 'cc_by'
  | 'cc_by_sa'
  | 'cc_by_nc'
  | 'cc_by_nd'
  | 'rights_holder_permission'
  | 'view_only_embeddable'
  | 'unverified';

export type ReviewStatus = 'unverified' | 'legal_review' | 'approved' | 'rejected';

export interface RightsEvidence {
  id: string;
  titleId: string;
  editionId?: string;
  rightsClass: RightsClass;
  licenseName?: string;
  sourceOfClaimUrl: string;
  evidenceCapturedAt: string;
  evidenceTextOrNotes: string;
  rightsHolder?: string;
  /** ['*'] = la licencia no tiene límite territorial; 'needs_review' = sin resolver. */
  countryScope: string[] | 'needs_review';
  commercialReuseAllowed: boolean | null;
  embedAuthorized: boolean | null;
  remoteFileStreamingAllowed: boolean | null;
  subtitleAdaptationAllowed: boolean | null;
  attributionText?: string;
  licenseUrl?: string;
  reviewStatus: ReviewStatus;
  /** Por qué el importador automático la aceptó (segunda señal además del campo de licencia). */
  autoBasis?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  nextReviewAt?: string;
}

export type Provider =
  | 'internet_archive'
  | 'vimeo'
  | 'youtube'
  | 'peertube'
  | 'wikimedia_commons'
  | 'open_images'
  | 'nfb'
  | 'loc'
  | 'europeana'
  | 'nasa'
  | 'external';

export type PlaybackMode = 'embed' | 'html5' | 'external';
export type EmbedTestStatus = 'untested' | 'passed' | 'failed' | 'restricted';

/**
 * Se guarda el ID del proveedor, nunca una URL de iframe: la URL del player
 * la deriva el adaptador en tiempo de lectura (ver lib/providers.ts).
 */
export interface PlaybackOption {
  id: string;
  editionId: string;
  provider: Provider;
  mode: PlaybackMode;
  providerItemId: string;
  /** Solo PeerTube: instancia, debe estar en la allowlist. */
  providerHost?: string;
  label: string;
  canonicalUrl: string;
  /** HTML5: ruta dentro de un origen permitido (ver MEDIA_ORIGINS). */
  mediaUrl?: string;
  mediaType?: string;
  countryAllowlist?: string[] | null;
  captionsManagedByProvider: boolean;
  playerHasNativeCaptions: boolean;
  embedTestStatus: EmbedTestStatus;
  lastCheckedAt?: string;
  failureReason?: string;
}

export interface SubtitleTrack {
  id: string;
  editionId: string;
  /** Opción de reproducción (archivo) con la que está sincronizada la pista. */
  playbackOptionId: string;
  language: string;
  label: string;
  origin: 'provider_native' | 'commons' | 'creator' | 'licensed_external';
  format: 'vtt' | 'srt' | 'native';
  trackUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  sourceUrl?: string;
  syncVerified: boolean;
}

export interface Report {
  id: string;
  titleId: string;
  kind: 'broken_player' | 'wrong_metadata' | 'rights_claim' | 'other';
  message: string;
  contact?: string;
  createdAt: string;
  status: 'open' | 'resolved' | 'dismissed';
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  targetType: 'title' | 'evidence' | 'playback' | 'report';
  targetId: string;
  detail?: string;
}

export interface Database {
  titles: Title[];
  editions: Edition[];
  evidence: RightsEvidence[];
  playback: PlaybackOption[];
  subtitles: SubtitleTrack[];
  reports: Report[];
  audit: AuditEntry[];
}
