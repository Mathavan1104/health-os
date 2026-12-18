/* ==========================================================================
   CELEBRATE — the peak and the end
   ==========================================================================
   Kahneman's peak-end rule: what somebody remembers of an experience is not
   its average but its most intense moment and its last moment. Almost every
   habit app spends its whole animation budget on the average — a little
   check mark, sixty times a day — and nothing at all on the end. So the
   loudest thing in this app is the moment the last dose of the day lands,
   because that is the memory the next day gets built on.

   Four moments, in ascending order of noise:

     report   a real finding from your own data, sometimes, on a slot close
     unlock   a new piece of the island, on a level-up that crosses one
     levelup  the number goes up
     dayclose the day is finished — the loudest thing here

   All of it is skippable, none of it blocks input for more than a beat, and
   under prefers-reduced-motion every one degrades to a plain panel.
   ========================================================================== */
import { $ } from '../state/store.js';
import { ico } from './icons.js';

const RM = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ── confetti ─────────────────────────────────────────────────────────────
   Deliberately physical: gravity, drag, spin and a spread of shapes. Evenly
   spaced identical squares falling at one speed reads as a loading bar. */
export function confetti(n){
  if (RM()) return;
  const host = document.createElement('div');
  host.className = 'confetti';
  const cols = ['#ffd76e', '#f5a623', '#8ede5c', '#6cc6f5', '#ff8a6b', '#c79bf0', '#fff3cf'];
  let html = '';
  for (let i = 0; i < (n || 90); i++){
    const c = cols[i % cols.length];
    const x = (Math.random() * 100).toFixed(1);
    const dur = (1.6 + Math.random() * 1.5).toFixed(2);
    const delay = (Math.random() * 0.45).toFixed(2);
    const w = (5 + Math.random() * 7).toFixed(0);
    const h = (7 + Math.random() * 10).toFixed(0);
    const rot = (Math.random() * 720 - 360).toFixed(0);
    const drift = (Math.random() * 160 - 80).toFixed(0);
    html += `<i style="left:${x}%;--dur:${dur}s;--dl:${delay}s;--w:${w}px;--h:${h}px;--r:${rot}deg;--dx:${drift}px;background:${c};border-radius:${i % 3 ? '2px' : '50%'}"></i>`;
  }
  host.innerHTML = html;
  document.body.appendChild(host);
  setTimeout(() => host.remove(), 3600);
}

function shell(cls, inner, ttl){
  document.querySelectorAll('.cele').forEach(e => e.remove());
  const el = document.createElement('div');
  el.className = 'cele ' + cls;
  el.innerHTML = `<div class="cele-card">${inner}</div>`;
  document.body.appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-x]')) close(); });
  if (ttl) setTimeout(close, ttl);
  return { el, close };
}

/* ── the end of the day ───────────────────────────────────────────────────
   The one unambiguously good moment the app has. It gets everything. */
export function dayClose(info){
  confetti(140);
  const rows = [
    ['checks', 'Protocol', info.doses + ' of ' + info.doses + ' collected'],
    ['sparkles', 'Streak', info.streak + ' day' + (info.streak === 1 ? '' : 's') + (info.freezeEarned ? ' · +1 streak freeze' : '')],
    ['zap', 'Earned', '+' + info.xp + ' XP']
  ];
  shell('big', `
    <div class="cele-burst">${ico('checks')}</div>
    <h3>Day closed</h3>
    <p class="cele-sub">Every dose you were meant to take today is logged.</p>
    <div class="cele-rows">${rows.map(([i, k, v]) =>
      `<div class="cele-row">${ico(i)}<span>${k}</span><b>${v}</b></div>`).join('')}</div>
    ${info.report ? `<div class="cele-report"><span class="cele-tag">FIELD REPORT</span>
       <b>${info.report.t}</b><span>${info.report.d}</span></div>` : ''}
    <button class="gbtn green cele-x" data-x="1">Good</button>`);
}

/* ── level up ─────────────────────────────────────────────────────────── */
export function levelUp(lv, unlock){
  confetti(90);
  shell('big', `
    <div class="cele-burst gold">${lv}</div>
    <h3>Level ${lv}</h3>
    <p class="cele-sub">${unlock ? 'Something new on the island.' : 'The island grows.'}</p>
    ${unlock ? `<div class="cele-unlock">${ico('sparkles')}<div><b>${unlock.n}</b><span>${unlock.d}</span></div></div>` : ''}
    <button class="gbtn green cele-x" data-x="1">Nice</button>`);
}

/* ── field report ─────────────────────────────────────────────────────────
   The variable reward. Small, non-blocking, and it always says something
   true — the whole point of tying the payload to real data is that the
   worst case is a dull fact rather than a hollow flourish. */
export function report(r){
  if (!r) return;
  const { el, close } = shell('toastish', `
    <span class="cele-tag">FIELD REPORT</span>
    <b>${r.t}</b><span class="cele-rd">${r.d}</span>
    <button class="cele-close" data-x="1" aria-label="Dismiss">${ico('x')}</button>`, 9000);
  requestAnimationFrame(() => el.classList.add('in'));
  return close;
}

/* A small floating "+N XP" at the point of action. The feedback has to
   arrive where the eye already is, not in a corner it has to hunt for. */
export function xpPop(x, y, amt){
  if (RM()) return;
  const e = document.createElement('span');
  e.className = 'xpPop';
  e.textContent = '+' + amt + ' XP';
  e.style.left = x + 'px'; e.style.top = y + 'px';
  e.addEventListener('animationend', () => e.remove(), { once: true });
  document.body.appendChild(e);
}
