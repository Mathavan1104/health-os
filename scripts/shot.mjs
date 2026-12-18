#!/usr/bin/env node
/* Screenshot harness: seeds a realistic stack into localStorage, then shoots
   the given views from dist/index.html. Usage:
     node scripts/shot.mjs out-prefix view1 view2 ...            (1440x1000)
     VP=390x844 node scripts/shot.mjs m- today                   (mobile)
     FULL=1 node scripts/shot.mjs full- today                    (full page) */
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'shots');
fs.mkdirSync(OUT, { recursive: true });

const prefix = process.argv[2] || 'v-';
const views = process.argv.slice(3);
const [W, H] = (process.env.VP || '1440x1000').split('x').map(Number);
const FULL = !!process.env.FULL;

const KEY = 'healthos.v1';
const today = new Date();
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addD = n => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };

const items = [
  ['levo', 'Levothyroxine', 'thyroid', '100 mcg', ['am']],
  ['liothy', 'Liothyronine', 'thyroid', '5 mcg', ['am', 'mid']],
  ['modaf', 'Modafinil', 'nootropic', '100 mg', ['am']],
  ['creat', 'Creatine', 'aminoacid', '5 g', ['pre']],
  ['vitd', 'Vitamin D3', 'vitamin', '4000 IU', ['am']],
  ['vitk2', 'Vitamin K2', 'vitamin', '200 mcg', ['am']],
  ['mggly', 'Magnesium Glycinate', 'mineral', '400 mg', ['am']],
  ['taurine', 'Taurine', 'aminoacid', '2 g', ['pre']],
  ['zincarn', 'Zinc L-Carnosine', 'mineral', '75 mg', ['pm']],
  ['agpc', 'Alpha-GPC', 'nootropic', '300 mg', ['am']]
];

const stack = items.map((x, n) => ({
  id: 'seed' + n, ref: x[0], name: x[1], cat: x[2], dose: x[3], food: '',
  slots: x[4], freq: { t: 'daily' }, start: addD(-120), note: '', cost: String(8 + n * 3),
  tags: [], archived: false
}));

const log = {}, metrics = {};
const r5 = () => 3 + Math.round(Math.random() * 2);
for (let d = 60; d >= 0; d--) {
  const day = addD(-d);
  const taken = [];
  // today is deliberately left partly uncollected so the village has doses due
  stack.forEach(it => it.slots.forEach(s => {
    const p = d === 0 ? 0.62 : 0.18;
    if (Math.random() > p) taken.push(it.id + '|' + s);
  }));
  log[day] = { taken, energy: r5(), mood: r5(), sleep: r5(), focus: r5(), digest: r5(), notes: '' };
  metrics[day] = {
    sleepH: +(6.4 + Math.random() * 2).toFixed(2), deepWork: +(2 + Math.random() * 3).toFixed(2),
    steps: 6000 + Math.round(Math.random() * 6000), hrv: 45 + Math.round(Math.random() * 30),
    rhr: 52 + Math.round(Math.random() * 10), trainMin: Math.round(Math.random() * 70),
    trainRPE: 4 + Math.round(Math.random() * 4), vo2: 48, weight: 74
  };
}

const seed = {
  v: 1, stack, log, metrics,
  labs: [
    { id: 'l1', date: addD(-90), marker: 'tsh', val: 3.4, unit: 'mIU/L' },
    { id: 'l2', date: addD(-20), marker: 'tsh', val: 1.6, unit: 'mIU/L' },
    { id: 'l3', date: addD(-90), marker: 'ft4', val: 12, unit: 'pmol/L' },
    { id: 'l4', date: addD(-20), marker: 'ft4', val: 16, unit: 'pmol/L' },
    { id: 'l5', date: addD(-20), marker: 'vitd', val: 78, unit: 'nmol/L' }
  ],
  profile: { name: 'Mathavan', note: '', dob: '1998-04-02', sex: 'm', theme: 'clash' },
  slots: { am: '07:30', mid: '12:30', pre: '16:30', pm: '18:30', bed: '22:30', prn: '' },
  seen: { welcome: 1 }
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const url = 'file://' + path.join(ROOT, 'dist', 'index.html');
await page.addInitScript(([k, v]) => { localStorage.setItem(k, v); }, [KEY, JSON.stringify(seed)]);
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(2200);

if (process.env.HOUR) { await page.evaluate(h => { window.__todHour = +h; window.render(); }, process.env.HOUR); await page.waitForTimeout(900); }

if (process.env.EVAL) { await page.evaluate(x => eval(x), process.env.EVAL); await page.waitForTimeout(+(process.env.CLICKWAIT || 900)); }

if (process.env.CLICK) {
  if (process.env.DEBUG) console.log('before', await page.evaluate(() => {
    const d = window.UI.viewDate; return JSON.stringify({ pend: document.querySelectorAll('.vCollectAll').length,
      txt: (document.querySelector('.vCollectAll')||{}).textContent }); }));
  await page.click(process.env.CLICK).catch(e => console.log('click miss', e.message));
  await page.waitForTimeout(+(process.env.CLICKWAIT || 1400));
  if (process.env.DEBUG) console.log('after', await page.evaluate(() => {
    const S = window.S, d = window.UI.viewDate, l = S.log[d] || {};
    const due = window.dosesFor ? window.dosesFor(d) : [];
    return JSON.stringify({ taken: (l.taken||[]).length, due: due.length,
      cele: [...document.querySelectorAll('.cele')].map(e=>e.className) }); }));
}

for (const v of views) {
  if (!process.env.NOGO) await page.evaluate(name => { if (window.go) window.go(name); }, v);
  await page.waitForTimeout(+(process.env.WAIT || 1400));
  await page.screenshot({ path: path.join(OUT, prefix + v + '.png'), fullPage: FULL });
  console.log('shot', prefix + v + '.png');
}
if (errs.length) { console.log('\n--- PAGE ERRORS ---'); [...new Set(errs)].slice(0, 25).forEach(e => console.log(e)); }
await browser.close();
