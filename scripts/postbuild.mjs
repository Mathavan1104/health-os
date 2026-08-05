// Copies the Vite single-file build back to the project root as
// "Health OS.html" so `npm run build` reproduces the original
// double-click-to-open distribution model exactly. Also rebuilds the
// knowledge-base sibling file from knowledge/compounds/*.json so it never
// drifts out of sync with a `npm run build`.
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, 'dist', 'index.html');
const dest = join(root, 'Health OS.html');

if (!existsSync(src)) {
  console.error('Build output not found at', src);
  process.exit(1);
}
copyFileSync(src, dest);
console.log('Health OS.html updated from dist/index.html');

execFileSync(process.execPath, [join(root, 'scripts', 'build-knowledge-db.mjs')], { stdio: 'inherit' });
