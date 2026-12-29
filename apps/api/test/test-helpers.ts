import path from 'path';
import net from 'net';
import { ChildProcess, execSync, spawn } from 'child_process';
import { Client } from 'pg';

const PORT = Number(process.env.EMBEDDED_PG_PORT || 5433);

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  `postgresql://postgres:postgres@127.0.0.1:${PORT}/caregrid_test?schema=public`;

function isPortOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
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

async function waitForPort(port: number, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for PostgreSQL on port ${port}`);
}

let spawnedPgProc: ChildProcess | null = null;

export async function ensureTestPostgresAndSeed() {
  process.env.NODE_ENV = 'test';
  process.env.DISABLE_OUTBOX_WORKER = 'true';
  process.env.DATABASE_URL = TEST_DB_URL;

  const apiDir = path.resolve(__dirname, '..');
  const running = await isPortOpen(PORT);

  if (!running) {
    spawnedPgProc = spawn(process.execPath, [path.join(apiDir, 'scripts/local-pg.mjs')], {
      cwd: apiDir,
      env: {
        ...process.env,
        LC_ALL: process.env.LC_ALL || 'en_US.UTF-8',
        LANG: process.env.LANG || 'en_US.UTF-8',
        EMBEDDED_PG_PORT: String(PORT),
      },
      stdio: 'pipe',
    });

    await waitForPort(PORT);
    // Give embedded-postgres a moment to finish createDatabase('caregrid_test')
    await new Promise((r) => setTimeout(r, 800));
  }

  // Ensure caregrid_test database exists
  const adminClient = new Client({
    connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres`,
  });
  await adminClient.connect();
  const res = await adminClient.query(
    `SELECT 1 FROM pg_database WHERE datname = 'caregrid_test'`,
  );
  if (res.rowCount === 0) {
    await adminClient.query('CREATE DATABASE caregrid_test');
  }
  await adminClient.end();

  // Reset public schema cleanly for deterministic test execution
  const testClient = new Client({ connectionString: TEST_DB_URL });
  await testClient.connect();
  await testClient.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await testClient.end();

  const env = { ...process.env, DATABASE_URL: TEST_DB_URL };
  execSync('npx prisma migrate deploy', { cwd: apiDir, env, stdio: 'pipe' });
  execSync('npx ts-node prisma/seed.ts', { cwd: apiDir, env, stdio: 'pipe' });
}

export async function teardownTestPostgres() {
  if (spawnedPgProc) {
    const proc = spawnedPgProc;
    spawnedPgProc = null;
    await new Promise<void>((resolve) => {
      proc.once('exit', () => resolve());
      proc.kill('SIGTERM');
      setTimeout(() => resolve(), 5000);
    });
  }
}
