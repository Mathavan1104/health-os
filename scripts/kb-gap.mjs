#!/usr/bin/env node
/* Reports which src/data/library.js compounds still have no deep knowledge
   record, grouped by category — the worklist for expanding coverage. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LIB, CATS } from '../src/data/library.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(__dirname, '..', 'knowledge', 'compounds');
const have = new Set(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.replace('.json', '')));

const missing = LIB.filter(x => !have.has(x.i));
console.log(`library ${LIB.length} · records ${have.size} · missing ${missing.length}\n`);

const byCat = {};
for (const m of missing) (byCat[m.c] = byCat[m.c] || []).push(m);
for (const [c, list] of Object.entries(byCat).sort((a, b) => b[1].length - a[1].length)) {
  console.log(`${((CATS[c] || {}).n || c).padEnd(22)} ${String(list.length).padStart(3)}`);
  if (process.argv.includes('--list')) for (const m of list) console.log('    ' + m.i.padEnd(12) + m.n);
}
if (process.argv.includes('--ids')) {
  const cat = process.argv[process.argv.indexOf('--ids') + 1];
  console.log('\n' + missing.filter(m => !cat || m.c === cat).map(m => m.i).join(' '));
}
