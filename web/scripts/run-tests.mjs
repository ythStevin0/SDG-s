import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const root = process.cwd();
const workDir = await mkdtemp(join(tmpdir(), 'simpanjual-web-test-'));
const outfile = join(workDir, 'offlineEngine.test.mjs');

try {
  await build({
    entryPoints: [resolve(root, 'tests/offlineEngine.test.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
  });

  const res = spawnSync(process.execPath, ['--test', outfile], { stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
} finally {
  await rm(workDir, { recursive: true, force: true });
}

