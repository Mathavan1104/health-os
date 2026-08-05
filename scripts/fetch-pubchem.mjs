#!/usr/bin/env node
/* ==========================================================================
   FETCH PUBCHEM IDENTIFIERS
   Populates the `identifiers` block of knowledge/compounds/<id>.json from
   the live PubChem PUG REST API. This is the one part of the compound
   record that is never hand-written: it is either a real API response, or
   an honest { unavailable: true, reason } for compounds PubChem has no
   single CID for (peptide mixtures like Cerebrolysin, category labels like
   "Probiotics"). Re-run any time to refresh or extend coverage — it skips
   compounds that already have an `identifiers` block unless --force is set.

   Usage: node scripts/fetch-pubchem.mjs [--force]
   Reads/writes knowledge/compounds/*.json in place.
   ========================================================================== */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMPOUNDS_DIR = path.join(__dirname, '..', 'knowledge', 'compounds');
const FORCE = process.argv.includes('--force');
const PROPS = 'MolecularFormula,MolecularWeight,SMILES,InChIKey,IUPACName';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function pubchemLookup(name) {
  const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/${PROPS}/JSON`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`PubChem ${res.status} for "${name}"`);
  const data = await res.json();
  const p = data.PropertyTable?.Properties?.[0];
  if (!p) return null;
  return {
    pubchemCID: p.CID,
    molecularFormula: p.MolecularFormula,
    molecularWeight: p.MolecularWeight,
    smiles: p.SMILES,
    inchiKey: p.InChIKey,
    iupacName: p.IUPACName,
    source: 'PubChem PUG REST',
    fetchedAt: new Date().toISOString().slice(0, 10)
  };
}

const GREEK = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'κ': 'kappa', 'μ': 'mu' };
const normalizeGreek = s => s.replace(/[αβγδεκμ]/g, c => GREEK[c] || c);
const stripParenthetical = s => s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

/** Builds the ordered list of name variants to try against PubChem: the
 *  literal name/aliases from library.js, plus two cheap, fully automatic
 *  transforms (drop a trailing "(TRT)"/"(MK-7)"-style annotation, normalise
 *  Greek letters PubChem's synonym index doesn't match on) — deriving
 *  fallbacks rather than hand-maintaining a per-compound override list. */
function candidateNames(record) {
  const base = [record.name, ...(record.aliases || [])].filter(Boolean);
  const derived = base.flatMap(n => [n, stripParenthetical(n), normalizeGreek(n), normalizeGreek(stripParenthetical(n))]);
  return [...new Set(derived.map(s => s.trim()).filter(Boolean))];
}

async function resolveCompound(record) {
  const candidates = candidateNames(record);
  for (const name of candidates) {
    try {
      const hit = await pubchemLookup(name);
      if (hit) return { ...hit, matchedName: name };
    } catch (e) {
      console.warn(`  ! lookup error for "${name}": ${e.message}`);
    }
    await sleep(250); // stay well under PubChem's ~5 req/s guidance
  }
  return null;
}

async function main() {
  const files = fs.readdirSync(COMPOUNDS_DIR).filter(f => f.endsWith('.json'));
  console.log(`Found ${files.length} compound record(s) in ${COMPOUNDS_DIR}`);
  let fetched = 0, skipped = 0, unavailable = 0;
  for (const file of files) {
    const fp = path.join(COMPOUNDS_DIR, file);
    const record = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (record.identifiers && !FORCE) { skipped++; continue; }
    process.stdout.write(`Resolving ${record.name} (${record.id})... `);
    const hit = await resolveCompound(record);
    if (hit) {
      const { matchedName, ...identifiers } = hit;
      record.identifiers = identifiers;
      console.log(`CID ${identifiers.pubchemCID}${matchedName !== record.name ? ` (matched via alias "${matchedName}")` : ''}`);
      fetched++;
    } else {
      record.identifiers = { unavailable: true, reason: 'No PubChem CID found for this name or its aliases — likely a peptide mixture, biologic, or category label rather than a single defined chemical entity.' };
      console.log('no CID found — flagged unavailable');
      unavailable++;
    }
    fs.writeFileSync(fp, JSON.stringify(record, null, 2) + '\n');
    await sleep(250);
  }
  console.log(`\nDone. ${fetched} resolved, ${unavailable} flagged unavailable, ${skipped} already had identifiers.`);
}

main().catch(e => { console.error(e); process.exit(1); });
