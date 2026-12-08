import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/ajustes/db/route';
import { describeMongoError, probeMongo } from '@/lib/db';
import { setEnvVar } from '@/lib/envFile';
import { installPeerHeader, isLocalRequest, PEER_HEADER } from '@/lib/localOnly';

const req = (headers: Record<string, string>, init: RequestInit = {}) =>
  new Request('http://localhost:3240/api/ajustes/db', { ...init, headers: { host: 'localhost:3240', ...headers, ...(init.headers as Record<string, string>) } });

beforeAll(async () => {
  await installPeerHeader();
});

describe('setEnvVar', () => {
  it('cambia solo esa variable y deja comentarios, orden y CRLF', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'env-'));
    const file = path.join(dir, '.env.local');
    const original = '# Clave\r\nADMIN_TOKEN=abc\r\n# Índice\r\nMONGODB_URI=mongodb://u:vieja@h/x?a=1&b=2\r\nOTRA=1\r\n';
    writeFileSync(file, original);
    await setEnvVar('MONGODB_URI', 'mongodb://u:nueva@h2/y?c=3', file);
    expect(readFileSync(file, 'utf8')).toBe(original.replace('mongodb://u:vieja@h/x?a=1&b=2', 'mongodb://u:nueva@h2/y?c=3'));
    expect(readFileSync(`${file}.bak`, 'utf8')).toBe(original);
    await setEnvVar('MONGODB_URI', 'mongodb://otra/z', file);
    expect(readFileSync(`${file}.bak`, 'utf8')).toBe(original);
  });

  it('la agrega si no estaba y rechaza valores que romperían el archivo', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'env-'));
    const file = path.join(dir, '.env.local');
    writeFileSync(file, 'A=1\n');
    await setEnvVar('MONGODB_URI', 'mongodb://h/x', file);
    expect(readFileSync(file, 'utf8')).toBe('A=1\nMONGODB_URI=mongodb://h/x\n');
    await expect(setEnvVar('MONGODB_URI', 'mongodb://h/x\nADMIN_TOKEN=robado', file)).rejects.toThrow();
    await expect(setEnvVar('MONGODB_URI', 'mongodb://u:pa$s@h/x', file)).rejects.toThrow();
  });
});

describe('isLocalRequest', () => {
  it('acepta solo socket, Host y Origin locales', () => {
    expect(isLocalRequest(req({ [PEER_HEADER]: '127.0.0.1' }))).toBe(true);
    expect(isLocalRequest(req({ [PEER_HEADER]: '::1', origin: 'http://localhost:3240' }), { needOrigin: true })).toBe(true);
    expect(isLocalRequest(req({ [PEER_HEADER]: '192.168.1.20' }))).toBe(false);
    expect(isLocalRequest(req({ [PEER_HEADER]: '127.0.0.1', host: '192.168.1.5:3240' }))).toBe(false);
    expect(isLocalRequest(req({ [PEER_HEADER]: '127.0.0.1', origin: 'https://evil.example' }))).toBe(false);
    expect(isLocalRequest(req({ [PEER_HEADER]: '127.0.0.1' }), { needOrigin: true })).toBe(false);
    expect(isLocalRequest(req({ 'x-forwarded-for': '127.0.0.1' }))).toBe(false);
  });
});

describe('/api/ajustes/db', () => {
  it('un pedido sin la marca del socket (recién arrancado) no pasa: 503 para reintentar', async () => {
    expect((await GET(req({ 'x-forwarded-for': '127.0.0.1' }))).status).toBe(503);
  });

  it('rechaza pedidos de otra máquina', async () => {
    expect((await GET(req({ [PEER_HEADER]: '10.0.0.7' }))).status).toBe(403);
    const res = await POST(req({ [PEER_HEADER]: '10.0.0.7', origin: 'http://localhost:3240' }, { method: 'POST', body: JSON.stringify({ action: 'test', uri: 'mongodb://h/x' }) }));
    expect(res.status).toBe(403);
  });

  it('desde esta PC prueba la URI y da un motivo claro', async () => {
    const local = { [PEER_HEADER]: '127.0.0.1', origin: 'http://localhost:3240', 'content-type': 'application/json' };
    const get = await GET(req(local));
    expect(get.status).toBe(200);
    const res = await POST(req(local, { method: 'POST', body: JSON.stringify({ action: 'test', uri: 'http://no-es-mongo' }) }));
    expect(await res.json()).toEqual({ ok: false, error: 'la URI tiene que empezar con mongodb:// o mongodb+srv://' });
  });
});

describe('probeMongo', () => {
  it('no deja la contraseña en el error', async () => {
    const r = await probeMongo('mongodb://u:secreta@127.0.0.1:1/x', 500);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('secreta');
    expect(describeMongoError(new Error('falló mongodb+srv://admin:clave123@c.example/x'))).not.toContain('clave123');
  });
});
