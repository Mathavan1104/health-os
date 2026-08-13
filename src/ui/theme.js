/* ==========================================================================
   THEME
   ========================================================================== */
import { S, $, save } from '../state/store.js';
import { ico } from './icons.js';
import { render } from './views/today.js';
import { syncClashFx } from './clash-fx.js';

/** Theme order for the cycle. `clash` is the default look; dark and light
 *  are the original clinical themes and remain fully intact — the redesign
 *  is a theme, not a rewrite, so reverting is one click rather than a
 *  revert commit. */
export const THEMES = ['clash', 'dark', 'light'];
const THEME_ICON = { clash: 'sparkles', dark: 'moon', light: 'sun' };

export function setTheme(t){
  if (!THEMES.includes(t)) t = THEMES[0];
  document.documentElement.setAttribute('data-theme',t);
  S.profile.theme=t; save();
  const b=$('#themeBtn');
  if(b){ b.innerHTML=ico(THEME_ICON[t]); b.title='Theme: '+t+' — click to cycle'; }
  /* Build or tear down the clash world layer to match. Doing it here
     rather than in the caller means every route into a theme change —
     the cycle button, boot, a restored profile — stays in sync. */
  syncClashFx();
  if(typeof render==='function')render();
}
/* Cycles rather than toggles, now that there are three. */
export function toggleTheme(){
  const i = THEMES.indexOf(S.profile.theme);
  setTheme(THEMES[(i + 1) % THEMES.length]);
}
