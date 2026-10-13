import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildApp } from './app';
import { createRepository, openDatabase } from './db';

const HOUR = 3600_000;

function readPort(raw: string | undefined, fallback: number): number {
  const port = Number(raw ?? fallback);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) throw new Error(`PORT không hợp lệ: ${raw}`);
  return port;
}

async function main(): Promise<void> {
  const port = readPort(process.env.PORT, 6003);
  const host = process.env.HOST ?? '127.0.0.1';
  const dbPath = process.env.DB_PATH ?? './data/game.db';
  const secureCookies = process.env.COOKIE_SECURE === 'true';

  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openDatabase(dbPath);
  const repo = createRepository(db);
  const app = await buildApp({ repo, secureCookies, logger: true });

  const cleanup = setInterval(() => {
    const removed = repo.deleteExpiredSessions(Date.now());
    if (removed > 0) app.log.info({ removed }, 'Đã xóa phiên đăng nhập hết hạn');
  }, HOUR);
  cleanup.unref();

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Đang tắt máy chủ');
    clearInterval(cleanup);
    await app.close();
    db.close();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ port, host });
}

main().catch((error: unknown) => {
  console.error('Không khởi động được máy chủ:', error);
  process.exit(1);
});
