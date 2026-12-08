#!/usr/bin/env node
// Revisa con IA los ítems de Internet Archive que el evaluador dejó como «dudosos».
// Usa el CLI de Claude Code en modo no interactivo (`claude -p`), sin herramientas,
// con varias tandas en paralelo. Guarda un veredicto por ítem en la colección
// `ai_reviews` de MongoDB; la próxima sincronización lo aplica.
//
// Uso:
//   node scripts/review-doubts.mjs                 todos los dudosos sin revisar
//   node scripts/review-doubts.mjs --limit 40      solo los 40 más vistos (prueba)
//   node scripts/review-doubts.mjs --dry           muestra el veredicto sin guardar
// Opciones: --batch 50  --concurrency 5  --model haiku  --force (re-revisar)  --only-cc

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const LIMIT = Number(opt('limit', 0)) || Infinity;
const BATCH = Number(opt('batch', 50));
const CONCURRENCY = Number(opt('concurrency', 5));
const MODEL = opt('model', 'haiku');
const DRY = flag('dry');
const FORCE = flag('force');
/** --only-cc: solo los que declaran una licencia CC (no dominio público), p. ej. para re-revisarlos. */
const ONLY_CC = flag('only-cc');

const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.match(/^([A-Z_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (!env.MONGODB_URI) throw new Error('Falta MONGODB_URI en .env.local');

const INSTRUCTIONS = `Sos un especialista en derechos de autor de cine. Vas a evaluar videos subidos a Internet Archive con una licencia declarada por quien los subió (a menudo falsa). La pregunta es: ¿se puede mostrar legalmente gratis porque la obra es de dominio público o porque su autor la liberó con esa licencia?

Dos caminos válidos:
A) Dominio público en EE. UU.:
- Publicada hasta 1930: dominio público.
- 1931-1963: libre solo si el copyright NO se renovó (muchas películas B, westerns de bajo presupuesto, seriales de Republic/Mascot y dibujos de Fleischer/Famous quedaron libres; las de grandes estudios como MGM, Warner, Disney, Columbia, Fox o Paramount casi siempre se renovaron).
- 1964-1977: libre solo si se publicó sin aviso de copyright (casos famosos documentados).
- Obras del gobierno federal de EE. UU.: dominio público.
B) Licencia Creative Commons (CC BY, BY-SA, BY-NC, BY-ND, CC0) otorgada por el propio autor o productor: es válida para mostrarla gratis aunque la obra no sea de dominio público. Es creíble cuando se trata de cine independiente, de estudiantes, de artistas o de proyectos abiertos (por ejemplo, Star Wreck o películas que su director subió él mismo), y NO es creíble cuando es una película comercial de un estudio o distribuidora subida por un tercero.

Veredictos:
- "free": se puede mostrar gratis: dominio público documentado (por ejemplo, copyright no renovado) o licencia CC creíble del propio autor.
- "protected": no se puede: copyright renovado, película comercial subida por un tercero, o licencia CC falsa.
- "not_a_film": no es una obra audiovisual completa (avance, compilado de clips, noticia suelta, video casero sin interés, publicidad).
- "unknown": no tenés información suficiente. Ante la duda, usá "unknown": un falso "free" es peor que un "unknown".

confidence: número entre 0 y 1. Calibrala con honestidad: si tu razonamiento es una conjetura ("probablemente se renovó", "suele figurar como libre"), usá 0.6 o menos; reservá 0.8 o más para lo que sabés con certeza (película documentada en listas de dominio público, o con renovación conocida). reason: una frase en español rioplatense neutro, concreta (por ejemplo, "Copyright no renovado; figura en listas de dominio público" o "Producción de MGM con copyright renovado").

Respondé SOLO con un array JSON, sin texto alrededor ni bloques de código, con un objeto por ítem en el mismo orden:
[{"id":"…","verdict":"free|protected|not_a_film|unknown","confidence":0.0,"reason":"…"}]

Ítems (id | título | año | creador | colecciones | licencia declarada):
`;

function line(e) {
  const lic = (e.licenseurl ?? '').replace(/^https?:\/\/creativecommons\.org\//, '');
  return [e.id, e.title, e.year ?? '?', e.creator ?? '-', (e.collections ?? []).join(','), lic].join(' | ');
}

function callClaude(prompt) {
  return new Promise((resolve, reject) => {
    const childEnv = { ...process.env };
    // Sin los mods del usuario: si no, cada llamada dispararía sus hooks (toasts, notas…).
    delete childEnv.CLAUDE_CODE_PLUGIN_DIRS;
    const child = spawn(
      'claude',
      ['-p', '--model', MODEL, '--tools', '', '--setting-sources', '', '--no-session-persistence', '--output-format', 'json'],
      { cwd: root, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`claude salió con ${code}: ${err.slice(0, 300)}`));
      try {
        const res = JSON.parse(out);
        if (res.is_error) return reject(new Error(String(res.result).slice(0, 300)));
        resolve({ text: String(res.result ?? ''), cost: res.total_cost_usd ?? 0, model: Object.keys(res.modelUsage ?? {})[0] ?? MODEL });
      } catch {
        reject(new Error(`Salida inesperada: ${out.slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

function parseVerdicts(text, batch) {
  const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  const list = JSON.parse(json);
  const ids = new Set(batch.map((e) => e.id));
  const valid = new Set(['free', 'protected', 'not_a_film', 'unknown']);
  return list
    .filter((r) => r && ids.has(r.id) && valid.has(r.verdict))
    .map((r) => ({
      id: r.id,
      verdict: r.verdict,
      confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)),
      reason: String(r.reason ?? '').slice(0, 300),
    }));
}

const client = await new MongoClient(env.MONGODB_URI).connect();
const db = client.db();
const reviews = db.collection('ai_reviews');
const done = FORCE ? new Set() : new Set((await reviews.find({}, { projection: { _id: 1 } }).toArray()).map((d) => d._id));
const pending = (await db.collection('evaluations').find(FORCE ? { $or: [{ verdict: 'doubt' }, { reason: /^Evaluación con IA/ }] } : { verdict: 'doubt' }).sort({ downloads: -1 }).toArray())
  .filter((e) => !done.has(e.id))
  .filter((e) => !ONLY_CC || /creativecommons\.org\/licenses\/by/.test(e.licenseurl ?? ''))
  .slice(0, LIMIT);

const batches = [];
for (let i = 0; i < pending.length; i += BATCH) batches.push(pending.slice(i, i + BATCH));
console.log(`${pending.length} dudosos por revisar en ${batches.length} tandas de ${BATCH}, ${CONCURRENCY} en paralelo (modelo ${MODEL})${DRY ? ', sin guardar' : ''}.`);

const tally = { free: 0, protected: 0, not_a_film: 0, unknown: 0 };
let cost = 0;
let finished = 0;
let failed = 0;
let next = 0;

async function worker() {
  while (next < batches.length) {
    const batch = batches[next++];
    let attempt = 0;
    while (attempt < 3) {
      attempt++;
      try {
        const { text, cost: c, model } = await callClaude(INSTRUCTIONS + batch.map(line).join('\n'));
        const verdicts = parseVerdicts(text, batch);
        cost += c;
        const now = new Date().toISOString();
        for (const v of verdicts) tally[v.verdict]++;
        if (DRY) {
          for (const v of verdicts) {
            const e = batch.find((x) => x.id === v.id);
            console.log(`  ${v.verdict.padEnd(10)} ${v.confidence.toFixed(2)}  ${e.title} (${e.year ?? '?'}): ${v.reason}`);
          }
        } else if (verdicts.length) {
          await reviews.bulkWrite(
            verdicts.map((v) => ({ replaceOne: { filter: { _id: v.id }, replacement: { _id: v.id, ...v, model, reviewedAt: now }, upsert: true } })),
            { ordered: false },
          );
        }
        finished++;
        console.log(`Tanda ${finished}/${batches.length}: ${verdicts.length}/${batch.length} veredictos · acumulado ${JSON.stringify(tally)} · USD ${cost.toFixed(3)}`);
        break;
      } catch (err) {
        console.error(`Tanda falló (intento ${attempt}/3): ${err.message}`);
        if (attempt === 3) failed++;
      }
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
await client.close();
console.log(`Listo. ${JSON.stringify(tally)} · tandas fallidas: ${failed} · costo equivalente USD ${cost.toFixed(2)}`);
