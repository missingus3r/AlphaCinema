import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Collection, Db, MongoClient } from 'mongodb';
import { createSeed } from '@/data/seed';
import type { Database } from './types';

// Índice del catálogo (nunca videos): fichas, ediciones, licencias, enlaces a cada
// fuente y subtítulos. Tres backends con la misma interfaz:
// - MongoDB si hay MONGODB_URI (Atlas)
// - JSON local (data/db.json) si no
// - memoria, para tests (OPENCINEMA_DB=':memory:')
// En todos los casos el índice completo vive en memoria: las búsquedas y filtros
// son locales e instantáneos; solo las escrituras van al almacenamiento.

export const COLLECTIONS = ['titles', 'editions', 'evidence', 'playback', 'subtitles', 'reports', 'audit'] as const;
type CollectionName = (typeof COLLECTIONS)[number];
type Doc = { id: string };

const isMemory = () => process.env.OPENCINEMA_DB === ':memory:';
const mongoUri = () => (isMemory() ? undefined : process.env.MONGODB_URI);
const JSON_PATH = process.env.OPENCINEMA_DB ?? path.join(/*turbopackIgnore: true*/ process.cwd(), 'data', 'db.json');
const RELOAD_MS = 60_000;

/** Sube con cada escritura; los cachés derivados (índice de búsqueda) lo comparan. */
let version = 0;
export const dbVersion = () => version;

interface Cache {
  db: Database;
  loadedAt: number;
}
const g = globalThis as unknown as { __ocCache?: Cache | null; __ocMongo?: Promise<MongoClient>; __ocLoading?: Promise<Database> };

// ── MongoDB ──────────────────────────────────────────────────────────────────

async function mongoDb(): Promise<Db> {
  const uri = mongoUri()!;
  if (!g.__ocMongo) {
    const connecting: Promise<MongoClient> = ensureUsableDns()
      .then(() => import('mongodb'))
      .then(({ MongoClient }) => new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 }).connect())
      .catch((err) => {
        // Si falla, el próximo pedido vuelve a probar (antes quedaba el error guardado).
        if (g.__ocMongo === connecting) g.__ocMongo = undefined;
        throw err;
      });
    g.__ocMongo = connecting;
  }
  return (await g.__ocMongo).db();
}

// ── Cambiar de base desde /ajustes ───────────────────────────────────────────

/**
 * Las URI `mongodb+srv://` necesitan una consulta SRV/TXT que Node hace con
 * c-ares; en esta PC el DNS configurado es un stub local que las rechaza
 * (querySrv ECONNREFUSED). Si solo hay servidores de loopback, se usan
 * públicos. No toca dns.lookup (el resolver del sistema).
 */
let dnsChecked = false;
async function ensureUsableDns() {
  if (dnsChecked) return;
  dnsChecked = true;
  try {
    const dns = await import('node:dns');
    const servers = dns.getServers();
    const loopback = (s: string) => /^(127\.|::1$|0\.0\.0\.0$)/.test(s.replace(/%.*$/, '').replace(/^\[|\]:\d+$|\]$/g, ''));
    if (servers.length === 0 || servers.every(loopback)) dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch {
    /* se deja como está */
  }
}

/** El driver a veces repite la URI en el mensaje: nunca sale con la contraseña. */
const scrub = (msg: string) => msg.replace(/(mongodb(?:\+srv)?:\/\/[^:/@\s]+):[^@\s]*@/gi, '$1:***@');

/** Motivo en criollo de por qué no conecta una URI. */
export function describeMongoError(err: unknown): string {
  const e = err as { message?: string; name?: string } | null;
  const msg = scrub(String(e?.message ?? err ?? ''));
  const name = e?.name ?? '';
  if (/bad auth|authentication failed/i.test(msg)) return 'usuario o contraseña de Mongo rechazados';
  if (/ENOTFOUND|EAI_AGAIN|querySrv|queryTxt/i.test(msg)) return 'no se pudo resolver el cluster (DNS): revisá el nombre del host';
  if (/ECONNREFUSED/i.test(msg)) return 'el servidor rechazó la conexión (¿host o puerto equivocado?)';
  if (name === 'MongoParseError' || /Invalid scheme|Invalid connection string|malformed/i.test(msg)) return `la URI no es válida: ${msg}`;
  if (/timed out|ETIMEDOUT|Server selection/i.test(msg)) {
    return 'Mongo no respondió a tiempo (¿sin red, o esta IP no está en Network Access de Atlas?)';
  }
  return msg || 'no conecta';
}

export type MongoProbe = { ok: true; ms: number } | { ok: false; error: string };

/** Prueba una URI sin tocar la conexión en uso: latencia de un ping o el motivo del error. */
export async function probeMongo(uri: string, timeoutMs = 8_000): Promise<MongoProbe> {
  const u = uri.trim();
  if (!u) return { ok: false, error: 'la URI está vacía' };
  if (!/^mongodb(\+srv)?:\/\//.test(u)) return { ok: false, error: 'la URI tiene que empezar con mongodb:// o mongodb+srv://' };
  await ensureUsableDns();
  const { MongoClient } = await import('mongodb');
  let client: MongoClient | null = null;
  try {
    client = new MongoClient(u, { serverSelectionTimeoutMS: timeoutMs, connectTimeoutMS: timeoutMs });
    await client.connect();
    const t0 = performance.now();
    await client.db().command({ ping: 1 });
    return { ok: true, ms: Math.max(1, Math.round(performance.now() - t0)) };
  } catch (err) {
    return { ok: false, error: describeMongoError(err) };
  } finally {
    void client?.close().catch(() => {});
  }
}

/** Ping a la conexión en uso (la abre si hace falta). */
export async function pingMongo(): Promise<MongoProbe | null> {
  if (!mongoUri()) return null;
  try {
    const db = await mongoDb();
    const t0 = performance.now();
    await db.command({ ping: 1 });
    return { ok: true, ms: Math.max(1, Math.round(performance.now() - t0)) };
  } catch (err) {
    return { ok: false, error: describeMongoError(err) };
  }
}

export const currentMongoUri = () => mongoUri() ?? '';

/**
 * Pasa a usar otra URI sin reiniciar: cierra el cliente actual y tira la copia
 * en memoria del índice; el próximo pedido carga desde la base nueva.
 */
export async function switchMongoUri(uri: string): Promise<void> {
  process.env.MONGODB_URI = uri.trim();
  const old = g.__ocMongo;
  g.__ocMongo = undefined;
  g.__ocCache = null;
  g.__ocLoading = undefined;
  version++;
  if (old) void old.then((c) => c.close()).catch(() => {});
  // Se empieza a cargar ya; los pedidos que lleguen mientras tanto esperan esa carga.
  void loadDb().catch((err) => console.error('[db] no se pudo cargar desde la base nueva:', describeMongoError(err)));
}

async function coll<T extends Doc>(name: CollectionName | 'meta' | 'evaluations' | 'ai_reviews'): Promise<Collection<T & { _id: string }>> {
  return (await mongoDb()).collection<T & { _id: string }>(name);
}

async function loadFromMongo(): Promise<Database> {
  const db = await mongoDb();
  const entries = await Promise.all(
    COLLECTIONS.map(async (name) => [name, await db.collection(name).find({}, { projection: { _id: 0 } }).toArray()] as const),
  );
  const data = Object.fromEntries(entries) as unknown as Database;
  if (data.titles.length === 0) {
    const seed = createSeed();
    await writeMongo(seed);
    return seed;
  }
  return data;
}

async function writeMongo(partial: Partial<Database>) {
  const db = await mongoDb();
  await Promise.all(
    (Object.entries(partial) as [CollectionName, Doc[]][])
      .filter(([, docs]) => docs?.length)
      .map(([name, docs]) =>
        db.collection<Doc & { _id: string }>(name).bulkWrite(
          docs.map((d) => ({ replaceOne: { filter: { _id: d.id }, replacement: { _id: d.id, ...d }, upsert: true } })),
          { ordered: false },
        ),
      ),
  );
}

// ── JSON local ───────────────────────────────────────────────────────────────

let writeQueue: Promise<void> = Promise.resolve();

async function loadFromJson(): Promise<Database> {
  try {
    const data = JSON.parse(await readFile(/*turbopackIgnore: true*/ JSON_PATH, 'utf8')) as Database;
    for (const name of COLLECTIONS) data[name] ??= [];
    return data;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    const seed = createSeed();
    await writeJson(seed);
    return seed;
  }
}

function writeJson(db: Database): Promise<void> {
  // Escrituras en serie y atómicas (archivo temporal + rename).
  writeQueue = writeQueue.then(async () => {
    await mkdir(/*turbopackIgnore: true*/ path.dirname(JSON_PATH), { recursive: true });
    const tmp = `${JSON_PATH}.${process.pid}.tmp`;
    await writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(db), 'utf8');
    await rename(/*turbopackIgnore: true*/ tmp, JSON_PATH);
  });
  return writeQueue;
}

// ── Interfaz común ───────────────────────────────────────────────────────────

export async function loadDb(): Promise<Database> {
  if (isMemory()) {
    if (!g.__ocCache) g.__ocCache = { db: createSeed(), loadedAt: 0 };
    return g.__ocCache.db;
  }
  const cache = g.__ocCache;
  // Con Mongo se recarga cada minuto por si otra instancia escribió; el JSON es solo local.
  if (cache && (!mongoUri() || performance.now() - cache.loadedAt < RELOAD_MS)) return cache.db;
  g.__ocLoading ??= (mongoUri() ? loadFromMongo() : loadFromJson())
    .then((db) => {
      g.__ocCache = { db, loadedAt: performance.now() };
      version++;
      return db;
    })
    .finally(() => {
      g.__ocLoading = undefined;
    });
  // Si hay una copia vieja, se sirve mientras se recarga.
  return cache ? cache.db : g.__ocLoading;
}

const snapshot = (db: Database) =>
  Object.fromEntries(COLLECTIONS.map((name) => [name, new Map((db[name] as Doc[]).map((d) => [d.id, JSON.stringify(d)]))])) as Record<
    CollectionName,
    Map<string, string>
  >;

/** Lee, aplica un cambio y guarda solo los documentos nuevos o modificados. */
export async function updateDb<T>(fn: (db: Database) => T): Promise<T> {
  const db = await loadDb();
  const before = mongoUri() ? snapshot(db) : null;
  const result = fn(db);
  version++;
  if (isMemory()) return result;
  if (!before) {
    await writeJson(db);
    return result;
  }
  const changed: Partial<Database> = {};
  for (const name of COLLECTIONS) {
    const docs = (db[name] as Doc[]).filter((d) => before[name].get(d.id) !== JSON.stringify(d));
    if (docs.length) (changed as Record<string, Doc[]>)[name] = docs;
  }
  await writeMongo(changed);
  return result;
}

/** Alta o reemplazo masivo (lo usa la sincronización). Actualiza también la copia en memoria. */
export async function upsertMany(partial: Partial<Database>): Promise<void> {
  const db = await loadDb();
  for (const [name, docs] of Object.entries(partial) as [CollectionName, Doc[]][]) {
    const list = db[name] as Doc[];
    const index = new Map(list.map((d, i) => [d.id, i]));
    for (const d of docs) {
      const i = index.get(d.id);
      if (i === undefined) list.push(d);
      else list[i] = d;
    }
  }
  version++;
  if (isMemory()) return;
  if (mongoUri()) await writeMongo(partial);
  else await writeJson(db);
}

// ── Metadatos de sincronización ──────────────────────────────────────────────

export interface SyncMeta {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  counts?: Record<string, number>;
  error?: string;
}

const memoryMeta: { sync: SyncMeta } = { sync: { running: false } };

export async function getSyncMeta(): Promise<SyncMeta> {
  if (!mongoUri()) return memoryMeta.sync;
  const doc = await (await coll<Doc & SyncMeta>('meta')).findOne({ _id: 'sync' });
  if (!doc) return { running: false };
  const { _id, id, ...meta } = doc;
  void _id;
  void id;
  return meta;
}

export async function setSyncMeta(meta: SyncMeta): Promise<void> {
  memoryMeta.sync = meta;
  if (!mongoUri()) return;
  await (await coll<Doc & SyncMeta>('meta')).replaceOne({ _id: 'sync' }, { id: 'sync', ...meta } as never, { upsert: true });
}

// ── Evaluaciones del importador ──────────────────────────────────────────────
// Una por ítem de Internet Archive leído: veredicto y motivo. No forman parte del
// catálogo en memoria; sirven para auditar y revisar los dudosos.

export interface ArchiveEvaluation {
  id: string;
  title: string;
  year?: number;
  licenseurl?: string;
  downloads?: number;
  creator?: string;
  collections?: string[];
  verdict: 'accept' | 'reject' | 'doubt';
  reason: string;
  evaluatedAt: string;
}

let memoryEvaluations: ArchiveEvaluation[] = [];

export async function saveEvaluations(docs: ArchiveEvaluation[]): Promise<void> {
  if (!mongoUri()) {
    memoryEvaluations = docs;
    if (isMemory()) return;
    await writeFile(/*turbopackIgnore: true*/ path.join(path.dirname(JSON_PATH), 'evaluations.json'), JSON.stringify(docs), 'utf8');
    return;
  }
  const c = await coll<ArchiveEvaluation>('evaluations');
  await c.deleteMany({});
  for (let i = 0; i < docs.length; i += 2000) {
    await c.insertMany(docs.slice(i, i + 2000).map((d) => ({ _id: d.id, ...d })), { ordered: false });
  }
}

export async function listEvaluations(verdict: ArchiveEvaluation['verdict'], limit = 50, skip = 0): Promise<{ items: ArchiveEvaluation[]; total: number }> {
  if (!mongoUri()) {
    const all = memoryEvaluations.filter((e) => e.verdict === verdict).sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0));
    return { items: all.slice(skip, skip + limit), total: all.length };
  }
  const c = await coll<ArchiveEvaluation>('evaluations');
  const [items, total] = await Promise.all([
    c.find({ verdict }, { projection: { _id: 0 } }).sort({ downloads: -1 }).skip(skip).limit(limit).toArray(),
    c.countDocuments({ verdict }),
  ]);
  return { items: items as ArchiveEvaluation[], total };
}

// ── Revisiones con IA ────────────────────────────────────────────────────────
// Veredicto de un modelo para los dudosos (scripts/review-doubts.mjs). Persisten
// entre sincronizaciones; la sincronización las usa para aceptar o rechazar.

export interface AiReview {
  id: string;
  verdict: 'free' | 'protected' | 'unknown' | 'not_a_film';
  confidence: number;
  reason: string;
  model: string;
  reviewedAt: string;
}

let memoryAiReviews = new Map<string, AiReview>();

export async function loadAiReviews(): Promise<Map<string, AiReview>> {
  if (!mongoUri()) return memoryAiReviews;
  const docs = await (await coll<AiReview>('ai_reviews')).find({}, { projection: { _id: 0 } }).toArray();
  return new Map((docs as AiReview[]).map((d) => [d.id, d]));
}

export function setMemoryAiReviews(reviews: AiReview[]) {
  memoryAiReviews = new Map(reviews.map((r) => [r.id, r]));
}

export function resetMemoryDb() {
  memoryAiReviews = new Map();
  memoryEvaluations = [];
  g.__ocCache = null;
  memoryMeta.sync = { running: false };
}

export const storageLabel = () => (isMemory() ? 'memoria' : mongoUri() ? 'MongoDB' : 'JSON local');
