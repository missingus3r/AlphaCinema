// Al levantar el servidor: marca cada pedido con la IP real (para /ajustes, que
// solo responde a esta PC) y arranca la sincronización automática del índice.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  const { installPeerHeader } = await import('./lib/localOnly');
  await installPeerHeader();
  if (process.env.OPENCINEMA_DB === ':memory:' || process.env.SYNC_DISABLED === '1') return;
  const { scheduleSync } = await import('./lib/sync/run');
  scheduleSync();
}
