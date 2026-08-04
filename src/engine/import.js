/* ==========================================================================
   WEARABLE & LAB CSV IMPORT
   The single biggest practical bottleneck in this app is that every engine
   (energy model, causal inference, hypothesis testing) is starved unless
   you type sleep/HRV/etc in by hand every day. This is a generic CSV
   importer with fuzzy column-name suggestions — not a hardcoded parser for
   one vendor's export format. Wearable export schemas vary by device, app
   version and export method, and guessing at an exact, unverified column
   layout for a specific product would be worse than not having a preset at
   all. Instead: parse any CSV, suggest a mapping from header text, let the
   user confirm or fix it, then feed the results through the same
   MetricRecorded / LabRecorded event pipeline manual entry already uses.
   ========================================================================== */
import { S, save, uid } from '../state/store.js';
import { setMet } from './goal-layer.js';
import { emit } from '../state/events.js';

/** Minimal RFC4180-ish CSV parser: quoted fields, embedded commas/quotes/
 *  newlines, CRLF or LF. Good enough for wearable/spreadsheet exports
 *  without pulling in a dependency for one feature. */
export function parseCSV(text){
  const rows = []; let row = [], field = '', inQuotes = false;
  const s = text.replace(/^﻿/, ''); // strip BOM if present
  for (let i = 0; i < s.length; i++){
    const c = s[i], next = s[i + 1];
    if (inQuotes){
      if (c === '"' && next === '"'){ field += '"'; i++; }
      else if (c === '"'){ inQuotes = false; }
      else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ','){ row.push(field); field = ''; }
      else if (c === '\r'){ /* skip, \n handles the break */ }
      else if (c === '\n'){ row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length){ row.push(field); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every(c => c === '')) rows.pop();
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map(h => h.trim());
  const body = rows.slice(1).map(r => {
    const o = {}; headers.forEach((h, i) => o[h] = (r[i] ?? '').trim()); return o;
  });
  return { headers, rows: body };
}

/** Normalise a header for fuzzy comparison: lowercase, strip everything
 *  that isn't a letter or digit. "Average HRV", "average_hrv" and
 *  "AverageHrv" all collapse to "averagehrv". */
function norm(s){ return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

/** Synonyms observed across common wearable/health export tools (Oura,
 *  Apple Health exporters, Garmin, Whoop, manual spreadsheets). This is a
 *  fuzzy suggestion, not a claim that any one vendor uses these exact
 *  strings — the user always sees and can correct the mapping before
 *  anything is imported. */
const METRIC_SYNONYMS = {
  sleepH: ['sleepduration', 'totalsleepduration', 'timeasleep', 'asleep', 'sleephours', 'sleeph', 'sleep'],
  hrv: ['hrv', 'averagehrv', 'heartratevariability', 'hrvrmssd', 'rmssd', 'avghrv'],
  rhr: ['restingheartrate', 'rhr', 'restingheartratebpm', 'lowestheartrate', 'restinghr'],
  vo2: ['vo2max', 'vo2', 'cardiofitness', 'vo2maxmlkgmin'],
  weight: ['weight', 'bodyweight', 'weightkg', 'weightlbs', 'mass'],
  bodyfat: ['bodyfat', 'bodyfatpercentage', 'bodyfatpct', 'fatpercentage'],
  trainMin: ['trainingminutes', 'exerciseminutes', 'activeminutes', 'workoutduration', 'trainmin'],
  trainRPE: ['rpe', 'sessionrpe', 'perceivedexertion', 'trainingload'],
  steps: ['steps', 'stepcount', 'dailysteps'],
  deepWork: ['deepwork', 'deepworkhours', 'focustime'],
  meetings: ['meetings', 'meetinghours'],
  revenue: ['revenue', 'dailyrevenue'],
  caffLast: ['caffeinecutoff', 'lastcaffeine'],
  alcohol: ['alcohol', 'alcoholunits', 'drinks'],
  sunlight: ['morninglight', 'sunlight', 'lightexposure'],
  stress: ['stress', 'stressload', 'stresslevel', 'dailystress']
};
const DATE_SYNONYMS = ['date', 'day', 'datetime', 'timestamp', 'startdate'];
const LAB_MARKER_SYNONYMS = ['marker', 'test', 'testname', 'biomarker', 'name'];
const LAB_VALUE_SYNONYMS = ['value', 'result', 'reading'];
const LAB_UNIT_SYNONYMS = ['unit', 'units', 'uom'];

function bestMatch(header, dict){
  const h = norm(header);
  if (!h) return null;
  for (const [key, syns] of Object.entries(dict)){
    if (syns.some(s => s === h)) return key;
  }
  // loose containment as a fallback — "avg_hrv_ms" still finds "hrv"
  for (const [key, syns] of Object.entries(dict)){
    if (syns.some(s => h.includes(s) || s.includes(h))) return key;
  }
  return null;
}

/** For a metrics CSV (one row per day, many metric columns): guess which
 *  column is the date and which metric each other column maps to (or null
 *  if nothing matches — left for the user to set manually or ignore). */
export function suggestMetricMapping(headers){
  const dateCol = headers.find(h => DATE_SYNONYMS.includes(norm(h))) || headers[0];
  const map = {};
  for (const h of headers){
    if (h === dateCol) continue;
    map[h] = bestMatch(h, METRIC_SYNONYMS);
  }
  return { dateCol, map };
}

/** For a labs CSV (one row per result): guess the date/marker/value/unit
 *  columns. */
export function suggestLabMapping(headers){
  const find = syns => headers.find(h => syns.includes(norm(h))) || null;
  return {
    dateCol: find(DATE_SYNONYMS) || headers[0],
    markerCol: find(LAB_MARKER_SYNONYMS),
    valueCol: find(LAB_VALUE_SYNONYMS),
    unitCol: find(LAB_UNIT_SYNONYMS)
  };
}

/** Loose date parser covering the formats CSV exports commonly use:
 *  ISO (2026-08-04, with optional time), and slash-separated M/D/Y or
 *  D/M/Y (assumed M/D/Y — US wearable exports are the common case; the
 *  preview table lets the user catch a misparse before importing). */
export function parseLooseDate(s){
  s = String(s || '').trim(); if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${String(+m[1]).padStart(2, '0')}-${String(+m[2]).padStart(2, '0')}`;
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return null;
}

/** Sleep is the one metric commonly exported in minutes rather than the
 *  hours this app stores it in. Heuristic, not a vendor-specific rule:
 *  anything averaging over 20 for a "sleep" column is almost certainly
 *  minutes, since nobody sleeps 20+ hours a night. */
function coerceValue(key, raw){
  const v = parseFloat(String(raw).replace(/[^0-9.\-]/g, ''));
  if (isNaN(v)) return null;
  if (key === 'sleepH' && v > 20) return Math.round((v / 60) * 100) / 100;
  return v;
}

/** Applies a confirmed mapping to parsed CSV rows and writes every cell
 *  through setMet() — the same function manual entry in the Journal uses,
 *  so it emits the identical MetricRecorded events the causal/hypothesis
 *  engines already consume. Returns a summary rather than throwing, so
 *  partial success (some rows unparseable) is visible, not silent. */
export function importMetrics(rows, dateCol, mapping){
  let imported = 0, skippedDates = 0, skippedValues = 0;
  const dates = new Set(), warnings = [];
  for (const row of rows){
    const date = parseLooseDate(row[dateCol]);
    if (!date){ skippedDates++; continue; }
    let any = false;
    for (const [col, key] of Object.entries(mapping)){
      if (!key) continue;
      const v = coerceValue(key, row[col]);
      if (v == null){ if (row[col]) skippedValues++; continue; }
      setMet(date, key, v); any = true;
    }
    if (any){ imported++; dates.add(date); }
  }
  if (skippedDates) warnings.push(skippedDates + ' row(s) had a date I could not parse.');
  if (skippedValues) warnings.push(skippedValues + ' cell(s) had a value I could not parse as a number.');
  return { imported, days: dates.size, warnings };
}

/** Same idea for lab results — writes through the same push-to-S.labs +
 *  LabRecorded path openLab()/saveLab() already use for manual entry. */
export function importLabs(rows, cols){
  const { dateCol, markerCol, valueCol, unitCol } = cols;
  let imported = 0; const warnings = [];
  if (!markerCol || !valueCol){ warnings.push('Marker and value columns must both be set.'); return { imported: 0, warnings }; }
  for (const row of rows){
    const date = parseLooseDate(row[dateCol]) || null;
    const marker = (row[markerCol] || '').trim();
    const value = (row[valueCol] || '').trim();
    if (!date || !marker || !value) continue;
    const rec = { id: uid(), date, marker, value, unit: unitCol ? (row[unitCol] || '').trim() : '', note: 'Imported from CSV' };
    S.labs.push(rec);
    emit('LabRecorded', rec);
    imported++;
  }
  save();
  return { imported, warnings };
}
