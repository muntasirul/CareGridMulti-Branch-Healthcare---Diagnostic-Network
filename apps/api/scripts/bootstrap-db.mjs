import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import EmbeddedPostgres from 'embedded-postgres';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

process.env.LC_ALL = process.env.LC_ALL || 'en_US.UTF-8';
process.env.LANG = process.env.LANG || 'en_US.UTF-8';

const PORT = Number(process.env.EMBEDDED_PG_PORT || 5433);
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('already exists')) throw err;
  }
}

async function main() {
  const alreadyRunning = await isPortOpen(PORT);
  let pg = null;

  if (!alreadyRunning) {
    pg = new EmbeddedPostgres({
      databaseDir: DATA_DIR,
      user: 'postgres',
      password: 'postgres',
      port: PORT,
      persistent: true,
    });
    if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) {
      await pg.initialise();
    }
    await pg.start();
    await ensureDatabase(pg, 'caregrid');
    await ensureDatabase(pg, 'caregrid_test');
  }

  try {
    const apiDir = path.resolve(__dirname, '..');
    const env = {
      ...process.env,
      DATABASE_URL:
        process.env.DATABASE_URL ||
        `postgresql://postgres:postgres@127.0.0.1:${PORT}/caregrid?schema=public`,
    };
    console.log('[bootstrap-db] Generating Prisma client...');
    execSync('npx prisma generate', { cwd: apiDir, env, stdio: 'inherit' });
    console.log('[bootstrap-db] Applying migrations...');
    execSync('npx prisma migrate deploy', { cwd: apiDir, env, stdio: 'inherit' });
    console.log('[bootstrap-db] Running seed...');
    execSync('npx ts-node prisma/seed.ts', { cwd: apiDir, env, stdio: 'inherit' });
    console.log('[bootstrap-db] Done!');
  } finally {
    if (pg) {
      await pg.stop();
    }
  }
}

main().catch((err) => {
  console.error('[bootstrap-db] Failed:', err);
  process.exit(1);
});
