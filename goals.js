// Goals (History > Goals): body weight, pull-ups, the big three, push-ups,
// 5K and dunking. Strength goals use your best estimated 1-rep max.

const GOAL_LIFTS = [
  { key: 'bench', name: 'Bench press', test: /^(barbell |flat )?bench( press)?$/i },
  { key: 'squat', name: 'Back squat', test: /^(back |barbell )?squats?$/i },
  { key: 'deadlift', name: 'Deadlift', test: /^(conventional |barbell )?dead ?lifts?$/i },
];

// Best estimated 1-rep max for exercises matching `test`: { value, date }.
function bestE1rm(test) {
  let best = { value: 0, date: null };
  for (const s of Store.sessions) {
    for (const e of s.exercises) {
      if (!test.test(e.name.trim())) continue;
      for (const x of e.sets) {
        if (x.warmup) continue;
        const v = e1rm(x.weight, x.reps);
        if (v > best.value) best = { value: v, date: s.startedAt };
      }
    }
  }
  return best;
}
function bestReps(test) {
  let best = 0;
  for (const s of Store.sessions) for (const e of s.exercises) {
    if (test.test(e.name.trim())) for (const x of e.sets) if (!x.warmup && !x.band) best = Math.max(best, x.reps || 0);
  }
  return best;
}

// Strict pull-ups in your best 3 sets of one workout, 10 a set at most.
function bestPullupTotal() {
  return Math.max(0, ...Store.sessions.map(s => s.exercises.filter(e => PULLUP.test(e.name.trim()))
    .flatMap(e => e.sets.filter(x => !x.warmup && !x.band).map(x => Math.min(PULLUP_GOAL.reps, x.reps || 0)))
    .sort((a, b) => b - a).slice(0, PULLUP_GOAL.sets).reduce((n, x) => n + x, 0)));
}

function goalBar(fraction, label) {
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  return `<div class="goal-bar" role="img" aria-label="${esc(label)}: ${pct}%"><i style="width:${pct}%"></i></div>`;
}

function goalCard(title, value, target, fraction, detail) {
  return `
    <div class="card goal-card">
      <div class="goal-top"><span class="routine-name">${esc(title)}</span><span class="goal-value">${value}<span class="muted small"> / ${target}</span></span></div>
      ${goalBar(fraction, title)}
      ${detail ? `<div class="muted small">${detail}</div>` : ''}
    </div>`;
}

function renderGoals() {
  const g = Store.settings.goals;
  const cards = [];

  // Body weight: where you are and the pace needed to get there on time.
  const bw = Store.bodyweights;
  const latest = bw.at(-1);
  const by = new Date(`${g.bodyweightBy}T00:00`);
  const weeksLeft = Math.max(0.1, (by - Date.now()) / (7 * 864e5));
  const byText = by.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  let bwDetail = `By ${byText}.`;
  if (latest) {
    const toGo = +(latest.lbs - g.bodyweightTo).toFixed(1);
    const need = toGo > 0 ? +(toGo / weeksLeft).toFixed(1) : 0;
    const month = bw.filter(b => Date.now() - new Date(b.date) <= 28 * 864e5);
    let trend = '';
    if (month.length >= 2) {
      const weeks = (new Date(month.at(-1).date) - new Date(month[0].date)) / (7 * 864e5);
      if (weeks >= 1) trend = ` Last 4 weeks: ${+((month[0].lbs - month.at(-1).lbs) / weeks).toFixed(1)} lbs a week.`;
    }
    bwDetail = toGo > 0 ? `${toGo} lbs to go: about ${need} lbs a week to get there by ${byText}.${trend}` : 'Goal reached.';
  } else bwDetail = `Log your weight on Home to track this. ${bwDetail}`;
  cards.push(goalCard('Body weight', latest ? latest.lbs : '–', g.bodyweightTo,
    latest ? (g.bodyweightFrom - latest.lbs) / (g.bodyweightFrom - g.bodyweightTo) : 0, bwDetail));

  // Strict pull-ups.
  const pull = bestReps(PULLUP);
  const total = bestPullupTotal();
  const goalTotal = PULLUP_GOAL.sets * PULLUP_GOAL.reps;
  cards.push(goalCard(`Strict pull-ups: ${PULLUP_GOAL.sets} × ${PULLUP_GOAL.reps}`, total, `${goalTotal} reps`, total / goalTotal,
    `Your best 3 sets in one workout, up to ${PULLUP_GOAL.reps} reps each. Best single set: ${pull}. Tested every 2 weeks on Upper B.`));

  // The big three, by estimated 1-rep max.
  for (const lift of GOAL_LIFTS) {
    const best = bestE1rm(lift.test);
    cards.push(goalCard(`${lift.name} (est. 1-rep max)`, best.value || '–', g[lift.key], best.value / g[lift.key],
      best.date ? `Best estimate ${shortDate(best.date)}. Heavy triple test every 6 weeks.` : 'No sets logged yet.'));
  }

  // Push-ups: only the fresh Wednesday test counts (not the set after upper days).
  const tests = Store.sessions.filter(s => s.kind === 'run' && s.run?.pushups);
  const bestTest = tests.reduce((b, s) => (!b || s.run.pushups > b.run.pushups ? s : b), null);
  const push = bestTest ? bestTest.run.pushups : 0;
  cards.push(goalCard('Push-ups in one set', push || '–', g.pushups, push / g.pushups,
    bestTest ? `Best fresh test ${shortDate(bestTest.startedAt)}. Tested Wednesday mornings with your walk.`
      : 'Tested Wednesday mornings with your walk: one fresh set, as many as you can.'));

  // 5K.
  const tts = Store.sessions.filter(s => s.kind === 'run' && s.run?.type === 'tt' && s.run.seconds);
  const bestTT = tts.reduce((b, s) => (!b || s.run.seconds < b.run.seconds ? s : b), null);
  cards.push(goalCard('5K', bestTT ? mmss(bestTT.run.seconds) : '–', `under ${mmss(g.fiveK)}`,
    bestTT ? g.fiveK / bestTT.run.seconds : 0,
    bestTT ? `Best ${shortDate(bestTT.startedAt)}. Time trials come up every 4–6 weeks in Phase 3.` : 'Time trials start in Phase 3.'));

  // Dunking.
  const dunked = Store.settings.dunkedAt;
  cards.push(`
    <div class="card goal-card">
      <div class="goal-top"><span class="routine-name">Dunk again</span><span class="goal-value">${dunked ? 'Done' : '–'}</span></div>
      ${dunked ? `<div class="muted small">Dunked on ${longDate(dunked)}.</div>
        <button class="link-btn" data-g-action="undunk">Undo</button>`
        : `<div class="muted small">Dunk attempts start in Phase 3 (Friday jump work).</div>
        <button class="btn secondary block" data-g-action="dunk">I dunked!</button>`}
    </div>`);

  viewEl.innerHTML = historySwitch('goals') + cards.join('');
}

viewEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-g-action]');
  if (!btn) return;
  Store.setSetting('dunkedAt', btn.dataset.gAction === 'dunk' ? new Date().toISOString() : null);
  renderGoals();
});
