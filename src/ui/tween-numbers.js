/* ==========================================================================
   NUMBER TWEENING
   Every readout in the app snapped from one value to the next. That is the
   main reason the interface reads as static: a figure that changes between
   two frames gives the eye nothing to follow, so a recomputed engine result
   looks identical to a page that never updated.

   Tweening the digits fixes that, and it is not decoration — it is what
   tells you a number CHANGED and by roughly how much, without you having to
   have memorised the previous value.

   Rules this module follows:
   - It never invents a value. It only animates toward a number the caller
     already computed; the final frame is always exactly that number.
   - It respects prefers-reduced-motion by assigning immediately.
   - It is idempotent: retargeting mid-flight retargets the existing tween
     rather than racing a second one against it.
   ========================================================================== */
/* Own media-query handle rather than importing RMQ from fx.js: fx.js
   delegates rollNumber() here, and importing back would make the cycle
   fx -> tween-numbers -> fx. */
const REDUCED = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion:reduce)')
  : { matches: false };

/* Per-element tween state, keyed by the element itself so nothing leaks when
   a view re-renders and throws its DOM away. */
const running = new WeakMap();

/** Formats to the same shape the caller's value already had, so a tween
 *  never changes an integer readout into a decimal one mid-flight. */
function shape(v, decimals){
  return decimals > 0 ? v.toFixed(decimals) : String(Math.round(v));
}

/**
 * Animate `el`'s text to `value`.
 * @param {Element} el       target element
 * @param {number}  value    the final value — always landed on exactly
 * @param {object} [opts]
 * @param {number} [opts.decimals]  decimal places (inferred from `value`)
 * @param {string} [opts.prefix]    text before the number
 * @param {string} [opts.suffix]    text after the number
 * @param {number} [opts.ms]        duration; scaled down for small deltas
 */
export function tweenNumber(el, value, opts){
  if (!el || !Number.isFinite(value)) return;
  const o = opts || {};
  const decimals = o.decimals != null ? o.decimals
    : (Number.isInteger(value) ? 0 : String(value).split('.')[1]?.length || 1);
  const prefix = o.prefix || '', suffix = o.suffix || '';
  const write = v => { el.textContent = prefix + shape(v, decimals) + suffix; };

  const prev = running.get(el);
  if (prev) cancelAnimationFrame(prev.raf);

  // Parse what is on screen now rather than tracking it separately, so this
  // works on server-rendered/innerHTML'd markup with no prior state.
  const shown = parseFloat(String(el.textContent).replace(/[^0-9.-]/g, ''));
  const from = prev ? prev.current : (Number.isFinite(shown) ? shown : value);

  if (REDUCED.matches || from === value){ running.delete(el); write(value); return; }

  /* Duration scales with how big the change is. A 1→2 tick and a 0→340 jump
     should not take the same time; a fixed duration makes small changes feel
     sluggish and large ones feel abrupt. */
  const delta = Math.abs(value - from);
  const base = o.ms || 620;
  const ms = Math.max(180, Math.min(base, 180 + Math.log10(1 + delta) * 320));

  const t0 = performance.now();
  const state = { current: from, raf: 0 };
  running.set(el, state);

  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms);
    /* easeOutQuart, not easeOutExpo. Expo covers half the distance in the
       first 10% of the tween, which for a COUNTER is wrong: the digits jump
       most of the way before the eye has caught them, so it reads as a snap
       with a slow tail. Quart spends more time in the middle, where the
       digits are actually legible. */
    const e = 1 - Math.pow(1 - t, 4);
    state.current = from + (value - from) * e;
    write(state.current);
    if (t < 1) state.raf = requestAnimationFrame(step);
    else { running.delete(el); write(value); }   // land exactly, never on an eased approximation
  };
  state.raf = requestAnimationFrame(step);
}

/** Convenience for the common case: an integer badge or counter. */
export function tweenCount(el, n){ tweenNumber(el, n, { decimals: 0 }); }
