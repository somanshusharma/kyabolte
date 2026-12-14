import { createApp, logger } from './app.js';
import { config } from './config.js';
import { closeDb, initDb } from './db.js';

async function main() {
  const kind = await initDb();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`API ready on http://localhost:${config.port}`);
    console.log(
      kind === 'supabase'
        ? 'Database: Supabase Postgres'
        : `Database: embedded development database (${config.embeddedDataDir}). Set DATABASE_URL in server/.env to use Supabase.`,
    );
  });

  const shutdown = async () => {
    server.close();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Failed to start');
  console.error(`Could not start the API. Check DATABASE_URL in server/.env.\n${(err as Error).message}`);
  process.exit(1);
});
