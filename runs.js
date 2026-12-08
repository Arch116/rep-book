// Running: what to run today (by phase), and logging a run.
//
// Phase 1: run/walk on Wed and Sat. Each run moves one step up the ladder
//   when the morning after the last one was calm.
// Phase 2: Wed 20–30 min easy + strides, Sat 25–35 easy, Sun optional 20–30.
// Phase 3: Wed intervals at goal pace, Sat 35–45 easy (or a 5K time trial
//   every 4–6 weeks), Sun optional 20–30.
// From Phase 2 on, weekly running time grows about 10% a week at most.
//
// Wednesday (the 'run' slot) also has the push-up test: one fresh set, as
// many as you can. That set, not the one at the end of upper days, is what
// the push-up goal counts. Logged with the run or walk as run.pushups.
const PUSHUP_TEST = 'Push-up test: one fresh set, as many as you can.';
const pushupTestDay = slot => slot === 'run';

const RUN_WALK = [
  [6, 60, 120], [7, 60, 120], [8, 60, 120], [8, 90, 90], [7, 120, 60], [5, 180, 60], [4, 300, 60], [2, 600, 60], [1, 1200, 0],
].map(([rounds, jog, walk]) => ({ rounds, jog, walk }));

const MILE = 1609;
const INTERVALS = [
  [6, 400, 120, 90], [8, 400, 120, 90], [5, 600, 180, 90], [4, 800, 240, 120],
  [3, 1000, 300, 120], [3, 1200, 360, 120], [2, MILE, 480, 120], [3, MILE, 480, 120],
].map(([reps, meters, time, rest]) => ({ reps, meters, time, rest }));
const distText = m => (m === MILE ? '1 mile' : `${m} m`);

const EASY = { 2: { run: [20, 30], 'run-easy': [25, 35], 'run-optional': [20, 30] },
               3: { 'run-easy': [35, 45], 'run-optional': [20, 30] } };

// Minutes that count toward your weekly running time (jogging only).
const runMinutes = s => s.run?.jogMinutes ?? s.run?.minutes ?? 0;
function runMinutesBetween(from, to) {
  return Store.sessions.filter(s => s.kind === 'run' && new Date(s.startedAt) >= from && new Date(s.startedAt) < to)
    .reduce((n, s) => n + runMinutes(s), 0);
}
const lastRunOf = test => [...Store.sessions].reverse().find(s => s.kind === 'run' && test(s.run || {}));

// Today's run for a schedule slot ('run' Wed, 'run-easy' Sat, 'run-optional' Sun).
function plannedRun(slot, day = new Date()) {
  const phase = Store.settings.phase || 1;
  const deload = inDeloadWeek();

  // Not cleared to run yet: a walk instead, as long as you like. Walks don't
  // count toward weekly running time or move the run/walk ladder.
  if (feetPlanted()) {
    const optional = slot === 'run-optional';
    return {
      slot, type: 'walk', optional, minutes: null,
      title: optional ? 'Optional walk' : 'Walk',
      detail: 'Walk as long as you like',
      note: `No running ${UNTIL_CLEARED}.`,
    };
  }

  if (phase === 1) {
    if (slot === 'run-optional') return null;
    const last = lastRunOf(r => r.type === 'runwalk');
    let step = last ? last.run.step ?? 0 : 0;
    let note = '';
    if (last) {
      const calm = calmMorningAfter(last.startedAt);
      if (deload) note = 'Lighter week: same as last time.';
      else if (!last.run.asPlanned) note = 'Same as last time: finish every round first.';
      else if (calm === true && step < RUN_WALK.length - 1) { step++; note = '↑ More jogging: the morning after your last run was calm.'; }
      else if (calm === false) note = 'Same as last time: the morning after your last run wasn’t calm.';
      else if (calm === null) note = 'Same as last time: do your morning check-in after a run so the app can add jog time.';
    }
    const w = RUN_WALK[step];
    const continuous = w.rounds === 1;
    return {
      slot, type: 'runwalk', step, optional: false, note,
      title: 'Run/walk',
      detail: continuous ? '5-min walk, then 20 min of easy jogging without stopping'
        : `5-min walk, then ${w.rounds} rounds: ${mmss(w.jog)} jog / ${mmss(w.walk)} walk`,
      jogMinutes: +(w.rounds * w.jog / 60).toFixed(1),
      continuous: w.jog / 60,
      minutes: Math.round(5 + w.rounds * (w.jog + w.walk) / 60),
    };
  }

  // Phase 3 Wednesday: intervals (easy in a lighter week).
  if (phase === 3 && slot === 'run' && !deload) {
    const last = lastRunOf(r => r.type === 'intervals');
    let step = last ? last.run.step ?? 0 : 0;
    let note = '';
    if (last && last.run.allOnPace && calmMorningAfter(last.startedAt) === true && step < INTERVALS.length - 1) {
      step++;
      note = '↑ Next step: every rep was on pace last time and your knees were fine.';
    } else if (last) note = 'Same as last time until every rep is on pace and the next morning is calm.';
    const iv = INTERVALS[step];
    return {
      slot, type: 'intervals', step, optional: false, note,
      title: 'Intervals',
      detail: `10 min easy, then ${iv.reps} × ${distText(iv.meters)} in ${mmss(iv.time)} with ${mmss(iv.rest)} easy jog between, then 5 min easy`,
      minutes: Math.round(15 + iv.reps * (iv.time + iv.rest) / 60),
    };
  }

  // Phase 3 Saturday: a 5K time trial every 4-6 weeks.
  if (phase === 3 && slot === 'run-easy' && !deload) {
    const lastTT = lastRunOf(r => r.type === 'tt');
    const since = lastTT ? lastTT.startedAt : Store.settings.phaseStartedAt;
    if (since && Date.now() - new Date(since) >= 28 * 864e5) {
      return { slot, type: 'tt', optional: false, title: '5K time trial', note: 'Every 4–6 weeks. Goal: under 25:00.',
        detail: '10 min easy, then 5K as fast as you can hold, then 5 min easy', minutes: 40 };
    }
  }

  // Easy runs.
  const range = slot === 'run' ? [20, 30] : EASY[phase]?.[slot] || (slot === 'run-optional' ? [20, 30] : [25, 35]);
  const last = lastRunOf(r => r.type === 'easy' && r.slot === slot);
  let minutes = range[0];
  let strides = slot === 'run' && phase === 2 ? 4 : 0;
  let note = '';
  if (last && !deload) {
    const calm = calmMorningAfter(last.startedAt);
    const grow = calm === true ? 2 : 0;
    minutes = Math.min(range[1], Math.max(range[0], (last.run.minutes || range[0]) + grow));
    if (strides) strides = Math.min(6, Math.max(4, (last.run.strides || 4) + (calm === true ? 1 : 0)));
  }
  if (deload) note = 'Lighter week: keep it easy.';

  // 10% a week at most: leave room for the rest of the week's runs.
  const monday = mondayOf(day);
  const lastWeek = runMinutesBetween(addDays(monday, -7), monday);
  if (lastWeek > 0) {
    const budget = lastWeek * 1.1;
    const done = runMinutesBetween(monday, addDays(day, 0));
    const sched = Store.settings.schedule || {};
    let later = 0;
    for (let d = addDays(day, 1); d < addDays(monday, 7); d = addDays(d, 1)) {
      const v = sched[d.getDay()];
      if (v === 'run' || v === 'run-easy') later += (EASY[phase]?.[v] || [20])[0]; // room for the shortest version
    }
    const allowed = Math.floor(budget - done - later);
    if (allowed < minutes) {
      if (slot === 'run-optional' && allowed < range[0]) return { slot, type: 'skip', optional: true, title: 'No run today',
        note: `You're at this week's running limit (about 10% more than last week's ${Math.round(lastWeek)} min).` };
      minutes = Math.max(10, allowed);
      note = `Kept to ${minutes} min: weekly running grows about 10% at most (last week: ${Math.round(lastWeek)} min).`;
    }
  }
  return {
    slot, type: 'easy', optional: slot === 'run-optional', note, minutes, strides,
    title: slot === 'run-optional' ? 'Optional easy run' : 'Easy run',
    detail: `${minutes} min easy${strides ? `, then ${strides} strides` : ''}`,
    continuous: minutes,
  };
}

/* ---------- Logging a run (#/run) ---------- */

let runDraft = null; // the plan being logged

function runSummary(s) {
  const r = s.run || {};
  if (r.type === 'tt' && r.seconds) return `5K in ${mmss(r.seconds)}`;
  const bits = [`${r.minutes ?? '–'} min${r.type === 'walk' ? ' walk' : ''}`];
  if (r.type === 'runwalk') bits.push(`${r.jogMinutes} min jogging`);
  if (r.strides) bits.push(`${r.strides} strides`);
  if (r.type === 'intervals') bits.push(r.allOnPace ? 'every rep on pace' : 'not every rep on pace');
  if (r.miles) bits.push(`${r.miles} mi`);
  if (r.pushups) bits.push(`${r.pushups} push-ups`);
  return bits.join(' · ');
}

function renderRunLog() {
  if (!runDraft) {
    const t = todayPlan();
    runDraft = t.kind === 'run' && t.plan.type !== 'skip' ? t.plan
      : feetPlanted() ? { slot: 'extra', type: 'walk', title: 'Walk', detail: 'Walk as long as you like', minutes: null }
      : { slot: 'extra', type: 'easy', title: 'Easy run', detail: 'Any easy run', minutes: 20, continuous: 20 };
  }
  const p = runDraft;
  const types = { walk: 'Walk', runwalk: 'Run/walk', easy: 'Easy run', intervals: 'Intervals', tt: '5K time trial' };
  viewEl.innerHTML = `
    <a class="back-link" href="#/home">‹ Home</a>
    ${screenTitle(`Log: ${p.title}`)}
    <div class="card">
      <div class="stat-label">Planned</div>
      <div>${esc(p.detail)}</div>
      ${p.note ? `<div class="muted small">${esc(p.note)}</div>` : ''}
    </div>
    <div class="card run-form">
      <label class="field"><span>Kind of run</span>
        <select data-run="type">${Object.entries(types).map(([k, v]) => `<option value="${k}" ${k === p.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span>Date</span><input type="date" data-run="date" value="${dateInput(new Date().toISOString())}" max="${dateInput(new Date().toISOString())}"></label>
      <label class="field"><span>${p.type === 'walk' ? 'Minutes walked' : 'Total time (minutes, walking included)'}</span><input type="number" inputmode="decimal" data-run="minutes" value="${p.minutes ?? ''}"></label>
      ${p.type === 'runwalk' ? `
        <button class="toggle-row" data-run-toggle="asPlanned" aria-pressed="true"><span class="toggle on" aria-hidden="true"></span>Finished every round as planned</button>
        <label class="field"><span>Minutes of jogging</span><input type="number" inputmode="decimal" data-run="jogMinutes" value="${p.jogMinutes ?? ''}"></label>` : ''}
      ${p.type === 'easy' ? `
        <label class="field"><span>Strides</span><input type="number" inputmode="numeric" data-run="strides" value="${p.strides || ''}" placeholder="0"></label>` : ''}
      ${p.type === 'intervals' ? `
        <button class="toggle-row" data-run-toggle="allOnPace" aria-pressed="false"><span class="toggle" aria-hidden="true"></span>Every rep on pace</button>` : ''}
      ${p.type === 'tt' ? `
        <label class="field"><span>5K time (mm:ss)</span><input data-run="time" inputmode="numeric" placeholder="27:30"></label>` : ''}
      <label class="field"><span>Distance in miles (optional)</span><input type="number" inputmode="decimal" data-run="miles"></label>
      <label class="field"><span>${pushupTestDay(p.slot) ? `${PUSHUP_TEST} Reps:` : 'Push-up test, if you did one (fresh set, as many as you can)'}</span><input type="number" inputmode="numeric" data-run="pushups" placeholder="optional"></label>
      <label class="field"><span>Notes</span><textarea data-run="notes" rows="2" placeholder="How did it feel? Any pain?"></textarea></label>
      <div class="editor-actions">
        <button class="btn block" data-run-action="save">Save ${p.type === 'walk' ? 'walk' : 'run'}</button>
        <a class="btn secondary block" href="#/home">Cancel</a>
      </div>
    </div>`;
}

viewEl.addEventListener('change', e => {
  if (e.target.dataset.run !== 'type' || !runDraft) return;
  const type = e.target.value;
  const keep = { slot: runDraft.slot, title: runDraft.title, detail: runDraft.detail, note: runDraft.note };
  runDraft = type === runDraft.type ? runDraft : { ...keep, type, minutes: runDraft.minutes, step: runDraft.step };
  renderRunLog();
});

viewEl.addEventListener('click', e => {
  const t = e.target.closest('[data-run-toggle]');
  if (t) {
    const on = t.getAttribute('aria-pressed') !== 'true';
    t.setAttribute('aria-pressed', on);
    t.querySelector('.toggle').classList.toggle('on', on);
    return;
  }
  const b = e.target.closest('[data-run-action]');
  if (!b || !runDraft) return;
  const val = k => viewEl.querySelector(`[data-run="${k}"]`)?.value ?? '';
  const flag = k => viewEl.querySelector(`[data-run-toggle="${k}"]`)?.getAttribute('aria-pressed') === 'true';
  const num = k => (val(k) === '' ? null : Number(val(k)));
  const p = runDraft;
  const type = val('type');
  const run = { slot: p.slot, type, step: p.step ?? null, minutes: num('minutes'), miles: num('miles') };
  if (num('pushups')) run.pushups = num('pushups');
  if (type === 'runwalk') {
    run.asPlanned = flag('asPlanned');
    run.jogMinutes = num('jogMinutes');
    run.continuous = run.asPlanned ? p.continuous ?? null : null;
  }
  if (type === 'walk') run.jogMinutes = 0; // walks don't count as running time
  if (type === 'easy') { run.strides = num('strides') || 0; run.continuous = run.minutes; }
  if (type === 'intervals') run.allOnPace = flag('allOnPace');
  if (type === 'tt') {
    const m = val('time').trim().match(/^(\d+):(\d{1,2})$/);
    if (!m) return alert('Enter your 5K time like 27:30.');
    run.seconds = Number(m[1]) * 60 + Number(m[2]);
    run.continuous = Math.round(run.seconds / 60);
  }
  if (!run.minutes && type !== 'tt') return alert(`Enter how many minutes you ${type === 'walk' ? 'walked' : 'ran'}.`);
  if (type === 'tt' && !run.minutes) run.minutes = Math.round(run.seconds / 60);
  const date = val('date');
  const startedAt = date === dateInput(new Date().toISOString()) ? new Date(Date.now() - run.minutes * 60000).toISOString() : fromInputs(date, '07:00');
  Store.addSession({
    id: Store.id(), kind: 'run', routineId: null, routineName: type === 'walk' ? 'Walk' : p.type === 'walk' ? 'Run' : p.title || 'Run',
    startedAt, finishedAt: new Date(new Date(startedAt).getTime() + run.minutes * 60000).toISOString(),
    notes: val('notes'), exercises: [], run,
  });
  runDraft = null;
  location.hash = '#/home';
});
