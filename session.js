// The screen for a workout in progress. Tapping and saving are in workout.js.

/* ---------- The workout screen ---------- */
// One exercise (or superset, or the warm-up) is open at a time; the rest are
// folded to one line. Inside the open one, the set you're on gets a big panel
// and every other set is a row. Tap a row to change that set.

let openKey = null;     // id of an exercise in the open card (null = first unfinished)
let editSet = null;     // the set picked by tapping its row
let lastLogged = null;  // the set just logged: its "reps left" question shows
let showRounds = false; // finished superset rounds unfolded

const LETTERS = 'ABCDEFGH';

// Exercises that share a card: [{ kind: 'single' | 'superset' | 'warmup', idx }].
function exerciseGroups(list) {
  const groups = [];
  list.forEach((ex, i) => {
    const prev = list[i - 1];
    const warm = ex.block === 'warmup';
    const bothActive = prev && !prev.skipped && !ex.skipped;
    if (bothActive && warm && prev.block === 'warmup') return groups.at(-1).idx.push(i);
    if (bothActive && !warm && prev.block !== 'warmup' && prev.supersetNext && !ex.finisher) {
      groups.at(-1).kind = 'superset';
      return groups.at(-1).idx.push(i);
    }
    groups.push({ kind: warm ? 'warmup' : 'single', idx: [i] });
  });
  return groups;
}
const groupOf = (list, i) => exerciseGroups(list).find(g => g.idx.includes(i));

// Every set in a card, in the order you do them. Supersets alternate by round
// (n = the round; warm-ups are round 0; drops stay with their set).
function groupEntries(list, g) {
  const out = [];
  g.idx.forEach((i, p) => {
    let n = 0;
    list[i].sets.forEach((set, j) => {
      if (!set.warmup && !set.drop && !set.test) n++;
      out.push({ ex: list[i], i, j, p, n, set });
    });
  });
  return g.kind === 'superset' ? out.sort((a, b) => a.n - b.n || a.p - b.p || a.j - b.j) : out;
}
const exDone = ex => ex.sets.length > 0 && ex.sets.every(x => x.done);
const groupDone = (list, g) => g.idx.every(i => list[i].skipped || exDone(list[i]));

function openGroup(list, groups) {
  return groups.find(g => g.idx.some(i => list[i].id === openKey && !list[i].skipped))
    || (Store.active?.past ? null : groups.find(g => !groupDone(list, g))) || null;
}

/* Text for one set or exercise */

// "3 × 5 at 185", "3 × 30s", "2 × 7 · Green band"
function setsSummary(ex) {
  const work = workingSets(ex.sets);
  const first = work[0];
  if (!first) return `${ex.sets.length} set${ex.sets.length === 1 ? '' : 's'}`;
  const n = work.length;
  if (ex.max || first.max) return n === 1 ? 'As many as you can' : `${n} sets, as many as you can`;
  const side = ex.perSide ? ` each ${ex.perSide}` : '';
  const amount = ex.type === 'time' ? `${first.seconds ?? '–'}s` : `${first.reps ?? first.target?.reps ?? '–'}`;
  return `${n} × ${amount}${side}${first.band ? ` · ${first.band}` : first.weight ? ` at ${first.weight}` : ''}`;
}

// "+5 lbs" when today's weight is up from last time.
function upBadge(ex) {
  if (!ex.up || !ex.last) return '';
  const top = sets => Math.max(0, ...workingSets(sets).map(x => x.weight || 0));
  const diff = +(top(ex.sets) - top(ex.last.sets)).toFixed(2);
  return diff > 0 ? `<span class="up-badge">+${diff} lbs</span>` : '';
}

// What you did on this same set last time, with any drops after it.
function lastTimeText(ex, set) {
  if (!ex.last || set.drop || set.test) return '';
  const alike = sets => sets.filter(x => !!x.warmup === !!set.warmup && !x.drop && !x.test);
  const p = alike(ex.last.sets)[alike(ex.sets).indexOf(set)];
  if (!p) return '';
  let text = (p.band ? p.band === set.band : ex.type === 'weight' && p.weight === set.weight) ? `${p.reps ?? '–'}` : fmtSet(ex.type, p);
  for (let j = ex.last.sets.indexOf(p) + 1; ex.last.sets[j]?.drop; j++) text += ` → ${fmtSet(ex.type, ex.last.sets[j])}`;
  return `Last time ${text}`;
}

// The aim for the last working set: { fail, text }, or null for other sets.
function lastSetAim(ex, set) {
  if (ex.sets.indexOf(set) !== lastWorkingIndex(ex.sets) || Store.active?.past || ex.finisher || ex.max || ex.type === 'time' || ex.block === 'warmup') return null;
  if (ex.pullup === 'main' || ex.pullup === 'negatives') return null;
  const aim = effortAimFor(ex, true, set);
  if (!aim) return null;
  return isToFailure(aim) ? { fail: true, text: 'To failure' } : { fail: false, text: `Stop with ${aimText(aim)} left` };
}

const platesHTML = (ex, weight) => esc(loadingText(ex, weight)).replace(/^Each side: (.*)$/, 'Each side <strong>$1</strong>');

/* The parts of the open card */

function toolRow(ex, i, count, e) {
  if (!ex.showTools) return '';
  const pinned = Store.exerciseNote(ex.name);
  const link = (action, text, extra = '') => `<button class="link-btn" data-w-action="${action}" data-ex="${i}" ${extra}>${text}</button>`;
  return `
    <div class="tool-row">
      ${link('add-set', 'Add a set')}
      ${e ? `<button class="link-btn" data-w-action="remove-set" data-ex="${e.i}" data-set="${e.j}">Remove this set</button>` : ''}
      ${ex.type === 'weight' ? link('warmups', 'Add warm-ups') : ''}
      ${link('swap', 'Swap exercise')}
      ${link('skip', 'Skip today')}
      ${link('pin', pinned ? 'Edit pinned note' : 'Pin a note')}
      ${i > 0 ? link('move', 'Move up', 'data-dir="-1"') : ''}
      ${i < count - 1 ? link('move', 'Move down', 'data-dir="1"') : ''}
      <button class="link-btn danger-text" data-w-action="remove-ex" data-ex="${i}">Remove exercise</button>
    </div>`;
}

// "Rep goal today  4 [5] 6  then +5 lbs"
function rungsLine(ex) {
  const goal = workingSets(ex.sets)[0]?.target?.reps;
  if (!ex.repStep || !ex.repMin || !goal || ex.deload) return '';
  const W = Math.max(0, ...workingSets(ex.sets).map(x => x.weight || 0));
  const st = Store.settings;
  let then = '';
  if (W && equipmentOf(ex) === 'dumbbell') then = nextLoad(ex, W, 1) ? `then ${nextLoad(ex, W, 1)}s` : '';
  else if (W) {
    const inc = ex.inc || (isLowerBody(ex) ? st.incLower : st.incUpper);
    const up = loadsFor(ex) ? loadAtLeast(ex, W + inc) : W + inc;
    then = up ? `then +${+(up - W).toFixed(2)} lbs` : '';
  }
  return `
    <div class="rungs"><span>Rep goal today</span>
      ${repRungs(ex.repMin, ex).map(r => `<b class="${r === goal ? 'on' : ''}" ${r === goal ? 'aria-current="true"' : ''}>${r}</b>`).join('')}
      <span>${then}</span></div>`;
}

function exerciseHead(ex, i, count, { letter, cur, kind }) {
  const mine = cur?.ex === ex ? cur : null;
  const shown = mine?.set || ex.sets.find(x => !x.done) || ex.sets[lastWorkingIndex(ex.sets)] || {};
  const rungs = kind === 'single' ? rungsLine(ex) : '';
  const meta = [
    ex.perSide ? `reps are each ${ex.perSide}` : '',
    restText(ex.rest) ? `rest ${restText(ex.rest)}` : '',
    ex.tempo ? `tempo ${ex.tempo}` : '',
    !rungs && !letter ? EFFORTS[ex.effort]?.text || '' : '',
    Store.active?.past || ex.last || ex.finisher ? '' : 'first time doing this one',
  ].filter(Boolean).join(' · ');
  const pinned = Store.exerciseNote(ex.name);
  // The rep boxes and "+5 lbs" already say these, so only other notes are spelled out.
  const covered = ex.repStep && (ex.up || (rungs && /^Same weight/.test(ex.progressNote || '')));
  const plates = showsLoading(ex) ? platesHTML(ex, shown.weight) : '';
  return `
    <div class="ex-block">
      <div class="ex-head-row">
        ${letter ? `<span class="ex-letter">${letter}</span>` : ''}
        <h2 class="ex-title">${esc(ex.name)}</h2>
        ${upBadge(ex)}
        <button class="icon-btn" data-w-action="more" data-ex="${i}" aria-expanded="${!!ex.showTools}" aria-label="More options for ${esc(ex.name)}">⋯</button>
      </div>
      ${toolRow(ex, i, count, mine)}
      ${rungs}
      ${showsLoading(ex) ? `<div class="plates" data-plates="${i}">${plates}</div>` : ''}
      ${meta ? `<div class="muted small meta-line">${esc(meta.charAt(0).toUpperCase() + meta.slice(1))}</div>` : ''}
      ${ex.cue ? `<div class="muted small">${esc(ex.cue)}</div>` : ''}
      ${pinned ? `<button class="pin-note" data-w-action="pin" data-ex="${i}">${esc(pinned)}</button>` : ''}
      ${ex.progressNote && !covered ? `<div class="small ${ex.up || ex.finisher ? 'bump-line' : 'hold-line'}">${esc(ex.progressNote)}</div>` : ''}
      ${ex.deload ? `<div class="bump-line small">Lighter week: working sets at ${ex.deload}%</div>` : ''}
      ${ex.note || ex.showTools ? `<input class="ex-note" data-w-field="note" data-ex="${i}" value="${esc(ex.note)}" placeholder="Note for today" aria-label="Note for ${esc(ex.name)}">` : ''}
    </div>`;
}

const setKind = (ex, set) => (set.warmup ? 'Warm-up' : set.drop ? 'Drop set' : set.test ? 'Test set' : set.side === 'L' ? 'Left side' : '');

function setRowHTML(e, letter) {
  const { ex, set, i, j, n } = e;
  const attrs = `data-ex="${i}" data-set="${j}"`;
  const tag = set.drop ? 'D' : set.warmup && !letter ? 'W' : set.test ? 'T' : letter || set.side || n;
  const main = set.band ? `${set.reps ?? '–'} reps` : fmtSet(ex.type, set);
  const aim = set.done ? null : lastSetAim(ex, set);
  const detail = [
    setKind(ex, set), set.band || '',
    aim ? aim.text : lastTimeText(ex, set),
    set.done && repsLeft(set) !== null ? `${repsLeft(set) >= 4 ? '4+' : repsLeft(set)} left` : '',
  ].filter(Boolean).join(' · ');
  return `
    <div class="s-row ${set.done ? 'done' : ''}">
      <button class="s-pick" data-w-action="pick-set" ${attrs} aria-label="Change this set: ${esc(ex.name)}, ${esc(main)}">
        <span class="s-tag">${tag}</span><span class="s-main">${esc(main)}</span><span class="s-detail ${aim?.fail ? 'gold' : ''}">${esc(detail)}</span>
      </button>
      <button class="s-check ${set.done ? 'on' : ''}" data-w-action="done" ${attrs} aria-label="${set.done ? 'Done. Tap to undo' : 'Mark set done'}" aria-pressed="${!!set.done}"><i aria-hidden="true">${set.done ? '✓' : ''}</i></button>
    </div>`;
}

// Long numbers (137.5) get smaller type so they fit between the buttons.
const fitNumber = input => input.classList.toggle('long', input.value.length > 4);

// − [ number ] + with a caption under it.
function bigStepper(e, field, caption) {
  const attrs = `data-ex="${e.i}" data-set="${e.j}"`;
  const name = { reps: 'reps', seconds: 'seconds', weight: 'weight' }[field];
  const action = field === 'weight' ? 'step' : 'bump';
  return `
    <div class="big-step ${field === 'weight' ? 'wide' : ''}">
      <div class="big-step-row">
        <button data-w-action="${action}" data-field="${field}" data-dir="-1" ${attrs} aria-label="Less ${name}">−</button>
        <input class="${String(e.set[field] ?? '').length > 4 ? 'long' : ''}" type="number" inputmode="${field === 'weight' ? 'decimal' : 'numeric'}" min="0" step="any" data-w-field="${field}" ${attrs} value="${e.set[field] ?? ''}" placeholder="${field === 'weight' && e.ex.type !== 'weight' ? '0' : '–'}" aria-label="${name}">
        <button data-w-action="${action}" data-field="${field}" data-dir="1" ${attrs} aria-label="More ${name}">+</button>
      </div>
      <span class="muted small">${caption}</span>
    </div>`;
}

// The set you're on (or the one you tapped to change).
function setPanel(s, e, letter) {
  const { ex, set, i, j, n } = e;
  const attrs = `data-ex="${i}" data-set="${j}"`;
  const total = workingSets(ex.sets).length;
  const aim = lastSetAim(ex, set);
  const isTime = ex.type === 'time';
  const title = setKind(ex, set) || (letter && aim ? 'Last set' : total > 1 ? `Set ${n} of ${total}` : 'Your set');
  const last = lastTimeText(ex, set);
  const goal = set.drop ? '' : targetText(ex, set);
  const goalText = !goal || goal === '—' ? '' : aim?.fail ? `goal ${set.target?.reps ?? goal} or more` : goal === 'max' ? 'as many as you can' : `goal ${goal}`;
  const band = equipmentOf(ex) === 'band' && !isTime;
  const noWeight = isTime && !set.weight && equipmentOf(ex) === 'bodyweight';
  const weightBox = noWeight ? '' : band ? `
    <label class="big-step wide band-box"><select data-w-field="band" ${attrs} aria-label="Band">
      <option value="">No band</option>
      ${bandNames().map(b => `<option ${set.band === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}
    </select><span class="muted small">band</span></label>`
    : bigStepper(e, 'weight', ex.type === 'weight' ? 'lbs' : isTime ? 'lbs held' : 'added lbs');
  const next = ex.sets[j + 1];
  const unit = w => (equipmentOf(ex) === 'dumbbell' ? `the ${w}s` : `${w} lbs`);
  const canBridge = !set.done && !s.past && ex.dropTo && !set.drop && !set.warmup && !set.test && set.weight > ex.dropTo && !next?.drop;
  const timer = isTime && !s.past && !set.done;
  return `
    <div class="set-panel" data-panel>
      <div class="panel-head">
        <div><strong>${letter ? `${letter} · ` : ''}${title}</strong>${aim?.fail && last ? `<div class="muted small">${esc(last)}</div>` : ''}</div>
        ${aim?.fail ? '<span class="fail-tag">TO FAILURE</span>' : last ? `<span class="muted small">${esc(last)}</span>` : ''}
      </div>
      <div class="big-steps">
        ${bigStepper(e, isTime ? 'seconds' : 'reps', goalText || (isTime ? 'seconds' : 'reps'))}
        ${weightBox}
      </div>
      ${aim && !aim.fail ? `<div class="panel-note">${aim.text}</div>` : ''}
      ${next?.drop && !next.done && !set.done ? `<div class="panel-note">Then go straight to ${unit(next.weight)} for the drop set.</div>` : ''}
      ${set.done ? `
        ${effortRow(ex, i, j, set)}${painRow(ex, i, j, set)}
        <button class="btn block" data-w-action="close-set">Done</button>
        <div class="tool-row"><button class="link-btn" data-w-action="done" ${attrs}>Mark not done</button>
          <button class="link-btn danger-text" data-w-action="remove-set" ${attrs}>Remove set</button></div>` : `
        ${timer ? `<button class="btn block big" data-w-action="stopwatch" ${attrs}>Start timer</button>` : ''}
        <button class="btn block ${timer ? 'secondary' : 'big'}" data-w-action="done" data-log ${attrs}>Log set</button>
        ${canBridge ? `<button class="ghost-btn" data-w-action="drop-set" ${attrs}>Can’t get ${set.target?.reps || 'them all'}? Drop to ${unit(ex.dropTo)}</button>` : ''}`}
    </div>`;
}

function openCard(s, g, groups) {
  const list = s.exercises;
  const entries = groupEntries(list, g);
  const cur = entries.find(e => e.set === editSet) || entries.find(e => !e.set.done) || null;
  const logged = entries.find(e => e.set === lastLogged && e.set.done) || null;
  const letterOf = e => (g.kind === 'superset' ? LETTERS[e.p] : '');
  const count = list.length;
  const draw = e => (e === cur ? setPanel(s, e, letterOf(e)) : setRowHTML(e, letterOf(e))
    + (e === logged ? effortRow(e.ex, e.i, e.j, e.set) + painRow(e.ex, e.i, e.j, e.set) : ''));
  const heads = g.idx.map((i, p) => exerciseHead(list[i], i, count, { letter: g.kind === 'superset' ? LETTERS[p] : '', cur, kind: g.kind }));

  let body;
  if (g.kind === 'superset') {
    const rounds = [...new Set(entries.map(e => e.n))];
    const total = Math.max(...rounds);
    // Finished rounds fold up, except the one you just logged a set in.
    const folded = [];
    for (const r of rounds) {
      const own = entries.filter(e => e.n === r);
      if (own.some(e => !e.set.done || e === cur || e === logged) || r === total) break;
      folded.push(r);
    }
    const named = folded.filter(Boolean);
    const foldTitle = !named.length ? 'Warm-up sets done' : named.length === 1 ? `Round ${named[0]} done` : `Rounds ${named[0]}${named.length === 2 ? ' and ' : '–'}${named.at(-1)} done`;
    const foldSub = g.idx.map((i, p) => `${LETTERS[p]} ${entries.filter(e => e.i === i && named.includes(e.n)).map(e => (e.set.band ? `${e.set.reps ?? '–'}` : fmtSet(e.ex.type, e.set))).join(', ')}`).join(' · ');
    body = heads.join('') + (folded.length ? `
      <button class="rounds-done" data-w-action="rounds" aria-expanded="${showRounds}">
        <span><strong>${foldTitle}</strong>${named.length ? `<small>${esc(foldSub)}</small>` : ''}</span><b>${showRounds ? 'Hide' : 'Show'}</b></button>` : '')
      + rounds.filter(r => showRounds || !folded.includes(r)).map(r => `
        <div class="round-label">${r ? `Round ${r} of ${total}` : 'Warm-up sets'}</div>${entries.filter(e => e.n === r).map(draw).join('')}`).join('');
  } else {
    body = g.idx.map((i, p) => heads[p] + entries.filter(e => e.i === i).map(draw).join('')).join('');
  }

  // Extra sets go on the exercise you just logged, or the one you're on.
  const at = logged || cur || entries.at(-1);
  const to = at && g.kind === 'superset' ? ` to ${letterOf(at)}` : '';
  const canDrop = at && !at.set.warmup && !at.set.test && at.ex.type !== 'time' && !at.ex.finisher && !at.ex.sets[at.j + 1]?.drop;
  const adders = at && g.kind !== 'warmup' && !at.ex.finisher ? `
    <div class="add-row">
      <button class="ghost-btn" data-w-action="add-set" data-ex="${at.i}">Add set${to}</button>
      ${canDrop ? `<button class="ghost-btn" data-w-action="drop-set" data-ex="${at.i}" data-set="${at.j}">Add drop set${to}</button>` : ''}
    </div>` : '';
  const after = groups.slice(groups.indexOf(g) + 1).find(x => !groupDone(list, x)) || groups.find(x => x !== g && !groupDone(list, x));
  const onward = s.past || !groupDone(list, g) || cur ? '' : after
    ? `<button class="btn block big" data-w-action="open-ex" data-ex="${after.idx[0]}">Next: ${esc(groupTitle(list, after))}</button>`
    : '<button class="btn block big" data-w-action="finish">Finish workout</button>';
  return `<section class="card exercise open ${g.kind}">${body}${onward}${adders}</section>`;
}

function groupTitle(list, g) {
  if (g.kind === 'warmup') return 'Warm-up';
  return g.idx.map(i => list[i].name).join(' + ');
}

function foldedCard(list, g) {
  const exs = g.idx.map(i => list[i]);
  if (exs[0].skipped) {
    return `
      <div class="card exercise skipped">
        <div class="ex-head-row"><div class="fold-title">${esc(exs[0].name)}</div>
          <button class="link-btn" data-w-action="skip" data-ex="${g.idx[0]}">Undo skip</button></div>
        <div class="muted small">${esc(exs[0].skipReason || 'Skipped today.')} It won't be saved.</div>
      </div>`;
  }
  const done = groupDone(list, g);
  const sets = exs.flatMap(ex => ex.sets), ticked = sets.filter(x => x.done).length;
  const sub = ticked && !done ? `${ticked} of ${sets.length} sets done`
    : g.kind === 'warmup' ? exs.map(ex => ex.name).join(', ')
    : g.kind === 'superset' ? `Superset · ${Math.max(...exs.map(ex => workingSets(ex.sets).length))} rounds`
    : done ? workingSets(exs[0].sets).concat(exs[0].sets.filter(x => x.drop)).map(x => fmtSet(exs[0].type, x)).join(', ')
    : exs[0].finisher ? 'Burnout set, as many as you can' : setsSummary(exs[0]);
  return `
    <button class="fold-card" data-w-action="open-ex" data-ex="${g.idx[0]}" aria-expanded="false">
      <span><span class="fold-title">${esc(groupTitle(list, g))}</span><span class="muted small">${esc(sub)}</span></span>
      ${done ? '<i class="done-dot" aria-label="Done">✓</i>' : '<i class="chevron" aria-hidden="true">›</i>'}
    </button>`;
}
