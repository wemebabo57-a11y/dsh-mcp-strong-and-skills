// Rejects catastrophic-backtracking shapes before V8 sees them. The previous
// pattern skipped non-capturing groups, so (?:a*)* and grep's a** translation
// bypassed the guard entirely.
export const MAX_REGEX_LENGTH = 100000;

function quantifierAt(source, i) {
  const ch = source[i];
  if (ch === '*' || ch === '+' || ch === '?') return { end: i + 1, lazy: false };
  if (ch !== '{') return null;
  let j = i + 1;
  while (j < source.length && /[0-9]/.test(source[j])) j++;
  if (j === i + 1) return null;
  if (source[j] === ',') {
    j++;
    while (j < source.length && /[0-9]/.test(source[j])) j++;
  }
  if (source[j] !== '}') return null;
  return { end: j + 1, lazy: false };
}

function splitTopLevelBranches(body) {
  const branches = [];
  let depth = 0;
  let inClass = false;
  let classStart = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\') { i++; continue; }
    if (inClass) {
      if (ch === ']' && i > classStart + 1) inClass = false;
      continue;
    }
    if (ch === '[') { inClass = true; classStart = i; continue; }
    if (ch === '(') { depth++; continue; }
    if (ch === ')') { depth--; continue; }
    if (ch === '|' && depth === 0) { branches.push(body.slice(start, i)); start = i + 1; }
  }
  branches.push(body.slice(start));
  return branches;
}

function branchesOverlap(branches) {
  if (branches.length < 2) return false;
  for (const branch of branches) {
    if (branch.length === 0) return true;
  }
  for (let i = 0; i < branches.length; i++) {
    for (let j = i + 1; j < branches.length; j++) {
      const a = branches[i];
      const b = branches[j];
      if (a.length === 0 || b.length === 0) continue;
      if (b.startsWith(a) || a.startsWith(b)) return true;
    }
  }
  return false;
}

// `a*a*a*b` is the other classic blow-up: several repeaters over the SAME
// atom in a row multiply the backtracking states, and the group-shape scan
// above does not see it because no group is involved. Walking the atom
// stream catches it while leaving `a*b*a*` (different atoms) alone.
function repeatedAtomRisk(source) {
  let i = 0;
  let lastQuantified = null;
  const boundary = () => { lastQuantified = null; };
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(' || ch === ')' || ch === '|' || ch === '^' || ch === '$') { boundary(); i++; continue; }
    const quant = quantifierAt(source, i);
    if (quant) { i = quant.end; continue; }
    let atom;
    let next;
    if (ch === '\\') { atom = source.slice(i, i + 2); next = i + 2; }
    else if (ch === '[') {
      let j = i + 1;
      if (source[j] === '^') j++;
      if (source[j] === ']') j++;
      while (j < source.length && source[j] !== ']') { if (source[j] === '\\') j++; j++; }
      next = Math.min(j + 1, source.length);
      atom = source.slice(i, next);
    } else if (ch === '.') { atom = '.'; next = i + 1; }
    else { atom = ch; next = i + 1; }
    let j = next;
    while (j < source.length && /\s/.test(source[j])) j++;
    const repeat = quantifierAt(source, j);
    if (repeat) {
      if (atom === lastQuantified) return true;
      lastQuantified = atom;
      i = repeat.end;
      continue;
    }
    i = next;
    lastQuantified = null;
  }
  return false;
}

export function isRiskyRegex(source) {
  const text = String(source || '');
  if (text.length > MAX_REGEX_LENGTH) return true;
  if (repeatedAtomRisk(text)) return true;
  const stack = [];
  let inClass = false;
  let classStart = 0;
  let lastQuantifier = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') { i++; lastQuantifier = false; continue; }
    if (inClass) {
      if (ch === ']' && i > classStart + 1) inClass = false;
      continue;
    }
    if (ch === '[') { inClass = true; classStart = i; lastQuantifier = false; continue; }
    if (ch === '(') {
      let j = i + 1;
      // Skip group modifiers: ?: ?= ?! ?<name> ?<= ?<!
      if (text[j] === '?') {
        if (text[j + 1] === '<' && (text[j + 2] === '=' || text[j + 2] === '!')) j += 3;
        else if (text[j + 1] === '<') { const close = text.indexOf('>', j + 2); j = close === -1 ? text.length : close + 1; }
        else j += 2;
      }
      stack.push({ quantified: false, containsOverlap: false, start: j });
      i = j - 1;
      lastQuantifier = false;
      continue;
    }
    if (ch === '|') { lastQuantifier = false; continue; }
    if (ch === ')') {
      const group = stack.pop();
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      const next = quantifierAt(text, j);
      if (group) {
        const body = text.slice(group.start, i);
        const overlap = branchesOverlap(splitTopLevelBranches(body));
        // A quantified group whose body already contains a quantifier is the
        // (a+)+ / (?:a*)* shape. An alternation where one branch is a prefix
        // of another ((a|aa)+) backtracks exponentially under the same
        // condition. A plain (ab)+ and disjoint branches like (a|b)+ are
        // linear and stay allowed.
        if (next && (group.quantified || group.containsOverlap || overlap)) return true;
        if (overlap || group.containsOverlap) {
          for (const parent of stack) parent.containsOverlap = true;
        }
      }
      lastQuantifier = false;
      continue;
    }
    const quant = quantifierAt(text, i);
    if (quant) {
      if (lastQuantifier && ch !== '?') return true;
      // Lazy modifiers (+?, *?, ??) are not another repetition.
      if (lastQuantifier && ch === '?') { lastQuantifier = false; i = quant.end - 1; continue; }
      for (const group of stack) group.quantified = true;
      lastQuantifier = true;
      i = quant.end - 1;
      continue;
    }
    lastQuantifier = false;
  }
  return false;
}

export function assertSafeRegex(source) {
  if (isRiskyRegex(source)) {
    throw new Error('potentially catastrophic regex rejected');
  }
}
