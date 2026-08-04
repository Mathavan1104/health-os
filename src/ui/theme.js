/* ==========================================================================
   THEME
   ========================================================================== */
import { S, $, save } from '../state/store.js';
import { ico } from './icons.js';
import { render } from './views/today.js';

export function setTheme(t){
  document.documentElement.setAttribute('data-theme',t);
  S.profile.theme=t; save();
  const b=$('#themeBtn'); if(b)b.innerHTML=ico(t==='dark'?'moon':'sun');
  if(typeof render==='function')render();
}
export function toggleTheme(){setTheme((S.profile.theme==='light')?'dark':'light')}
