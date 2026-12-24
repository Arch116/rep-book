// History tab: list of finished workouts, and the details of one workout.

const longDate = iso => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const monthLabel = iso => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

function durationText(s) {
  if (!s.finishedAt) return '';
  const mins = Math.round((new Date(s.finishedAt) - new Date(s.startedAt)) / 60000);
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

// The standout set for an exercise: heaviest for weights, most reps for
// bodyweight, longest for timed. Warm-ups don't count.
function bestSet(ex) {
  const sets = ex.sets.filter(s => !s.warmup && !s.drop);
  const pool = sets.length ? sets : ex.sets;
  const score = s =>
    ex.type === 'time' ? (s.seconds || 0) :
    ex.type === 'bodyweight' ? (s.weight || 0) * 1000 + (s.reps || 0) :
    (s.weight || 0) * 1000 + (s.reps || 0);
  return pool.reduce((best, s) => (score(s) > score(best) ? s : best), pool[0]);
}

// Total pounds moved (reps × weight) across working sets with weight.
function volume(session) {
  return session.exercises
    .filter(ex => ex.type !== 'time')
    .flatMap(ex => ex.sets.filter(s => !s.warmup))
    .reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0);
}

/* ---------- Log a past workout ---------- */
// For workouts done before you had the app: pick the day and times, then
// fill in the sets on the workout screen.

let loggingPast = false; // the "Log a past workout" box is open

function pastFormHTML() {
  if (!loggingPast) return '<button class="btn secondary block past-btn" data-h-action="log-past">+ Log a past workout</button>';
  const yesterday = new Date(Date.now() - 864e5).toISOString();
  return `
    <div class="card times-form">
      <div class="stat-label">Log a past workout</div>
      <label class="field"><span>Routine</span>
        <select data-past="routine">
          ${Store.routines.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}
          <option value="">No routine (add exercises yourself)</option>
        </select></label>
      <label class="field"><span>Date</span><input type="date" data-past="date" value="${dateInput(yesterday)}" max="${dateInput(new Date().toISOString())}"></label>
      <div class="times-row">
        <label class="field"><span>Started</span><input type="time" data-past="start" value="18:00"></label>
        <label class="field"><span>Finished</span><input type="time" data-past="end" value="19:00"></label>
      </div>
      <div class="times-actions">
        <button class="btn" data-h-action="past-next">Add sets</button>
        <button class="btn secondary" data-h-action="past-cancel">Cancel</button>
      </div>
    </div>`;
}

function renderHistory(sessionId, extra) {
  if (sessionId === 'progress') return renderProgress(extra);
  if (sessionId === 'records') return renderRecords();
  if (sessionId === 'goals') return renderGoals();
  if (sessionId) return renderSessionDetail(sessionId);

  const sessions = [...Store.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  if (!sessions.length) {
    viewEl.innerHTML = `${historySwitch('workouts')}
      <div class="empty">
        <p>No workouts yet.<br>Finish a workout and it will show up here.</p>
        <a class="btn" href="#/workout">Start a workout</a>
      </div>
      ${pastFormHTML()}`;
    return;
  }

  let html = historySwitch('workouts') + calendarHTML(sessions) + pastFormHTML();
  let month = '';
  for (const s of sessions) {
    const m = monthLabel(s.startedAt);
    if (m !== month) {
      html += `<h2 class="section-label">${m}</h2>`;
      month = m;
    }
    const working = s.exercises.flatMap(ex => ex.sets.filter(x => !x.warmup));
    const setCount = working.length, drops = working.filter(x => x.drop).length;
    const highlights = s.kind === 'run' ? esc(runSummary(s)) : s.exercises.map(ex => `${esc(ex.name)} ${fmtSet(ex.type, bestSet(ex))}`).join(' · ');
    html += `
      <a class="card routine-card" href="#/history/${s.id}">
        <div>
          <div class="history-top">
            <span class="routine-name">${esc(s.routineName)}</span>
            <span class="muted small">${longDate(s.startedAt)}</span>
          </div>
          <div class="muted">${s.kind === 'run' ? (s.run?.type === 'walk' ? 'Walk' : 'Run') : `${setCount} working set${setCount === 1 ? '' : 's'}${drops ? ` (${drops} drop${drops === 1 ? '' : 's'})` : ''}`}${s.finishedAt ? ` · ${durationText(s)}` : ''}</div>
          <div class="muted small">${highlights}</div>
        </div>
        <span class="chevron" aria-hidden="true">›</span>
      </a>`;
  }
  viewEl.innerHTML = html;
}

let editingTimes = null; // id of the workout whose date and time are being changed

function timesFormHTML(s) {
  return `
    <div class="card times-form">
      <label class="field"><span>Date</span><input type="date" data-times="date" value="${dateInput(s.startedAt)}"></label>
      <div class="times-row">
        <label class="field"><span>Started</span><input type="time" data-times="start" value="${timeInput(s.startedAt)}"></label>
        <label class="field"><span>Finished</span><input type="time" data-times="end" value="${s.finishedAt ? timeInput(s.finishedAt) : ''}"></label>
      </div>
      <div class="times-actions">
        <button class="btn" data-h-action="save-times" data-id="${s.id}">Save</button>
        <button class="btn secondary" data-h-action="cancel-times">Cancel</button>
      </div>
    </div>`;
}

function renderSessionDetail(sessionId) {
  const s = Store.sessions.find(x => x.id === sessionId);
  if (!s) { location.hash = '#/history'; return; }

  const vol = s.kind === 'run' ? 0 : volume(s);
  const stats = [
    `${longDate(s.startedAt)}, ${clock(s.startedAt)}`,
    durationText(s),
    vol ? `${vol.toLocaleString()} lbs total` : '',
  ].filter(Boolean).join(' · ');

  const cards = s.exercises.map(ex => {
    const isTime = ex.type === 'time';
    let working = 0;
    const rows = ex.sets.map(set => `
      <div class="detail-row ${isTime ? 'timed' : ''}">
        <span class="set-tag static ${set.warmup ? 'warm' : set.drop ? 'drop' : set.test ? 'test' : set.side ? 'side' : ''}">${set.warmup ? 'W' : set.drop ? 'D' : set.test ? 'T' : set.side ? set.side : ++working}</span>
        ${isTime
          ? `<span>${set.seconds ?? '–'} sec</span><span>${set.weight ? `${set.weight} lbs` : ''}</span>`
          : `<span>${set.reps ?? '–'} reps</span><span>${set.band ? `${esc(set.band)} band` : ex.type === 'bodyweight'
              ? (set.weight ? `+${set.weight} lbs` : 'bodyweight')
              : `${set.weight ?? '–'} lbs`}</span>`}
        <span class="muted small">${[set.target ? `target ${fmtSet(ex.type, set.target)}` : '', set.rpe ? `${10 - set.rpe === 4 ? '4+' : 10 - set.rpe} left` : '', set.pain != null ? `knee ${set.pain}/10` : ''].filter(Boolean).join(' · ')}</span>
      </div>`).join('');
    return `
      <div class="card exercise">
        <div class="ex-title">${esc(ex.name)}</div>
        ${ex.note ? `<div class="note-text">${esc(ex.note)}</div>` : ''}
        <div class="detail-rows">${rows}</div>
      </div>`;
  }).join('');

  viewEl.innerHTML = `
    <a class="back-link" href="#/history">‹ History</a>
    ${screenTitle(s.routineName)}
    ${editingTimes === s.id ? timesFormHTML(s) : `
      <p class="muted small hint">${stats}
        <button class="link-btn inline" data-h-action="edit-times">Edit date &amp; time</button></p>`}
    ${s.kind === 'run' ? `<div class="card"><div class="stat-label">Run</div><div>${esc(runSummary(s))}</div></div>` : ''}
    ${s.notes ? `<div class="card"><div class="muted small">Notes</div><div class="note-text">${esc(s.notes)}</div></div>` : ''}
    ${cards}
    <div class="editor-actions">
      <button class="btn danger block" data-h-action="delete" data-id="${s.id}">Delete this workout</button>
    </div>`;
}

viewEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-h-action]');
  if (!btn) return;
  const action = btn.dataset.hAction;
  if (action === 'delete') {
    if (!confirm('Delete this workout from your history? This can’t be undone.')) return;
    Store.deleteSession(btn.dataset.id);
    location.hash = '#/history';
    return;
  }
  if (action === 'log-past' || action === 'past-cancel') {
    if (action === 'log-past' && Store.active) {
      return alert('Finish or discard the workout in progress first.');
    }
    loggingPast = action === 'log-past';
    return route({ keepScroll: true });
  }
  if (action === 'past-next') {
    const val = k => viewEl.querySelector(`[data-past="${k}"]`).value;
    const date = val('date'), start = val('start'), end = val('end');
    if (!date || !start) return alert('Enter a date and a start time.');
    const startedAt = fromInputs(date, start);
    let finishedAt = end ? fromInputs(date, end) : startedAt;
    if (finishedAt < startedAt) finishedAt = new Date(new Date(finishedAt).getTime() + 864e5).toISOString();
    if (new Date(startedAt) > new Date()) return alert('That time hasn’t happened yet. Pick a past date and time.');
    loggingPast = false;
    startPastWorkout(val('routine'), startedAt, finishedAt);
    location.hash = '#/workout';
    return;
  }
  if (action === 'edit-times' || action === 'cancel-times') {
    const id = location.hash.split('/')[2];
    editingTimes = action === 'edit-times' ? id : null;
    return route({ keepScroll: true });
  }
  if (action === 'save-times') {
    const val = k => viewEl.querySelector(`[data-times="${k}"]`).value;
    const date = val('date'), start = val('start'), end = val('end');
    if (!date || !start) return alert('Enter a date and a start time.');
    const startedAt = fromInputs(date, start);
    let finishedAt = end ? fromInputs(date, end) : null;
    // Finished "earlier" than it started means it went past midnight.
    if (finishedAt && finishedAt < startedAt) finishedAt = new Date(new Date(finishedAt).getTime() + 864e5).toISOString();
    if (new Date(startedAt) > new Date()) return alert('The start time can’t be in the future.');
    Store.setSessionTimes(btn.dataset.id, startedAt, finishedAt);
    editingTimes = null;
    route({ keepScroll: true });
  }
});

/* ---------- Calendar ---------- */
// A month grid (weeks start Sunday) with workout days highlighted.

let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();

function calendarHTML(sessions) {
  const year = calMonth.getFullYear(), month = calMonth.getMonth();
  const byDay = new Map();
  for (const s of sessions) {
    const d = new Date(s.startedAt);
    if (d.getFullYear() === year && d.getMonth() === month) {
      const k = d.getDate();
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(s);
    }
  }
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = new Date(year, month, 1).getDay();
  const today = new Date();
  const isToday = d => today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysInMonth; d++) {
    const list = byDay.get(d);
    const label = list ? `${list.map(s => s.routineName).join(', ')} on ${monthLabel(new Date(year, month, d).toISOString()).split(' ')[0]} ${d}` : '';
    cells.push(list
      ? `<a class="cal-day on ${isToday(d) ? 'today' : ''}" href="#/history/${list[0].id}" aria-label="${esc(label)}">${d}</a>`
      : `<span class="cal-day ${isToday(d) ? 'today' : ''}">${d}</span>`);
  }
  const count = [...byDay.values()].reduce((n, l) => n + l.length, 0);
  return `
    <div class="card calendar">
      <div class="cal-head">
        <button class="icon-btn" data-cal="-1" aria-label="Previous month">‹</button>
        <div><strong>${calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <span class="muted small"> · ${count} workout${count === 1 ? '' : 's'}</span></div>
        <button class="icon-btn" data-cal="1" aria-label="Next month">›</button>
      </div>
      <div class="cal-grid cal-week">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
    </div>`;
}

viewEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-cal]');
  if (!btn) return;
  calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + Number(btn.dataset.cal), 1);
  route({ keepScroll: true });
});
