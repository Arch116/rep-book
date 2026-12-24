// App: decides which screen to show based on the address (#/routines, etc.)
// and draws it into the <main id="view"> area.

const viewEl = document.getElementById('view');

// Makes typed text safe to put inside the page.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The top bar shows the tab's name (the date on Home). Screens one level down
// (editing a routine, one workout, the workout in progress) hide it and put
// their own title at the top.
function setTopbar(title, small = false) {
  document.body.classList.toggle('no-top', title === null);
  const el = document.getElementById('page-title');
  el.textContent = title ?? '';
  el.classList.toggle('date', small);
}
const screenTitle = text => `<h2 class="screen-title">${esc(text)}</h2>`;

// Text size (Settings > Display). Saved on this device only.
const TEXT_SIZES = { 1: 'Normal', 1.15: 'Large', 1.3: 'Larger' };
function textSize() {
  try { return Number(localStorage.getItem('rep-text-size')) || 1; } catch { return 1; }
}
function applyTextSize(v) {
  try { localStorage.setItem('rep-text-size', String(v)); } catch {}
  document.documentElement.style.setProperty('--text-scale', v);
}
document.documentElement.style.setProperty('--text-scale', textSize());

// Colors (Settings > Display). Saved on this device only, like text size.
// index.html applies the saved choice as the page opens.
const COLOR_THEMES = { navy: ['Navy and gold', '#00142e'], black: ['Black and gold', '#0b0b0c'] };
const colorTheme = () => (document.documentElement.dataset.theme === 'black' ? 'black' : 'navy');
function applyColorTheme(v) {
  try { localStorage.setItem('rep-colors', v); } catch {}
  document.documentElement.dataset.theme = v;
  document.querySelector('meta[name="theme-color"]').content = COLOR_THEMES[v][1];
}

const TYPES = { weight: 'Weight', bodyweight: 'Bodyweight', time: 'Timed' };

const newSet = prev => prev ? { ...prev } : { warmup: false, reps: 8, weight: null, seconds: 60 };
const newExercise = () => ({ id: Store.id(), name: '', type: 'weight', sets: [newSet()] });

function routineSummary(r) {
  const sets = r.exercises.flatMap(ex => ex.sets);
  const warm = sets.filter(s => s.warmup).length;
  const ex = r.exercises.length;
  let text = `${ex} exercise${ex === 1 ? '' : 's'} · ${sets.length - warm} working set${sets.length - warm === 1 ? '' : 's'}`;
  if (warm) text += ` + ${warm} warm-up`;
  return text;
}

/* ---------- Routines list ---------- */

// Shown on the Workout tab. #/routines is the same list while a workout is
// in progress (editing only).
function routineListHTML({ start = true } = {}) {
  const routines = Store.routines;
  if (!routines.length) {
    return `
      <div class="empty">
        <p>No routines yet.<br>Create one like Push, Pull, Deadlift or Squat.</p>
        <a class="btn" href="#/routines/new">New routine</a>
      </div>`;
  }
  return `
    ${routines.map(r => `
      <div class="card routine-pick">
        <h2 class="routine-name">${esc(r.name)}</h2>
        <div class="muted small">${routineSummary(r)}</div>
        <div class="muted small clip">${r.exercises.map(ex => esc(ex.name)).join(' · ')}</div>
        <div class="pick-row">
          ${start ? `<button class="btn" data-w-action="start" data-id="${r.id}" aria-label="Start ${esc(r.name)}">Start</button>` : ''}
          ${start && r.planKey ? `<button class="btn secondary" data-w-action="start" data-short="1" data-id="${r.id}" aria-label="Start the short version of ${esc(r.name)}">Short</button>` : ''}
          <a class="btn secondary" href="#/routines/${r.id}" aria-label="Edit ${esc(r.name)}">Edit</a>
        </div>
      </div>`).join('')}
    <a class="ghost-btn" href="#/routines/new">New routine</a>`;
}

function renderRoutineList() {
  viewEl.innerHTML = `<a class="back-link" href="#/workout">‹ Workout</a>${screenTitle('Routines')}${routineListHTML({ start: !Store.active })}`;
}
// Where the routine editor goes back to.
const routinesHome = () => (Store.active ? '#/routines' : '#/workout');

/* ---------- Routine editor ---------- */
// While editing we work on a copy ("draft"). Nothing is saved until you tap Save.

let draft = null;
let draftIsNew = false;

function openEditor(routineId) {
  if (routineId === 'new') {
    draft = { id: Store.id(), name: '', exercises: [newExercise()] };
    draftIsNew = true;
    history.replaceState(null, '', `#/routines/${draft.id}`);
  } else if (!draft || draft.id !== routineId) {
    const existing = Store.getRoutine(routineId);
    if (!existing) { location.hash = routinesHome(); return; }
    draft = structuredClone(existing);
    draftIsNew = false;
  }
  renderEditor();
}

function setRow(ex, exIndex, set, setIndex, workingNumber) {
  const isTime = ex.type === 'time';
  const amount = isTime
    ? `<input type="number" inputmode="numeric" min="0" data-field="seconds" data-ex="${exIndex}" data-set="${setIndex}" value="${set.seconds ?? ''}" aria-label="Seconds">`
    : `<input type="number" inputmode="numeric" min="0" data-field="reps" data-ex="${exIndex}" data-set="${setIndex}" value="${set.reps ?? ''}" aria-label="Reps">`;
  const weight = `<input type="number" inputmode="decimal" min="0" step="any" data-field="weight" data-ex="${exIndex}" data-set="${setIndex}" value="${set.weight ?? ''}" placeholder="${ex.type === 'weight' ? '' : isTime ? '–' : '0'}" aria-label="${ex.type === 'weight' ? 'Weight in pounds' : isTime ? 'Weight carried or held in pounds (optional)' : 'Added weight in pounds'}">`;
  return `
    <div class="set-row ${isTime ? 'timed' : ''}">
      <button class="set-tag ${set.warmup ? 'warm' : ''}" data-action="toggle-warm" data-ex="${exIndex}" data-set="${setIndex}"
        aria-label="${set.warmup ? 'Warm-up set, tap to make it a working set' : 'Working set, tap to make it a warm-up'}">${set.warmup ? 'W' : workingNumber}</button>
      ${amount}
      ${weight}
      <button class="icon-btn" data-action="remove-set" data-ex="${exIndex}" data-set="${setIndex}" aria-label="Remove set">×</button>
    </div>`;
}

// Plan details (rest, effort, rep range…) open in the editor, by exercise id.
const openPlanDetails = new Set();

function planDetailsHTML(ex, i) {
  const attrs = `data-ex="${i}"`;
  const select = (key, options, label) => `
    <label class="field compact"><span>${label}</span>
      <select data-pfield="${key}" ${attrs}>${options.map(([v, t]) => `<option value="${v}" ${String(ex[key] ?? '') === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const number = (key, value, label, placeholder = '') => `
    <label class="field compact"><span>${label}</span>
      <input type="number" inputmode="numeric" min="0" data-pfield="${key}" ${attrs} value="${value ?? ''}" placeholder="${placeholder}"></label>`;
  const text = (key, label, placeholder = '') => `
    <label class="field compact"><span>${label}</span>
      <input data-pfield="${key}" ${attrs} value="${esc(ex[key] ?? '')}" placeholder="${placeholder}"></label>`;
  const toggle = (key, label) => `
    <button class="toggle-row" data-action="ptoggle" data-key="${key}" ${attrs} aria-pressed="${!!ex[key]}">
      <span class="toggle ${ex[key] ? 'on' : ''}" aria-hidden="true"></span>${label}</button>`;
  return `
    <div class="plan-details">
      <div class="plan-grid">
        ${number('repMax', ex.repMax, 'Top of rep range', 'fixed')}
        ${select('repStep', [['', 'No steps'], ['1', '1 rep at a time'], ['2', '2 reps at a time']], 'Reps climb by')}
        ${select('perSide', [['', '–'], ['leg', 'Each leg'], ['arm', 'Each arm'], ['side', 'Each side']], 'Reps counted')}
        ${number('restMin', ex.rest?.[0], 'Rest (sec)', 'default')}
        ${number('restMax', ex.rest?.[1], 'Up to (sec)')}
        ${select('effort', [['', 'Default (Settings)'], ...Object.entries(EFFORTS).map(([k, v]) => [k, v.text])], 'Effort target')}
        ${select('progression', [['', 'Automatic'], ['barbell', 'Barbell jumps'], ['double', 'Reps, then weight'], ['none', 'No suggestions']], 'Weight suggestions')}
        ${select('phases', [['', 'All phases'], ['1', 'Phase 1 only'], ['2,3', 'Phase 2 and 3'], ['3', 'Phase 3 only']], 'When')}
        ${text('tempo', 'Tempo (up-pause-down)', '3-0-3')}
      </div>
      ${text('cue', 'Coaching note', 'e.g. High pulley, rope')}
      ${toggle('main', 'Main lift (kept in a short session)')}
      ${ex.type === 'weight' ? toggle('lower', 'Leg or hip lift (bigger jumps)') : ''}
      ${toggle('askPain', 'Ask about knee pain after each set')}
      ${toggle('block', 'Warm-up exercise')}
    </div>`;
}

function exerciseCard(ex, i, count, label) {
  if (ex.kind === 'jumps') {
    return `
      <div class="card exercise">
        <div class="ex-head">
          <div class="ex-name static">${label ? `<span class="ex-label">${label}</span>` : ''}Jump work</div>
          <button class="icon-btn" data-action="move-up" data-ex="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button class="icon-btn" data-action="move-down" data-ex="${i}" ${i === count - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button class="icon-btn" data-action="remove-ex" data-ex="${i}" aria-label="Remove exercise">×</button>
        </div>
        <p class="muted small no-top">About 4 minutes, filled in for your phase each time (${ex.jumpDay === 'tue' ? 'Tuesday' : 'Friday'} jumps). Halved in a lighter week or after a knee flare-up.</p>
      </div>`;
  }
  let working = 0;
  const rows = ex.sets.map((s, j) => setRow(ex, i, s, j, s.warmup ? '' : s.side ? s.side : ++working)).join('');
  const isTime = ex.type === 'time';
  const headers = isTime
    ? '<span>Set</span><span>Seconds</span><span>lbs</span><span></span>'
    : `<span>Set</span><span>Reps</span><span>${ex.type === 'bodyweight' ? '+ lbs' : 'lbs'}</span><span></span>`;
  return `
    <div class="card exercise">
      <div class="ex-head">
        ${label ? `<span class="ex-label">${label}</span>` : ''}<input class="ex-name" data-field="ex-name" data-ex="${i}" value="${esc(ex.name)}" placeholder="Exercise name" aria-label="Exercise name">
        <button class="icon-btn" data-action="move-up" data-ex="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
        <button class="icon-btn" data-action="move-down" data-ex="${i}" ${i === count - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
        <button class="icon-btn" data-action="remove-ex" data-ex="${i}" aria-label="Remove exercise">×</button>
      </div>
      <div class="seg" role="group" aria-label="Exercise type">
        ${Object.entries(TYPES).map(([key, label]) => `
          <button data-action="type" data-ex="${i}" data-type="${key}" class="${ex.type === key ? 'on' : ''}">${label}</button>`).join('')}
      </div>
      <label class="field compact"><span>Equipment</span>
        <select data-pfield="equipment" data-ex="${i}">
          ${Object.entries(EQUIPMENT).map(([k, v]) => `<option value="${k}" ${equipmentOf(ex) === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select></label>
      ${ex.type === 'weight' ? `
        <button class="toggle-row" data-action="auto-warmups" data-ex="${i}" aria-pressed="${!!ex.autoWarmups}">
          <span class="toggle ${ex.autoWarmups ? 'on' : ''}" aria-hidden="true"></span>Add warm-up sets automatically
        </button>` : ''}
      <div class="set-row head ${isTime ? 'timed' : ''}">${headers}</div>
      ${rows}
      <button class="link-btn" data-action="add-set" data-ex="${i}">+ Add set</button>
      <button class="link-btn block-link" data-action="plan-details" data-ex="${i}" aria-expanded="${openPlanDetails.has(ex.id)}">${openPlanDetails.has(ex.id) ? 'Hide' : 'Show'} rest, effort and more</button>
      ${openPlanDetails.has(ex.id) ? planDetailsHTML(ex, i) : ''}
      ${i < count - 1 ? `
        <button class="toggle-row superset-toggle" data-action="superset" data-ex="${i}" aria-pressed="${!!ex.supersetNext}">
          <span class="toggle ${ex.supersetNext ? 'on' : ''}" aria-hidden="true"></span>Superset with the next exercise
        </button>` : ''}
    </div>`;
}

function renderEditor() {
  viewEl.innerHTML = `
    ${screenTitle(draftIsNew ? 'New routine' : 'Edit routine')}
    <label class="field">
      <span>Routine name</span>
      <input data-field="name" value="${esc(draft.name)}" placeholder="e.g. Push">
    </label>
    <p class="muted small hint">Tap a set number to mark it as a warm-up (W).</p>
    ${(() => { const labels = draft.planKey ? exerciseLabels(draft.exercises) : [];
      return draft.exercises.map((ex, i) => exerciseCard(ex, i, draft.exercises.length, labels[i])).join(''); })()}
    <button class="btn secondary block" data-action="add-ex">+ Add exercise</button>
    <div class="editor-actions">
      <button class="btn block" data-action="save">Save routine</button>
      <a class="btn secondary block" href="${routinesHome()}">Cancel</a>
      ${draftIsNew ? '' : '<button class="btn secondary block" data-action="duplicate">Duplicate routine</button>'}
      ${draftIsNew ? '' : '<button class="btn danger block" data-action="delete-routine">Delete routine</button>'}
    </div>`;
}

// A plan detail from the editor (rest, effort, rep range…). Empty = default.
function setPlanField(ex, key, value) {
  const num = value === '' ? null : Number(value);
  const clear = k => { delete ex[k]; };
  if (key === 'restMin' || key === 'restMax') {
    const rest = [...(ex.rest || [null, null])];
    rest[key === 'restMin' ? 0 : 1] = num;
    if (rest[0] == null) clear('rest');
    else ex.rest = [rest[0], rest[1] ?? rest[0]];
  } else if (key === 'repMax') {
    if (num) ex.repMax = num; else clear('repMax');
  } else if (key === 'repStep') {
    if (num) ex.repStep = num; else clear('repStep');
  } else if (key === 'phases') {
    if (value) ex.phases = value.split(',').map(Number); else clear('phases');
  } else if (value === '') clear(key);
  else ex[key] = value;
}

// Typing in a box updates the draft without redrawing (so the keyboard stays open).
viewEl.addEventListener('input', e => {
  const t = e.target;
  const field = t.dataset.field;
  if (!draft || (!field && !t.dataset.pfield)) return;
  const ex = draft.exercises[t.dataset.ex];
  if (t.dataset.pfield) return setPlanField(draft.exercises[t.dataset.ex], t.dataset.pfield, t.value);
  if (field === 'name') draft.name = t.value;
  else if (field === 'ex-name') ex.name = t.value;
  else ex.sets[t.dataset.set][field] = t.value === '' ? null : Number(t.value);
});

viewEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn || !draft) return;
  const ex = draft.exercises[btn.dataset.ex];
  const i = Number(btn.dataset.ex);
  let focusSelector = null;

  switch (btn.dataset.action) {
    case 'add-ex':
      draft.exercises.push(newExercise());
      focusSelector = `[data-field="ex-name"][data-ex="${draft.exercises.length - 1}"]`;
      break;
    case 'remove-ex':
      if (ex.name && !confirm(`Remove ${ex.name}?`)) return;
      draft.exercises.splice(i, 1);
      break;
    case 'move-up':
      [draft.exercises[i - 1], draft.exercises[i]] = [draft.exercises[i], draft.exercises[i - 1]];
      break;
    case 'move-down':
      [draft.exercises[i + 1], draft.exercises[i]] = [draft.exercises[i], draft.exercises[i + 1]];
      break;
    case 'type':
      ex.type = btn.dataset.type;
      break;
    case 'plan-details':
      if (openPlanDetails.has(ex.id)) openPlanDetails.delete(ex.id); else openPlanDetails.add(ex.id);
      break;
    case 'ptoggle': {
      const key = btn.dataset.key;
      if (key === 'block') { if (ex.block) delete ex.block; else ex.block = 'warmup'; }
      else if (ex[key]) delete ex[key];
      else ex[key] = true;
      break;
    }
    case 'auto-warmups':
      ex.autoWarmups = !ex.autoWarmups;
      break;
    case 'superset':
      ex.supersetNext = !ex.supersetNext;
      break;
    case 'duplicate': {
      const copy = { ...structuredClone(draft), id: Store.id(), name: `${draft.name.trim()} (copy)` };
      draft = copy;
      draftIsNew = true;
      history.replaceState(null, '', `#/routines/${copy.id}`);
      renderEditor();
      viewEl.querySelector('[data-field="name"]').select();
      return;
    }
    case 'add-set': {
      const last = ex.sets[ex.sets.length - 1];
      ex.sets.push({ ...newSet(last), warmup: false }); // copies the last set's numbers
      break;
    }
    case 'remove-set':
      ex.sets.splice(Number(btn.dataset.set), 1);
      break;
    case 'toggle-warm': {
      const s = ex.sets[btn.dataset.set];
      s.warmup = !s.warmup;
      break;
    }
    case 'save':
      return saveDraft();
    case 'delete-routine':
      if (!confirm(`Delete the "${draft.name}" routine? This can't be undone.`)) return;
      Store.deleteRoutine(draft.id);
      draft = null;
      location.hash = routinesHome();
      return;
    default:
      return;
  }
  renderEditor();
  if (focusSelector) viewEl.querySelector(focusSelector)?.focus();
});

function saveDraft() {
  draft.name = draft.name.trim();
  draft.exercises.forEach(ex => { ex.name = ex.name.trim(); });
  if (!draft.name) {
    alert('Give the routine a name first.');
    viewEl.querySelector('[data-field="name"]').focus();
    return;
  }
  const unnamed = draft.exercises.findIndex(ex => !ex.name);
  if (unnamed >= 0) {
    alert('Give every exercise a name (or remove it).');
    viewEl.querySelector(`[data-field="ex-name"][data-ex="${unnamed}"]`).focus();
    return;
  }
  Store.saveRoutine(draft);
  draft = null;
  location.hash = routinesHome();
}

/* ---------- Router ---------- */

function route({ keepScroll = false } = {}) {
  const [tab, param, extra] = location.hash.replace('#/', '').split('/');
  const page = tab === 'account' ? 'settings' : tab; // old #/account links open Settings
  const name = ['home', 'routines', 'workout', 'history', 'settings', 'run'].includes(page) ? page : 'home';
  if (name !== 'run') runDraft = null;

  if (!(name === 'routines' && param)) draft = null; // leaving the editor discards the draft

  // Screens with their own title hide the top bar (the workout screen sets its own).
  const ownTitle = name === 'routines' || name === 'run' || (name === 'history' && param && !['progress', 'records', 'goals'].includes(param));
  if (ownTitle) setTopbar(null);
  else if (name === 'home') setTopbar(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), true);
  else setTopbar(name.charAt(0).toUpperCase() + name.slice(1));

  if (name === 'home') renderHome();
  else if (name === 'routines' && param) openEditor(param);
  else if (name === 'routines') renderRoutineList();
  else if (name === 'run') renderRunLog();
  else if (name === 'workout') renderWorkout();
  else if (name === 'settings') renderSettings();
  else renderHistory(param, extra);

  document.querySelectorAll('.tabbar a').forEach(a =>
    a.classList.toggle('active', a.dataset.tab === ({ run: 'home', routines: 'workout' }[name] || name)));
  if (!keepScroll) window.scrollTo(0, 0);
}

// When sync brings in changes from your other device, redraw the screen,
// unless you're in the middle of typing or editing a routine.
window.onSyncedData = () => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (!typing && !draft) route({ keepScroll: true });
  updateWorkoutDot();
};

window.addEventListener('hashchange', () => route());
// Wait until every script file has loaded (workout.js comes after this one).
window.addEventListener('DOMContentLoaded', () => {
  route();
  Sync.init();
  // Save the app's files on this device so it opens with no signal (see sw.js).
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
});
