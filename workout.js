// Workout tab: pick a routine, log each set, optional rest timer, finish.

/* ---------- Small helpers ---------- */

const REST_CHOICES = [60, 90, 120, 180, 0]; // seconds; 0 = timer off
// When the current rest countdown ends (or null). Remembered across reloads,
// since phones sometimes reload a page after the screen locks.
let restEndsAt = (() => {
  try { return Number(localStorage.getItem('workout-rest-ends')) || null; } catch { return null; }
})();
function saveRestEnd() {
  try {
    if (restEndsAt) localStorage.setItem('workout-rest-ends', String(restEndsAt));
    else localStorage.removeItem('workout-rest-ends');
  } catch {}
}
let toastText = null;    // one-time message such as "Workout saved"

function restSeconds() { return Store.settings.restSeconds; }
function setRestSeconds(v) { Store.setSetting('restSeconds', v); }
// Rest after a set. Exercises from the training plan have their own rest;
// others use Settings > Workout. Turning the timer off turns it all off.
function restAfter(ex, set) {
  const st = Store.settings;
  if (!st.restSeconds) return 0;
  if (set.warmup) return st.warmupRestSeconds ?? (ex.rest ? Math.min(60, ex.rest[0]) : st.restSeconds);
  if (ex.rest) return ex.rest[0];
  return st.restSeconds;
}
const usesOwnRest = s => s.exercises.some(e => e.rest);
const restText = r => (!r || !r[1] ? '' : r[0] === r[1] ? mmss(r[0]) : `${mmss(r[0])}–${mmss(r[1])}`);

const shortDate = iso => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const clock = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const mmss = secs => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

// Date and time boxes (<input type="date"> / "time") use local "2026-11-27" and "18:05".
const pad2 = n => String(n).padStart(2, '0');
const dateInput = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const timeInput = iso => { const d = new Date(iso); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fromInputs = (date, time) => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).toISOString();
};

// How a set reads in text, e.g. "8 × 135", "10 +25", "60s", "8 · Red band".
function fmtSet(type, s) {
  if (s.band) return `${s.reps ?? '–'} · ${s.band}`;
  if (type === 'time') {
    if (s.seconds == null) return s.weight ? `${s.weight} lbs` : '–';
    return `${s.seconds}s${s.weight ? ` @ ${s.weight}` : ''}`;
  }
  if (type === 'bodyweight') return `${s.reps ?? '–'}${s.weight ? ` +${s.weight}` : ''}`;
  return `${s.reps ?? '–'} × ${s.weight ?? '–'}`;
}

// Leg and hip exercises usually go up in bigger jumps than upper-body ones.
// Exercises from the training plan say so themselves (`lower`).
const LOWER_BODY = /squat|dead ?lift|rdl|leg|lunge|hip|glute|calf|step.?up|good ?morning|split/i;
const isLowerBody = ex => (typeof ex.lower === 'boolean' ? ex.lower : LOWER_BODY.test(ex.name));

// Whether an exercise uses a barbell (shows plate loading).
function isBarbell(ex) {
  return ex.type === 'weight' && equipmentOf(ex) === 'barbell';
}

// Fields from the training plan that a workout keeps for each exercise.
const PLAN_FIELDS = ['equipment', 'lower', 'repMin', 'repMax', 'repStep', 'inc', 'perSide', 'effort', 'rest', 'tempo', 'cue', 'max', 'askPain',
  'block', 'main', 'progression', 'pullup', 'smallJumps', 'jump', 'generated', 'fromId'];
const planFields = ex => Object.fromEntries(PLAN_FIELDS.filter(k => ex[k] !== undefined).map(k => [k, ex[k]]));

/* ---------- Starting a workout ---------- */

// Line up last time's sets with today's: 1st warm-up with 1st warm-up,
// 1st working set with 1st working set, and so on.
// Drop sets and test sets are extras, so they're left out of the lineup.
function matchLastSets(lastSets, routineSets) {
  const pools = { warm: lastSets.filter(s => s.warmup), work: lastSets.filter(s => !s.warmup && !s.drop && !s.test) };
  const used = { warm: 0, work: 0 };
  return routineSets.map(t => {
    const k = t.warmup ? 'warm' : 'work';
    return pools[k][used[k]++] || null;
  });
}

// "2-3" → [2, 3]
const effortRange = text => String(text).split('-').map(Number);
const repsLeft = set => (set.rpe ? 10 - set.rpe : null); // saved as RPE; 10 = 0 reps left

// The reps-left aim for one set ([lo, hi]), or null when there's nothing to
// aim for (jumps, warm-ups). [0, 0] means "to failure".
function effortAimFor(ex, isLast, set) {
  if (set?.test) return [1, 1];
  if (ex.effort) { const e = EFFORTS[ex.effort]; return e ? (isLast ? e.last : e.early) : null; }
  const st = Store.settings;
  return effortRange(isLast ? st.effortLast : st.effortEarly);
}

const workingSets = sets => sets.filter(s => !s.warmup && !s.drop && !s.test);
const missedReps = sets => sets.some(s => s.target?.reps && (s.reps ?? 0) < s.target.reps);

// The position of the last working set (warm-ups, drops and tests don't count).
const lastWorkingIndex = sets => sets.map((x, i) => (x.warmup || x.drop || x.test ? -1 : i)).filter(i => i >= 0).pop();
const isToFailure = aim => !!aim && aim[0] === 0 && aim[1] === 0;

// How an exercise gets heavier:
// - A rep ladder (repStep is set, e.g. 4 → 5 → 6 or 8 → 10 → 12): climb one
//   step each time you hit the goal on every set. Weight only goes up after
//   the top step, then you start again from the bottom one.
// Without a ladder:
// - 'barbell': add +5 (upper) or +10 (lower) when you hit every rep, as your
//   plates allow; if the smallest jump is too big, add reps first.
// - 'double': build to the top of the rep range on every set, then the next
//   weight you own, back to the bottom of the range.
// - 'none': no suggestions.
function progressionKind(ex) {
  if (ex.progression) return ex.progression;
  if (ex.type !== 'weight') return 'none';
  return equipmentOf(ex) === 'barbell' ? 'barbell' : 'double';
}

// What to lift today, from the last two times. Returns
// { weight, from, reps, note }: weight = today's working weight (null = as
// last time), from = last time's working weight, reps = today's target reps.
function progression(ex, history) {
  const st = Store.settings;
  const none = { weight: null, from: null, reps: null, note: '' };
  const kind = progressionKind(ex);
  const last = history[0];
  if (!st.autoIncrease || kind === 'none' || ex.type !== 'weight' || !last) return none;
  const work = workingSets(last.sets);
  const W = Math.max(0, ...work.map(s => s.weight || 0));
  if (!work.length || !W) return none;

  const bottom = ex.sets.find(s => !s.warmup)?.reps || work[0].target?.reps || work[0].reps;
  const top = Math.max(bottom, ex.repMax || bottom);
  const lastGoal = Math.max(0, ...work.map(s => s.target?.reps || 0)) || bottom;
  const inc = kind === 'barbell' ? (isLowerBody(ex) ? st.incLower : st.incUpper) : st.incUpper;
  const loadable = !!loadsFor(ex);
  const step = dir => (loadable ? nextLoad(ex, W, dir) : Math.max(0, W + dir * inc));
  const unit = equipmentOf(ex) === 'dumbbell' ? 's' : ' lbs';
  const result = (weight, reps, note) => ({ weight, from: W, reps, note });

  if (ex.repStep && top > bottom) return ladderProgression(ex, history, { work, W, bottom, top, inc, loadable, step, unit, result, lastGoal });

  // Missed reps two sessions in a row at the same weight: back off ~10%.
  const before = history[1] ? workingSets(history[1].sets) : [];
  if (missedReps(work) && before.length && missedReps(before) && Math.max(...before.map(s => s.weight || 0)) === W) {
    let lighter = loadable ? loadAtMost(ex, W * 0.9) : Math.round((W * 0.9) / st.weightStep) * st.weightStep;
    if (lighter >= W) lighter = step(-1) ?? W;
    return result(lighter, bottom, `↓ ${lighter}${unit}: you missed your reps two sessions in a row. Drop about 10% and build back up.`);
  }

  // Reps left vs. your target, off by 2 or more: one step up or down.
  const rated = work.map((s, i) => ({ s, aim: effortAimFor(ex, i === work.length - 1) }))
    .filter(x => repsLeft(x.s) !== null && x.aim && x.aim[1] > 0);
  if (rated.length) {
    const off = rated.reduce((n, { s, aim }) => {
      const left = repsLeft(s);
      return n + (left < aim[0] ? left - aim[0] : left > aim[1] ? left - aim[1] : 0);
    }, 0) / rated.length;
    if (off >= 2) {
      const up = step(1);
      if (up) return result(up, lastGoal, `↑ ${up}${unit}: your sets had 2+ more reps left than your target.`);
    }
    if (off <= -2) {
      const down = step(-1);
      if (down) return result(down, lastGoal, `↓ ${down}${unit}: your sets were 2+ reps harder than your target.`);
    }
  }
  if (ex.effort === 'heavy' && work.some(s => repsLeft(s) === 0)) {
    return result(W, lastGoal, 'Same weight: you hit 0 reps left. Keep these 1–2 reps short of failure.');
  }
  if (missedReps(work)) return result(W, lastGoal, 'Same weight: hit all your target reps first.');

  // A range (e.g. 10–14): build to the top on every set first.
  const atTop = work.every(s => (s.reps ?? 0) >= top);
  if (top > bottom && !atTop) {
    return result(W, bottom, `Same weight: build to ${work.length} × ${top}, then go up.`);
  }

  if (kind === 'double') {
    const up = step(1);
    if (!up) return result(W, bottom, `You're at your heaviest (${W}${unit}): keep adding reps.`);
    const back = top > bottom ? ` Back to ${bottom} reps.` : '';
    return result(up, bottom, `↑ ${up}${unit}: you hit ${top > bottom ? `${work.length} × ${top}` : 'every rep'} last time.${back}`);
  }

  // Barbell: +5 / +10, or +2.5 on bench, incline and rows once a +5 jump
  // has stalled and you own 1.25 lb plates.
  let jump = inc;
  const stalled = history.some(h => missedReps(workingSets(h.sets)));
  if (ex.smallJumps && stalled && Number(st.plateCounts?.[1.25]) > 0) jump = 2.5;
  const target = loadable ? loadAtLeast(ex, W + jump) : W + jump;
  if (target && target - W <= jump + 1e-9) {
    const back = top > bottom || lastGoal > bottom ? ` Back to ${bottom} reps.` : '';
    return result(target, bottom, `↑ +${+(target - W).toFixed(2)} lbs: you hit every rep last time.${back}`);
  }
  // The smallest jump your plates allow is too big: add reps first
  // (3×5 → 3×6 → 3×7), then jump and drop back to 5.
  const smallest = step(1);
  if (!smallest) return result(W, lastGoal, 'You can’t load any heavier with your plates: keep adding reps.');
  if (top === bottom && lastGoal < bottom + 2) {
    return result(W, lastGoal + 1, `Same weight, ${lastGoal + 1} reps: the smallest jump your plates allow is +${+(smallest - W).toFixed(2)} lbs.`);
  }
  return result(smallest, bottom, `↑ +${+(smallest - W).toFixed(2)} lbs and back to ${bottom} reps.`);
}

// The steps of a rep ladder, e.g. [8, 10, 12].
function repRungs(bottom, ex) {
  const rungs = [];
  for (let r = bottom; r < ex.repMax; r += ex.repStep) rungs.push(r);
  return [...rungs, ex.repMax];
}

// Working sets that fell short of `bottom` reps. On auxiliaries, a set you
// finished with drop sets counts: 5 reps + a drop of 3 = 8.
function shortSets(ex, sets, bottom) {
  return sets.filter((s, i) => {
    if (s.warmup || s.drop || s.test) return false;
    let reps = s.reps ?? 0;
    if (!ex.main) for (let j = i + 1; sets[j]?.drop; j++) reps += sets[j].reps ?? 0;
    return reps < bottom;
  });
}

function ladderProgression(ex, history, { work, W, bottom, top, inc, loadable, step, unit, result, lastGoal }) {
  const lowest = Math.min(...work.map(s => s.reps ?? 0));
  if (lowest >= top) {
    // +2.5 on bench and incline once a +5 jump has stalled (needs 1.25s).
    let jump = ex.inc || inc;
    const stalled = history.some(h => missedReps(workingSets(h.sets)));
    if (ex.smallJumps && stalled && Number(Store.settings.plateCounts?.[1.25]) > 0) jump = 2.5;
    const up = equipmentOf(ex) === 'dumbbell' ? step(1) : loadable ? loadAtLeast(ex, W + jump) : W + jump;
    if (!up) return result(W, top, `You're at your heaviest (${W}${unit}): keep adding reps.`);
    const bridge = !ex.main && up > W * 1.1 ? ` Can't get ${bottom}? Finish the set with a drop to ${W}${unit}.` : '';
    return result(up, bottom, `↑ ${up}${unit}: you hit ${work.length} × ${top} last time. Back to ${bottom} reps.${bridge}`);
  }

  // Short of the bottom step two sessions in a row: back off about 10%.
  const before = history[1];
  if (before && shortSets(ex, history[0].sets, bottom).length && shortSets(ex, before.sets, bottom).length
    && Math.max(0, ...workingSets(before.sets).map(s => s.weight || 0)) === W) {
    let lighter = loadable ? loadAtMost(ex, W * 0.9) : Math.round((W * 0.9) / Store.settings.weightStep) * Store.settings.weightStep;
    if (lighter >= W) lighter = step(-1) ?? W;
    return result(lighter, bottom, `↓ ${lighter}${unit}: under ${bottom} reps two sessions in a row. Drop about 10% and build back up.`);
  }

  if (lowest < bottom) return result(W, bottom, `Same weight: get ${bottom} on every set first.`);
  const rungs = repRungs(bottom, ex);
  if (rungs.includes(lastGoal) && lowest < lastGoal) return result(W, lastGoal, `Same weight: get ${lastGoal} on every set first.`);
  const goal = rungs.find(r => r > lowest);
  return result(W, goal, `Same weight, ${goal} reps today.${goal === top ? ' Hit them all and the weight goes up.' : ''}`);
}

// The weight to drop to on an auxiliary that just got heavier: the one you
// came from. Stays the same until you get the bottom reps without drops.
function dropWeightFor(ex, prog, history) {
  if (ex.main || !ex.repStep || !history[0]) return undefined;
  if (prog.weight != null && prog.weight > prog.from) return prog.from;
  const top = h => Math.max(0, ...workingSets(h.sets).map(s => s.weight || 0));
  const W = top(history[0]);
  const lastDrop = history[0].sets.find(s => s.drop && s.weight && s.weight < W);
  if (lastDrop) return lastDrop.weight;
  const bottom = ex.sets.find(s => !s.warmup)?.reps || 0;
  if (!workingSets(history[0].sets).some(s => (s.reps ?? 0) < bottom)) return undefined;
  return history.slice(1).map(top).find(w => w && w < W);
}

// The type an exercise had the last time you did it or planned it.
function knownType(name) {
  const key = name.trim().toLowerCase();
  for (let i = Store.sessions.length - 1; i >= 0; i--) {
    const hit = Store.sessions[i].exercises.find(e => e.name.trim().toLowerCase() === key);
    if (hit) return hit.type;
  }
  for (const r of Store.routines) {
    const hit = r.exercises.find(e => e.name.trim().toLowerCase() === key);
    if (hit) return hit.type;
  }
  // Never done or planned: guess from the name.
  if (/plank|hold|hang|wall sit|carry/i.test(name)) return 'time';
  if (/push.?up|pull.?up|chin.?up|\bdips?\b|sit.?up|crunch|burpee|leg raise|lunge walk/i.test(name)) return 'bodyweight';
  return null;
}

// A new exercise for the workout in progress (from "Swap" or "Add").
// Uses last time's numbers when you've done it before. A swap keeps the
// rest, effort target and rep range of the exercise it replaces.
function sessionExerciseFrom(name, plannedSets, fallbackType, keep = {}) {
  const type = knownType(name) || fallbackType || 'weight';
  const base = { id: Store.id(), name, type };
  const last = Store.lastPerformance(base);
  const targets = plannedSets?.length ? plannedSets
    : last ? last.sets.filter(x => !x.drop && !x.test).map(x => ({ warmup: x.warmup, reps: x.reps, weight: x.weight, seconds: x.seconds }))
    : [1, 2, 3].map(() => ({ warmup: false, reps: 8, weight: null, seconds: 60 }));
  const prev = last ? matchLastSets(last.sets, targets) : [];
  const kept = Object.fromEntries(['rest', 'effort', 'repMin', 'repMax', 'repStep', 'perSide', 'block', 'supersetNext'].filter(k => keep[k] !== undefined).map(k => [k, keep[k]]));
  return {
    ...base,
    ...kept,
    note: '',
    last,
    sets: targets.map((t, i) => ({
      warmup: t.warmup,
      side: t.side,
      target: null,
      reps: prev[i]?.reps ?? t.reps,
      weight: prev[i]?.weight ?? (type === 'weight' && plannedSets ? null : t.weight),
      seconds: prev[i]?.seconds ?? t.seconds,
      done: false,
    })),
  };
}

// Two warm-up sets before the first working set: about 50% × 5 and 75% × 3,
// rounded to weights you can load.
function addWarmups(ex, { quiet = false } = {}) {
  const work = ex.sets.find(x => !x.warmup);
  const top = work?.weight;
  if (!top) return quiet || alert('Enter the weight for your first working set first.');
  const st = Store.settings;
  const loadable = !!loadsFor(ex);
  const round = w => (loadable ? loadAtMost(ex, w) : Math.round(w / 5) * 5);
  const minimum = isBarbell(ex) ? st.barWeight : 0;
  const weights = [];
  for (const [pct, reps] of [[0.5, 5], [0.75, 3]]) {
    const w = Math.max(minimum, round(top * pct));
    if (w < top && !weights.some(x => x.weight === w)) weights.push({ weight: w, reps });
  }
  // Replace any warm-ups you haven't done yet.
  const keep = ex.sets.filter(x => !x.warmup || x.done);
  ex.sets = [
    ...weights.map(w => ({ warmup: true, target: null, reps: w.reps, weight: w.weight, seconds: null, done: false })),
    ...keep,
  ];
}

// The burnout set at the end of every workout (Settings > Workout): one set,
// as many reps as you can. The goal is your starting goal or one more than
// your best, whichever is higher.
function finisherExercise() {
  const st = Store.settings;
  const name = st.finisherName.trim();
  const key = name.toLowerCase();
  const results = Store.sessions
    .flatMap(s => s.exercises.filter(e => e.name.trim().toLowerCase() === key))
    .map(e => Math.max(0, ...e.sets.filter(x => !x.warmup).map(x => x.reps || 0)));
  const best = results.length ? Math.max(...results) : 0;
  const goal = Math.max(st.finisherGoal, best + 1);
  return {
    id: Store.id(),
    name,
    type: 'bodyweight',
    finisher: true,
    note: '',
    last: Store.lastPerformance({ id: null, name }),
    progressNote: `Burnout: as many as you can. ${best ? `Best ${best} · ` : ''}Goal ${goal}`,
    sets: [{ warmup: false, target: { reps: goal, weight: null, seconds: null }, reps: null, weight: null, seconds: null, done: false }],
  };
}

// The routine's exercises for today: other phases' exercises left out, jump
// work filled in for your phase, and (short session) only the warm-up, main
// lift and A pair. Returns { list, omitted } (omitted = routine exercise ids
// left out on purpose, so "update the routine" doesn't remove them).
function exercisesForToday(r, { short = false } = {}) {
  const phase = Store.settings.phase || 1;
  const feet = feetPlanted();
  const omitted = [];
  let list = [];
  for (const e of r.exercises) {
    if (!inPhase(e, phase)) { omitted.push(e.id); continue; }
    if (e.kind === 'jumps') {
      omitted.push(e.id);
      if (!feet) list.push(...jumpExercises(e.jumpDay, phase).map(j => ({ ...j, id: Store.id(), generated: true, fromId: e.id })));
      continue;
    }
    const f = feet ? feetPlantedVersion(e) : e;
    if (!f) { omitted.push(e.id); continue; } // left out until you're cleared
    list.push(f);
  }
  if (short) {
    const labels = exerciseLabels(list);
    const pullDay = list.some(e => e.pullup === 'main');
    const keep = list.filter((e, i) => e.block === 'warmup' || e.main || (pullDay && e.pullup) || /^A\d$/.test(labels[i]));
    list.forEach(e => { if (!keep.includes(e) && !e.generated) omitted.push(e.id); });
    list = keep;
  }
  return { list, omitted };
}

// Heavy triple test on the main lifts, the week before a lighter week
// (at most once every 3 weeks per lift).
function strengthTestDue(ex) {
  const st = Store.settings;
  if (!ex.main || !isBarbell(ex) || !st.deloadEvery || inDeloadWeek()) return false;
  if (trainingWeeksSinceDeload() < st.deloadEvery - 1) return false;
  const recent = Store.lastPerformances(ex, 6).filter(h => Date.now() - new Date(h.date) < 21 * 864e5);
  return !recent.some(h => h.sets.some(x => x.test));
}

function startWorkout(routineId, { short = false } = {}) {
  const r = Store.getRoutine(routineId);
  if (!r) return;
  const { list, omitted } = exercisesForToday(r, { short });
  const deloadPct = inDeloadWeek() ? Store.settings.deloadPercent : 0;
  const session = {
    id: Store.id(),
    routineId: r.id,
    routineName: r.name,
    startedAt: new Date().toISOString(),
    notes: '',
    short: short || undefined,
    phase: r.planKey ? Store.settings.phase || 1 : undefined,
    omitted,
    exercises: list.map(ex => {
      // Lighter-week workouts don't count as "last time": weights carry on from before.
      const all = Store.lastPerformances(ex, 8);
      const usual = all.filter(h => !h.deload);
      const history = (usual.length ? usual : all).slice(0, 3);
      const last = history[0] || null;
      const prev = last ? matchLastSets(last.sets, ex.sets) : [];
      const deload = deloadPct && ex.type === 'weight' ? deloadPct : 0;
      const prog = deload ? { weight: null, reps: null, note: '' } : progression(ex, history);
      const lighter = w => {
        if (w == null) return w;
        const x = (w * deload) / 100;
        return loadsFor(ex) ? loadAtMost(ex, x) : Math.max(0, Math.round(x / Store.settings.weightStep) * Store.settings.weightStep);
      };
      const e = {
        id: ex.id,
        name: ex.name,
        type: ex.type,
        ...planFields(ex),
        supersetNext: !!ex.supersetNext,
        repMin: ex.repStep ? ex.sets.find(x => !x.warmup)?.reps : undefined,
        dropTo: deload ? undefined : dropWeightFor(ex, prog, history),
        note: '',
        last, // shown as "Last time: …" while logging; not saved into history
        progressNote: prog.note,
        up: prog.weight != null && prog.from != null && prog.weight > prog.from,
        deload, // % of usual weight during a lighter week (0 = normal)
        sets: ex.sets.map((t, i) => {
          const p = prev[i]; // what you actually did last time, if anything
          let weight = p ? p.weight : t.weight;
          let reps = p ? p.reps : t.reps;
          let targetReps = t.reps;
          if (!t.warmup) {
            if (prog.weight != null) weight = (weight ?? prog.from) + (prog.weight - prog.from);
            if (prog.reps != null) { targetReps = prog.reps; reps = prog.reps; }
            if (deload) { weight = lighter(weight); if (ex.repStep) reps = targetReps; }
          }
          return {
            warmup: t.warmup,
            side: t.side,
            target: { reps: targetReps, weight: t.weight, seconds: t.seconds },
            reps,
            weight,
            seconds: p ? p.seconds : t.seconds,
            done: false,
          };
        }),
      };
      if (strengthTestDue(ex)) {
        const work = e.sets.find(x => !x.warmup);
        const w = loadNearest(ex, (work?.weight || 0) * 1.08);
        e.sets.splice(e.sets.indexOf(work), 0, { warmup: false, test: true, target: { reps: 3, weight: w, seconds: null }, reps: 3, weight: w, seconds: null, done: false });
        e.progressNote = `${e.progressNote ? `${e.progressNote} ` : ''}Test week: one heavy triple (T) at about 1 rep left, then your usual sets.`;
      }
      // Main lifts set to "Add warm-up sets automatically" get them from today's weight.
      if (ex.autoWarmups && ex.type === 'weight') addWarmups(e, { quiet: true });
      return e;
    }),
  };
  applyPullupPlan(session.exercises);
  const st = Store.settings;
  const finisherKey = st.finisherName.trim().toLowerCase();
  if (st.finisherOn && finisherKey && !session.exercises.some(ex => ex.name.trim().toLowerCase() === finisherKey)) {
    session.exercises.push(finisherExercise());
  }
  Store.setActive(session);
  restEndsAt = null;
  renderWorkout();
  window.scrollTo(0, 0);
  updateWorkoutDot();
}

// A workout you did before (History > Log a past workout). Uses the routine's
// planned sets, already ticked off, with no weight suggestions, warm-ups,
// finisher or rest timer.
function startPastWorkout(routineId, startedAt, finishedAt) {
  const r = Store.getRoutine(routineId);
  const { list, omitted } = r ? exercisesForToday(r) : { list: [], omitted: [] };
  const session = {
    id: Store.id(),
    routineId: r?.id || null,
    routineName: r?.name || 'Workout',
    startedAt,
    finishedAt,
    past: true,
    notes: '',
    omitted,
    exercises: list.map(ex => ({
      id: ex.id,
      name: ex.name,
      type: ex.type,
      ...planFields(ex),
      supersetNext: !!ex.supersetNext,
      note: '',
      last: null,
      sets: ex.sets.map(t => ({
        warmup: t.warmup,
        side: t.side,
        target: { reps: t.reps, weight: t.weight, seconds: t.seconds },
        reps: t.reps, weight: t.weight, seconds: t.seconds,
        done: true,
      })),
    })),
  };
  Store.setActive(session);
  restEndsAt = null;
  editingStart = false;
  updateWorkoutDot();
}

/* ---------- Screens ---------- */

function renderWorkout() {
  if (Store.active) return renderSession(Store.active);

  const toast = toastText ? `<div class="toast">${esc(toastText)}</div>` : '';
  toastText = null;
  const routines = Store.routines;
  if (!routines.length) {
    viewEl.innerHTML = `${toast}
      <div class="empty">
        <p>Create a routine first, then start it here.</p>
        <a class="btn" href="#/routines/new">New routine</a>
      </div>`;
    return;
  }
  viewEl.innerHTML = `${toast}
    <p class="muted small hint">Choose a routine to start.</p>
    ${routines.map(r => `
      <div class="card routine-card">
        <button class="routine-start" data-w-action="start" data-id="${r.id}">
          <div class="routine-name">${esc(r.name)}</div>
          <div class="muted">${routineSummary(r)}</div>
        </button>
        <div class="start-col">
          <button class="start-pill" data-w-action="start" data-id="${r.id}">Start</button>
          ${r.planKey ? `<button class="link-btn small" data-w-action="start" data-short="1" data-id="${r.id}">Short</button>` : ''}
        </div>
      </div>`).join('')}
    <a class="btn secondary block" href="#/run">${feetPlanted() ? 'Log a walk' : 'Log a run'}</a>`;
}

// What the target column shows: "5", "10–14", "8/leg", "max", "30s".
function targetText(ex, s) {
  if (s.max || (ex.max && !s.target?.reps && !s.target?.seconds)) return 'max';
  if (!s.target) return '—';
  if (!ex.effort && !ex.perSide) return fmtSet(ex.type, s.target);
  if (ex.type === 'time') return s.target.seconds ? `${s.target.seconds}s` : '—';
  const r = s.target.reps;
  if (r == null) return '—';
  if (ex.repStep) {
    const last = ex.sets.indexOf(s) === lastWorkingIndex(ex.sets);
    return `${r}${last && isToFailure(effortAimFor(ex, true, s)) ? '+' : ''}${ex.perSide ? `/${ex.perSide}` : ''}`;
  }
  const range = ex.repMax && ex.repMax > r && !s.test ? `–${ex.repMax}` : '';
  return `${r}${range}${ex.perSide ? `/${ex.perSide}` : ''}`;
}

function logRow(ex, exIndex, s, setIndex, workingNumber) {
  const isTime = ex.type === 'time';
  const attrs = `data-ex="${exIndex}" data-set="${setIndex}"`;
  const amount = isTime
    ? `<input type="number" inputmode="numeric" min="0" data-w-field="seconds" ${attrs} value="${s.seconds ?? ''}" aria-label="Seconds">`
    : `<input type="number" inputmode="numeric" min="0" data-w-field="reps" ${attrs} value="${s.reps ?? ''}" aria-label="Reps">`;
  const step = Store.settings.weightStep;
  const band = equipmentOf(ex) === 'band' && !isTime;
  const weight = band ? `
    <select class="band-pick" data-w-field="band" ${attrs} aria-label="Band">
      <option value="">No band</option>
      ${bandNames().map(b => `<option ${s.band === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}
    </select>` : `
    <div class="stepper">
      <button data-w-action="step" data-dir="-1" ${attrs} aria-label="Less weight">−</button>
      <input type="number" inputmode="decimal" min="0" step="any" data-w-field="weight" ${attrs} value="${s.weight ?? ''}" placeholder="${ex.type === 'weight' ? '' : isTime ? '–' : '0'}" aria-label="Pounds">
      <button data-w-action="step" data-dir="1" ${attrs} aria-label="More weight">+</button>
    </div>`;
  const loading = showsLoading(ex) ? `<div class="plates muted small" data-plates="${exIndex}-${setIndex}">${loadingText(ex, s.weight)}</div>` : '';
  const tag = s.warmup ? 'W' : s.drop ? 'D' : s.test ? 'T' : s.side ? s.side : workingNumber;
  const tagClass = s.warmup ? 'warm' : s.drop ? 'drop' : s.test ? 'test' : s.side ? 'side' : '';
  return `
    <div class="log-row ${isTime ? 'timed' : ''} ${s.done ? 'done' : ''}">
      <button class="set-tag static ${tagClass}" data-w-action="set-menu" ${attrs}
        aria-expanded="${openSetMenu === `${exIndex}-${setIndex}`}" aria-label="Options for this set">${tag}</button>
      ${isTime && !Store.active?.past
        ? `<button class="target sw-start" data-w-action="stopwatch" ${attrs} aria-label="Start the stopwatch for this set"><span aria-hidden="true">▶</span> ${targetText(ex, s)}</button>`
        : `<span class="target">${s.drop ? 'drop' : targetText(ex, s)}</span>`}
      ${amount}
      ${weight}
      <button class="check ${s.done ? 'on' : ''}" data-w-action="done" ${attrs} aria-label="Mark set done" aria-pressed="${s.done}">✓</button>
      ${loading}
    </div>`;
}

// "Reps left in the tank" after a set: 0 = couldn't do another. Saved as
// RPE (10 = max effort), the usual way lifters log how hard a set was.
const RIR_CHOICES = [[6, '4+'], [7, '3'], [8, '2'], [9, '1'], [10, '0']];
// The reps-left aim for a set: the last working set can have its own aim.
function effortAim(ex, setIndex) {
  const set = ex.sets[setIndex];
  return effortAimFor(ex, Number(setIndex) === lastWorkingIndex(ex.sets), set);
}
const aimText = ([lo, hi]) => (lo === hi ? lo : hi >= 4 ? `${lo}+` : `${lo}–${hi}`);

// A clear line above the last working set: to failure, or how many to leave.
function lastSetCue(ex, setIndex) {
  if (setIndex !== lastWorkingIndex(ex.sets) || Store.active?.past || ex.finisher || ex.max || ex.type === 'time' || ex.block === 'warmup') return '';
  if (ex.pullup === 'main' || ex.pullup === 'negatives') return '';
  const aim = effortAimFor(ex, true, ex.sets[setIndex]);
  if (!aim) return '';
  return isToFailure(aim)
    ? '<div class="last-set fail">Last set: <strong>TO FAILURE</strong></div>'
    : `<div class="last-set">Last set: stop with ${aimText(aim)} left</div>`;
}

function effortRow(ex, exIndex, setIndex, s) {
  if (!s.done || s.warmup || ex.finisher || Store.active?.past || !Store.settings.askEffort) return '';
  const aim = s.drop ? null : effortAim(ex, setIndex); // drop sets: asked, with no aim
  if ((!aim && !s.drop) || s.max || ex.max) return '';
  const [lo, hi] = aim || [];
  const inAim = rpe => {
    if (!aim) return false;
    const left = 10 - rpe; return left >= lo && (left <= hi || (hi >= 4 && left >= 4)); };
  return `
    <div class="effort-row" data-effort-for="${exIndex}-${setIndex}">
      <span class="muted small">Reps left?<br><span class="aim">${aim ? `aim ${aimText(aim)}` : 'drop set'}</span></span>
      ${RIR_CHOICES.map(([rpe, label]) => `
        <button class="${s.rpe === rpe ? 'on' : ''} ${inAim(rpe) ? 'aimed' : ''}" data-w-action="effort" data-ex="${exIndex}" data-set="${setIndex}" data-rpe="${rpe}" aria-pressed="${s.rpe === rpe}" aria-label="${label} reps left${inAim(rpe) ? ' (your aim)' : ''}">${label}</button>`).join('')}
    </div>`;
}

// Knee pain during the set (0-10), for exercises with the knee pain rule.
const PAIN_CHOICES = [0, 1, 2, 3, 4, 5, 6];
function painRow(ex, exIndex, setIndex, s) {
  if (!ex.askPain || !s.done || s.warmup || Store.active?.past) return '';
  return `
    <div class="effort-row pain-row" data-pain-for="${exIndex}-${setIndex}">
      <span class="muted small">Knee pain?<br><span class="aim">3 max</span></span>
      ${PAIN_CHOICES.map(v => `
        <button class="${s.pain === v ? 'on' : ''} ${v <= 3 ? 'aimed' : 'over'}" data-w-action="pain" data-ex="${exIndex}" data-set="${setIndex}" data-pain="${v}" aria-pressed="${s.pain === v}" aria-label="Knee pain ${v === 6 ? '6 or more' : v} out of 10">${v === 6 ? '6+' : v}</button>`).join('')}
    </div>
    ${s.pain > 3 ? `<div class="pain-warn small" data-pain-warn="${exIndex}-${setIndex}">Over 3/10: go lighter, shorten the range or stop this exercise today.</div>` : ''}`;
}

// Options under a set, shown after tapping its number.
let openSetMenu = null; // "exercise-set", e.g. "0-2"
function setMenuRow(ex, exIndex, setIndex, s) {
  if (openSetMenu !== `${exIndex}-${setIndex}`) return '';
  const attrs = `data-ex="${exIndex}" data-set="${setIndex}"`;
  const canDrop = !s.warmup && ex.type !== 'time' && !ex.finisher;
  return `
    <div class="set-menu">
      ${canDrop ? `<button class="link-btn" data-w-action="drop-set" ${attrs}>+ Drop set (lighter)</button>` : ''}
      <button class="link-btn danger-text" data-w-action="remove-set" ${attrs}>Remove set</button>
    </div>`;
}

// One line about the plan for this exercise: sets × reps, rest, tempo, effort.
function planLine(ex) {
  if (!ex.effort && !ex.rest && !ex.tempo) return '';
  const work = ex.sets.filter(s => !s.warmup && !s.drop && !s.test);
  const first = work[0]?.target;
  const reps = ex.max ? 'max' : ex.repStep && first?.reps ? `${first.reps}` : ex.type === 'time' ? (first?.seconds ? `${first.seconds}s` : '') : first?.reps
    ? `${first.reps}${ex.repMax > first.reps ? `–${ex.repMax}` : ''}` : '';
  const side = ex.perSide ? ` each ${ex.perSide}` : '';
  const extraLeft = work.some(s => s.side === 'L') ? ' + 1 left' : '';
  const bits = [
    reps ? `${work.filter(s => !s.side).length} × ${reps}${side}${extraLeft}` : '',
    ex.repStep && ex.repMin ? `reps ${repRungs(ex.repMin, ex).join(' → ')}` : '',
    restText(ex.rest) ? `rest ${restText(ex.rest)}` : '',
    ex.tempo ? `tempo ${ex.tempo}` : '',
    EFFORTS[ex.effort]?.text || '',
  ].filter(Boolean);
  return bits.length ? `<div class="plan-line small">${bits.map(esc).join(' · ')}</div>` : '';
}

function sessionExerciseCard(ex, i, all, label) {
  const prev = all[i - 1], next = all[i + 1];
  const tools = `
    <div class="ex-tools">
      <button class="icon-btn" data-w-action="move" data-dir="-1" data-ex="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(ex.name)} up">↑</button>
      <button class="icon-btn" data-w-action="move" data-dir="1" data-ex="${i}" ${i === all.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(ex.name)} down">↓</button>
      <button class="icon-btn" data-w-action="more" data-ex="${i}" aria-expanded="${!!ex.showTools}" aria-label="More options for ${esc(ex.name)}">⋯</button>
    </div>`;
  const labelTag = label ? `<span class="ex-label">${esc(label)}</span>` : '';

  if (ex.skipped) {
    return `
      <div class="card exercise skipped">
        <div class="ex-head-row"><div class="ex-title">${labelTag}${esc(ex.name)}</div>
          <button class="link-btn" data-w-action="skip" data-ex="${i}">Undo skip</button></div>
        <div class="muted small">${esc(ex.skipReason || 'Skipped today.')} It won't be saved.</div>
      </div>`;
  }

  let working = 0;
  const isTime = ex.type === 'time';
  // Working sets, each followed by its drops: "5 × 20 → 3 × 15, 8 × 20".
  const lastWork = ex.last ? ex.last.sets.filter(s => !s.warmup) : [];
  const setsText = sets => sets.map((s, j) => `${j ? (s.drop ? ' → ' : ', ') : ''}${fmtSet(ex.type, s)}`).join('');
  const lastLine = Store.active?.past ? '' : ex.last
    ? `Last time (${shortDate(ex.last.date)}): ${setsText(lastWork.length ? lastWork : ex.last.sets)}`
    : 'First time doing this one';
  const bumpLine = ex.progressNote ? `<div class="${ex.up || ex.finisher ? 'bump-line' : 'hold-line muted'} small">${esc(ex.progressNote)}</div>` : '';
  const deloadLine = ex.deload ? `<div class="bump-line small">↓ Lighter week: working sets at ${ex.deload}%</div>` : '';
  const pinned = Store.exerciseNote(ex.name);
  const pinLine = pinned ? `<button class="pin-note" data-w-action="pin" data-ex="${i}"><span aria-hidden="true">📌</span> ${esc(pinned)}</button>` : '';
  const cueLine = ex.cue ? `<div class="cue-line small">${esc(ex.cue)}</div>` : '';
  const pairNext = ex.supersetNext && next && !next.skipped && !next.finisher;
  const superset = pairNext ? (ex.rest ? `Pair with ${esc(next.name)}: alternate, resting between` : `Superset with ${esc(next.name)}: no rest until after it`)
    : prev?.supersetNext && !prev.skipped ? (ex.rest ? `Pair with ${esc(prev.name)}` : `Superset with ${esc(prev.name)}`) : '';
  const head = isTime
    ? '<span>Set</span><span>Target</span><span>Secs</span><span>lbs</span><span></span>'
    : `<span>Set</span><span>Target</span><span>Reps</span><span>${equipmentOf(ex) === 'band' ? 'Band' : ex.type === 'bodyweight' ? '+ lbs' : 'lbs'}</span><span></span>`;
  const more = ex.showTools ? `
    <div class="tool-row">
      <button class="link-btn" data-w-action="swap" data-ex="${i}">Swap exercise</button>
      <button class="link-btn" data-w-action="skip" data-ex="${i}">Skip today</button>
      ${ex.type === 'weight' ? `<button class="link-btn" data-w-action="warmups" data-ex="${i}">Add warm-ups</button>` : ''}
      <button class="link-btn" data-w-action="pin" data-ex="${i}">${pinned ? 'Edit pinned note' : 'Pin a note'}</button>
      <button class="link-btn danger-text" data-w-action="remove-ex" data-ex="${i}">Remove exercise</button>
    </div>` : '';
  return `
    <div class="card exercise ${superset ? 'in-superset' : ''} ${ex.finisher ? 'finisher' : ''} ${ex.block === 'warmup' ? 'warmup-ex' : ''}">
      ${superset ? `<div class="superset-tag">${superset}</div>` : ''}
      <div class="ex-head-row"><div class="ex-title">${labelTag}${esc(ex.name)}</div>${tools}</div>
      ${more}
      ${planLine(ex)}
      ${cueLine}
      ${pinLine}
      <div class="muted small last-line">${lastLine}</div>
      ${bumpLine}${deloadLine}
      <div class="log-row head ${isTime ? 'timed' : ''}">${head}</div>
      ${ex.sets.map((s, j) => lastSetCue(ex, j) + logRow(ex, i, s, j, s.warmup || s.drop || s.test || s.side ? '' : ++working) + effortRow(ex, i, j, s) + painRow(ex, i, j, s) + setMenuRow(ex, i, j, s)).join('')}
      <button class="link-btn" data-w-action="add-set" data-ex="${i}">+ Add set</button>
      <input class="ex-note" data-w-field="note" data-ex="${i}" value="${esc(ex.note)}" placeholder="Note for today (optional)" aria-label="Note for ${esc(ex.name)}">
    </div>`;
}

let editingStart = false; // the "Started at" box is open

function pastHeadHTML(s) {
  const when = `${new Date(s.startedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}, ${clock(s.startedAt)}–${clock(s.finishedAt)}`;
  return `
    <div class="session-head">
      <div>
        <div class="stat-label">Past workout</div>
        <input class="past-name" data-w-field="routineName" value="${esc(s.routineName)}" aria-label="Workout name">
        <div class="muted small"><button class="link-btn inline" data-w-action="edit-start" aria-label="Change date and time">${when}</button></div>
      </div>
    </div>
    <p class="muted small hint">Fill in what you did. Sets start ticked off: untick any you didn't do.</p>`;
}

function renderSession(s) {
  const rest = restSeconds();
  viewEl.innerHTML = `
    ${s.past ? pastHeadHTML(s) : `
    <div class="session-head">
      <div>
        <div class="routine-name">${esc(s.routineName)}${s.short ? ' <span class="muted small">· short</span>' : ''}</div>
        <div class="muted small"><button class="link-btn inline" data-w-action="edit-start" aria-label="Change start time">Started ${clock(s.startedAt)}</button> · <span data-elapsed></span>${s.phase ? ` · Phase ${s.phase}` : ''}</div>
      </div>
      <button class="chip" data-w-action="rest-cycle" aria-label="Change rest timer">${usesOwnRest(s) ? `Rest timer: ${rest ? 'on' : 'off'}` : `Rest: ${rest ? mmss(rest) : 'off'}`}</button>
    </div>`}
    ${editingStart ? `
      <div class="card times-form">
        <div class="times-row">
          <label class="field"><span>Date</span><input type="date" data-start="date" value="${dateInput(s.startedAt)}"></label>
          <label class="field"><span>Started at</span><input type="time" data-start="time" value="${timeInput(s.startedAt)}"></label>
        </div>
        ${s.past ? `<label class="field"><span>Finished at</span><input type="time" data-start="end" value="${timeInput(s.finishedAt)}"></label>` : ''}
        <div class="times-actions">
          <button class="btn" data-w-action="save-start">Save</button>
          <button class="btn secondary" data-w-action="edit-start">Cancel</button>
        </div>
      </div>` : ''}
    ${(() => { const labels = s.routineId && Store.getRoutine(s.routineId)?.planKey ? exerciseLabels(s.exercises) : [];
      return s.exercises.map((ex, i, all) => sessionExerciseCard(ex, i, all, labels[i])).join(''); })()}
    <button class="btn secondary block" data-w-action="add-ex">+ Add an exercise</button>
    <label class="field">
      <span>Workout notes</span>
      <textarea data-w-field="notes" rows="3" placeholder="How did it feel? Anything to remember next time?">${esc(s.notes)}</textarea>
    </label>
    <div class="editor-actions">
      <button class="btn block" data-w-action="finish">${s.past ? 'Save past workout' : 'Finish workout'}</button>
      <button class="btn danger block" data-w-action="discard">${s.past ? 'Cancel' : 'Discard workout'}</button>
    </div>`;
  tick();
}

/* ---------- Typing and tapping ---------- */

viewEl.addEventListener('input', e => {
  const t = e.target;
  const field = t.dataset.wField;
  const s = Store.active;
  if (!field || !s) return;
  if (field === 'notes') s.notes = t.value;
  else if (field === 'routineName') s.routineName = t.value;
  else if (field === 'note') s.exercises[t.dataset.ex].note = t.value;
  else if (field === 'band') s.exercises[t.dataset.ex].sets[t.dataset.set].band = t.value || null;
  else s.exercises[t.dataset.ex].sets[t.dataset.set][field] = t.value === '' ? null : Number(t.value);
  Store.setActive(s);
  if (field === 'weight') {
    const p = viewEl.querySelector(`[data-plates="${t.dataset.ex}-${t.dataset.set}"]`);
    if (p) p.textContent = loadingText(s.exercises[t.dataset.ex], t.value === '' ? null : Number(t.value));
  }
});

viewEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-w-action]');
  if (!btn) return;
  const action = btn.dataset.wAction;
  if (action === 'start') {
    if (Store.active) { location.hash = '#/workout'; return; }
    startWorkout(btn.dataset.id, { short: !!btn.dataset.short });
    if (!location.hash.startsWith('#/workout')) location.hash = '#/workout'; // started from Home
    return;
  }

  const s = Store.active;
  if (!s) return;
  const ex = s.exercises[btn.dataset.ex];

  switch (action) {
    case 'done': {
      const set = ex.sets[btn.dataset.set];
      set.done = !set.done;
      Store.setActive(s);
      // Update just this row so the page doesn't jump.
      btn.classList.toggle('on', set.done);
      btn.setAttribute('aria-pressed', set.done);
      const row = btn.closest('.log-row');
      row.classList.toggle('done', set.done);
      // Show or hide the "reps left" and knee pain questions under this set.
      const key = `${btn.dataset.ex}-${btn.dataset.set}`;
      viewEl.querySelectorAll(`[data-effort-for="${key}"], [data-pain-for="${key}"], [data-pain-warn="${key}"]`).forEach(x => x.remove());
      if (set.done) row.insertAdjacentHTML('afterend', effortRow(ex, btn.dataset.ex, btn.dataset.set, set) + painRow(ex, btn.dataset.ex, btn.dataset.set, set));
      unlockSound(); // phones only allow sound that follows a tap
      if (set.done) startRestAfter(s, Number(btn.dataset.ex), set);
      Store.setActive(s);
      tick();
      return;
    }
    case 'stopwatch':
      startStopwatch(Number(btn.dataset.ex), Number(btn.dataset.set));
      return;
    case 'effort': {
      const set = ex.sets[btn.dataset.set];
      const rpe = Number(btn.dataset.rpe);
      set.rpe = set.rpe === rpe ? null : rpe;
      Store.setActive(s);
      btn.parentElement.querySelectorAll('button').forEach(b => {
        const on = Number(b.dataset.rpe) === set.rpe;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      return;
    }
    case 'pain': {
      const set = ex.sets[btn.dataset.set];
      const v = Number(btn.dataset.pain);
      set.pain = set.pain === v ? null : v;
      break;
    }
    case 'move': {
      const i = Number(btn.dataset.ex), j = i + Number(btn.dataset.dir);
      [s.exercises[i], s.exercises[j]] = [s.exercises[j], s.exercises[i]];
      break;
    }
    case 'more':
      ex.showTools = !ex.showTools;
      break;
    case 'set-menu': {
      const key = `${btn.dataset.ex}-${btn.dataset.set}`;
      openSetMenu = openSetMenu === key ? null : key;
      Store.setActive(s);
      renderSession(s);
      return;
    }
    case 'remove-set':
      ex.sets.splice(Number(btn.dataset.set), 1);
      break;
    case 'drop-set': {
      // A lighter set straight after this one: the weight you came from after
      // a jump, otherwise about 20% less. Reps: what's left of the goal.
      const j = Number(btn.dataset.set);
      const from = ex.sets[j];
      const step = Store.settings.weightStep;
      let weight = from.weight;
      if (weight && loadsFor(ex)) {
        weight = loadAtMost(ex, weight * 0.8);
        if (weight >= from.weight) weight = nextLoad(ex, from.weight, -1) ?? from.weight;
      } else if (weight) {
        weight = Math.max(0, Math.round((weight * 0.8) / step) * step);
        if (weight >= from.weight) weight = Math.max(0, from.weight - step);
      }
      if (!from.drop && ex.dropTo && ex.dropTo < from.weight) weight = ex.dropTo;
      const goal = from.target?.reps ?? from.reps;
      const left = goal - (from.reps ?? 0);
      if (from.done) restEndsAt = null; // go straight into the drop
      ex.sets.splice(j + 1, 0, {
        warmup: false, drop: true, target: null,
        reps: left > 0 ? left : goal, weight, seconds: null, done: false,
      });
      break;
    }
    case 'remove-ex':
      if (!confirm(`Remove ${ex.name} from this workout?`)) return;
      s.exercises.splice(Number(btn.dataset.ex), 1);
      break;
    case 'edit-start':
      editingStart = !editingStart;
      renderSession(s);
      return;
    case 'save-start': {
      const date = viewEl.querySelector('[data-start="date"]').value;
      const time = viewEl.querySelector('[data-start="time"]').value;
      if (!date || !time) return alert('Enter a date and a time.');
      const startedAt = fromInputs(date, time);
      if (new Date(startedAt) > new Date()) return alert('The start time can’t be in the future.');
      s.startedAt = startedAt;
      if (s.past) {
        const end = viewEl.querySelector('[data-start="end"]').value;
        let finishedAt = end ? fromInputs(date, end) : startedAt;
        if (finishedAt < startedAt) finishedAt = new Date(new Date(finishedAt).getTime() + 864e5).toISOString();
        s.finishedAt = finishedAt;
      }
      editingStart = false;
      break;
    }
    case 'skip':
      ex.skipped = !ex.skipped;
      ex.showTools = false;
      break;
    case 'swap': {
      const name = prompt(`Swap ${ex.name} for which exercise?`, '')?.trim();
      if (!name) return;
      const swapped = sessionExerciseFrom(name, ex.sets.map(x => ({ ...x, done: false })), ex.type, ex);
      if (s.past) { swapped.last = null; swapped.sets.forEach(x => { x.done = true; }); }
      s.exercises[btn.dataset.ex] = swapped;
      break;
    }
    case 'add-ex': {
      const name = prompt('Which exercise do you want to add?', '')?.trim();
      if (!name) return;
      const added = sessionExerciseFrom(name, null, null);
      if (s.past) { added.last = null; added.sets.forEach(x => { x.done = true; }); }
      s.exercises.push(added);
      break;
    }
    case 'warmups':
      addWarmups(ex);
      ex.showTools = false;
      break;
    case 'pin': {
      const text = prompt(`Pinned note for ${ex.name} (shows every time you do it). Leave empty to remove.`, Store.exerciseNote(ex.name));
      if (text === null) return;
      Store.setExerciseNote(ex.name, text);
      ex.showTools = false;
      break;
    }
    case 'step': {
      const set = ex.sets[btn.dataset.set];
      const dir = Number(btn.dataset.dir);
      // Weighted exercises step to the next weight you can load or own.
      const next = loadsFor(ex) && ex.type !== 'bodyweight'
        ? nextLoad(ex, set.weight || 0, dir) ?? (dir < 0 && !set.weight ? 0 : set.weight ?? 0)
        : Math.max(0, +((set.weight || 0) + dir * Store.settings.weightStep).toFixed(2));
      set.weight = next;
      Store.setActive(s);
      const input = btn.parentElement.querySelector('input');
      input.value = next; // update in place so the page doesn't jump
      const p = viewEl.querySelector(`[data-plates="${btn.dataset.ex}-${btn.dataset.set}"]`);
      if (p) p.textContent = loadingText(ex, next);
      return;
    }
    case 'add-set': {
      const last = ex.sets[lastWorkingIndex(ex.sets) ?? ex.sets.length - 1];
      ex.sets.push({
        warmup: false, target: ex.repStep && last?.target ? { ...last.target } : null,
        reps: last?.reps ?? null, weight: last?.weight ?? null, seconds: last?.seconds ?? null, band: last?.band,
        done: !!s.past,
      });
      break;
    }
    case 'rest-cycle': {
      // Plan workouts have rest per exercise: the chip just turns it on or off.
      const next = usesOwnRest(s) ? (restSeconds() ? 0 : 60)
        : REST_CHOICES[(REST_CHOICES.indexOf(restSeconds()) + 1) % REST_CHOICES.length];
      setRestSeconds(next);
      if (!next) restEndsAt = null;
      break;
    }
    case 'finish': {
      const all = s.exercises.flatMap(x => x.sets);
      const done = all.filter(x => x.done).length;
      if (!done) {
        alert('Tick off at least one set before finishing (or discard the workout).');
        return;
      }
      const skipped = all.length - done;
      if (skipped && !confirm(`${skipped} set${skipped === 1 ? ' isn’t' : 's aren’t'} ticked off and won’t be saved. Finish anyway?`)) return;
      if (!s.routineName.trim()) s.routineName = 'Workout';
      const wasPast = !!s.past;
      const update = wasPast ? null : routineUpdate(s);
      const saved = Store.finishActive();
      restEndsAt = null;
      toastText = wasPast
        ? `Saved ${saved.routineName} to ${shortDate(saved.startedAt)}: ${done} set${done === 1 ? '' : 's'}.`
        : `Saved ${saved.routineName}: ${done} set${done === 1 ? '' : 's'}. Nice work.`;
      if (update && confirm(`You changed ${update.routine.name} today:\n\n${update.lines.map(l => `• ${l}`).join('\n')}\n\nUpdate the routine to match for next time?`)) {
        Store.saveRoutine({ ...update.routine, exercises: update.exercises });
        toastText += ' Routine updated.';
      }
      renderWorkout();
      window.scrollTo(0, 0);
      updateWorkoutDot();
      tick();
      return;
    }
    case 'discard':
      if (!confirm(s.past ? 'Cancel logging this past workout? Nothing will be saved.' : 'Discard this workout? Nothing from it will be saved.')) return;
      editingStart = false;
      Store.setActive(null);
      restEndsAt = null;
      renderWorkout();
      updateWorkoutDot();
      tick();
      return;
    default:
      return;
  }
  openSetMenu = null; // set numbers may have moved
  Store.setActive(s);
  renderSession(s);
});

/* ---------- Updating the routine after a changed workout ---------- */

// Compares today's workout with its routine: exercises added or removed and
// the number of sets. Skipped exercises, drop sets, test sets, automatic
// warm-ups, the burnout finisher, jump work and pull-up steps don't count, and
// exercises left out on purpose (other phases, short session) stay in the
// routine. Returns null when nothing changed.
function routineUpdate(s) {
  const r = Store.getRoutine(s.routineId);
  if (!r) return null;
  const lines = [];
  const count = (sets, warm) => sets.filter(x => !!x.warmup === warm).length;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const exercises = [];
  for (const ex of s.exercises) {
    if (ex.finisher || ex.generated) continue;
    const planned = r.exercises.find(p => p.id === ex.id);
    if (ex.skipped || (planned && planned.pullup)) { if (planned) exercises.push(planned); continue; }
    const today = ex.sets
      .filter(x => !x.drop && !x.test && !(x.warmup && planned?.autoWarmups))
      .map(x => ({
        ...(x.target
          ? { warmup: !!x.warmup, reps: x.target.reps, weight: x.target.weight, seconds: x.target.seconds }
          : { warmup: !!x.warmup, reps: x.reps, weight: x.weight, seconds: x.seconds }),
        ...(x.side ? { side: x.side } : {}),
      }));
    // Keep the bottom of the rep ladder, not today's step.
    const base = planned?.repStep && planned.sets.find(x => !x.warmup)?.reps;
    if (base) today.forEach(x => { if (!x.warmup) x.reps = base; });
    if (!planned) {
      if (!today.length) continue;
      lines.push(`Add ${ex.name} (${plural(count(today, false), 'set')})`);
      exercises.push({ id: ex.id, name: ex.name, type: ex.type, sets: today });
      continue;
    }
    const before = planned.sets.filter(x => !(x.warmup && planned.autoWarmups));
    const [w0, w1] = [count(before, false), count(today, false)];
    const [u0, u1] = [count(before, true), count(today, true)];
    if (!today.length) { lines.push(`Remove ${ex.name}`); continue; }
    if (w0 === w1 && u0 === u1) { exercises.push(planned); continue; }
    if (w0 !== w1) lines.push(`${ex.name}: ${w0} → ${plural(w1, 'set')}`);
    if (u0 !== u1) lines.push(`${ex.name}: ${u0} → ${plural(u1, 'warm-up')}`);
    const autoWarm = planned.autoWarmups ? planned.sets.filter(x => x.warmup) : [];
    exercises.push({ ...planned, sets: [...autoWarm, ...today] });
  }
  const omitted = new Set(s.omitted || []);
  for (const p of r.exercises) {
    if (!omitted.has(p.id) && !s.exercises.some(ex => ex.id === p.id)) lines.push(`Remove ${p.name}`);
  }
  // Put back what was left out on purpose, after the exercise it followed.
  r.exercises.forEach((p, i) => {
    if (!omitted.has(p.id) || exercises.some(e => e.id === p.id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = exercises.findIndex(e => e.id === r.exercises[j].id);
      if (k >= 0) { at = k + 1; break; }
    }
    exercises.splice(at, 0, p);
  });
  return lines.length ? { routine: r, lines, exercises } : null;
}

/* ---------- Rest timer bar and elapsed time ---------- */

// Starts the rest countdown after a set is ticked off. In an old-style
// superset, rest only after the last exercise of the pair. Plan pairs rest
// between exercises too.
function startRestAfter(s, exIndex, set) {
  const ex = s.exercises[exIndex];
  const next = s.exercises[exIndex + 1];
  // A drop set comes straight after its set: no rest in between.
  const following = ex.sets[ex.sets.indexOf(set) + 1];
  if (following?.drop && !following.done) { restEndsAt = null; return; }
  s.restCue = nextSetCue(s, exIndex);
  const rest = !ex.rest && ex.supersetNext && next && !next.skipped && !next.finisher ? 0 : restAfter(ex, set);
  if (rest && !s.past) restEndsAt = Date.now() + rest * 1000;
}

// "Next: last set, to failure" while you rest before one. Looks at the next
// set in this exercise or superset (which alternates between exercises).
function nextSetCue(s, exIndex) {
  const list = s.exercises;
  let from = exIndex, to = exIndex;
  while (from > 0 && list[from - 1].supersetNext) from--;
  while (to < list.length - 1 && list[to].supersetNext) to++;
  const queue = [];
  list.slice(from, to + 1).forEach((ex, i) => {
    if (ex.skipped || ex.finisher || ex.max) return;
    let n = 0;
    ex.sets.forEach((set, j) => {
      if (set.warmup || set.drop || set.test) return;
      n++;
      if (!set.done) queue.push({ ex, n, i, j });
    });
  });
  const next = queue.sort((a, b) => a.n - b.n || a.i - b.i)[0];
  if (!next || next.j !== lastWorkingIndex(next.ex.sets) || !isToFailure(effortAimFor(next.ex, true, next.ex.sets[next.j]))) return '';
  return `Next: ${to > from ? `${next.ex.name}, ` : ''}last set, to failure`;
}

const restBar = document.getElementById('rest-bar');

restBar.addEventListener('click', e => {
  const btn = e.target.closest('[data-rest]');
  if (!btn || !restEndsAt) return;
  const change = btn.dataset.rest;
  if (change === 'skip') restEndsAt = null;
  else restEndsAt = Math.max(Date.now(), restEndsAt) + Number(change) * 1000;
  tick();
});

let buzzed = false;
function tick() {
  if (!Store.active) restEndsAt = null;
  if (restEndsAt && Date.now() - restEndsAt > 60000) restEndsAt = null; // hide a minute after it ends
  saveRestEnd();

  // Elapsed time in the session header.
  const el = viewEl.querySelector('[data-elapsed]');
  if (el && Store.active) {
    const mins = Math.floor((Date.now() - new Date(Store.active.startedAt)) / 60000);
    el.textContent = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
  }

  // Rest countdown (hidden while the stopwatch is up).
  if (!restEndsAt || stopwatch) {
    restBar.hidden = true;
    buzzed = false;
    return;
  }
  const left = Math.ceil((restEndsAt - Date.now()) / 1000);
  restBar.hidden = false;
  restBar.classList.toggle('over', left <= 0);
  const cue = Store.active?.restCue;
  restBar.querySelector('.rest-time').innerHTML = `${left > 0 ? `Rest ${mmss(left)}` : 'Rest over. Next set!'}${cue ? `<small>${esc(cue)}</small>` : ''}`;
  if (left <= 0 && !buzzed) {
    buzzed = true;
    const how = Store.settings.restAlert;
    if (how !== 'sound') navigator.vibrate?.([200, 100, 200]); // Android only; iPhones ignore it
    if (how !== 'vibrate') beep();
  }
}

/* ---------- Rest alert sound ---------- */

let audio = null;
function unlockSound() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {}
}
function beep(count = 3, freq = 880) {
  if (!audio) return;
  const t0 = audio.currentTime;
  Array.from({ length: count }, (_, i) => i * 0.25).forEach(offset => { // short beeps
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + offset);
    gain.gain.exponentialRampToValueAtTime(0.4, t0 + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0 + offset);
    osc.stop(t0 + offset + 0.2);
  });
}

/* ---------- Keep the screen on during a workout ---------- */

let wakeLock = null, askingForWake = false;
async function updateWakeLock() {
  const want = !!Store.active && !Store.active.past && Store.settings.keepAwake && document.visibilityState === 'visible';
  if (want && !wakeLock && !askingForWake && 'wakeLock' in navigator) {
    askingForWake = true;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch {} // not supported or not allowed right now; tried again next second
    askingForWake = false;
  } else if (!want && wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}
setInterval(updateWakeLock, 1000);
setInterval(tick, 1000);

// Small green dot on the Workout tab while a workout is in progress.
function updateWorkoutDot() {
  document.querySelector('.tabbar a[data-tab="workout"]').classList.toggle('live', !!Store.active);
}
updateWorkoutDot();

/* ---------- Stopwatch for timed sets (holds, hangs, carries) ---------- */
// Tap ▶ on a timed set: a 3-second "get set" countdown (time to grab the
// weights), then it counts up in big numbers. It beeps at the target and
// keeps going, so you can hold longer. Stop fills in the seconds, ticks the
// set off and starts the rest timer. Remembered across reloads.

const LEAD_IN = 3; // seconds
const swEl = document.getElementById('stopwatch');
let stopwatch = (() => {
  try { return JSON.parse(localStorage.getItem('workout-stopwatch')) || null; } catch { return null; }
})();
function saveStopwatch() {
  try {
    if (stopwatch) localStorage.setItem('workout-stopwatch', JSON.stringify(stopwatch));
    else localStorage.removeItem('workout-stopwatch');
  } catch {}
}
// The exercise and set the stopwatch is timing (null if it's gone).
function stopwatchSet() {
  const s = Store.active;
  if (!stopwatch || !s || s.id !== stopwatch.sessionId) return null;
  const ex = s.exercises[stopwatch.ex];
  const set = ex?.sets[stopwatch.set];
  return set ? { s, ex, set } : null;
}

function startStopwatch(exIndex, setIndex) {
  const s = Store.active;
  const set = s?.exercises[exIndex]?.sets[setIndex];
  if (!set) return;
  unlockSound();
  restEndsAt = null;
  saveRestEnd();
  stopwatch = { sessionId: s.id, ex: exIndex, set: setIndex, startAt: Date.now() + LEAD_IN * 1000, cue: null };
  saveStopwatch();
  swTick();
}

function stopStopwatch(save) {
  const hit = stopwatchSet();
  const secs = stopwatch ? Math.floor((Date.now() - stopwatch.startAt) / 1000) : 0;
  stopwatch = null;
  saveStopwatch();
  if (hit && save && secs > 0) {
    hit.set.seconds = secs;
    hit.set.done = true;
    Store.setActive(hit.s);
    startRestAfter(hit.s, hit.s.exercises.indexOf(hit.ex), hit.set);
    if (location.hash.startsWith('#/workout')) renderSession(hit.s);
  }
  swTick();
  tick();
}

swEl.addEventListener('click', e => {
  const b = e.target.closest('[data-sw]');
  if (!b || !stopwatch) return;
  const a = b.dataset.sw;
  if (a === 'stop') stopStopwatch(true);
  else if (a === 'cancel') stopStopwatch(false);
  else if (a === 'restart') { stopwatch.startAt = Date.now() + LEAD_IN * 1000; stopwatch.cue = null; saveStopwatch(); swTick(); }
});

function swTick() {
  const hit = stopwatchSet();
  if (stopwatch && !hit) { stopwatch = null; saveStopwatch(); }
  document.body.classList.toggle('sw-on', !!hit);
  if (!hit) { swEl.hidden = true; return; }
  swEl.hidden = false;
  const target = hit.set.target?.seconds || null;
  const ms = Date.now() - stopwatch.startAt;
  const leadIn = ms < 0;
  const secs = leadIn ? Math.ceil(-ms / 1000) : Math.floor(ms / 1000);
  const side = hit.set.side ? ` (${hit.set.side === 'L' ? 'left' : hit.set.side})` : '';
  swEl.querySelector('.sw-name').textContent = `${hit.ex.name}${side}`;
  swEl.querySelector('.sw-time').textContent = leadIn ? secs : mmss(secs);
  swEl.querySelector('.sw-goal').textContent = leadIn ? 'Get set…'
    : !target ? 'As long as you can'
    : secs >= target ? `Goal ${mmss(target)} reached: keep going or stop` : `Goal ${mmss(target)}`;
  swEl.classList.toggle('lead', leadIn);
  swEl.classList.toggle('over', !leadIn && !!target && secs >= target);
  swEl.querySelector('.sw-bar i').style.width = `${leadIn || !target ? 0 : Math.min(100, (ms / 1000 / target) * 100)}%`;
  swEl.querySelector('[data-sw="stop"]').textContent = leadIn ? 'Starting…' : 'Stop';
  // Sounds: a short pip for each lead-in second, a higher one at "go",
  // and three beeps at the target.
  const cue = leadIn ? `lead-${secs}` : secs === 0 ? 'go' : target && secs >= target ? 'goal' : stopwatch.cue;
  if (cue !== stopwatch.cue) {
    if (cue === 'go') beep(1, 1320);
    else if (cue === 'goal') { beep(3, 880); navigator.vibrate?.([200, 100, 200]); }
    else if (cue?.startsWith('lead')) beep(1, 660);
    stopwatch.cue = cue;
    saveStopwatch();
  }
}
setInterval(swTick, 200);
swTick();
