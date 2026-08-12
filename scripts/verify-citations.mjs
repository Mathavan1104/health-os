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

/* ── topic match ────────────────────────────────────────────────────────
   A 200 proves a page EXISTS. It does not prove the page is the one being
   cited, and those are very different things when identifiers are written
   from memory: a plausible-looking NCBI Bookshelf id or PMID resolves
   perfectly well to somebody else's paper. Three citations in this corpus
   were caught that way — an id cited for Rhodiola resolved to a monograph
   on corticosteroids, one cited for Bacopa to an atlas of health care, and
   a PMID cited for the citicoline stroke trial to a melanoma paper. Every
   one returned 200 and passed the old check.

   So: fetch the title and require the compound to be named in it. This is
   deliberately a WEAK signal reported as "suspect" rather than "dead" —
   a legitimate source can carry a title that never names the compound
   (a class review, a guideline). It flags for human judgement instead of
   deleting, which matters because --fix removes what it condemns. */
/* Stopwords that would match almost any page and so carry no signal. */
const TERM_NOISE = new Set(['acid', 'solution', 'high', 'dose', 'strong', 'extract',
  'aqueous', 'oral', 'vitamin', 'complex', 'form', 'salt', 'plus', 'with']);

function topicTerms(rec){
  const terms = [rec.name, ...(rec.aliases || [])]
    .filter(Boolean)
    /* Every word, not just the first. Taking only the leading token missed
       the distinctive word whenever it was not in front: "Lugol's iodine
       (high-dose)" yielded "lugol" but never "iodine", so two perfectly
       on-topic papers titled "Iodine-induced thyroid dysfunction" were
       flagged suspect. Splitting on all separators fixes that class of
       false positive. */
    .flatMap(t => [t, ...t.split(/[\s(),/+'-]+/)])
    .map(t => t.toLowerCase().trim())
    .filter(t => t.length >= 4 && !TERM_NOISE.has(t));   // drop "Gly", "Mg", and generic words
  return [...new Set(terms)];
}

/* Titles carrying a bot challenge are not evidence about the topic either
   way — they mean the page was never seen. Treated as inconclusive, the
   same as an HTTP-level block. */
const CHALLENGE_TITLE = /recaptcha|checking your browser|just a moment|are you a robot|access denied|attention required|client challenge/i;

/**
 * Weak topic check against the title AND the fetched body excerpt.
 *
 * Title alone is too strict. Papers name compounds formally while records
 * name them colloquially — "CoQ10" vs "coenzyme Q10", "NSAIDs" vs
 * "Nonsteroidal Anti-Inflammatory Drugs", "9-ME-BC" vs
 * "9-methyl-beta-carboline" — and every one of those reads as off-topic on
 * a title match. Running it title-only produced 16 false positives against
 * 2 real problems, which is a ratio that trains you to ignore the warning.
 *
 * Searching the body excerpt as well fixes that without weakening the
 * signal that matters: a monograph on corticosteroids does not mention
 * rhodiola anywhere, and an atlas of health care does not mention bacopa.
 * Genuinely wrong pages stay caught; formal-nomenclature matches clear.
 */
function topicMatches(title, body, terms){
  if (title && CHALLENGE_TITLE.test(title)) return null;   // bot wall — page never seen
  const hay = ((title || '') + ' ' + (body || '')).toLowerCase();
  if (!hay.trim()) return null;                            // nothing recovered — unknown
  // Singular stem so "Benzodiazepines" still matches "benzodiazepine drug class".
  return terms.some(term => {
    const stem = term.replace(/s$/, '');
    return hay.includes(term) || (stem.length >= 5 && hay.includes(stem));
  });
}

async function check(url, terms){
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const UA = 'Mozilla/5.0 (compatible; HealthOS-citation-check/1.0)';
  try {
    /* GET rather than HEAD now: the topic check needs the <title>, and a
       HEAD response has no body to read it from. Range-limited so this
       stays nearly as cheap as the HEAD it replaces. */
    const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal,
      headers: { 'User-Agent': UA, Range: 'bytes=0-32768' } });
    const verdict = classify(res.status, res.url);
    let title = null, topic = null;
    if (verdict === 'ok'){
      /* PDFs are exempt from the topic check, not failed by it. A PDF has no
         <title> and its text is inside a compressed stream, so the compound
         name is unfindable in the raw bytes — every FDA label in the corpus
         got flagged off-topic on the first run for that reason alone, which
         is 14 false positives from one unhandled content type. Unknown is
         the honest verdict; parsing PDFs is not worth a dependency here. */
      const ctype = res.headers.get('content-type') || '';
      if (/pdf/i.test(ctype) || /\.pdf($|\?)/i.test(url)){
        topic = null;
      } else {
        const html = await res.text().catch(() => '');
        title = (html.match(/<title[^>]*>([^<]{0,200})/i) || [, ''])[1].replace(/\s+/g, ' ').trim() || null;
        // Strip tags so a compound name inside markup still counts as a mention,
        // and so attribute noise (urls, class names) does not create false hits.
        const body = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
        topic = topicMatches(title, body, terms);
      }
    }
    return { status: res.status, verdict, finalUrl: res.url, title, topic };
  } catch (e) {
    return { status: 0, verdict: e.name === 'AbortError' ? 'timeout' : 'dead', error: e.message };
  } finally { clearTimeout(timer); }
}

async function main(){
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json'));
  const totals = { ok: 0, blocked: 0, dead: 0, timeout: 0 };
  const problems = [];
  const suspects = [];
  let withRefs = 0, withoutRefs = [];

  for (const file of files){
    const fp = path.join(DIR, file);
    const rec = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const refs = rec.references || [];
    if (!refs.length){ withoutRefs.push(rec.id); continue; }
    withRefs++;
    const keep = [];
    for (const ref of refs){
      const r = await check(ref.url, topicTerms(rec));
      totals[r.verdict] = (totals[r.verdict] || 0) + 1;
      const line = `${rec.id.padEnd(10)} ${String(r.status).padEnd(4)} ${r.verdict.padEnd(8)} ${ref.url}`;
      if (r.verdict === 'ok') {
        if (r.topic === false){
          // Resolves fine, but the page is about something else entirely.
          suspects.push({ id: rec.id, url: ref.url, title: r.title });
          console.log('  SUSPECT ' + line);
          console.log('           page title: ' + r.title);
          console.log('           (compound is not named in the title or the first 32KB of the page)');
        } else {
          console.log('  ok   ' + line);
        }
        keep.push(ref);   // never auto-remove on a weak signal
      }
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
  console.log(`URLs resolving off-topic: ${suspects.length}${suspects.length ? ' (SUSPECT — check by hand; never auto-removed)' : ''}`);
  if (suspects.length){
    console.log('\nSuspect URLs — these resolve, but the page title never names the compound.');
    console.log('A wrong-but-valid identifier looks exactly like this, so check each one:');
    for (const s of suspects){
      console.log(`  ${s.id.padEnd(10)} ${s.url}`);
      console.log(`             -> ${s.title}`);
    }
  }
  if (problems.length){
    console.log('\nProblem URLs:');
    for (const p of problems) console.log(`  [${p.verdict}] ${p.id}: ${p.url}`);
  }
  console.log('\nNote: a passing URL proves the page EXISTS, not that it supports the claim it is attached to.');
}

main().catch(e => { console.error(e); process.exit(1); });
