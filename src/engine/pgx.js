/* ==========================================================================
   PHARMACOGENOMIC PROFILE
   Self-reported metaboliser status for the CYP enzymes already tagged
   throughout the library (cyp2d6_sub, cyp2c19_sub, ...). This engine makes
   no new pharmacological claims of its own — it only surfaces the existing,
   already-reviewed monograph text more prominently when your declared
   status makes a mechanism-tagged compound personally relevant. Nothing
   here estimates a dose or predicts an effect size; that is a prescriber
   or pharmacist conversation, informed by an actual genetic test.
   ========================================================================== */
import { S, save, active, libOf } from '../state/store.js';
import { TAGDEF } from '../data/library.js';
import { tagsOf } from './interactions.js';

export const PGX_ENZYMES = [
  { k: 'cyp2d6', n: 'CYP2D6', tag: 'cyp2d6_sub',
    d: 'Activates or clears roughly a quarter of prescription drugs, including codeine, tramadol, tamoxifen, many antidepressants and several beta blockers. The most clinically actionable of the five — CPIC has published dosing guidance for several CYP2D6-dependent drugs.' },
  { k: 'cyp2c19', n: 'CYP2C19', tag: 'cyp2c19_sub',
    d: 'Activates clopidogrel and clears several PPIs, some antidepressants and diazepam. A documented poor metaboliser plus clopidogrel is one of the few PGx findings with a clear, guideline-backed clinical action (switch antiplatelet).' },
  { k: 'cyp2c9', n: 'CYP2C9', tag: 'cyp2c9_sub',
    d: 'Clears warfarin, phenytoin, several NSAIDs and sulfonylureas — all narrow-margin drugs where slower clearance has a visible, measurable consequence (INR, glucose, drug level).' },
  { k: 'cyp3a4', n: 'CYP3A4', tag: 'cyp3a4_sub',
    d: 'Clears roughly half of all prescription drugs by volume. Germline variation matters less here than for CYP2D6/2C19 — diet, other drugs and induction/inhibition usually dominate — but some variants are described in the literature.' },
  { k: 'cyp2c8', n: 'CYP2C8', tag: 'cyp2c8_sub',
    d: 'Clears some statins, thiazolidinediones and repaglinide. Less commonly tested clinically than the other four.' },
  { k: 'cyp1a2', n: 'CYP1A2', tag: 'cyp1a2_sub',
    d: 'Clears caffeine and a handful of antipsychotics and antidepressants. Smoking is a far bigger driver of CYP1A2 activity than genotype for most people.' }
];

export const PGX_STATUS = [
  { k: 'unknown', n: 'Not recorded' },
  { k: 'poor', n: 'Poor metaboliser' },
  { k: 'intermediate', n: 'Intermediate metaboliser' },
  { k: 'normal', n: 'Normal metaboliser' },
  { k: 'rapid', n: 'Rapid metaboliser' },
  { k: 'ultrarapid', n: 'Ultrarapid metaboliser' }
];

export function pgxProfile(){
  S.profile.pgx = S.profile.pgx || {};
  return S.profile.pgx;
}
export function setPgx(enzyme, status){
  pgxProfile()[enzyme] = status; save();
}
function isDeclared(status){ return status && status !== 'unknown' && status !== 'normal'; }

/** Which of this compound's recorded mechanisms line up with an enzyme you
 *  have declared a non-normal status for. Returns [] for everyone who
 *  hasn't filled in a profile — this is opt-in and additive, never a
 *  replacement for the existing tag-based screening. */
export function pgxRelevant(compoundOrTags){
  const tags = Array.isArray(compoundOrTags) ? compoundOrTags : tagsOf(compoundOrTags);
  const profile = pgxProfile();
  const out = [];
  for (const e of PGX_ENZYMES){
    const status = profile[e.k];
    if (!tags.includes(e.tag) || !isDeclared(status)) continue;
    out.push({ enzyme: e.n, key: e.k, status, statusLabel: (PGX_STATUS.find(s => s.k === status) || {}).n || status, tagLabel: TAGDEF[e.tag], detail: e.d });
  }
  return out;
}

/** Same idea, run across the whole active stack — used for the Settings
 *  summary and for a stack-level advisory alongside the existing
 *  mechanism-tag interaction flags. */
export function pgxStackReport(){
  const profile = pgxProfile();
  const declared = PGX_ENZYMES.filter(e => isDeclared(profile[e.k]));
  if (!declared.length) return { declared: [], items: [] };
  const items = [];
  for (const it of active()){
    const rel = pgxRelevant(it);
    if (rel.length) items.push({ item: it, lib: it.ref ? libOf(it.ref) : null, matches: rel });
  }
  return { declared, items };
}
