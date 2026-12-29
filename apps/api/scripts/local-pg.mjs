import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import EmbeddedPostgres from 'embedded-postgres';

process.env.LC_ALL = process.env.LC_ALL || 'en_US.UTF-8';
process.env.LANG = process.env.LANG || 'en_US.UTF-8';

const PORT = Number(process.env.EMBEDDED_PG_PORT || 5433);
// Keep cluster in a space-free path because PostgreSQL initdb can fail on macOS paths containing spaces.
const DATA_DIR =
  process.env.EMBEDDED_PG_DIR || path.join(os.homedir(), '.caregrid-pgdata');

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function ensureDatabase(pg, dbName) {
  try {
    await pg.createDatabase(dbName);
    console.log(`[embedded-pg] Created database "${dbName}"`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('already exists')) {
      throw err;
    }
  }
}

async function main() {
  if (await isPortOpen(PORT)) {
    console.log(`[embedded-pg] PostgreSQL is already listening on 127.0.0.1:${PORT}. Keeping alive.`);
    setInterval(() => {}, 60_000);
    return;
  }

  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: 'postgres',
    password: 'postgres',
    port: PORT,
    persistent: true,
  });

  const pgVersionFile = path.join(DATA_DIR, 'PG_VERSION');
  if (!fs.existsSync(pgVersionFile)) {
    console.log(`[embedded-pg] Initializing new PostgreSQL cluster at ${DATA_DIR}...`);
    await pg.initialise();
  }

  console.log(`[embedded-pg] Starting PostgreSQL on 127.0.0.1:${PORT}...`);
  await pg.start();
  await ensureDatabase(pg, 'caregrid');
  await ensureDatabase(pg, 'caregrid_test');
  console.log(`[embedded-pg] Ready -> postgresql://postgres:postgres@127.0.0.1:${PORT}/caregrid`);

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[embedded-pg] Received ${signal}, stopping PostgreSQL cleanly...`);
    try {
      await pg.stop();
    } catch (e) {
      console.error('[embedded-pg] Stop error:', e);
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[embedded-pg] Fatal error:', err);
  process.exit(1);
});
