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
const negatives = () => planEx('Pull-up negatives', { type: 'bodyweight', equipment: 'bodyweight', effort: 'pullup', rest: [60, 60],
  pullup: 'negatives', cue: '5-sec lowering.', progression: 'none', sets: planSets(2, 3) });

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
const UPPER_AUX = () => [
  planEx('Chest-supported DB row', { equipment: 'dumbbell', effort: 'moderate', rest: [60, 60], repMax: 14, supersetNext: true, sets: planSets(3, 10, 40) }),
  planEx('Seated DB shoulder press', { equipment: 'dumbbell', effort: 'moderate', rest: [60, 60], repMax: 12, sets: planSets(3, 8, 30) }),
  planEx('DB fly', { equipment: 'dumbbell', effort: 'failLast', rest: [60, 60], repMax: 16, cue: 'Flat bench, slight bend in the elbows, stretch at the bottom.', sets: planSets(3, 12, 20) }),
  planEx('Lat pulldown', { equipment: 'cable', effort: 'moderate', rest: [60, 60], repMax: 14, supersetNext: true, cue: 'High pulley, close/neutral grip, 3-sec lowering.', sets: planSets(3, 10, 120) }),
  planEx('Lean-in DB lateral raise', { equipment: 'dumbbell', effort: 'failLast', rest: [60, 60], repMax: 19, sets: planSets(3, 15, 15) }),
  planEx('Cable tricep pushdown', { equipment: 'cable', effort: 'failLast', rest: [45, 45], repMax: 16, supersetNext: true, cue: 'High pulley, rope.', sets: planSets(2, 12, 30) }),
  planEx('Incline DB curl', { equipment: 'dumbbell', effort: 'failLast', rest: [45, 45], repMax: 14, sets: planSets(2, 10, 15) }),
  pushupMax(),
];
// The upper auxiliaries with the day's core exercise just before the push-up set.
const withCore = (aux, core) => [...aux.slice(0, -1), core, aux.at(-1)];
const LOWER_AUX = () => [
  planEx('Barbell hip thrust', { equipment: 'barbell', effort: 'moderate', rest: [60, 60], lower: true, supersetNext: true, sets: planSets(3, 10, 135) }),
  planEx('Cable leg extension', { equipment: 'cable', effort: 'about2', rest: [60, 60], repMax: 12, perSide: 'leg', tempo: '3-0-3', askPain: true,
    cue: 'Low pulley, ankle strap. Knee pain 3/10 max.', sets: planSets(3, 10, 20) }),
  planEx('Lying cable hamstring curl', { equipment: 'cable', effort: 'failLast', rest: [45, 45], repMax: 12, perSide: 'leg', sets: planSets(2, 10, 15) }),
];

// Upper A = chest, Upper B = back, Lower A = deadlift, Lower B = squat.
const PLAN_ROUTINES = [
  { planKey: 'upperA', name: 'Upper A', focus: 'upper', day: 1, exercises: () => [
    WARMUP.carry(), WARMUP.pullAparts(),
    planEx('Bench press', { equipment: 'barbell', effort: 'heavy', rest: [120, 180], main: true, autoWarmups: true, smallJumps: true, cue: 'Safeties set.', sets: planSets(3, 5, 185) }),
    planEx('Incline bench press', { equipment: 'barbell', effort: 'moderate', rest: [90, 90], repMax: 10, smallJumps: true, cue: 'Bench at 45 degrees.', sets: planSets(3, 8, 115) }),
    ...withCore(UPPER_AUX(), CORE.legRaise()),
  ] },
  { planKey: 'lowerA', name: 'Lower A', focus: 'lower', day: 2, exercises: () => [
    WARMUP.carry(), WARMUP.spanish(),
    { name: 'Jump work', type: 'bodyweight', kind: 'jumps', jumpDay: 'tue', sets: [] },
    planEx('Deadlift', { equipment: 'barbell', effort: 'heavy', rest: [120, 180], main: true, autoWarmups: true, lower: true, sets: planSets(3, 5, 255) }),
    planEx('Goblet squat', { equipment: 'dumbbell', effort: 'moderate', rest: [60, 90], repMax: 14, lower: true, cue: 'One dumbbell held at your chest.', sets: planSets(3, 10, 40) }),
    ...LOWER_AUX(), CORE.pallof(), deadHang(),
  ] },
  { planKey: 'upperB', name: 'Upper B', focus: 'upper', day: 4, exercises: () => [
    WARMUP.carry(), WARMUP.pullAparts(),
    planEx('Pull-ups', { type: 'bodyweight', equipment: 'bodyweight', effort: 'pullup', rest: [90, 120], pullup: 'main', main: true, cue: 'Strict.', progression: 'none', sets: planSets(5, 1) }),
    negatives(),
    planEx('Band-assisted pull-ups', { type: 'bodyweight', equipment: 'band', effort: 'one', rest: [90, 90], pullup: 'assisted', repMax: 8, progression: 'none', cue: 'Note which band you used.', sets: planSets(2, 5) }),
    ...withCore(UPPER_AUX(), CORE.deadBug()),
  ] },
  { planKey: 'lowerB', name: 'Lower B', focus: 'lower', day: 5, exercises: () => [
    WARMUP.carry(), WARMUP.spanish(),
    { name: 'Jump work', type: 'bodyweight', kind: 'jumps', jumpDay: 'fri', sets: [] },
    planEx('Back squat', { equipment: 'barbell', effort: 'heavy', rest: [120, 180], main: true, autoWarmups: true, lower: true, sets: planSets(3, 5, 195) }),
    planEx('Romanian deadlift', { equipment: 'barbell', effort: 'moderate', rest: [60, 90], lower: true, sets: planSets(3, 8, 135) }),
    ...LOWER_AUX(), CORE.sidePlank(), deadHang(),
  ] },
];
// Bumped when the four days above change, so Home can offer the update.
const PLAN_VERSION = 3;
const planOutdated = () => programOn() && (Store.settings.planVersion || 1) < PLAN_VERSION;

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
// Singles, negatives and band work until 3 strict reps. Then 3 × (max − 1).
// The band gets lighter as assisted sets get easy, and goes at 8 strict reps.

const PULLUP = /^(strict )?pull-?ups?( singles)?$/i;
function strictPullupMax() {
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  let recent = 0, ever = 0;
  for (const s of Store.sessions) {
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

// Changes a session exercise to match the pull-up step you're on.
function applyPullupStep(e, max) {
  if (e.pullup === 'main') {
    if (max >= 3) {
      const reps = max - 1;
      e.sets = planSets(3, reps).map(x => ({ ...x, target: { reps, weight: null, seconds: null }, done: false }));
      e.progressNote = `Best strict set: ${max}. Today: 3 × ${reps}.`;
    } else {
      e.progressNote = `Singles until you can do 3 strict reps${max ? ` (best so far: ${max})` : ''}.`;
    }
    // A max test every 2 weeks.
    const last = lastPullupTest();
    if (!last || Date.now() - new Date(last.startedAt) > 13 * 864e5) {
      e.sets.unshift({ warmup: false, test: true, max: true, target: { reps: null, weight: null, seconds: null }, reps: null, weight: null, seconds: null, done: false });
      e.progressNote += ' Test first: one strict set, as many as you can.';
    }
  } else if (e.pullup === 'negatives' && max >= 3) {
    e.skipped = true;
    e.skipReason = 'Not needed now: you can do 3 strict pull-ups.';
  } else if (e.pullup === 'assisted') {
    if (max >= 8) { e.skipped = true; e.skipReason = 'Band work is done: you can do 8 strict pull-ups.'; return; }
    const names = bandNames();
    const last = Store.lastPerformance(e);
    const lastBand = last?.sets.find(x => x.band)?.band;
    let band = lastBand && names.includes(lastBand) ? lastBand : names[names.length - 1];
    const work = last ? last.sets.filter(x => !x.warmup) : [];
    const top = e.repMax || 8;
    const easy = work.length && work.every(x => (x.reps || 0) >= top && (!x.rpe || 10 - x.rpe >= 1));
    if (easy && lastBand && names.indexOf(lastBand) > 0) {
      band = names[names.indexOf(lastBand) - 1];
      e.progressNote = `↓ Lighter band: ${band}. ${top} reps felt easy with ${lastBand}.`;
    } else if (!e.progressNote) {
      e.progressNote = `Band: ${band}. Move to a lighter band once every set reaches ${top}.`;
    }
    e.sets.forEach(x => { x.band = band; });
  }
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
