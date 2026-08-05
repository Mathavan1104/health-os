#!/usr/bin/env node
/* ==========================================================================
   SEED PILOT KNOWLEDGE RECORDS
   Creates skeleton knowledge/compounds/<id>.json files for the pilot batch
   by reading id/name/aliases straight out of src/data/library.js — never
   retyped by hand, so there's no chance of a transcription mismatch between
   the personal-stack layer and the new knowledge layer. Existing files are
   left untouched (safe to re-run if the pilot list grows later).
   ========================================================================== */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LIB } from '../src/data/library.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, '..', 'knowledge', 'compounds');

const PILOT_IDS = [
  'modaf','memant','seleg','tadal','mirab','levo','liothy','trt','enclo',
  'cardar','dihexa','bpc157','semax','cerebro','mk677','nineme','oxirac',
  'noopept','pramir','phenylp','sunifi','sulbut','meldon','agpc','pqq','methb',
  'creat','taurine','mggly','vitd','vitk2','selen','zincarn','berber','coq10',
  'tryp','b9','b12','probio','iodine'
];

let created = 0, skipped = 0, missing = [];
for (const id of PILOT_IDS) {
  const entry = LIB.find(x => x.i === id);
  if (!entry) { missing.push(id); continue; }
  const fp = path.join(OUT_DIR, id + '.json');
  if (fs.existsSync(fp)) { skipped++; continue; }
  const skeleton = {
    id: entry.i,
    name: entry.n,
    aliases: (entry.a || '').split(/\s*\/\s*|\s*,\s*/).map(s => s.trim()).filter(Boolean),
    libraryRef: entry.i
  };
  fs.writeFileSync(fp, JSON.stringify(skeleton, null, 2) + '\n');
  created++;
}
console.log(`Created ${created} skeleton record(s), ${skipped} already existed.`);
if (missing.length) console.log('NOT FOUND in library.js:', missing.join(', '));
