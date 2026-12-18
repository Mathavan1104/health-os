/* ==========================================================================
   PROGRESSION — quests, XP, levels, streak protection
   ==========================================================================
   This is the behavioural layer, and it is built on one hard rule:

       EVERY REWARD IS ATTACHED TO A CORRECT ACTION, NEVER TO ENGAGEMENT.

   That rule is not squeamishness, it is the only version that works. The
   standard engagement playbook — unpredictable rewards, escalating streak
   pressure, loss-framed nagging — is genuinely effective at driving taps,
   and applied to a levothyroxine schedule it will eventually persuade
   somebody to take a dose they were told to hold, or to log one they did
   not take, because the number is watching. A medication tracker that
   people lie to is worse than no tracker: the interaction engine, the
   adherence figure and the biomarker correlations all silently become
   fiction, and the app's actual value evaporates.

   So the mechanics here are the real ones, with the pressure pointed at
   behaviour that is genuinely good for you:

   GOAL GRADIENT (Kivetz 2006). Effort accelerates near a goal, and progress
   you did not earn still accelerates it — the endowed-progress effect. New
   users start partway up level 1 rather than at zero.

   ZEIGARNIK. Unfinished work stays in memory. Partial progress is always
   shown as partial, never rounded to "not done".

   LOSS AVERSION (Kahneman/Tversky). Losing a 40-day streak hurts about
   twice as much as building it felt good. This is the strongest lever here
   and the most dangerous, so it is the most heavily fenced: streak freezes
   absorb ordinary misses, and a dose you deliberately HELD does not break
   anything at all. See heldOn().

   VARIABLE REWARD (Skinner) with a guaranteed floor. Closing a slot
   sometimes produces a field report; closing the DAY always does. The
   schedule is variable, but the payload is a real finding computed from
   your own data rather than confetti.

   PEAK-END (Kahneman). What you remember of a day is its peak and its end,
   so the last dose of the day is the loudest moment in the app.

   FRESH START (Dai/Milkman/Riis). Mondays, month starts and round-number
   days are when people actually begin things, so that is when the app asks.
   ========================================================================== */
import { S, save, today, addDays, active } from '../state/store.js';
import { dosesFor, taken, adherence } from './scheduling.js';
import { computeFlags, timingConflicts } from './interactions.js';
import { emit } from '../state/events.js';

/* ── store shape ──────────────────────────────────────────────────────────
   Kept in one namespace so an export/import round-trip carries progression
   with it, and so wiping it is a single delete. */
export function prog(){
  S.prog = S.prog || { xp: 0, seenLevel: 1, freezes: 1, lastSeen: null, quests: {}, reports: [], slotCloses: 0 };
  if (S.prog.xp == null) S.prog.xp = 0;
  return S.prog;
}
/* Deliberate endowed progress: a new account starts at 90 XP, not 0. The
   car-wash study is unambiguous — the group given two free stamps on a
   twelve-stamp card finished far more often than the group given a
   ten-stamp card, and the two are arithmetically identical. */
export const START_XP = 90;

/* ── levels ───────────────────────────────────────────────────────────────
   Thresholds grow super-linearly so early levels arrive within the first
   day or two (when the habit is fragile and needs feedback) and later ones
   take weeks (when the habit carries itself and needs a horizon). */
export function xpForLevel(n){ return Math.round(120 * Math.pow(n - 1, 1.55)); }
export function levelOf(xp){
  let n = 1;
  while (xpForLevel(n + 1) <= xp && n < 99) n++;
  return n;
}
export function levelState(){
  const p = prog();
  const xp = p.xp + START_XP;
  const lv = levelOf(xp);
  const cur = xpForLevel(lv), next = xpForLevel(lv + 1);
  return { lv, xp, into: xp - cur, need: next - cur, pct: Math.round((xp - cur) / (next - cur) * 100), next };
}

/* ── unlocks ──────────────────────────────────────────────────────────────
   Cosmetic only, and that is the point. The village is the thing you have
   built, and the endowment effect does the rest: people value what they
   assembled far above its objective worth (Norton's IKEA studies). A
   decoration cannot talk anybody into a dose, so it is a free lever. */
export const UNLOCKS = [
  { lv: 2,  k:'grove',    n:'Grove',            d:'More trees around the shore' },
  { lv: 3,  k:'windmill', n:'Windmill',         d:'A working mill on the north plot' },
  { lv: 4,  k:'fountain', n:'Fountain',         d:'A fountain in the square' },
  { lv: 5,  k:'banners',  n:'Hall banners',     d:'Banners hung on the town hall' },
  { lv: 6,  k:'dock',     n:'Dock',             d:'A jetty and a moored boat' },
  { lv: 8,  k:'garden',   n:'Herb garden',      d:'Planted beds beside the hall' },
  { lv: 10, k:'gold',     n:'Gilded hall',      d:'The hall roof turns to gold' },
  { lv: 14, k:'aurora',   n:'Aurora',           d:'Northern lights after dark' }
];
export function unlocked(k){ return levelState().lv >= (UNLOCKS.find(u => u.k === k) || { lv: 99 }).lv; }
export function nextUnlock(){ const lv = levelState().lv; return UNLOCKS.find(u => u.lv > lv) || null; }

/* ── XP ───────────────────────────────────────────────────────────────────
   Every entry is a behaviour with a real-world payoff. There is no XP for
   opening the app, for scrolling, or for streak length itself — rewarding
   presence rather than action is exactly how these systems go bad. */
export const XP = {
  dose: 10, slot: 15, day: 60, journal: 25, metric: 10,
  conflict: 80, lab: 40, cog: 50, schedule: 60
};
export function award(kind, n){
  const p = prog(), amt = (XP[kind] || 0) * (n || 1);
  if (!amt) return null;
  const before = levelState().lv;
  p.xp += amt; save();
  const after = levelState().lv;
  emit('XpAwarded', { kind, amt });
  return { amt, levelUp: after > before ? after : null };
}

/* ══════════════════════════════════════════════════════════════════════════
   HELD DOSES — the ethical load-bearing wall
   ══════════════════════════════════════════════════════════════════════════
   A dose you were told to stop taking, or stopped because it made you ill,
   is not a failure of adherence. If the streak punishes it, the app has
   handed you a reason to take a medicine against advice, or to lie to the
   log. Either outcome is worse than losing a number.

   So a held dose is removed from BOTH sides of the adherence ratio, and
   from the streak test. It is the medically correct definition anyway:
   adherence measures doses you were meant to take.
   ═══════════════════════════════════════════════════════════════════════ */
export const HOLD_REASONS = [
  { k:'clinician', n:'My clinician told me to hold it' },
  { k:'sideeffect', n:'Side effect — stopping for now' },
  { k:'ranout',    n:'Ran out / no supply' },
  { k:'notneeded', n:'Not needed today' }
];
export function heldOn(date){ return (S.holds && S.holds[date]) || {}; }
export function hold(date, key, reason){
  S.holds = S.holds || {};
  S.holds[date] = S.holds[date] || {};
  if (reason) S.holds[date][key] = reason; else delete S.holds[date][key];
  save();
  emit('DoseHeld', { date, key, reason });
}
/** Doses that actually counted toward today, i.e. excluding held ones. */
export function dueOn(date){
  const held = heldOn(date);
  return dosesFor(date).filter(d => (d.it.freq || {}).t !== 'prn' && !held[d.key]);
}
export function dayComplete(date){
  const due = dueOn(date);
  if (!due.length) return false;
  const t = taken(date);
  return due.every(d => t.includes(d.key));
}

/* ── streak, with freezes ─────────────────────────────────────────────────
   Duolingo did not invent the streak freeze for fun: an unbroken counter
   with no forgiveness has a cliff, and the day after the cliff is the day
   people quit. One freeze is consumed per missed day, earned back one per
   seven-day run, capped so it can never become a way to ignore the
   protocol indefinitely. */
export const MAX_FREEZES = 3;

/** Rolls the calendar forward once per launch. Any completed day between
 *  the last visit and today that was missed spends a freeze if one is
 *  available; the frozen dates are recorded so the streak walk is a pure
 *  function of stored state rather than of when you happened to open the
 *  app. Today is never frozen — it is not over yet. */
export function tickDay(){
  const p = prog();
  p.frozen = p.frozen || [];
  const last = p.lastSeen;
  p.lastSeen = today();
  if (!last || last === today()) { save(); return; }
  for (let i = 1; i < 40; i++){
    const d = addDays(today(), -i);
    if (d < last) break;
    if (d === today()) continue;
    if (!dueOn(d).length) continue;                     // nothing was scheduled
    if (dayComplete(d)) continue;
    if (p.frozen.includes(d)) continue;
    if ((p.freezes || 0) <= 0) break;                   // out of cover; the streak breaks here
    p.freezes--; p.frozen.push(d);
    emit('StreakFrozen', { date: d });
  }
  p.frozen = p.frozen.slice(-60);
  save();
}

export function streakState(){
  const p = prog();
  const frozen = p.frozen || [];
  const ok = d => dayComplete(d) || frozen.includes(d);
  let cur = dayComplete(today()) ? 1 : 0;
  for (let i = 1; i < 400; i++){
    const d = addDays(today(), -i);
    if (!dueOn(d).length) continue;                     // neutral day, not a break
    if (ok(d)) cur++; else break;
  }
  return {
    cur,
    freezes: Math.max(0, Math.min(MAX_FREEZES, p.freezes == null ? 1 : p.freezes)),
    atRisk: !dayComplete(today()) && dueOn(today()).length > 0,
    frozenRecently: frozen.filter(d => d >= addDays(today(), -7)).length
  };
}
/** Earned back one per seven-day run, capped. Called after a day closes. */
export function grantFreeze(){
  const p = prog(), st = streakState();
  if (st.cur && st.cur % 7 === 0 && (p.freezes || 0) < MAX_FREEZES){
    p.freezes = (p.freezes || 0) + 1; save();
    return true;
  }
  return false;
}

/* ══════════════════════════════════════════════════════════════════════════
   QUESTS
   Three a day, derived from the state the app is actually in rather than
   drawn from a bag. Deterministic per date: a board that reshuffles when
   you look at it teaches you that the board does not mean anything.
   ═══════════════════════════════════════════════════════════════════════ */
function metricsOn(d){ return (S.metrics && S.metrics[d]) || {}; }
function journalOn(d){
  const l = S.log[d] || {};
  return !!(l.notes || l.energy || l.mood || l.sleep || l.focus || l.digest);
}

export function quests(date){
  date = date || today();
  const due = dueOn(date), t = taken(date);
  const done = due.filter(d => t.includes(d.key)).length;
  const m = metricsOn(date);
  const conflicts = timingConflicts().filter(c => c.same);
  const flags = computeFlags();
  const out = [];

  /* 1 — the core loop. Always present, always first. */
  out.push({ k:'doses', n:'Collect every dose', d:'The whole protocol, logged',
    have: done, need: due.length || 1, xp: XP.day, ic:'checks',
    go: null, done: due.length > 0 && done === due.length });

  /* 2 — the investment step. Logging is what makes tomorrow's insight
     possible, which is the "investment" phase of the loop: the thing you do
     today that makes the app worth more to you tomorrow. */
  if (!journalOn(date))
    out.push({ k:'journal', n:'Rate today', d:'Five sliders. This is what the correlations are built from.',
      have:0, need:1, xp: XP.journal, ic:'pen', go:'log', done:false });
  else if (m.sleepH == null)
    out.push({ k:'sleep', n:'Log last night’s sleep', d:'The single strongest predictor in your data',
      have:0, need:1, xp: XP.metric, ic:'moon', go:'log', done:false });
  else if (m.deepWork == null)
    out.push({ k:'deep', n:'Log deep work hours', d:'The output side of the equation',
      have:0, need:1, xp: XP.metric, ic:'chart', go:'log', done:false });
  else
    out.push({ k:'journal', n:'Day logged', d:'Sleep, ratings and output all recorded',
      have:1, need:1, xp: XP.journal, ic:'pen', go:'log', done:true });

  /* 3 — the useful one. Priority order is genuine risk first: a same-slot
     absorption conflict is costing you part of a dose right now. */
  if (conflicts.length)
    out.push({ k:'fix', n:'Fix a timing conflict', d: conflicts[0].a + ' and ' + conflicts[0].b + ' are in the same slot',
      have:0, need:1, xp: XP.conflict, ic:'alert', go:'ix', done:false, fix:true });
  else if (!S.labs.length)
    out.push({ k:'lab', n:'Add one biomarker', d:'Nothing here can check itself against your blood without one',
      have:0, need:1, xp: XP.lab, ic:'drop', go:'labs', done:false });
  else if (!(S.cog || []).length)
    out.push({ k:'cog', n:'Run the cognitive battery', d:'Two minutes. Gives every later score something to sit against.',
      have:0, need:1, xp: XP.cog, ic:'target', go:'cog', done:false });
  else if (flags.length)
    out.push({ k:'review', n:'Read one interaction', d:'You have ' + flags.length + ' flagged pairs you have not opened',
      have:0, need:1, xp: XP.metric * 2, ic:'book', go:'ix', done:false });
  else
    out.push({ k:'explore', n:'Open one monograph', d:'Learn one thing about something you already take',
      have:0, need:1, xp: XP.metric * 2, ic:'book', go:'lib', done:false });

  return out;
}

/* ── fresh-start moments ──────────────────────────────────────────────────
   People start things at temporal landmarks, not on random Wednesdays.
   Surfacing the landmark is close to free and measurably raises the odds
   the thing gets started at all. */
export function freshStart(){
  const d = new Date(), dow = d.getDay(), dom = d.getDate();
  const days = Object.keys(S.log).length;
  if (dom === 1) return { t:'A new month', d:'Good moment to set one target and hold it for four weeks.' };
  if (dow === 1) return { t:'Monday', d:'The week is empty. What is the one thing worth changing in it?' };
  if (days && days % 100 === 0) return { t:days + ' days logged', d:'That is a real dataset now. Worth a look at what it says.' };
  return null;
}

/* ── field reports ────────────────────────────────────────────────────────
   The variable reward, with a real payload. Content comes from the user's
   own numbers, so the worst case is a boring true fact rather than a
   flashing box that meant nothing. Guaranteed at day close, chance-based on
   a slot close — variable ratio with a floor under it. */
export function fieldReport(){
  const out = [];
  const a30 = adherence(30), a7 = adherence(7);
  if (a7 && a30 && a7.pct - a30.pct >= 8)
    out.push({ t:'You are trending up', d:'Last 7 days at ' + a7.pct + '% against a 30-day average of ' + a30.pct + '%.' });
  if (a7 && a30 && a30.pct - a7.pct >= 8)
    out.push({ t:'This week slipped', d:'Last 7 days at ' + a7.pct + '% against ' + a30.pct + '% over 30. Worth a look at which slot.' });

  const pairs = [['sleepH', 'energy', 'sleep', 'energy'], ['sleepH', 'focus', 'sleep', 'focus'],
                 ['deepWork', 'mood', 'deep work', 'mood'], ['steps', 'energy', 'steps', 'energy']];
  for (const [mk, lk, mn, ln] of pairs){
    const xs = [], ys = [];
    for (let i = 0; i < 45; i++){
      const d = addDays(today(), -i);
      const x = metricsOn(d)[mk], y = (S.log[d] || {})[lk];
      if (x != null && y != null) { xs.push(x); ys.push(y); }
    }
    if (xs.length < 12) continue;
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0, dx = 0, dy = 0;
    xs.forEach((x, i) => { const a = x - mx, b = ys[i] - my; num += a * b; dx += a * a; dy += b * b; });
    const r = (dx && dy) ? num / Math.sqrt(dx * dy) : 0;
    if (Math.abs(r) >= 0.34)
      out.push({ t:'Your ' + mn + ' moves your ' + ln,
        d:'r = ' + r.toFixed(2) + ' across ' + xs.length + ' days. Correlation, not proof — but it is your own data.' });
  }

  const n = active().length;
  if (n >= 8) out.push({ t:'Your stack is ' + n + ' deep',
    d:'Past about eight, attributing any single effect to any single compound gets very hard. Worth pruning.' });

  const p = prog();
  const fresh = out.filter(o => !(p.reports || []).includes(o.t));
  const pick = (fresh.length ? fresh : out)[Math.floor(Math.random() * (fresh.length ? fresh.length : out.length))];
  if (!pick) return null;
  p.reports = [...((p.reports || []).slice(-9)), pick.t]; save();
  return pick;
}

/* ── the one thing to do right now ────────────────────────────────────────
   Implementation intentions (Gollwitzer) beat goal intentions by a wide
   margin: "I will take X at 07:30 in the kitchen" outperforms "I will be
   better about my supplements", and it is not close. The app knows the
   time, the slot and the conflicts, so it can state the intention for you
   instead of leaving you to form it. */
const MINS = t => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

export function nowAction(date){
  date = date || today();
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const t = taken(date), held = heldOn(date);
  const SL = ['am', 'mid', 'pre', 'pm', 'bed'];
  const rows = SL.map(k => {
    const at = MINS((S.slots || {})[k]);
    const all = dosesFor(date).filter(d => d.slot === k && !held[d.key]);
    const due = all.filter(d => !t.includes(d.key));
    return { k, at, all, due };
  }).filter(r => r.all.length && r.at != null);

  if (!rows.length) return null;
  /* The slot you are in, or the most recent one still owing, or the next
     one up. Overdue beats upcoming — an unfinished 07:30 at 11:00 is the
     thing that matters, not the 12:30 that has not happened yet. */
  const overdue = rows.filter(r => r.due.length && r.at <= now).sort((a, b) => b.at - a.at)[0];
  const upcoming = rows.filter(r => r.at > now).sort((a, b) => a.at - b.at)[0];
  const r = overdue || upcoming || rows.filter(r2 => r2.due.length)[0];
  if (!r) return { done: true };

  const late = r.at <= now ? Math.round((now - r.at) / 60) : 0;
  /* Conflicts that apply to THIS slot, phrased as an instruction rather
     than as a warning. "Separate by four hours" is a fact; "hold the
     magnesium until 11:30" is something you can do. */
  const names = r.due.map(d => d.it.name);
  /* One note per compound you need to HOLD, not one per rule that fired.
     The engine flags each blocker-sensitive pair separately, so magnesium
     against two thyroid medicines produced two near-identical sentences and
     the card read like a stutter. */
  const byBlocker = new Map();
  timingConflicts().filter(c => c.same && (names.includes(c.a) || names.includes(c.b)))
    .forEach(c => {
      const g = byBlocker.get(c.a) || { a: c.a, with: [] };
      if (!g.with.includes(c.b)) g.with.push(c.b);
      byBlocker.set(c.a, g);
    });
  const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
  const notes = [...byBlocker.values()].slice(0, 2).map(g => ({ a: g.a, b: g.with[0],
    msg: 'Take ' + g.a + ' at ' + fmtMins(r.at + 240) + ' instead — taken now, alongside ' +
         list(g.with) + ', most of that dose is not absorbed.' }));

  return { slot: r.k, at: r.at, atLabel: fmtMins(r.at), due: r.due, all: r.all,
    late, upcoming: r.at > now, notes, done: false };
}
export function fmtMins(m){
  m = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), x = m % 60;
  return String(h).padStart(2, '0') + ':' + String(x).padStart(2, '0');
}
