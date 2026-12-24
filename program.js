// Training plan: the four lifting days, phases, jump work, pull-up steps,
// morning check-ins, checkpoints and what to do today (including missed days).

const PHASES = { 1: 'Return', 2: 'Build', 3: 'Performance' };

/* ---------- Effort targets (reps left in the tank) ---------- */
// Each exercise has its own target. `early` is every working set but the
// last; `last` is the last one. [0, 0] means "to failure".
const EFFORTS = {
  heavy: { early: [1, 2], last: [1, 2], text: '1–2 reps left, never to failure' },
  moderate: { early: [1, 2], last: [1, 2], text: '1–2 reps left' },
  failLast: { early: [1, 2], last: [0, 0], text: 'Last set to failure' },
  fail: { early: [0, 0], last: [0, 0], text: 'To failure' },
  about2: { early: [2, 2], last: [2, 2], text: 'About 2 reps left, knee pain 3/10 max' },
  pullup: { early: [1, 4], last: [1, 4], text: '1+ reps left' },
  one: { early: [1, 1], last: [1, 1], text: '1 rep left' },
  quality: { early: null, last: null, text: 'Stop when quality drops' },
};

/* ---------- The plan ---------- */

const planEx = (name, o) => ({ name, type: 'weight', ...o });
// n sets of `reps` at `weight`; `left` adds one more set for the left side.
const planSets = (n, reps, weight, o = {}) => {
  const list = Array.from({ length: n }, () => ({ warmup: false, reps, weight: weight ?? null, seconds: o.seconds ?? null }));
  if (o.left) list.push({ warmup: false, reps, weight: weight ?? null, seconds: o.seconds ?? null, side: 'L' });
  return list;
};

// Rep ladders: hit the goal on every set and it climbs a step; after the top
// step the weight goes up and you start again from the bottom.
const MAIN_REPS = { reps: 4, repMax: 6, repStep: 1 };  // bench, deadlift, squat: 4 → 5 → 6
const AUX_REPS = { reps: 8, repMax: 12, repStep: 2 };  // the other weighted lifts: 8 → 10 → 12
const ladderEx = (name, { reps, ...ladder }, n, weight, o) => planEx(name, { ...o, ...ladder, sets: planSets(n, reps, weight) });
const mainEx = (name, n, weight, o) => ladderEx(name, MAIN_REPS, n, weight, { main: true, autoWarmups: true, ...o });
const auxEx = (name, n, weight, o) => ladderEx(name, AUX_REPS, n, weight, o);

const WARMUP = {
  carry: () => planEx("Farmer's carry", { type: 'time', equipment: 'dumbbell', block: 'warmup', effort: 'quality', rest: [30, 30],
    cue: 'Standing hold 30–40 sec with the 50s. Walk once loaded walking feels normal on your left foot.',
    progression: 'none', sets: planSets(2, null, 50, { seconds: 30 }) }),
  pullAparts: () => planEx('Band pull-aparts', { type: 'bodyweight', equipment: 'band', block: 'warmup', effort: 'quality', rest: [30, 30],
    progression: 'none', sets: planSets(2, 15) }),
  spanish: () => planEx('Spanish squat hold', { type: 'time', equipment: 'band', block: 'warmup', effort: 'about2', rest: [45, 45], askPain: true,
    cue: 'Hold 30–45 sec. Knee pain 3/10 max.', progression: 'none', sets: planSets(3, null, null, { seconds: 30 }) }),
};
const pushupMax = () => planEx('Push-ups', { type: 'bodyweight', equipment: 'bodyweight', effort: 'fail', max: true, rest: [0, 0],
  cue: 'One set, as many as you can.', progression: 'none', sets: planSets(1, null) });
const NEGATIVE_CUE = secs => `Hold 2 sec at the top, then ${secs} sec down.`;
const negatives = () => planEx('Pull-up negatives', { type: 'bodyweight', equipment: 'bodyweight', effort: 'pullup', rest: [60, 60],
  pullup: 'negatives', cue: NEGATIVE_CUE(5), progression: 'none', sets: planSets(3, 3) });
const assisted = n => planEx('Band-assisted pull-ups', { type: 'bodyweight', equipment: 'band', effort: 'one', rest: [90, 90], pullup: 'assisted', repMax: 8,
  progression: 'none', cue: 'Note which band you used.', sets: planSets(n, 5) });

// One core exercise a day, each a different kind: hanging leg raise (Upper A),
// Pallof press (Lower A), dead bug (Upper B), side plank (Lower B).
const CORE = {
  legRaise: () => planEx('Hanging leg raise', { type: 'bodyweight', equipment: 'bodyweight', effort: 'moderate', rest: [60, 60], progression: 'none', sets: planSets(3, 10) }),
  pallof: () => planEx('Band Pallof press', { type: 'bodyweight', equipment: 'band', effort: 'moderate', rest: [60, 60], perSide: 'side', progression: 'none', sets: planSets(3, 10) }),
  deadBug: () => planEx('Dead bug', { type: 'bodyweight', equipment: 'bodyweight', effort: 'moderate', rest: [45, 45], perSide: 'side', progression: 'none',
    cue: 'Low back pressed into the floor; slow, opposite arm and leg.', sets: planSets(3, 8) }),
  sidePlank: () => planEx('Side plank', { type: 'time', equipment: 'bodyweight', effort: 'quality', rest: [45, 45], progression: 'none',
    cue: 'Each side: do both sides, then rest. Stop when your hips start to sag.', sets: planSets(2, null, null, { seconds: 30 }) }),
};
const deadHang = () => planEx('Dead hang', { type: 'time', equipment: 'bodyweight', effort: 'fail', max: true, rest: [0, 0], progression: 'none', cue: 'Hang as long as you can.', sets: planSets(1, null, null) });

// Shared auxiliaries: the same on both upper days, and on both lower days.
// The one difference on upper days is the vertical pull (`pull`): band-assisted
// pull-ups on Upper A, lat pulldown on Upper B.
const pulldown = () => auxEx('Lat pulldown', 3, 120, { equipment: 'cable', inc: 5, effort: 'moderate', rest: [60, 60], cue: 'High pulley, close/neutral grip, 3-sec lowering.' });
const UPPER_AUX = pull => [
  auxEx('Chest-supported DB row', 3, 40, { equipment: 'dumbbell', effort: 'moderate', rest: [60, 60], supersetNext: true }),
  auxEx('Seated DB shoulder press', 3, 30, { equipment: 'dumbbell', effort: 'moderate', rest: [60, 60] }),
  auxEx('DB fly', 3, 20, { equipment: 'dumbbell', effort: 'one', rest: [60, 60], cue: 'Flat bench, slight bend in the elbows, stretch at the bottom.' }),
  { ...pull, supersetNext: true },
  auxEx('Lean-in DB lateral raise', 3, 15, { equipment: 'dumbbell', effort: 'failLast', rest: [60, 60] }),
  auxEx('Cable tricep pushdown', 2, 30, { equipment: 'cable', inc: 2.5, effort: 'failLast', rest: [45, 45], supersetNext: true, cue: 'High pulley, rope.' }),
  auxEx('Incline DB curl', 2, 15, { equipment: 'dumbbell', effort: 'failLast', rest: [45, 45] }),
  pushupMax(),
];
// The upper auxiliaries with the day's core exercise just before the push-up set.
const withCore = (aux, core) => [...aux.slice(0, -1), core, aux.at(-1)];
const LEG_EXT_CUE = 'Low pulley, ankle strap.';
const LOWER_AUX = () => [
  auxEx('Barbell hip thrust', 3, 135, { equipment: 'barbell', effort: 'moderate', rest: [60, 60], lower: true, supersetNext: true }),
  auxEx('Cable leg extension', 3, 20, { equipment: 'cable', inc: 2.5, effort: 'failLast', rest: [60, 60], perSide: 'leg', tempo: '3-0-3', askPain: true,
    cue: LEG_EXT_CUE }),
  auxEx('Lying cable hamstring curl', 2, 15, { equipment: 'cable', inc: 2.5, effort: 'failLast', rest: [45, 45], perSide: 'leg' }),
];

// Upper A = chest, Upper B = back, Lower A = deadlift, Lower B = squat.
const PLAN_ROUTINES = [
  { planKey: 'upperA', name: 'Upper A', focus: 'upper', day: 1, exercises: () => [
    WARMUP.carry(), WARMUP.pullAparts(),
    mainEx('Bench press', 3, 185, { equipment: 'barbell', effort: 'heavy', rest: [120, 180], smallJumps: true, cue: 'Safeties set.' }),
    auxEx('Incline bench press', 3, 115, { equipment: 'barbell', effort: 'moderate', rest: [90, 90], smallJumps: true, cue: 'Bench at 45 degrees.' }),
    ...withCore(UPPER_AUX(assisted(3)), CORE.legRaise()),
  ] },
  { planKey: 'lowerA', name: 'Lower A', focus: 'lower', day: 2, exercises: () => [
    WARMUP.carry(), WARMUP.spanish(),
    { name: 'Jump work', type: 'bodyweight', kind: 'jumps', jumpDay: 'tue', sets: [] },
    mainEx('Deadlift', 3, 255, { equipment: 'barbell', effort: 'heavy', rest: [120, 180], lower: true }),
    auxEx('Goblet squat', 3, 40, { equipment: 'dumbbell', effort: 'moderate', rest: [60, 90], lower: true, cue: 'One dumbbell held at your chest.' }),
    ...LOWER_AUX(), CORE.pallof(), deadHang(),
  ] },
  { planKey: 'upperB', name: 'Upper B', focus: 'upper', day: 4, exercises: () => [
    WARMUP.carry(), WARMUP.pullAparts(),
    planEx('Pull-ups', { type: 'bodyweight', equipment: 'bodyweight', effort: 'pullup', rest: [120, 180], pullup: 'main', main: true, cue: 'Strict.', progression: 'none', sets: planSets(5, 1) }),
    negatives(),
    assisted(2),
    ...withCore(UPPER_AUX(pulldown()), CORE.deadBug()),
  ] },
  { planKey: 'lowerB', name: 'Lower B', focus: 'lower', day: 5, exercises: () => [
    WARMUP.carry(), WARMUP.spanish(),
    { name: 'Jump work', type: 'bodyweight', kind: 'jumps', jumpDay: 'fri', sets: [] },
    mainEx('Back squat', 3, 195, { equipment: 'barbell', effort: 'heavy', rest: [120, 180], lower: true }),
    auxEx('Romanian deadlift', 3, 135, { equipment: 'barbell', effort: 'moderate', rest: [60, 90], lower: true }),
    ...LOWER_AUX(), CORE.sidePlank(), deadHang(),
  ] },
];
// Bumped when the four days above change, so Home can offer the update.
const PLAN_VERSION = 4;
const planOutdated = () => programOn() && (Store.settings.planVersion || 1) < PLAN_VERSION;

// Version 4: rep ladders, last sets to failure and the pull-up stages, applied
// to the routines as they are now, so your own edits (added or removed
// exercises, set counts, weights, rest, order) stay.
const canUpgradePlan = () => (Store.settings.planVersion || 1) === 3;
function upgradePlanRoutines() {
  for (const def of PLAN_ROUTINES) {
    const r = planRoutine(def.planKey);
    if (!r) continue;
    const fresh = Object.fromEntries(def.exercises().map(e => [e.name.toLowerCase(), e]));
    const isUpperA = def.planKey === 'upperA';
    const hasBand = r.exercises.some(e => e.pullup === 'assisted');
    const exercises = r.exercises.map(old => {
      const e = { ...old, sets: old.sets.map(x => ({ ...x })) };
      const key = e.name.trim().toLowerCase();
      if (isUpperA && key === 'lat pulldown' && !hasBand) return { id: Store.id(), ...assisted(3), supersetNext: !!e.supersetNext };
      if (e.pullup === 'negatives') {
        while (e.sets.filter(x => !x.warmup).length < 3) e.sets.push({ ...negatives().sets[0] });
        e.cue = NEGATIVE_CUE(5);
      }
      if (e.pullup === 'main') e.rest = [120, 180];
      if (e.type !== 'weight' || e.block === 'warmup' || e.kind || e.pullup || e.progression === 'none') return e;
      const { reps, ...ladder } = e.main ? MAIN_REPS : AUX_REPS;
      Object.assign(e, ladder);
      e.sets.forEach(x => { if (!x.warmup) x.reps = reps; });
      if (fresh[key]?.inc) e.inc = fresh[key].inc;
      if (key === 'db fly' || key === 'cable leg extension') e.effort = fresh[key].effort;
      if (key === 'cable leg extension' && e.cue?.includes('Knee pain 3/10 max.')) e.cue = LEG_EXT_CUE;
      return e;
    });
    if (isUpperA && !exercises.some(e => e.pullup === 'assisted')) exercises.splice(-1, 0, { id: Store.id(), ...assisted(3) });
    Store.saveRoutine({ ...r, exercises });
  }
  Store.setSetting('pullupsFrom', new Date().toISOString());
  Store.setSetting('planVersion', PLAN_VERSION);
}

const planRoutine = key => Store.routines.find(r => r.planKey === key);
const programOn = () => Store.settings.programOn && Store.routines.some(r => r.planKey);

// Creates (or resets) the four lifting days and the settings that go with
// them. Your other routines are left alone. Resetting keeps each day's id,
// so its history stays linked.
// routinesOnly: just replace the four days (keeps your schedule and settings).
function loadTrainingPlan({ routinesOnly = false } = {}) {
  const schedule = { 0: 'run-optional', 3: 'run', 6: 'run-easy' };
  for (const def of PLAN_ROUTINES) {
    const existing = planRoutine(def.planKey);
    const routine = {
      id: existing?.id || Store.id(),
      planKey: def.planKey,
      name: def.name,
      focus: def.focus,
      exercises: def.exercises().map(e => ({ id: Store.id(), ...e })),
    };
    Store.saveRoutine(routine);
    schedule[def.day] = routine.id;
  }
  const st = Store.settings;
  if (routinesOnly) { Store.setSetting('planVersion', PLAN_VERSION); return; }
  const changes = {
    programOn: true, schedule, finisherOn: false, weeklyGoal: 4, autoIncrease: true, askEffort: true,
    incUpper: 5, incLower: 10, deloadEvery: 6, deloadPercent: 60,
    phase: st.phase || 1, phaseStartedAt: st.phaseStartedAt || new Date().toISOString(),
    planVersion: PLAN_VERSION,
  };
  for (const [k, v] of Object.entries(changes)) Store.setSetting(k, v);
}

/* ---------- Labels: 1, 2, A1, A2 ... ---------- */
// Exercises on their own get numbers; supersets get a letter per pair.
// Warm-ups are marked "WU". Generated jump exercises share one number.
function exerciseLabels(list) {
  let n = 0, letter = 0, inPair = 0, jumpNo = null;
  return list.map((e, i) => {
    if (e.block === 'warmup') return 'WU';
    if (e.jump || e.kind === 'jumps') { if (jumpNo === null) jumpNo = ++n; return String(jumpNo); }
    if (inPair) { const l = `${String.fromCharCode(64 + letter)}${++inPair}`; if (!e.supersetNext) inPair = 0; return l; }
    const next = list[i + 1];
    if (e.supersetNext && next && next.block !== 'warmup') { letter++; inPair = 1; return `${String.fromCharCode(64 + letter)}1`; }
    return String(++n);
  });
}

// The exercises for a given phase (phase-only exercises left out).
const inPhase = (e, phase) => !e.phases || e.phases.includes(phase);

/* ---------- Feet-planted lifting (until cleared) ---------- */
// Until you're cleared: both feet stay on the floor. No jumps, runs, hops,
// step-ups, split squats, calf raises or single-leg work. Run days become
// easy walks (no time limit). Hanging moves stay. Turned off in Settings
// (or from the reminder on Home) once you're cleared.

const feetPlanted = () => !!Store.settings.feetPlanted;
const clearanceText = () => {
  const d = Store.settings.clearanceDate;
  return d ? new Date(`${d}T00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '';
};
const UNTIL_CLEARED = 'until you’re cleared';

// Left out until you're cleared (they stay in the routine for later).
const FEET_OUT = /step-?up|split squat|lunge|calf raise/i;
const FEET_CUES = {
  "farmer's carry": `Standing hold 30–40 sec with the 50s. No walking with it ${UNTIL_CLEARED}.`,
};

// The feet-planted version of a routine exercise, the exercise itself, or
// null when it's left out until you're cleared.
function feetPlantedVersion(e) {
  const key = e.name.trim().toLowerCase();
  if (FEET_OUT.test(key)) return null;
  if (FEET_CUES[key]) return { ...e, cue: FEET_CUES[key] };
  return e;
}

/* ---------- Dates ---------- */

const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// Training weeks start on Monday.
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

/* ---------- Morning check-in and the knee rules ---------- */

const worstKnee = c => Math.max(c.kneeL ?? 0, c.kneeR ?? 0);
// A flare-up: knees above 3/10, or worse than the check-in before.
function isFlare(c, before) {
  if (worstKnee(c) > 3) return true;
  return !!before && worstKnee(c) > worstKnee(before);
}
// A calm morning: no flare-up and the left foot at 3/10 or less.
const isCalm = (c, before) => !isFlare(c, before) && (c.foot ?? 0) <= 3;

function checkinFor(day) { return Store.checkins.find(c => c.day === day) || null; }
function checkinBefore(day) { return Store.checkins.filter(c => c.day < day).at(-1) || null; }

// Flare-ups in the last `days` days (today included).
function flaresSince(days) {
  const from = dayKey(addDays(new Date(), -(days - 1)));
  const list = Store.checkins;
  return list.filter((c, i) => c.day >= from && isFlare(c, list[i - 1]));
}
// Jump volume is halved for a week after a flare-up, and in a lighter week.
// Both at once still halve it only once.
function jumpsHalved() {
  if (inDeloadWeek()) return 'Lighter week: half the jumps';
  if (flaresSince(7).length) return 'Knees flared up this week: half the jumps';
  return '';
}
// The morning after `iso` was calm (null = no check-in that morning yet).
function calmMorningAfter(iso) {
  const day = dayKey(addDays(iso, 1));
  const c = checkinFor(day);
  return c ? isCalm(c, checkinBefore(day)) : null;
}

/* ---------- Jump work by phase ---------- */

const JUMPS = {
  1: { tue: [['Snap-downs', 3, 3]], fri: [['Snap-downs', 3, 3]] },
  2: { tue: [['Pogo hops', 2, 15], ['Box jumps', 3, 3, 'Step down.']],
       fri: [['Broad jumps', 3, 3], ['Single-leg pogos', 2, 10, '', 'leg']] },
  3: { tue: [['Box jumps', 3, 3, 'Step down.'], ['Broad jumps', 2, 3]],
       fri: [['Approach jumps and dunk attempts', 1, 15, 'About 10–15 quality jumps.']] },
};
function jumpExercises(day, phase) {
  const halved = jumpsHalved();
  return (JUMPS[phase]?.[day] || []).map(([name, n, reps, cue = '', perSide = null]) => {
    const count = halved ? Math.max(1, Math.ceil(n / 2)) : n;
    const r = halved && n === 1 ? Math.ceil(reps / 2) : reps;
    return { name, type: 'bodyweight', equipment: 'bodyweight', jump: true, effort: 'quality', rest: [30, 30], perSide,
      progression: 'none', cue: [cue, 'Stop when quality drops.', halved].filter(Boolean).join(' '), sets: planSets(count, r) };
  });
}

/* ---------- Pull-ups ---------- */
// The goal is 3 × 10 strict. Three stages, by your best strict set:
// 0:    negatives and band work, with one strict try every 2 weeks.
// 1–2:  five singles building to doubles, band work, fewer negatives.
// 3+:   3 sets at one rep below your best, up to 3 × 10. No more negatives;
//       band work ends at 8 (Upper A's becomes strict sets).

const PULLUP = /^(strict )?pull-?ups?( singles)?$/i;
function strictPullupMax() {
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  // Sets logged before the pull-up stages began don't count (no strict rep yet then).
  const start = Store.settings.pullupsFrom || '';
  let recent = 0, ever = 0;
  for (const s of Store.sessions) {
    if (s.startedAt < start) continue;
    for (const e of s.exercises) {
      if (!PULLUP.test(e.name.trim())) continue;
      for (const x of e.sets) {
        if (x.warmup || x.band) continue;
        ever = Math.max(ever, x.reps || 0);
        if (s.startedAt >= since) recent = Math.max(recent, x.reps || 0);
      }
    }
  }
  return recent || ever;
}
const lastPullupTest = () => [...Store.sessions].reverse().find(s => s.exercises.some(e => PULLUP.test(e.name.trim()) && e.sets.some(x => x.test)));

const PULLUP_GOAL = { sets: 3, reps: 10 };
const strictSet = (reps, o = {}) => ({ warmup: false, target: { reps, weight: null, seconds: null }, reps, weight: null, seconds: null, done: false, ...o });
const strictSets = max => {
  const reps = Math.min(PULLUP_GOAL.reps, max - 1);
  return Array.from({ length: PULLUP_GOAL.sets }, () => strictSet(reps));
};
const countedSets = last => (last ? last.sets.filter(x => !x.warmup && !x.test && !x.drop) : []);

// Negatives: 3 reps → 4 → 5 at 5 seconds down, then the same at 8 seconds.
// Each set saves its seconds as `down`.
function negativeGoal(last) {
  const work = countedSets(last);
  if (!work.length) return { reps: 3, down: 5 };
  const down = work[0].down || 5;
  const low = Math.min(...work.map(x => x.reps || 0));
  if (low < 5) return { reps: Math.max(3, Math.min(5, low + 1)), down };
  return down === 5 ? { reps: 3, down: 8 } : { reps: 5, down: 8 };
}

// How far along one workout's pull-up work got, as separate scores.
function pullupScores(s) {
  const out = { strict: 0, band: 0, negative: 0 };
  const names = bandNames();
  for (const e of s.exercises) for (const x of e.sets) {
    if (x.warmup || !x.reps) continue;
    if (PULLUP.test(e.name.trim()) && !x.band) { if (s.startedAt >= (Store.settings.pullupsFrom || '')) out.strict = Math.max(out.strict, x.reps); }
    else if (e.pullup === 'assisted' && names.includes(x.band)) out.band = Math.max(out.band, (names.length - names.indexOf(x.band)) * 100 + x.reps);
    else if (e.pullup === 'negatives') out.negative = Math.max(out.negative, (x.down || 5) * 100 + x.reps);
  }
  return out;
}
// No better on the strict set, the band work or the negatives in 4 weeks.
function pullupsStalled() {
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  const scored = Store.sessions.filter(s => s.exercises.some(e => e.pullup || PULLUP.test(e.name.trim())))
    .map(s => ({ date: s.startedAt, ...pullupScores(s) })).filter(x => x.strict || x.band || x.negative);
  const before = scored.filter(x => x.date < since), recent = scored.filter(x => x.date >= since);
  if (!before.length || recent.length < 3) return false;
  const best = (list, k) => Math.max(...list.map(x => x[k]));
  return ['strict', 'band', 'negative'].every(k => best(recent, k) <= best(before, k));
}

// Changes a session exercise to match the pull-up stage you're on.
function applyPullupStep(e, max, hasMain) {
  if (e.pullup === 'main') {
    // A strict test every 2 weeks, before anything else.
    const last = lastPullupTest();
    const due = !last || Date.now() - new Date(last.startedAt) > 13 * 864e5;
    const test = strictSet(null, { test: true, max: true });
    if (!max) {
      e.sets = [due ? test : strictSet(1)];
      e.progressNote = 'Try one strict rep while you’re fresh. Tick it off either way: enter 0 if it’s not there yet.';
      if (!due) {
        e.skipped = true;
        e.skipReason = `Next strict try: on or after ${shortDate(addDays(last.startedAt, 14))}.`;
      }
      return;
    }
    if (max >= 3) {
      e.sets = strictSets(max);
      e.progressNote = `Best strict set: ${max}. Today: ${PULLUP_GOAL.sets} × ${e.sets[0].target.reps}.`;
    } else {
      // Singles; once you can do 2, one more of the five becomes a double each time.
      const done = countedSets(Store.lastPerformance(e)).filter(x => x.reps >= 2).length;
      const doubles = max >= 2 ? Math.min(5, done + 1) : 0;
      e.sets = Array.from({ length: 5 }, (_, i) => strictSet(i < doubles ? 2 : 1));
      e.progressNote = `Best strict set: ${max}. Full rest between sets; build from singles to doubles.`;
    }
    if (due) {
      e.sets.unshift(test);
      e.progressNote += ' Test first: one strict set, as many as you can.';
    }
  } else if (e.pullup === 'negatives') {
    if (max >= 3) {
      e.skipped = true;
      e.skipReason = 'Not needed now: you can do 3 strict pull-ups.';
      return;
    }
    const goal = negativeGoal(Store.lastPerformance(e));
    const count = max ? 2 : 3;
    e.sets = Array.from({ length: count }, () => strictSet(goal.reps, { down: goal.down }));
    e.cue = NEGATIVE_CUE(goal.down);
    e.progressNote = `Today: ${count} × ${goal.reps}, ${goal.down} sec down.${goal.down === 5 ? ' Build to 5 reps, then slow down to 8 sec.' : ''} Sore elbows? Skip these first.`;
  } else if (e.pullup === 'assisted') {
    if (max >= 8) {
      if (hasMain) { e.skipped = true; e.skipReason = 'Band work is done: you can do 8 strict pull-ups.'; return; }
      Object.assign(e, { name: 'Pull-ups', equipment: 'bodyweight', effort: 'pullup', cue: 'Strict.', sets: strictSets(max) });
      delete e.repMax;
      e.progressNote = `Strict now, no band. Today: ${PULLUP_GOAL.sets} × ${e.sets[0].target.reps}.`;
      return;
    }
    const names = bandNames();
    const work = countedSets(Store.lastPerformance(e));
    const lastBand = work.find(x => x.band)?.band;
    let band = names.includes(lastBand) ? lastBand : names[names.length - 1];
    const top = e.repMax || 8;
    const bottom = e.sets.find(x => !x.warmup)?.target?.reps || 5;
    let goal = bottom;
    const easy = work.length && work.every(x => (x.reps || 0) >= top && (!x.rpe || 10 - x.rpe >= 1));
    if (easy && names.indexOf(lastBand) > 0) {
      band = names[names.indexOf(lastBand) - 1];
      e.progressNote = `↓ Lighter band: ${band}. You got ${top} on every set with ${lastBand}.`;
    } else {
      if (work.length) goal = Math.max(bottom, Math.min(top, Math.min(...work.map(x => x.reps || 0)) + 1));
      e.progressNote = `Band: ${band}. Aim for ${goal} today. Move to a lighter band once every set reaches ${top}.`;
    }
    e.sets.forEach(x => { x.band = band; x.reps = goal; x.target = { reps: goal, weight: null, seconds: null }; });
  }
}
// Runs the steps on a new workout, plus a heads-up after 4 weeks without progress.
function applyPullupPlan(exercises) {
  const max = strictPullupMax();
  const list = exercises.filter(e => e.pullup);
  const hasMain = list.some(e => e.pullup === 'main');
  list.forEach(e => applyPullupStep(e, max, hasMain));
  const first = list.find(e => !e.skipped);
  if (first && pullupsStalled()) first.progressNote = `Pull-ups haven’t improved in 4 weeks: time to change something in the plan. ${first.progressNote || ''}`;
}

/* ---------- Checkpoints ---------- */

const runSessions = () => Store.sessions.filter(s => s.kind === 'run');
const longestContinuousJog = () => Math.max(0, ...runSessions().map(s => s.run?.continuous || 0));
// The last 7 mornings all checked in and calm.
function calmWeek() {
  const list = Store.checkins;
  for (let i = 0; i < 7; i++) {
    const day = dayKey(addDays(new Date(), -i));
    const c = list.find(x => x.day === day);
    if (!c || !isCalm(c, list[list.indexOf(c) - 1])) return false;
  }
  return true;
}

// Every checkpoint below needs your feet off the floor (jumping, hopping,
// running or single-leg work), so they all wait while feet-planted is on.
const CHECKPOINTS = [
  { id: 'rope', title: 'Jump rope (late Phase 1)', phase: 1, items: [
    { id: 'rope-calf', text: '15 easy single-leg calf raises on the left' },
    { id: 'rope-knees', text: 'Knees calm for a week (7 morning check-ins)', auto: calmWeek },
  ] },
  { id: 'p2', title: 'Ready for Phase 2', phase: 1, unlocks: 2, items: [
    { id: 'p2-jog', text: 'Jog 20 min without stopping', auto: () => longestContinuousJog() >= 20 },
    { id: 'p2-calf', text: '20 single-leg calf raises on the left' },
    { id: 'p2-hops', text: '10 single-leg hops on the left' },
    { id: 'p2-knees', text: 'Knees within the pain rule this week', auto: () => Store.checkins.length > 0 && !flaresSince(7).length },
  ] },
  { id: 'p3', title: 'Ready for Phase 3', phase: 2, unlocks: 3, items: [
    { id: 'p3-run', text: 'Run 30 min easy', auto: () => longestContinuousJog() >= 30 },
    { id: 'p3-jumps', text: '2 weeks of Phase 2 jumps with no next-morning flare-up', auto: () => {
      const st = Store.settings;
      return st.phase >= 2 && !!st.phaseStartedAt && Date.now() - new Date(st.phaseStartedAt) >= 14 * 864e5 && !flaresSince(14).length;
    } },
  ] },
];
const itemMet = item => (item.auto ? item.auto() : false) || !!Store.settings.checkpoints?.[item.id];
const checkpointMet = cp => cp.items.every(itemMet);

function setPhase(phase) {
  Store.setSetting('phase', phase);
  Store.setSetting('phaseStartedAt', new Date().toISOString());
}

/* ---------- What to do today ---------- */
// Lifting comes first. A lift missed yesterday moves to today (and today's
// run is dropped). Miss more than one day and the missed lifts are skipped.
// Never two sessions in a day, never two lower days in a row.

const isLift = s => s.kind !== 'run';
const routineIsLower = r => r?.focus === 'lower' || (!r?.focus && /lower|leg|squat|dead/i.test(r?.name || ''));

function todayPlan(now = new Date()) {
  const sched = Store.settings.schedule || {};
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const monday = mondayOf(today);
  const sessions = Store.sessions;
  const doneToday = sessions.filter(s => sameDay(s.startedAt, today));
  const weekSessions = sessions.filter(s => new Date(s.startedAt) >= monday);

  // This week's lifts up to today that haven't been done yet.
  const pending = [];
  for (let d = new Date(monday); d <= today; d = addDays(d, 1)) {
    const r = Store.getRoutine(sched[d.getDay()]);
    if (!r) continue;
    if (weekSessions.some(s => s.routineId === r.id)) continue;
    pending.push({ routine: r, late: Math.round((today - d) / 864e5) });
  }
  // More than one day behind: skip what was missed, carry on as planned.
  let due = pending;
  let skipped = [];
  if (pending.length && pending[0].late >= 2) {
    skipped = pending.filter(p => p.late >= 1);
    due = pending.filter(p => p.late === 0);
  }
  const runToday = String(sched[today.getDay()] || '').startsWith('run') ? sched[today.getDay()] : null;

  if (doneToday.length) {
    return { kind: 'done', sessions: doneToday, next: nextUp(today, 1) };
  }
  if (due.length) {
    const p = due[0];
    // Two lower days in a row? Rest the legs today.
    const yesterday = sessions.filter(s => sameDay(s.startedAt, addDays(today, -1)) && isLift(s));
    if (routineIsLower(p.routine) && yesterday.some(s => routineIsLower(Store.getRoutine(s.routineId)))) {
      return { kind: 'rest', note: `Legs need a day: ${p.routine.name} tomorrow.`, skipped };
    }
    const moved = p.late === 1;
    return {
      kind: 'lift', routine: p.routine, moved, skipped,
      note: moved ? `Moved from yesterday.${runToday ? ' Today’s run is dropped: lifting comes first.' : ''}` : '',
    };
  }
  if (runToday) {
    const plan = plannedRun(runToday, today);
    if (plan) return { kind: 'run', plan, skipped };
  }
  return { kind: 'rest', skipped, next: nextUp(today, 1) };
}

// The next scheduled lift or run after today: { label, when }.
function nextUp(from, startOffset) {
  const sched = Store.settings.schedule || {};
  for (let i = startOffset; i < 8; i++) {
    const d = addDays(from, i);
    const v = sched[d.getDay()];
    const r = Store.getRoutine(v);
    const when = i === 1 ? 'tomorrow' : DAY_NAMES[d.getDay()];
    if (r) return { label: r.name, when };
    if (v === 'run' || v === 'run-easy') return { label: feetPlanted() ? 'Walk' : 'Run', when };
  }
  return null;
}
