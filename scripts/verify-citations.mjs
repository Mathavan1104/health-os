#!/usr/bin/env node
/* ==========================================================================
   VERIFY CITATIONS
   Fetches EVERY reference URL in knowledge/compounds/*.json and reports
   which ones actually resolve. This is the anti-fabrication gate: a made-up
   citation is the single worst failure mode for a tool used to reason about
   real medication decisions, and a dead or invented URL is exactly what this
   catches.

   Deliberately programmatic rather than an LLM audit: it is exhaustive
   (every URL, not a sample), deterministic, repeatable, and free.

   What it CANNOT check is whether a live page actually supports the claim
   it is attached to — that still needs a human or a model reading it. So a
   PASS here means "this citation exists", not "this citation is apt".

   Usage:
     node scripts/verify-citations.mjs           # report only
     node scripts/verify-citations.mjs --fix     # also delete dead references
   ========================================================================== */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(__dirname, '..', 'knowledge', 'compounds');
const FIX = process.argv.includes('--fix');
const TIMEOUT_MS = 15000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Some publishers (Oxford Academic, ScienceDirect, Thieme) return 403 to
 *  non-browser agents even for pages that are perfectly real. Treat a 403 as
 *  INCONCLUSIVE rather than dead — deleting a valid citation because a
 *  publisher blocks bots would be a worse error than keeping it. */
/** Hosts whose bot-protection returns a MISLEADING status for automated
 *  requests. FDA in particular redirects blocked clients to
 *  /apology_objects/abuse-detection-apology.html which then answers 404 —
 *  so a naive check reports a perfectly live regulatory page as dead, and
 *  running --fix would DELETE a valid FDA citation. Any final URL matching
 *  these patterns is treated as inconclusive, never as dead. */
const BOT_WALL_PATTERNS = [
  /apology_objects/i,           // fda.gov abuse-detection redirect
  /\/errors?\/bot/i,
  /captcha/i,
  /access[-_]denied/i
];
function isBotWall(finalUrl){
  return !!finalUrl && BOT_WALL_PATTERNS.some(re => re.test(finalUrl));
}

function classify(status, finalUrl){
  if (isBotWall(finalUrl)) return 'blocked';
  if (status >= 200 && status < 300) return 'ok';
  if (status === 403 || status === 401 || status === 429) return 'blocked';
  if (status >= 300 && status < 400) return 'ok';
  return 'dead';
}

async function check(url){
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // HEAD first (cheap); some servers reject HEAD, so fall back to a ranged GET
    let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HealthOS-citation-check/1.0)' } });
    if (res.status === 405 || res.status === 501){
      res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HealthOS-citation-check/1.0)', Range: 'bytes=0-2048' } });
    }
    return { status: res.status, verdict: classify(res.status, res.url), finalUrl: res.url };
  } catch (e) {
    return { status: 0, verdict: e.name === 'AbortError' ? 'timeout' : 'dead', error: e.message };
  } finally { clearTimeout(timer); }
}

async function main(){
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json'));
  const totals = { ok: 0, blocked: 0, dead: 0, timeout: 0 };
  const problems = [];
  let withRefs = 0, withoutRefs = [];

  for (const file of files){
    const fp = path.join(DIR, file);
    const rec = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const refs = rec.references || [];
    if (!refs.length){ withoutRefs.push(rec.id); continue; }
    withRefs++;
    const keep = [];
    for (const ref of refs){
      const r = await check(ref.url);
      totals[r.verdict] = (totals[r.verdict] || 0) + 1;
      const line = `${rec.id.padEnd(10)} ${String(r.status).padEnd(4)} ${r.verdict.padEnd(8)} ${ref.url}`;
      if (r.verdict === 'ok') { console.log('  ok   ' + line); keep.push(ref); }
      else {
        console.log('  ' + (r.verdict === 'dead' ? 'DEAD ' : 'warn ') + line);
        problems.push({ id: rec.id, url: ref.url, title: ref.title, ...r });
        // only ever delete a genuinely dead link; blocked/timeout are kept
        if (!(FIX && r.verdict === 'dead')) keep.push(ref);
      }
      await sleep(120);
    }
    if (FIX && keep.length !== refs.length){
      rec.references = keep;
      if (!keep.length){
        rec.confidence = 'low';
        rec.evidence = rec.evidence || {};
        rec.evidence.human = (rec.evidence.human ? rec.evidence.human + ' ' : '') +
          '[Automated check: every cited source for this record failed to resolve and was removed. Treat this entry as unverified.]';
      }
      fs.writeFileSync(fp, JSON.stringify(rec, null, 2) + '\n');
    }
  }

  console.log('\n─── summary ───');
  console.log(`records with references : ${withRefs}`);
  console.log(`records with none       : ${withoutRefs.length}${withoutRefs.length ? ' (' + withoutRefs.join(', ') + ')' : ''}`);
  console.log(`URLs ok                 : ${totals.ok || 0}`);
  console.log(`URLs blocked by publisher (kept, inconclusive) : ${totals.blocked || 0}`);
  console.log(`URLs timed out (kept)   : ${totals.timeout || 0}`);
  console.log(`URLs DEAD               : ${totals.dead || 0}${FIX ? ' (removed)' : ' (run with --fix to remove)'}`);
  if (problems.length){
    console.log('\nProblem URLs:');
    for (const p of problems) console.log(`  [${p.verdict}] ${p.id}: ${p.url}`);
  }
  console.log('\nNote: a passing URL proves the page EXISTS, not that it supports the claim it is attached to.');
}

main().catch(e => { console.error(e); process.exit(1); });
