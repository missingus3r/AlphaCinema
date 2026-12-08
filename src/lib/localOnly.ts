import type { IncomingMessage } from 'node:http';

// «Solo desde esta PC» para las rutas de ajustes locales.
//
// Next no le da a las rutas la IP real de quien pide, y `x-forwarded-for` lo
// puede escribir cualquiera (Next solo lo completa si no vino). Por eso, al
// arrancar (instrumentation.ts), cada pedido HTTP recibe en PEER_HEADER la
// dirección real del socket, pisando lo que haya mandado el cliente. Si ese
// parche no está activo, las rutas locales rechazan todo (fallan cerradas).

export const PEER_HEADER = 'x-oc-peer';
const g = globalThis as unknown as { __ocPeerHeader?: boolean };

export async function installPeerHeader() {
  if (g.__ocPeerHeader) return;
  const http = await import('node:http');
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (this: InstanceType<typeof http.Server>, event: string | symbol, ...args: unknown[]) {
    if (event === 'request') {
      const req = args[0] as IncomingMessage;
      req.headers[PEER_HEADER] = req.socket?.remoteAddress ?? '';
    }
    return (emit as (event: string | symbol, ...args: unknown[]) => boolean).apply(this, [event, ...args]);
  } as typeof emit;
  g.__ocPeerHeader = true;
}

/**
 * En desarrollo, Next carga instrumentation.ts recién con el primer pedido:
 * ese pedido llega sin la marca. Sin marca nunca se da acceso; la página
 * reintenta y el siguiente ya la trae.
 */
export const peerHeaderReady = (request: Request) => !!g.__ocPeerHeader && request.headers.has(PEER_HEADER);

export function isLoopback(address: string | null | undefined): boolean {
  if (!address) return false;
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return a === '::1' || a === 'localhost' || /^127\.\d+\.\d+\.\d+$/.test(a) || /^::ffff:127\.\d+\.\d+\.\d+$/.test(a);
}

const hostnameOf = (value: string | null) => {
  if (!value) return null;
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname;
  } catch {
    return null;
  }
};

/**
 * Pedido hecho desde esta misma PC: socket local, Host local (corta el
 * DNS rebinding) y, si el navegador mandó Origin, también local (corta el
 * CSRF desde otra página). `needOrigin` lo exige para los cambios.
 */
export function isLocalRequest(request: Request, { needOrigin = false } = {}): boolean {
  if (!g.__ocPeerHeader) return false;
  if (!isLoopback(request.headers.get(PEER_HEADER))) return false;
  if (!isLoopback(hostnameOf(request.headers.get('host')))) return false;
  const origin = request.headers.get('origin');
  if (origin == null) return !needOrigin;
  return isLoopback(hostnameOf(origin));
}
