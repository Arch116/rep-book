// Home screen (#/home): what's next, how this week is going, and recent bests.

function daysAgoText(iso) {
  const start = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((start(new Date()) - start(new Date(iso))) / 864e5);
  return days === 0 ? 'Today' : `${days}d ago`;
}

// The cards on Home that fold ("checkin", "checkpoints", "bests").
const homeOpen = new Set();
function homeFold(key, title, sub, inside, done = false) {
  const open = homeOpen.has(key);
  return `
    <section class="home-fold ${open ? 'open' : ''}">
      <button class="fold-card" data-home-fold="${key}" aria-expanded="${open}">
        <span><span class="fold-title">${title}</span><span class="muted small">${sub}</span></span>
        ${done ? '<i class="done-dot" aria-label="Done">✓</i>' : '<i class="chevron" aria-hidden="true">›</i>'}
      </button>
      ${open ? `<div class="fold-body">${inside}</div>` : ''}
    </section>`;
}

// This week, Monday to Sunday: a filled dot for each day you trained, a ring
// for today and what's still planned.
function weekCardHTML() {
  const sched = Store.settings.schedule || {};
  const monday = mondayOf(new Date());
  const week = Store.sessions.filter(s => new Date(s.startedAt) >= monday);
  const lifts = week.filter(isLift);
  const goal = Store.settings.weeklyGoal;
  const lbs = lifts.reduce((sum, s) => sum + volume(s), 0);
  const shortName = name => (name.length > 6 ? name.split(' ')[0].slice(0, 6) : name).replace(/ [AB]$/, '');
  const days = [0, 1, 2, 3, 4, 5, 6].map(n => {
    const d = addDays(monday, n);
    const done = week.filter(s => sameDay(s.startedAt, d));
    const planned = sched[d.getDay()];
    const routine = Store.getRoutine(planned);
    const isRun = String(planned || '').startsWith('run');
    const today = sameDay(d, new Date());
    const past = d < new Date() && !today;
    const what = done.length ? (isLift(done[0]) ? shortName(done[0].routineName) : done[0].run?.type === 'walk' ? 'Walk' : 'Run')
      : routine ? shortName(routine.name.split(' ')[0]) : isRun ? (feetPlanted() ? 'Walk' : 'Run') : 'Rest';
    const kind = done.length ? 'done' : today ? 'today' : planned && !past ? 'next' : 'rest';
    const state = { done: 'done', today: 'today', next: 'planned', rest: planned ? 'missed' : 'rest' }[kind];
    return `<div class="day ${kind} ${today ? 'now' : ''}" role="img" aria-label="${DAY_NAMES[d.getDay()]}: ${esc(what)}, ${state}">
      <b>${DAY_NAMES[d.getDay()][0]}</b><i>${kind === 'done' ? '✓' : ''}</i><span>${esc(what)}</span></div>`;
  });
  return `
    <section class="card week-card">
      <div class="week-head"><h2>This week</h2>
        <span class="muted"><strong>${lifts.length}${goal ? ` of ${goal}` : ''}</strong> lift${(goal || lifts.length) === 1 ? '' : 's'}</span></div>
      <div class="week-days">${days.join('')}</div>
      ${lbs ? `<div class="muted small week-lbs">${lbs.toLocaleString()} lbs lifted</div>` : ''}
    </section>`;
}

const tileHTML = (href, title, value, unit, sub) => `
  <a class="tile" href="${href}"><span class="tile-top">${title}<i class="chevron" aria-hidden="true">›</i></span>
    <span class="tile-value">${value} <small>${unit}</small></span><span class="muted small">${sub}</span></a>`;

function bodyweightTile() {
  const list = Store.bodyweights;
  const latest = list.at(-1);
  const href = `#/history/progress/${BODYWEIGHT_KEY}`;
  if (!latest) return tileHTML(href, 'Body weight', '–', 'lbs', 'Tap to log it');
  // Compared with about a week before (or the entry before that).
  const weekBefore = new Date(new Date(latest.date).getTime() - 6 * 864e5);
  const from = [...list].reverse().find(b => new Date(b.date) <= weekBefore) || (list.length > 1 ? list[0] : null);
  const diff = from ? +(latest.lbs - from.lbs).toFixed(1) : 0;
  const sub = !from ? daysAgoText(latest.date) : `${diff ? `${diff < 0 ? 'Down' : 'Up'} ${Math.abs(diff)}` : 'Same'} since ${shortDate(from.date)}`;
  return tileHTML(href, 'Body weight', latest.lbs, 'lbs', sub);
}

function pullupTile() {
  const max = strictPullupMax();
  if (max) return tileHTML('#/history/goals', 'Pull-ups', max, 'strict', `Goal ${PULLUP_GOAL.sets} × ${PULLUP_GOAL.reps}`);
  const ex = Store.routines.flatMap(r => r.exercises).find(e => e.pullup === 'assisted');
  const sets = ex ? countedSets(Store.lastPerformance(ex)).filter(x => x.band) : [];
  if (!sets.length) return tileHTML('#/history/goals', 'Pull-ups', '0', 'strict', 'First goal: 1 strict rep');
  const best = sets.reduce((b, x) => ((x.reps || 0) > (b.reps || 0) ? x : b));
  return tileHTML('#/history/goals', 'Pull-ups', best.reps, 'reps', `With the ${esc(best.band)}${/band/i.test(best.band) ? '' : ' band'}`);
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

const LIFT_DAYS = { upperA: 'Chest', lowerA: 'Deadlift', upperB: 'Back and pull-ups', lowerB: 'Squat' };

// The lift coming up: its first few exercises with today's reps and weights.
function liftHeroHTML(r, { label = 'Today’s workout', note = '', sub = [], skipped = '' } = {}) {
  const all = buildSession(r.id).exercises.filter(e => e.block !== 'warmup' && !e.skipped && !e.finisher);
  const shown = all.slice(0, 3);
  const more = all.length - shown.length;
  return `
    <section class="card home-hero">
      <div class="hero-label">${esc(label)}</div>
      <h2 class="home-hero-name">${esc(r.name)}</h2>
      <div class="muted">${sub.filter(Boolean).map(esc).join(' · ')}</div>
      ${note ? `<div class="bump-line small">${esc(note)}</div>` : ''}
      <div class="hero-list">
        ${shown.map(e => `<div><span>${esc(e.name)}</span><span class="muted">${esc(setsSummary(e))} ${upBadge(e)}</span></div>`).join('')}
        ${more > 0 ? `<div class="muted small">and ${more} more</div>` : ''}
      </div>
      ${skipped}
      <button class="btn block big" data-w-action="start" data-id="${r.id}">Start workout</button>
      ${r.planKey ? `<button class="text-btn" data-w-action="start" data-short="1" data-id="${r.id}">Short on time? 20–25 min version</button>` : ''}
    </section>`;
}

function planHeroHTML() {
  const st = Store.settings;
  const t = todayPlan();
  const phase = `Phase ${st.phase} · ${PHASES[st.phase]}${st.feetPlanted ? ' · feet planted' : ''}`;
  const skipped = t.skipped?.length
    ? `<div class="muted small">Skipped (missed more than a day): ${t.skipped.map(p => esc(p.routine.name)).join(', ')}</div>` : '';
  const next = t.next ? `<div class="muted small">Next up ${t.next.when}: ${esc(t.next.label)}</div>` : '';
  if (t.kind === 'lift') return liftHeroHTML(t.routine, { note: t.note, sub: [LIFT_DAYS[t.routine.planKey], `Phase ${st.phase}`], skipped });
  if (t.kind === 'run') {
    const p = t.plan;
    if (p.type === 'skip') {
      return `<div class="card home-hero"><div class="hero-label">Today · ${phase}</div>
        <div class="home-hero-name">Rest</div><div class="muted small">${esc(p.note)}</div>${next}</div>`;
    }
    return `
      <div class="card home-hero">
        <div class="hero-label">Today · ${phase}${p.optional ? ' · optional' : ''}</div>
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
        <div class="hero-label">Today · ${phase}</div>
        <div class="home-hero-name">Done for today</div>
        <div class="muted small">${t.sessions.map(s => esc(s.routineName)).join(', ')}</div>
        ${next}
      </div>`;
  }
  return `
    <div class="card home-hero">
      <div class="hero-label">Today · ${phase}</div>
      <div class="home-hero-name">Rest day</div>
      ${t.note ? `<div class="muted small">${esc(t.note)}</div>` : ''}
      ${skipped}${next}
      <a class="link-btn home-other" href="#/workout">Start a workout anyway</a>
    </div>`;
}

// Morning check-in: knee pain (each knee) and the left foot, 0-10.
let checkinDraft = null;
const CHECKIN_FIELDS = [['kneeL', 'Left knee'], ['kneeR', 'Right knee'], ['foot', 'Left foot']];
function checkinCardHTML() {
  const today = dayKey(new Date());
  const c = checkinFor(today);
  checkinDraft = checkinDraft || (c ? { kneeL: c.kneeL, kneeR: c.kneeR, foot: c.foot } : { kneeL: null, kneeR: null, foot: null });
  const row = ([key, label]) => `
    <div class="checkin-row">
      <span class="small">${label}</span>
      <div class="pain-scale">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v => `
        <button class="${checkinDraft[key] === v ? 'on' : ''} ${v > 3 ? 'over' : ''}" data-checkin="${key}" data-value="${v}" aria-pressed="${checkinDraft[key] === v}" aria-label="${label} ${v} out of 10">${v}</button>`).join('')}</div>
    </div>`;
  const flare = c && isFlare(c, checkinBefore(today))
    ? '<div class="pain-warn small">Knees are worse than before (or over 3/10): jump work is halved for a week.</div>' : '';
  return homeFold('checkin', 'Morning check-in',
    c ? `Knees ${c.kneeL} and ${c.kneeR} · left foot ${c.foot} (out of 10)` : 'Knees and foot, three taps', `
      <div class="muted small">Pain right now, 0–10. This decides whether runs get longer and whether jumps are cut back.</div>
      ${CHECKIN_FIELDS.map(row).join('')}
      <button class="btn block" data-home-action="save-checkin">Save</button>`, !!c) + flare;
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

function checkpointsHTML() {
  const phase = Store.settings.phase;
  const list = CHECKPOINTS.filter(cp => cp.phase === phase);
  if (!list.length) return '';
  if (feetPlanted()) {
    return homeFold('checkpoints', 'Checkpoints', `On hold ${UNTIL_CLEARED}`,
      `<div class="muted small">${list.map(cp => esc(cp.title)).join(' · ')}. These need running, hopping or single-leg work, so they start once you're cleared${Store.settings.clearanceDate ? ` (appointment ${esc(clearanceText())})` : ''}.</div>`);
  }
  const met = list.filter(checkpointMet).length;
  return homeFold('checkpoints', 'Checkpoints', met ? `${met} of ${list.length} met` : `${list.length} to reach`, list.map(cp => `
    <div class="checkpoint">
      <div class="routine-name">${esc(cp.title)}${checkpointMet(cp) ? ' <span class="done-tag">Met</span>' : ''}</div>
      ${cp.items.map(item => {
        const ok = itemMet(item);
        return item.auto
          ? `<div class="cp-item ${ok ? 'ok' : ''}"><span class="cp-box" aria-hidden="true">${ok ? '✓' : ''}</span>${esc(item.text)} <span class="muted small">(automatic)</span></div>`
          : `<button class="cp-item ${ok ? 'ok' : ''}" data-cp="${item.id}" aria-pressed="${ok}"><span class="cp-box" aria-hidden="true">${ok ? '✓' : ''}</span>${esc(item.text)}</button>`;
      }).join('')}
      ${checkpointMet(cp) && cp.unlocks ? `<button class="btn block" data-home-action="phase-up" data-phase="${cp.unlocks}">Move up to Phase ${cp.unlocks}</button>` : ''}
      ${checkpointMet(cp) && cp.id === 'rope' ? '<div class="muted small">You can add easy jump rope to your warm-ups.</div>' : ''}
    </div>`).join(''));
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
        <div class="hero-label">Logging a past workout</div>
        <div class="home-hero-name">${esc(a.routineName)}</div>
        <div class="muted">${longDate(a.startedAt)}</div>
        <span class="btn block">Continue</span>
      </a>` : `
      <a class="card home-hero" href="#/workout">
        <div class="hero-label">Workout in progress</div>
        <div class="home-hero-name">${esc(a.routineName)}</div>
        <div class="muted">${mins} min · ${sets.filter(s => s.done).length} of ${sets.length} sets done</div>
        <span class="btn block">Resume workout</span>
      </a>`;
  } else if (programOn()) {
    hero = planHeroHTML();
  } else {
    const plan = upNext(); // from plan.js
    const next = plan?.routine;
    hero = next ? liftHeroHTML(next, { label: plan.label === 'Today' ? 'Today’s workout' : plan.label, sub: [routineSummary(next)] }) : '';
    if (next && routines.length > 1) hero += '<a class="ghost-btn" href="#/workout">Pick a different routine</a>';
  }

  // 2. New personal bests (last 30 days)
  const bests = recentBests();
  const bestFold = bests.length ? homeFold('bests', 'New personal bests', bests.map(({ h }) => esc(h.name)).join(', '),
    bests.map(({ h, p }) => `
      <a class="best-row" href="#/history/progress/${encodeURIComponent(h.key)}">
        <span>${esc(h.name)}<small class="muted">${shortDate(p.date)}</small></span><strong>${pointText(h, p)}</strong></a>`).join('')) : '';

  const last = [...sessions].sort((x, y) => y.startedAt.localeCompare(x.startedAt))[0];
  const plan = programOn();
  viewEl.innerHTML = loadPlanCardHTML() + (plan ? clearanceCardHTML() : '') + deloadCardHTML() + hero + weekCardHTML() +
    (plan && !a ? checkinCardHTML() : '') +
    `<div class="tiles">${bodyweightTile()}${plan ? pullupTile()
      : tileHTML(last ? `#/history/${last.id}` : '#/history', 'Last workout', last ? daysAgoText(last.startedAt) : '–', '', last ? esc(last.routineName) : 'None yet')}</div>` +
    bestFold + (plan ? checkpointsHTML() : '');
}

viewEl.addEventListener('click', e => {
  const fold = e.target.closest('[data-home-fold]');
  if (fold) {
    const key = fold.dataset.homeFold;
    if (!homeOpen.delete(key)) homeOpen.add(key);
    if (key === 'checkin') checkinDraft = null;
    route({ keepScroll: true });
    viewEl.querySelector(`[data-home-fold="${key}"]`)?.focus({ preventScroll: true });
    return;
  }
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
    homeOpen.delete('checkin');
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
