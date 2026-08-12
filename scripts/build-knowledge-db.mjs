#!/usr/bin/env node
/* ==========================================================================
   BUILD KNOWLEDGE DB
   Reads every knowledge/compounds/*.json record, validates it against
   knowledge/compound.schema.json, and automatically derives a knowledge
   graph (nodes + edges) from the controlled-vocabulary fields — no manual
   linking. Emits two artifacts:

     knowledge/knowledge-db.json   — canonical data, for tooling/future SQLite import
     Health OS.knowledge.js        — the SAME data as a plain `window.HEALTHKB = {...}`
                                      assignment, distributed as a sibling file next
                                      to Health OS.html

   Why a plain global-assignment .js file and not fetch()-ed JSON: the app is
   opened directly via file:// (double-click, no server), and browsers block
   fetch()/XHR/ES-module loading of local files under file://. A classic
   `<script src="...">` tag loading a local relative .js file is NOT blocked
   under file://, so that's what this generates. Re-run any time the
   compounds/*.json files change; wired into `npm run build`.
   ========================================================================== */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LIB } from '../src/data/library.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const COMPOUNDS_DIR = path.join(ROOT, 'knowledge', 'compounds');
const SCHEMA_PATH = path.join(ROOT, 'knowledge', 'compound.schema.json');

/* ---- minimal, dependency-free schema validation ----
   Not a full JSON Schema implementation — just required-field presence and
   the handful of type/enum checks that actually catch authoring mistakes
   (an agent forgetting a field, a typo'd enum value, a fabricated-looking
   empty references array). Good enough for a human-and-agent-curated corpus
   without pulling in a validation library for 40 records. */
function validate(record, schema, file) {
  const errors = [];
  for (const key of schema.required || []) {
    if (record[key] === undefined) errors.push(`missing required field "${key}"`);
  }
  if (schema.properties?.status?.enum && record.status && !schema.properties.status.enum.includes(record.status)) {
    errors.push(`status "${record.status}" not in ${JSON.stringify(schema.properties.status.enum)}`);
  }
  if (schema.properties?.confidence?.enum && record.confidence && !schema.properties.confidence.enum.includes(record.confidence)) {
    errors.push(`confidence "${record.confidence}" not in ${JSON.stringify(schema.properties.confidence.enum)}`);
  }
  const levelEnum = schema.properties?.evidence?.properties?.level?.enum;
  if (levelEnum && record.evidence?.level && !levelEnum.includes(record.evidence.level)) {
    errors.push(`evidence.level "${record.evidence.level}" not in ${JSON.stringify(levelEnum)}`);
  }
  /* `identifiers` is the one block that must never be hand-typed — it is
     either a real PubChem response or an honest "unavailable". Checking the
     provenance string is what keeps that promise enforceable rather than
     aspirational: a plausible-looking CID typed from memory is exactly as
     wrong as a fabricated citation, and looks exactly as normal. */
  if (record.identifiers) {
    const ids = record.identifiers;
    const sourcePattern = schema.properties?.identifiers?.oneOf?.[0]?.properties?.source?.pattern;
    if (ids.unavailable) {
      if (!ids.reason) errors.push('identifiers.unavailable is set but no reason given — the reason IS the content of that branch');
    } else if (!ids.pubchemCID) {
      errors.push('identifiers has neither a pubchemCID nor an { unavailable, reason } flag');
    } else if (sourcePattern && !new RegExp(sourcePattern).test(ids.source || '')) {
      errors.push(`identifiers.source "${ids.source ?? '(missing)'}" must start with "PubChem PUG REST" — that string is a provenance claim, not decoration`);
    }
  }
  if (!Array.isArray(record.references) || record.references.length < 1) {
    errors.push('references must be a non-empty array — if truly nothing was verifiable, that itself belongs in evidence.human/animal as text, not an empty refs array');
  } else {
    /* The reference `type` enum existed in the schema from the start but was
       never actually checked here, so three out-of-vocabulary values drifted
       in unnoticed ("label", "systematic_review", "rct"). An unenforced enum
       is just a comment. */
    const refTypes = schema.properties?.references?.items?.properties?.type?.enum;
    record.references.forEach((r, i) => {
      if (!r.url || !/^https?:\/\//.test(r.url)) errors.push(`references[${i}] has a missing/invalid url`);
      if (!r.title) errors.push(`references[${i}] missing title`);
      if (refTypes && r.type && !refTypes.includes(r.type)) {
        errors.push(`references[${i}].type "${r.type}" not in ${JSON.stringify(refTypes)}`);
      }
    });
  }
  if (errors.length) console.warn(`  ! ${file}: ${errors.join('; ')}`);
  return errors.length === 0;
}

/* ---- knowledge graph: every relationship is derived, never hand-linked ----
   A compound is connected to every target/pathway/neurotransmitter/hormone/
   organ/receptor/biomarker/disease it lists. Two compounds are connected to
   each other when they share enough of those to be genuinely related —
   computed, not authored. */
function buildGraph(records) {
  const nodes = new Map(); // id -> {id, type, label}
  const edges = [];
  const addNode = (id, type, label) => { if (!nodes.has(id)) nodes.set(id, { id, type, label: label ?? id }); };
  const addEdge = (from, to, type) => edges.push({ from, to, type });

  const FIELD_TO_TYPE = {
    'targets.primary': 'target', 'targets.secondary': 'target',
    receptors: 'receptor', pathways: 'pathway', neurotransmitters: 'neurotransmitter',
    hormones: 'hormone', organs: 'organ', biomarkers: 'biomarker', diseases: 'disease'
  };
  const slug = s => 'n_' + s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  for (const r of records) {
    const compoundId = 'compound_' + r.id;
    addNode(compoundId, 'compound', r.name);
    for (const [fieldPath, type] of Object.entries(FIELD_TO_TYPE)) {
      const value = fieldPath.split('.').reduce((o, k) => o?.[k], r);
      for (const item of value || []) {
        const nodeId = type + '_' + slug(item);
        addNode(nodeId, type, item);
        addEdge(compoundId, nodeId, 'affects_' + type);
      }
    }
  }

  // compound-compound similarity: share >=2 targets/pathways/receptors -> related
  const sharedKeyFields = ['targets.primary', 'targets.secondary', 'pathways', 'receptors'];
  const setFor = r => new Set(sharedKeyFields.flatMap(fp => (fp.split('.').reduce((o, k) => o?.[k], r) || [])));
  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      const a = setFor(records[i]), b = setFor(records[j]);
      const shared = [...a].filter(x => b.has(x));
      if (shared.length >= 2) {
        addEdge('compound_' + records[i].id, 'compound_' + records[j].id, 'related_compound');
      }
    }
  }
  return { nodes: [...nodes.values()], edges };
}

function buildSearchIndex(records) {
  // flat, linear-scannable index — deliberately simple at pilot scale (tens
  // of records); revisit with a real inverted index if/when this grows into
  // the thousands, per the project's own scaling notes.
  return records.map(r => ({
    id: r.id, name: r.name,
    haystack: [r.name, ...(r.aliases || []), r.class, ...(r.tags || []),
      ...(r.targets?.primary || []), ...(r.targets?.secondary || []), ...(r.receptors || []),
      ...(r.pathways || []), ...(r.neurotransmitters || []), ...(r.hormones || []),
      ...(r.diseases || [])].filter(Boolean).join(' | ').toLowerCase()
  }));
}

function main() {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const files = fs.readdirSync(COMPOUNDS_DIR).filter(f => f.endsWith('.json'));
  const records = [];
  let invalid = 0;
  for (const file of files) {
    const record = JSON.parse(fs.readFileSync(path.join(COMPOUNDS_DIR, file), 'utf8'));
    const ok = validate(record, schema, file);
    if (!ok) invalid++;
    records.push(record);
  }
  records.sort((a, b) => a.id.localeCompare(b.id));

  const graph = buildGraph(records);
  const searchIndex = buildSearchIndex(records);
  const db = {
    generatedAt: new Date().toISOString().slice(0, 10),
    compoundCount: records.length,
    compounds: records,
    graph,
    searchIndex
  };

  fs.writeFileSync(path.join(ROOT, 'knowledge', 'knowledge-db.json'), JSON.stringify(db, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'Health OS.knowledge.js'),
    '/* Auto-generated by scripts/build-knowledge-db.mjs — do not hand-edit.\n' +
    '   Loaded via a plain <script src> next to Health OS.html so it works\n' +
    '   opened directly via file:// with no server. */\n' +
    'window.HEALTHKB = ' + JSON.stringify(db) + ';\n');

  console.log(`Built knowledge DB: ${records.length} compounds, ${graph.nodes.length} graph nodes, ${graph.edges.length} edges.`);
  if (invalid) console.log(`${invalid} record(s) had validation warnings — see above.`);

  /* Library linkage check. A record whose id does not match a LIB entry is
     the worst kind of failure here, because NOTHING breaks: the record still
     validates, still builds into the DB, still shows up in search — it just
     never links to the compound in the app, and the coverage count silently
     overstates itself. Caught once by hand (a batch written under full drug
     names when the library uses short ids); this makes it impossible to miss
     a second time. */
  const libIds = new Set(LIB.map(x => x.i));
  const orphans = records.filter(r => !libIds.has(r.id)).map(r => r.id);
  if (orphans.length){
    console.warn(`\n! ${orphans.length} record(s) match no library compound and will not link:`);
    for (const id of orphans){
      const rec = records.find(r => r.id === id);
      const guess = LIB.find(x => (rec.name || '').toLowerCase().startsWith(x.i.slice(0, 5)));
      console.warn(`    ${id}${guess ? `  — did you mean "${guess.i}" (${guess.n})?` : ''}`);
    }
    console.warn('  Rename the record file and its id/libraryRef to the library id.\n');
  }
}

main();
