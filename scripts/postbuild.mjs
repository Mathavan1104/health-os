// Copies the Vite single-file build back to the project root as
// "Health OS.html" so `npm run build` reproduces the original
// double-click-to-open distribution model exactly.
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, 'dist', 'index.html');
const dest = join(root, 'Health OS.html');

if (!existsSync(src)) {
  console.error('Build output not found at', src);
  process.exit(1);
}
copyFileSync(src, dest);
console.log('Health OS.html updated from dist/index.html');
