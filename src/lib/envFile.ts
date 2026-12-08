import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const ENV_LOCAL = path.join(/*turbopackIgnore: true*/ process.cwd(), '.env.local');

/**
 * Valor que se puede escribir sin comillas en un .env de Next: sin espacios ni
 * saltos de línea (no se puede colar otra variable), sin `#` (comentario) ni
 * `$` (Next expande variables). En una URI de Mongo esos caracteres de la
 * contraseña van codificados (%23, %24), así que una URI válida pasa.
 */
export function envSafeValue(value: string): string | null {
  if (/[\s#$"'`\\]/.test(value)) return 'la URI tiene espacios o caracteres que van codificados (# → %23, $ → %24, comillas, barra invertida)';
  return null;
}

/**
 * Cambia UNA variable de un archivo .env sin tocar el resto (comentarios,
 * orden y las demás claves quedan igual). Si no estaba, la agrega al final.
 * La primera vez deja una copia en `<archivo>.bak`. Escribe a un temporal y
 * lo renombra, así nunca queda a medias.
 */
export async function setEnvVar(key: string, value: string, file = ENV_LOCAL): Promise<void> {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) throw new Error('nombre de variable inválido');
  const problem = envSafeValue(value);
  if (problem) throw new Error(problem);
  const raw = existsSync(file) ? await readFile(/*turbopackIgnore: true*/ file, 'utf8') : '';
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
  let found = false;
  const next = lines.map((line) => {
    if (!re.test(line)) return line;
    found = true;
    return `${key}=${value}`;
  });
  if (!found) {
    if (next.length && next[next.length - 1] === '') next.splice(next.length - 1, 0, `${key}=${value}`);
    else next.push(`${key}=${value}`);
  }
  const bak = `${file}.bak`;
  if (existsSync(file) && !existsSync(bak)) await copyFile(/*turbopackIgnore: true*/ file, bak);
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(/*turbopackIgnore: true*/ tmp, next.join(eol), 'utf8');
  await rename(/*turbopackIgnore: true*/ tmp, file);
}
