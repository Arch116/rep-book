// Home screen (#/home): what's next, how this week is going, and recent bests.

function startOfWeek() { // Sunday, 12:00 am
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function daysAgoText(iso) {
  const start = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((start(new Date()) - start(new Date(iso))) / 864e5);
  return days === 0 ? 'Today' : `${days}d ago`;
}

// "3 of 4" toward your weekly goal (or just "3" with no goal).
function workoutsTile(count) {
  const goal = Store.settings.weeklyGoal;
  if (!goal) return `<div class="stat-value">${count}</div><div class="muted small">since Sunday</div>`;
  const pct = Math.min(100, Math.round((count / goal) * 100));
  return `
    <div class="stat-value">${count} <span class="muted small">of ${goal}</span></div>
    <div class="goal-bar" role="img" aria-label="${count} of ${goal} workouts this week"><i style="width:${pct}%"></i></div>
    <div class="muted small">${count >= goal ? 'Goal met' : `${goal - count} to go`}</div>`;
}

// Exercises with a new personal best in the last 30 days, newest first.
function recentBests(limit = 3) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const found = [];
  for (const h of exerciseHistories()) {
    let best = null, latestNew = null;
    for (const p of h.points) {
      if (best && pointScore(h, p) > pointScore(h, best) && p.date >= since) latestNew = p;
      if (!best || pointScore(h, p) > pointScore(h, best)) best = p;
    }
    if (latestNew) found.push({ h, p: latestNew });
  }
  return found.sort((a, b) => b.p.date.localeCompare(a.p.date)).slice(0, limit);
}

/* ---------- Training plan cards ---------- */

function loadPlanCardHTML() {
  if (planOutdated() && canUpgradePlan()) {
    const small = Number(Store.settings.plateCounts?.[1.25]) > 0;
    return `
      <div class="card plan-card">
        <div class="stat-label">Plan update</div>
        <div class="muted">Main lifts go 4 → 5 → 6 reps and the other lifts 8 → 10 → 12, then the weight goes up. Pull-ups get a new plan toward 3 × 10, with band-assisted pull-ups in place of lat pulldown on Upper A. Your history and your own changes to exercises, sets, weights and order stay.</div>
        ${small ? '' : '<div class="muted small">Your 1.25 lb plates aren’t entered yet. <a href="#/settings">Add them in Settings</a> to get 2.5 lb jumps.</div>'}
        <button class="btn block" data-home-action="upgrade-plan">Update my routines</button>
      </div>`;
  }
  if (planOutdated()) {
    return `
      <div class="card plan-card">
        <div class="stat-label">Updated lifting days</div>
        <div class="muted">Upper A is now chest (bench and incline bench), Upper B is back (pull-ups), Lower A is deadlift and Lower B is squat. Upper days share the same auxiliaries, and so do lower days, with one core exercise each day and a dead hang on both leg days. Your history, phase and checkpoints stay.</div>
        <button class="btn block" data-home-action="update-plan">Update the four lifting days</button>
      </div>`;
  }
  if (Store.settings.programOn) return '';
  return `
    <div class="card plan-card">
      <div class="stat-label">New training plan</div>
      <div class="muted">Upper A, Lower A, Upper B and Lower B with runs on Wed and Sat, phases, jump work and your equipment. Your current routines and history stay as they are.</div>
      <button class="btn block" data-home-action="load-plan">Load the training plan</button>
    </div>`;
}

function planHeroHTML() {
  const st = Store.settings;
  const t = todayPlan();
  const phase = `Phase ${st.phase} · ${PHASES[st.phase]}${st.feetPlanted ? ' · feet planted' : ''}`;
  const skipped = t.skipped?.length
    ? `<div class="muted small">Skipped (missed more than a day): ${t.skipped.map(p => esc(p.routine.name)).join(', ')}</div>` : '';
  const next = t.next ? `<div class="muted small">Next up ${t.next.when}: ${esc(t.next.label)}</div>` : '';
  if (t.kind === 'lift') {
    const r = t.routine;
    const { list } = exercisesForToday(r);
    return `
      <div class="card home-hero">
        <div class="stat-label">Today · ${phase}</div>
        <div class="home-hero-name">${esc(r.name)}</div>
        ${t.note ? `<div class="bump-line small">${esc(t.note)}</div>` : ''}
        <div class="muted small">${list.filter(e => e.block !== 'warmup').map(e => esc(e.name)).join(' · ')}</div>
        ${skipped}
        <button class="btn block" data-w-action="start" data-id="${r.id}">Start ${esc(r.name)}</button>
        <button class="btn secondary block" data-w-action="start" data-short="1" data-id="${r.id}">Short session (20–25 min)</button>
      </div>`;
  }
  if (t.kind === 'run') {
    const p = t.plan;
    if (p.type === 'skip') {
      return `<div class="card home-hero"><div class="stat-label">Today · ${phase}</div>
        <div class="home-hero-name">Rest</div><div class="muted small">${esc(p.note)}</div>${next}</div>`;
    }
    return `
      <div class="card home-hero">
        <div class="stat-label">Today · ${phase}${p.optional ? ' · optional' : ''}</div>
        <div class="home-hero-name">${esc(p.title)}</div>
        <div>${esc(p.detail)}</div>
        ${pushupTestDay(p.slot) ? `<div class="bump-line small">Plus the ${PUSHUP_TEST.charAt(0).toLowerCase()}${PUSHUP_TEST.slice(1)}</div>` : ''}
        ${p.note ? `<div class="muted small">${esc(p.note)}</div>` : ''}
        ${skipped}
        <a class="btn block" href="#/run">Log this ${p.type === 'walk' ? 'walk' : 'run'}</a>
      </div>`;
  }
  if (t.kind === 'done') {
    return `
      <div class="card home-hero">
        <div class="stat-label">Today · ${phase}</div>
        <div class="home-hero-name">Done for today</div>
        <div class="muted small">${t.sessions.map(s => esc(s.routineName)).join(', ')}</div>
        ${next}
      </div>`;
  }
  return `
    <div class="card home-hero">
      <div class="stat-label">Today · ${phase}</div>
      <div class="home-hero-name">Rest day</div>
      ${t.note ? `<div class="muted small">${esc(t.note)}</div>` : ''}
      ${skipped}${next}
      <a class="link-btn home-other" href="#/workout">Start a workout anyway</a>
    </div>`;
}

// Morning check-in: knee pain (each knee) and the left foot, 0-10.
let checkinDraft = null;
let editingCheckin = false;
const CHECKIN_FIELDS = [['kneeL', 'Left knee'], ['kneeR', 'Right knee'], ['foot', 'Left foot']];
function checkinCardHTML() {
  const today = dayKey(new Date());
  const c = checkinFor(today);
  if (c && !editingCheckin) {
    const flare = isFlare(c, checkinBefore(today));
    return `
      <div class="card checkin-card">
        <div class="stat-label">This morning</div>
        <div class="muted small">Knees ${c.kneeL}/${c.kneeR} · left foot ${c.foot} (out of 10)
          <button class="link-btn inline" data-home-action="edit-checkin">Edit</button></div>
        ${flare ? '<div class="pain-warn small">Knees are worse than before (or over 3/10): jump work is halved for a week.</div>' : ''}
      </div>`;
  }
  checkinDraft = checkinDraft || (c ? { kneeL: c.kneeL, kneeR: c.kneeR, foot: c.foot } : { kneeL: null, kneeR: null, foot: null });
  const row = ([key, label]) => `
    <div class="checkin-row">
      <span class="small">${label}</span>
      <div class="pain-scale">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v => `
        <button class="${checkinDraft[key] === v ? 'on' : ''} ${v > 3 ? 'over' : ''}" data-checkin="${key}" data-value="${v}" aria-pressed="${checkinDraft[key] === v}" aria-label="${label} ${v} out of 10">${v}</button>`).join('')}</div>
    </div>`;
  return `
    <div class="card checkin-card">
      <div class="stat-label">Morning check-in</div>
      <div class="muted small">Pain right now, 0–10. This decides whether runs get longer and whether jumps are cut back.</div>
      ${CHECKIN_FIELDS.map(row).join('')}
      <button class="btn block" data-home-action="save-checkin">Save</button>
    </div>`;
}

// From the appointment day on: "Were you cleared?" ("Not yet" asks again in a week).
function clearanceCardHTML() {
  const st = Store.settings;
  if (!st.feetPlanted || !st.clearanceDate) return '';
  if (dayKey(new Date()) < st.clearanceDate) return '';
  if (st.clearanceSnoozedUntil && Date.now() < new Date(st.clearanceSnoozedUntil)) return '';
  return `
    <div class="card deload-card">
      <div class="stat-label">Cleared for more than feet-planted lifting?</div>
      <div class="muted">Your appointment was ${esc(clearanceText())}. Once you're cleared, jump work, runs, step-ups, split squats, calf raises and single-leg work come back.</div>
      <div class="deload-actions">
        <button class="btn" data-home-action="cleared">I'm cleared</button>
        <button class="btn secondary" data-home-action="not-cleared">Not yet</button>
      </div>
    </div>`;
}

function checkpointsCardHTML() {
  const phase = Store.settings.phase;
  const list = CHECKPOINTS.filter(cp => cp.phase === phase);
  if (!list.length) return '';
  if (feetPlanted()) {
    return `
      <h2 class="section-label">Checkpoints</h2>
      <div class="card checkpoint-card">
        <div class="routine-name">On hold ${UNTIL_CLEARED}</div>
        <div class="muted small">${list.map(cp => esc(cp.title)).join(' · ')}. These need running, hopping or single-leg work, so they start once you're cleared${Store.settings.clearanceDate ? ` (appointment ${esc(clearanceText())})` : ''}.</div>
      </div>`;
  }
  return `
    <h2 class="section-label">Checkpoints</h2>
    ${list.map(cp => {
      const met = checkpointMet(cp);
      return `
        <div class="card checkpoint-card">
          <div class="routine-name">${esc(cp.title)}${met ? ' <span class="done-tag">Met</span>' : ''}</div>
          ${cp.items.map(item => {
            const ok = itemMet(item);
            return item.auto
              ? `<div class="cp-item ${ok ? 'ok' : ''}"><span class="cp-box" aria-hidden="true">${ok ? '✓' : ''}</span>${esc(item.text)} <span class="muted small">(automatic)</span></div>`
              : `<button class="cp-item ${ok ? 'ok' : ''}" data-cp="${item.id}" aria-pressed="${ok}"><span class="cp-box" aria-hidden="true">${ok ? '✓' : ''}</span>${esc(item.text)}</button>`;
          }).join('')}
          ${met && cp.unlocks ? `<button class="btn block" data-home-action="phase-up" data-phase="${cp.unlocks}">Move up to Phase ${cp.unlocks}</button>` : ''}
          ${met && cp.id === 'rope' ? '<div class="muted small">You can add easy jump rope to your warm-ups.</div>' : ''}
        </div>`;
    }).join('')}`;
}

function renderHome() {
  const routines = Store.routines;
  const sessions = Store.sessions;

  if (!routines.length && !sessions.length) {
    viewEl.innerHTML = `
      <div class="empty">
        <p>Welcome to Rep Book.<br>Start by creating a routine like Push, Pull, Deadlift or Squat.</p>
        <a class="btn" href="#/routines/new">New routine</a>
      </div>${loadPlanCardHTML()}`;
    return;
  }

  // 1. Workout in progress, or what's up next
  let hero;
  const a = Store.active;
  if (a) {
    const mins = Math.floor((Date.now() - new Date(a.startedAt)) / 60000);
    const sets = a.exercises.flatMap(ex => ex.sets);
    hero = a.past ? `
      <a class="card home-hero" href="#/workout">
        <div class="stat-label">Logging a past workout</div>
        <div class="home-hero-name">${esc(a.routineName)}</div>
        <div class="muted">${longDate(a.startedAt)}</div>
        <span class="btn block">Continue</span>
      </a>` : `
      <a class="card home-hero" href="#/workout">
        <div class="stat-label">Workout in progress</div>
        <div class="home-hero-name">${esc(a.routineName)}</div>
        <div class="muted">${mins} min · ${sets.filter(s => s.done).length} of ${sets.length} sets done</div>
        <span class="btn block">Resume workout</span>
      </a>`;
  } else if (programOn()) {
    hero = planHeroHTML();
  } else {
    const plan = upNext(); // from plan.js
    const next = plan?.routine;
    hero = next ? `
      <div class="card home-hero">
        <div class="stat-label">${esc(plan.label)}</div>
        <div class="home-hero-name">${esc(next.name)}</div>
        <div class="muted">${routineSummary(next)}</div>
        <button class="btn block" data-w-action="start" data-id="${next.id}">Start ${esc(next.name)}</button>
        ${routines.length > 1 ? '<a class="link-btn home-other" href="#/workout">Pick a different routine</a>' : ''}
      </div>` : '';
  }

  // 2. This week
  const weekStart = startOfWeek().toISOString();
  const week = sessions.filter(s => s.startedAt >= weekStart && s.kind !== 'run'); // lifts only
  const lbs = week.reduce((sum, s) => sum + volume(s), 0);
  const last = [...sessions].sort((x, y) => y.startedAt.localeCompare(x.startedAt))[0];
  const weekTiles = `
    <h2 class="section-label">This week</h2>
    <div class="stats">
      <div class="stat"><div class="stat-label">Workouts</div>${workoutsTile(week.length)}</div>
      <div class="stat"><div class="stat-label">Lifted</div><div class="stat-value">${lbs ? lbs.toLocaleString() : '0'}</div><div class="muted small">lbs</div></div>
      <div class="stat"><div class="stat-label">Last workout</div><div class="stat-value">${last ? daysAgoText(last.startedAt) : '–'}</div><div class="muted small">${last ? esc(last.routineName) : 'none yet'}</div></div>
    </div>`;

  // 3. Recent personal bests
  const bests = recentBests();
  const bestList = bests.length ? `
    <h2 class="section-label">New personal bests</h2>
    ${bests.map(({ h, p }) => `
      <a class="card routine-card" href="#/history/progress/${encodeURIComponent(h.key)}">
        <div>
          <div class="routine-name">${esc(h.name)}</div>
          <div class="muted small">${shortDate(p.date)}</div>
        </div>
        <span class="home-best">${pointText(h, p)}</span>
        <span class="chevron" aria-hidden="true">›</span>
      </a>`).join('')}` : '';

  // 4. Last workout
  const lastCard = last ? `
    <h2 class="section-label">Last workout</h2>
    <a class="card routine-card" href="#/history/${last.id}">
      <div>
        <div class="routine-name">${esc(last.routineName)}</div>
        <div class="muted small">${longDate(last.startedAt)}${durationText(last) ? ` · ${durationText(last)}` : ''}</div>
        <div class="muted small">${last.kind === 'run' ? esc(runSummary(last)) : last.exercises.map(ex => `${esc(ex.name)} ${fmtSet(ex.type, bestSet(ex))}`).join(' · ')}</div>
      </div>
      <span class="chevron" aria-hidden="true">›</span>
    </a>` : '';

  // 5. Body weight
  const bw = Store.bodyweights.at(-1);
  const bwCard = `
    <h2 class="section-label">Body weight</h2>
    <div class="card routine-card">
      <a class="home-bw" href="#/history/progress/${BODYWEIGHT_KEY}">
        <div class="routine-name">${bw ? `${bw.lbs} lbs` : 'Not logged yet'}</div>
        <div class="muted small">${bw ? daysAgoText(bw.date) : 'Log it to see a chart over time'}</div>
      </a>
      <button class="btn secondary" data-home-action="log-bw">Log</button>
    </div>`;

  const plan = programOn();
  viewEl.innerHTML = loadPlanCardHTML() + (plan ? clearanceCardHTML() : '') + deloadCardHTML() + (plan && !a ? checkinCardHTML() : '') + hero + weekTiles +
    (plan ? checkpointsCardHTML() + '<a class="btn secondary block" href="#/history/goals">Goals</a>' : '') +
    bestList + lastCard + bwCard;
}

viewEl.addEventListener('click', e => {
  const c = e.target.closest('[data-checkin]');
  if (c && checkinDraft) {
    checkinDraft[c.dataset.checkin] = Number(c.dataset.value);
    c.parentElement.querySelectorAll('button').forEach(b => {
      const on = b === c;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    return;
  }
  const cp = e.target.closest('[data-cp]');
  if (cp) {
    const boxes = Store.settings.checkpoints || {};
    Store.setSetting('checkpoints', { ...boxes, [cp.dataset.cp]: !boxes[cp.dataset.cp] });
    return route({ keepScroll: true });
  }
  const btn = e.target.closest('[data-home-action]');
  if (!btn) return;
  const a = btn.dataset.homeAction;
  if (a === 'load-plan') {
    if (!confirm('Load the training plan? This adds Upper A, Lower A, Upper B and Lower B, sets your weekly schedule (with runs), turns off the burnout finisher and sets your weekly goal to 4 lifts. Your other routines and your history stay.')) return;
    loadTrainingPlan();
  } else if (a === 'update-plan') {
    if (!confirm('Update Upper A, Lower A, Upper B and Lower B? Changes you made to those four routines are replaced. Your history, phase and checkpoints stay.')) return;
    loadTrainingPlan({ routinesOnly: true });
  } else if (a === 'upgrade-plan') {
    upgradePlanRoutines();
  } else if (a === 'save-checkin') {
    if (CHECKIN_FIELDS.some(([k]) => checkinDraft?.[k] == null)) return alert('Tap a number for each one (0 = no pain).');
    Store.saveCheckin(dayKey(new Date()), checkinDraft);
    checkinDraft = null;
    editingCheckin = false;
  } else if (a === 'edit-checkin') {
    editingCheckin = true;
    checkinDraft = null;
  } else if (a === 'cleared') {
    if (!confirm('Turn off feet-planted lifting? Jump work, runs, step-ups, split squats, calf raises and single-leg work come back from your next workout.')) return;
    Store.setSetting('feetPlanted', false);
  } else if (a === 'not-cleared') {
    Store.setSetting('clearanceSnoozedUntil', new Date(Date.now() + 7 * 864e5).toISOString());
  } else if (a === 'phase-up') {
    const n = Number(btn.dataset.phase);
    if (!confirm(`Move up to Phase ${n} (${PHASES[n]})? Runs, jump work and a few exercises change.`)) return;
    setPhase(n);
  } else return;
  route({ keepScroll: true });
});

viewEl.addEventListener('click', e => {
  if (!e.target.closest('[data-home-action="log-bw"]')) return;
  if (logBodyweightPrompt()) renderHome();
});
