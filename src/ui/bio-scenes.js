/* ==========================================================================
   BIO-SCENES
   Scene descriptors for the bio-stage engine. Each builder takes REAL app
   data (a library compound, an interaction flag, the user's dose schedule)
   and returns a scene list — so the animations narrate what is actually in
   the user's stack rather than playing a generic loop.

   Where a compound's real route or target is unknown, the scene says so in
   its caption rather than inventing a plausible-looking mechanism. That's
   the same rule the knowledge base follows.
   ========================================================================== */

const C = {
  gut: '#2dd4bf', liver: '#fb923c', blood: '#f43f5e', brain: '#a78bfa',
  cell: '#60a5fa', dna: '#fbbf24', protein: '#34d399', dim: 'rgba(120,160,190,0.30)'
};

/* ── 1. COMPOUND CINEMATIC ────────────────────────────────────────────────
   The full journey the spec asks for: capsule → stomach → absorption →
   portal vein → liver → bloodstream → target organ → cell → receptor →
   gene activation → protein → outcome. Adapts to the compound: an
   injectable peptide skips first-pass metabolism, a CYP3A4 substrate gets
   a liver scene that says so, and a compound with no known human target
   gets an honest "unknown" terminal scene instead of a fabricated one. */
export function compoundJourney(lib, kb) {
  const name = lib.n;
  const tags = lib.tg || [];
  const injectable = /peptide/i.test(lib.c || '') || /inject/i.test(lib.d || '') || /inject/i.test(lib.t || '');
  const cypSub = tags.some(t => /_sub$/.test(t));
  const cypInh = tags.some(t => /_inh$/.test(t));
  const cypInd = tags.some(t => /_ind$/.test(t));
  const targets = kb?.targets?.primary || [];
  const receptors = kb?.receptors || [];
  const pathways = kb?.pathways || [];
  const organs = kb?.organs || [];
  const primaryTarget = receptors[0] || targets[0] || null;
  const unknownTarget = !primaryTarget;

  const scenes = [];

  scenes.push({
    title: injectable ? 'Injection' : 'Ingestion',
    caption: injectable
      ? name + ' is administered by injection in the protocols that exist for it, entering circulation directly and bypassing the gut and first-pass liver metabolism entirely.'
      : name + ' is swallowed. Nothing has happened yet — the dose has to survive the stomach and be absorbed before any of it reaches circulation.',
    dur: 3.4,
    entities: [
      { kind: 'node', x: 0.5, y: 0.28, r: 0.026, label: name, color: '#e2e8f0', glow: true },
      { kind: 'vessel', from: [0.5, 0.32], to: [0.5, 0.56], bend: 0, color: C.dim, flow: 0.5, particleColor: '#e2e8f0' },
      { kind: 'blob', x: 0.5, y: 0.66, r: 0.085, label: injectable ? 'Bloodstream' : 'Stomach', color: injectable ? C.blood : C.gut }
    ]
  });

  if (!injectable) {
    scenes.push({
      title: 'Absorption',
      caption: 'Crossing the intestinal wall into the portal circulation. How much gets through is the bioavailability figure — ' +
        (kb?.pharmacokinetics?.bioavailability && !/unknown|not established/i.test(kb.pharmacokinetics.bioavailability)
          ? kb.pharmacokinetics.bioavailability
          : 'not established to a regulatory standard for this compound.'),
      dur: 3.6,
      entities: [
        { kind: 'blob', x: 0.22, y: 0.5, r: 0.075, label: 'Gut lumen', color: C.gut },
        { kind: 'vessel', from: [0.30, 0.5], to: [0.72, 0.5], bend: 0.10, color: C.gut, flow: 0.85 },
        { kind: 'blob', x: 0.80, y: 0.5, r: 0.065, label: 'Portal vein', color: C.blood },
        { kind: 'text', x: 0.5, y: 0.80, text: 'Only the absorbed fraction continues', size: 0.026, color: 'rgba(160,190,210,0.75)' }
      ]
    });

    scenes.push({
      title: 'First-pass metabolism',
      caption: cypSub
        ? name + ' is a substrate for cytochrome P450 enzymes, so the liver removes a portion of the dose before it ever reaches systemic circulation — and anything that inhibits or induces those enzymes changes how much survives.'
        : 'The liver processes the absorbed dose. This first-pass step is why an oral dose and an injected dose of the same compound are not equivalent.',
      dur: 3.8,
      entities: [
        { kind: 'blob', x: 0.5, y: 0.44, r: 0.12, label: 'Liver', color: C.liver },
        { kind: 'gate', x: 0.5, y: 0.44, r: 0.045, state: 'open', label: cypSub ? 'CYP enzymes' : 'Hepatic clearance' },
        { kind: 'vessel', from: [0.5, 0.58], to: [0.5, 0.80], bend: 0, color: C.blood, flow: 0.7 },
        { kind: 'text', x: 0.5, y: 0.88, text: 'Surviving fraction enters systemic circulation', size: 0.026, color: 'rgba(160,190,210,0.75)' }
      ]
    });
  }

  scenes.push({
    title: 'Systemic circulation',
    caption: 'Now in the bloodstream and distributing to tissues.' +
      (kb?.pharmacokinetics?.halfLife && !/unknown|not established/i.test(kb.pharmacokinetics.halfLife)
        ? ' Half-life: ' + kb.pharmacokinetics.halfLife
        : ' Half-life is not established for this compound in humans.'),
    dur: 3.4,
    entities: [
      { kind: 'blob', x: 0.5, y: 0.5, r: 0.06, label: 'Heart', color: C.blood },
      ...[[0.18, 0.24], [0.82, 0.24], [0.16, 0.74], [0.84, 0.74]].map(([x, y], i) => ({
        kind: 'vessel', from: [0.5, 0.5], to: [x, y], bend: i % 2 ? 0.12 : -0.12, color: C.blood, flow: 0.8
      })),
      ...(organs.slice(0, 4).map((o, i) => ({
        kind: 'node', x: [0.18, 0.82, 0.16, 0.84][i], y: [0.24, 0.24, 0.74, 0.74][i],
        r: 0.022, label: o, color: C.cell, glow: true
      })))
    ]
  });

  scenes.push({
    title: unknownTarget ? 'Target tissue' : 'Target organ',
    caption: organs.length
      ? 'Reaching ' + organs.slice(0, 3).join(', ') + ' — the tissues where this compound is documented to act.'
      : 'Distribution to target tissue. The specific tissues are not well characterised for this compound.',
    dur: 3.2,
    entities: [
      { kind: 'blob', x: 0.5, y: 0.48, r: 0.13, label: organs[0] || 'Target tissue', color: C.cell },
      { kind: 'vessel', from: [0.12, 0.48], to: [0.37, 0.48], bend: 0, color: C.blood, flow: 0.9 },
      { kind: 'text', x: 0.5, y: 0.84, text: 'Zooming to cellular scale', size: 0.026, color: 'rgba(160,190,210,0.7)' }
    ]
  });

  scenes.push({
    title: unknownTarget ? 'Cell — target unconfirmed' : 'Receptor binding',
    caption: unknownTarget
      ? 'No specific human molecular target is established for ' + name + '. This is where a confirmed mechanism would be shown — the honest position is that it is not known, so nothing is drawn here that would imply otherwise.'
      : name + ' engages ' + primaryTarget + '.' + (kb?.mechanism ? ' ' + kb.mechanism.split('.')[0] + '.' : ''),
    dur: 4,
    entities: unknownTarget
      ? [
          { kind: 'blob', x: 0.5, y: 0.5, r: 0.14, label: 'Cell', color: 'rgba(90,110,130,0.6)' },
          { kind: 'text', x: 0.5, y: 0.52, text: '?', size: 0.09, weight: 700, color: 'rgba(200,215,230,0.5)' },
          { kind: 'text', x: 0.5, y: 0.84, text: 'Mechanism not established in humans', size: 0.028, color: 'rgba(253,186,116,0.9)' }
        ]
      : [
          { kind: 'blob', x: 0.5, y: 0.52, r: 0.16, label: 'Cell', color: 'rgba(70,95,125,0.5)' },
          { kind: 'gate', x: 0.5, y: 0.40, r: 0.055, state: 'open', label: primaryTarget },
          { kind: 'vessel', from: [0.16, 0.28], to: [0.46, 0.36], bend: 0.1, color: '#00e5b0', flow: 0.9 },
          ...(receptors.slice(1, 3).map((r, i) => ({
            kind: 'node', x: 0.26 + i * 0.48, y: 0.68, r: 0.02, label: r, color: '#f472b6', glow: false
          })))
        ]
  });

  if (!unknownTarget && pathways.length) {
    scenes.push({
      title: 'Pathway activation',
      caption: 'Downstream signalling: ' + pathways.slice(0, 3).join(' · ') + '.',
      dur: 3.8,
      entities: [
        { kind: 'node', x: 0.5, y: 0.20, r: 0.024, label: primaryTarget, color: '#00e5b0', glow: true },
        ...pathways.slice(0, 3).map((p, i, arr) => ({
          kind: 'node', x: (i + 1) / (arr.length + 1), y: 0.52, r: 0.021, label: p, color: C.dna, glow: true
        })),
        ...pathways.slice(0, 3).map((p, i, arr) => ({
          kind: 'vessel', from: [0.5, 0.24], to: [(i + 1) / (arr.length + 1), 0.48],
          bend: 0.06, color: 'rgba(251,191,36,0.35)', flow: 0.7, particleColor: C.dna
        })),
        { kind: 'text', x: 0.5, y: 0.80, text: 'Signal reaches the nucleus', size: 0.026, color: 'rgba(160,190,210,0.7)' }
      ]
    });

    scenes.push({
      title: 'Gene expression → protein',
      caption: 'Pathway activity changes transcription, and the proteins produced are what ultimately create the biological effect. This is the step where a change takes hours to days to show up, not minutes.',
      dur: 3.8,
      entities: [
        { kind: 'blob', x: 0.30, y: 0.5, r: 0.085, label: 'Nucleus', color: C.dna },
        { kind: 'vessel', from: [0.39, 0.5], to: [0.63, 0.5], bend: 0.08, color: C.dna, flow: 0.85, particleColor: C.protein },
        { kind: 'blob', x: 0.72, y: 0.5, r: 0.075, label: 'Protein', color: C.protein }
      ]
    });
  }

  const outcome = kb?.effects?.expected?.[0] || lib.u || null;
  scenes.push({
    title: 'Biological outcome',
    caption: outcome
      ? outcome + (kb?.evidence?.level ? ' — evidence level: ' + kb.evidence.level.replace(/_/g, ' ') + '.' : '')
      : 'No well-characterised human outcome is documented for this compound.',
    dur: 3.6,
    entities: [
      { kind: 'blob', x: 0.5, y: 0.48, r: 0.14, label: outcome ? 'Effect' : 'Unestablished',
        color: outcome ? C.protein : 'rgba(120,130,145,0.6)' },
      { kind: 'text', x: 0.5, y: 0.82,
        text: outcome ? '' : 'Nothing is asserted here that the evidence does not support',
        size: 0.026, color: 'rgba(253,186,116,0.9)' }
    ]
  });

  void cypInh; void cypInd;
  return scenes;
}

/* ── 2. INTERACTION SIMULATION ───────────────────────────────────────────
   Turns a real interaction flag into a mechanism animation. The four
   mechanism classes the spec names — agonist, antagonist, enzyme inhibitor,
   enzyme inducer — are inferred from the flag's own mechanism tags, so this
   is driven by the same rule engine that raised the flag. */
export function interactionScenes(flag) {
  const via = (flag.via || '').toLowerCase();
  const t = (flag.t || '').toLowerCase();
  const isInhibition = /_inh/.test(via) || /inhibit/.test(t);
  const isInduction = /_ind/.test(via) || /induc/.test(t);
  const isBlockade = /block|antagonis|oppos/.test(t) || /_block/.test(via);
  const isAdditive = /additive|stacked|compound|cumulative/.test(t);
  const pair = flag.pair || ['Compound A', 'Compound B'];

  const scenes = [{
    title: 'Baseline',
    caption: 'Normal state before the interaction: the enzyme or receptor is working at its usual rate.',
    dur: 3,
    entities: [
      { kind: 'gate', x: 0.5, y: 0.44, r: 0.06, state: 'open', label: isInhibition || isInduction ? 'Enzyme' : 'Receptor' },
      { kind: 'vessel', from: [0.12, 0.30], to: [0.44, 0.40], bend: 0.1, color: '#00e5b0', flow: 0.55 },
      { kind: 'vessel', from: [0.56, 0.48], to: [0.88, 0.62], bend: 0.1, color: '#00e5b0', flow: 0.55 },
      { kind: 'text', x: 0.5, y: 0.82, text: 'Normal throughput', size: 0.028, color: 'rgba(153,246,228,0.85)' }
    ]
  }];

  if (isInhibition) {
    scenes.push({
      title: 'Inhibitor binds',
      caption: pair[0] + ' occupies the enzyme, so it can no longer clear ' + pair[1] + ' at the normal rate.',
      dur: 3.6,
      entities: [
        { kind: 'gate', x: 0.5, y: 0.44, r: 0.06, state: 'blocked', label: 'Enzyme blocked' },
        { kind: 'vessel', from: [0.12, 0.30], to: [0.44, 0.40], bend: 0.1, color: '#00e5b0', flow: 0.55 },
        { kind: 'vessel', from: [0.56, 0.48], to: [0.88, 0.62], bend: 0.1, color: 'rgba(244,63,94,0.35)', flow: 0.05 },
        { kind: 'text', x: 0.5, y: 0.82, text: 'Clearance slows', size: 0.028, color: 'rgba(253,164,175,0.9)' }
      ]
    });
    scenes.push({
      title: 'Levels rise',
      caption: 'With clearance reduced, ' + pair[1] + ' accumulates. The dose has not changed — the exposure has. This is how a correct dose becomes an overdose.',
      dur: 4,
      entities: [
        { kind: 'blob', x: 0.5, y: 0.46, r: 0.155, label: pair[1] + ' accumulating', color: '#f43f5e' },
        { kind: 'gate', x: 0.5, y: 0.46, r: 0.05, state: 'blocked' },
        { kind: 'text', x: 0.5, y: 0.84, text: 'Same dose, higher blood level', size: 0.028, color: 'rgba(253,164,175,0.95)' }
      ]
    });
  } else if (isInduction) {
    scenes.push({
      title: 'Inducer upregulates the enzyme',
      caption: pair[0] + ' increases how much of the enzyme is produced, so ' + pair[1] + ' is cleared faster than intended.',
      dur: 3.6,
      entities: [
        { kind: 'gate', x: 0.34, y: 0.44, r: 0.052, state: 'open', label: 'Enzyme' },
        { kind: 'gate', x: 0.66, y: 0.44, r: 0.052, state: 'open', label: 'More enzyme' },
        { kind: 'vessel', from: [0.10, 0.34], to: [0.28, 0.40], bend: 0.08, color: '#00e5b0', flow: 0.9 },
        { kind: 'vessel', from: [0.72, 0.48], to: [0.92, 0.62], bend: 0.08, color: '#00e5b0', flow: 1 },
        { kind: 'text', x: 0.5, y: 0.82, text: 'Clearance accelerates', size: 0.028, color: 'rgba(251,191,36,0.95)' }
      ]
    });
    scenes.push({
      title: 'Effect quietly lost',
      caption: pair[1] + ' drops below the level it needs to work. The failure mode is silent — nothing feels wrong until the medicine simply stops doing its job.',
      dur: 4,
      entities: [
        { kind: 'blob', x: 0.5, y: 0.48, r: 0.055, label: pair[1] + ' — subtherapeutic', color: 'rgba(120,130,145,0.75)' },
        { kind: 'text', x: 0.5, y: 0.80, text: 'No symptom warns you this happened', size: 0.028, color: 'rgba(251,191,36,0.95)' }
      ]
    });
  } else if (isBlockade) {
    scenes.push({
      title: 'Antagonist occupies the receptor',
      caption: pair[0] + ' binds the receptor without activating it, physically preventing ' + pair[1] + ' from producing its effect.',
      dur: 4,
      entities: [
        { kind: 'gate', x: 0.5, y: 0.44, r: 0.065, state: 'blocked', label: 'Receptor blocked' },
        { kind: 'vessel', from: [0.10, 0.28], to: [0.42, 0.38], bend: 0.1, color: 'rgba(244,63,94,0.4)', flow: 0.08 },
        { kind: 'text', x: 0.5, y: 0.82, text: 'Signal cannot pass', size: 0.028, color: 'rgba(253,164,175,0.95)' }
      ]
    });
  } else if (isAdditive) {
    scenes.push({
      title: 'Effects stack',
      caption: 'Both compounds push the same system in the same direction. Individually each is modest; the total is what matters, and it is not always obvious until it crosses a threshold.',
      dur: 4,
      entities: [
        { kind: 'node', x: 0.28, y: 0.28, r: 0.026, label: pair[0], color: '#00e5b0', glow: true },
        { kind: 'node', x: 0.72, y: 0.28, r: 0.026, label: pair[1], color: '#00e5b0', glow: true },
        { kind: 'vessel', from: [0.28, 0.32], to: [0.5, 0.56], bend: -0.08, color: '#00e5b0', flow: 0.8 },
        { kind: 'vessel', from: [0.72, 0.32], to: [0.5, 0.56], bend: 0.08, color: '#00e5b0', flow: 0.8 },
        { kind: 'blob', x: 0.5, y: 0.64, r: 0.115, label: 'Combined load', color: '#f43f5e' }
      ]
    });
  } else {
    scenes.push({
      title: 'Combined effect',
      caption: flag.d || 'These two interact — see the flag detail for the specific mechanism.',
      dur: 4,
      entities: [
        { kind: 'node', x: 0.3, y: 0.4, r: 0.026, label: pair[0], color: '#00e5b0', glow: true },
        { kind: 'node', x: 0.7, y: 0.4, r: 0.026, label: pair[1], color: '#60a5fa', glow: true },
        { kind: 'vessel', from: [0.33, 0.42], to: [0.67, 0.42], bend: 0.14, color: 'rgba(244,63,94,0.4)', flow: 0.6 },
        { kind: 'blob', x: 0.5, y: 0.68, r: 0.10, label: 'Interaction', color: '#f43f5e' }
      ]
    });
  }

  scenes.push({
    title: 'What to do',
    caption: flag.x || 'Discuss this combination with a pharmacist.',
    dur: 4.5,
    entities: [
      { kind: 'blob', x: 0.5, y: 0.44, r: 0.10, label: 'Action', color: '#00e5b0' },
      { kind: 'text', x: 0.5, y: 0.74, text: 'This is a prompt to ask, not a verdict', size: 0.026, color: 'rgba(160,190,210,0.75)' }
    ]
  });
  return scenes;
}

/* ── 3. TIMELINE / DAY CYCLE ─────────────────────────────────────────────
   The 24-hour body clock the spec describes: medication timing, hormone
   peaks, meals, exercise, recovery, sleep — built from the user's REAL dose
   schedule slots, so it shows their day, not a stock one. */
export function dayCycleScenes(slotDoses, slotTimes) {
  const stages = [
    { k: 'am', label: 'Morning', hour: '07:00', color: '#fbbf24',
      bio: 'Cortisol peaks shortly after waking — the cortisol awakening response. Core temperature and alertness are climbing.' },
    { k: 'mid', label: 'Midday', hour: '12:00', color: '#f59e0b',
      bio: 'Peak core temperature and alertness for most chronotypes. Cortisol is falling from its morning peak.' },
    { k: 'pre', label: 'Afternoon / pre-training', hour: '16:00', color: '#f97316',
      bio: 'Grip strength, power output and body temperature peak in late afternoon for most people. Adenosine has been accumulating since waking.' },
    { k: 'pm', label: 'Evening', hour: '20:00', color: '#a78bfa',
      bio: 'Melatonin onset begins in dim light roughly 2 hours before habitual sleep. Caffeine taken now is still ~50% present at bedtime.' },
    { k: 'bed', label: 'Night', hour: '23:00', color: '#6366f1',
      bio: 'Melatonin high, core temperature falling, growth hormone pulses in early deep sleep. This is when recovery actually happens.' }
  ];
  return stages.map(s => {
    const doses = (slotDoses && slotDoses[s.k]) || [];
    return {
      title: s.label + ' · ' + (slotTimes?.[s.k] || s.hour),
      caption: s.bio + (doses.length
        ? '  Your schedule: ' + doses.slice(0, 5).join(', ') + (doses.length > 5 ? ` +${doses.length - 5} more` : '') + '.'
        : '  Nothing scheduled in this slot.'),
      dur: 4.2,
      entities: [
        { kind: 'blob', x: 0.5, y: 0.44, r: 0.13, label: s.label, color: s.color },
        ...doses.slice(0, 6).map((d, i, arr) => {
          const ang = (i / Math.max(1, arr.length)) * Math.PI * 2;
          return { kind: 'node', x: 0.5 + Math.cos(ang) * 0.30, y: 0.46 + Math.sin(ang) * 0.26,
            r: 0.018, label: d, color: '#00e5b0', glow: true };
        }),
        ...doses.slice(0, 6).map((d, i, arr) => {
          const ang = (i / Math.max(1, arr.length)) * Math.PI * 2;
          return { kind: 'vessel', from: [0.5, 0.44], to: [0.5 + Math.cos(ang) * 0.30, 0.46 + Math.sin(ang) * 0.26],
            bend: 0.05, color: 'rgba(0,229,176,0.28)', flow: 0.5 };
        })
      ]
    };
  });
}
