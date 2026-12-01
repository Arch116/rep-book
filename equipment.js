// Equipment: which weights you can actually load, and how to load them.
//
// - Barbell: the bar plus the same plates on each side, using only the
//   plates you own (Settings > Weights says how many pairs of each).
// - Cable: your bumper plates go straight on the pulley, so any mix of
//   the plates you own (both plates of every pair).
// - Dumbbells: only the pairs you own.
// Bands and bodyweight have no weight to suggest.

const EQUIPMENT = {
  barbell: 'Barbell', dumbbell: 'Dumbbells', cable: 'Cable', band: 'Band', bodyweight: 'Bodyweight', other: 'Other',
};

// What an exercise uses. Set in the routine editor; older exercises are
// guessed from their name.
function equipmentOf(ex) {
  if (ex.equipment) return ex.equipment;
  if (ex.type !== 'weight') return /band/i.test(ex.name) ? 'band' : 'bodyweight';
  if (typeof ex.barbell === 'boolean') return ex.barbell ? 'barbell' : guessEquipment(ex.name, false);
  return guessEquipment(ex.name, true);
}
function guessEquipment(name, barbellOk) {
  if (/dumbbell|\bdb\b|goblet|farmer/i.test(name)) return 'dumbbell';
  if (/cable|pulldown|pushdown|face pull/i.test(name)) return 'cable';
  if (/band/i.test(name)) return 'band';
  if (barbellOk && /barbell|bench|squat|dead ?lift|press|row|clean|rdl|good ?morning|hip thrust|shrug/i.test(name)) return 'barbell';
  return 'other';
}

// Plates as a list of single plates, e.g. two pairs of 45s = [45, 45, 45, 45].
// `perSide` gives one plate of each pair (for one side of a barbell).
function plateList(perSide) {
  const counts = Store.settings.plateCounts || {};
  const list = [];
  for (const [size, pairs] of Object.entries(counts)) {
    for (let i = 0; i < (Number(pairs) || 0) * (perSide ? 1 : 2); i++) list.push(Number(size));
  }
  return list.sort((a, b) => b - a);
}

// Fewer plates is better; with the same count, bigger plates first (45 + 25
// rather than 35 + 35). Both lists are sorted heaviest first.
function better(a, b) {
  if (a.length !== b.length) return a.length < b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// Every total you can make from some of `plates`, each with the fewest
// plates that make it. Works in quarter pounds so 1.25s add up exactly.
// Returns a Map: total → [plates used].
function plateCombos(plates) {
  const best = new Map([[0, []]]);
  for (const p of plates) {
    const q = Math.round(p * 4);
    for (const [total, used] of [...best.entries()].sort((a, b) => b[0] - a[0])) {
      const next = total + q;
      const cand = [...used, p].sort((a, b) => b - a);
      if (!best.has(next) || better(cand, best.get(next))) best.set(next, cand);
    }
  }
  return new Map([...best.entries()].map(([q, used]) => [q / 4, used]));
}

let comboCache = { key: '', side: null, stack: null };
function combos() {
  const st = Store.settings;
  const key = JSON.stringify(st.plateCounts);
  if (comboCache.key !== key) {
    comboCache = { key, side: plateCombos(plateList(true)), stack: plateCombos(plateList(false)) };
  }
  return comboCache;
}

// Every weight you can use for this exercise, lightest first (null = any weight).
function loadsFor(ex) {
  const st = Store.settings;
  const eq = equipmentOf(ex);
  if (eq === 'barbell') return [...combos().side.keys()].map(side => st.barWeight + side * 2).sort((a, b) => a - b);
  if (eq === 'cable') return [...combos().stack.keys()].filter(w => w > 0).sort((a, b) => a - b);
  if (eq === 'dumbbell') return [...(st.dumbbells || [])].sort((a, b) => a - b);
  return null;
}

// The next weight you can load above (dir 1) or below (dir -1) `w`.
function nextLoad(ex, w, dir) {
  const loads = loadsFor(ex);
  if (!loads) return null;
  const list = dir > 0 ? loads.filter(x => x > w + 1e-9) : loads.filter(x => x < w - 1e-9).reverse();
  return list.length ? list[0] : null;
}
// The heaviest loadable weight at or under `w` (or the lightest you have).
function loadAtMost(ex, w) {
  const loads = loadsFor(ex);
  if (!loads) return w;
  const under = loads.filter(x => x <= w + 1e-9);
  return under.length ? under[under.length - 1] : loads[0];
}
// The lightest loadable weight at or over `w` (null = nothing that heavy).
function loadAtLeast(ex, w) {
  const loads = loadsFor(ex);
  if (!loads) return w;
  return loads.find(x => x >= w - 1e-9) ?? null;
}
// The closest loadable weight to `w`.
function loadNearest(ex, w) {
  const loads = loadsFor(ex);
  if (!loads || !loads.length) return w;
  return loads.reduce((b, x) => (Math.abs(x - w) < Math.abs(b - w) ? x : b), loads[0]);
}

// What to load for a weight, e.g. "Each side: 45 + 25", "Stack: 25 + 10".
function loadingText(ex, weight) {
  if (!weight) return '';
  const st = Store.settings;
  const eq = equipmentOf(ex);
  const round = n => +n.toFixed(2);
  if (eq === 'barbell') {
    if (weight < st.barWeight) return 'Less than the bar';
    const side = (weight - st.barWeight) / 2;
    if (side === 0) return 'Just the bar';
    const used = combos().side.get(round(side));
    if (used) return `Each side: ${used.join(' + ')}`;
    const below = loadAtMost(ex, weight);
    return `Can't load ${weight} with your plates: nearest ${below} or ${nextLoad(ex, weight, 1) ?? '–'}`;
  }
  if (eq === 'cable') {
    const used = combos().stack.get(round(weight));
    if (used) return `On the pulley: ${used.join(' + ')}`;
    return `Can't make ${weight} with your plates: nearest ${loadAtMost(ex, weight)} or ${nextLoad(ex, weight, 1) ?? '–'}`;
  }
  if (eq === 'dumbbell' && !(st.dumbbells || []).includes(weight)) {
    return `You don't have ${weight}s: nearest ${loadAtMost(ex, weight)} or ${nextLoad(ex, weight, 1) ?? '–'}`;
  }
  return '';
}
const showsLoading = ex => ex.type !== 'bodyweight' && ['barbell', 'cable', 'dumbbell'].includes(equipmentOf(ex));

// Your bands, lightest first.
const bandNames = () => (Store.settings.bands || []).map(b => b.name);
