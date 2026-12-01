// Bash-compatible arithmetic evaluation for $(( )) and (( )).
// Values are JS numbers, but every operator wraps at 64-bit signed like bash:
// $(( 1 << 40 )) must be 1099511627776, not the low 32 bits of a JS bitwise op.

const SIGN64 = 1n << 63n;
const WIDTH64 = 1n << 64n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

// Wrap to signed 64-bit and hand back a plain number while it is exact. Large
// results stay BigInt so that $(( (1<<62) + 1 )) prints every digit instead of
// the 17-digit float approximation.
function wrap64(big) {
  const bits = ((big % WIDTH64) + WIDTH64) % WIDTH64;
  return bits >= SIGN64 ? bits - WIDTH64 : bits;
}

function normalize(big) {
  const signed = wrap64(big);
  return signed >= -MAX_SAFE && signed <= MAX_SAFE ? Number(signed) : signed;
}

function toBig(value) {
  if (typeof value === 'bigint') return value;
  const number = Number(value);
  if (!Number.isFinite(number)) return 0n;
  return BigInt(Math.trunc(number));
}

function powBig(base, exponent) {
  if (exponent < 0n) throw new Error('exponent less than 0');
  let result = 1n;
  let factor = wrap64(base);
  let power = exponent;
  while (power > 0n) {
    if (power & 1n) result = wrap64(result * factor);
    factor = wrap64(factor * factor);
    power >>= 1n;
  }
  return result;
}

const OPS = [
  '<<=', '>>=', '**=', '&&', '||', '==', '!=', '<=', '>=', '<<', '>>',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '++', '--',
  '+', '-', '*', '/', '%', '!', '~', '<', '>', '&', '|', '^', '?', ':', '=', '(', ')', ',',
];

function lex(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9a-zA-Z#_]/.test(src[j])) j++;
      tokens.push({ t: 'num', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      tokens.push({ t: 'name', v: src.slice(i, j) });
      i = j;
      continue;
    }
    let matched = null;
    for (const op of OPS) {
      if (src.startsWith(op, i)) { matched = op; break; }
    }
    if (!matched) throw new Error('arithmetic syntax error: ' + src);
    tokens.push({ t: 'op', v: matched });
    i += matched.length;
  }
  return tokens;
}

function fromLiteral(big) {
  return big >= -MAX_SAFE && big <= MAX_SAFE ? Number(big) : big;
}

// Literals above Number.MAX_SAFE_INTEGER keep full precision as BigInt, so
// $(( 9223372036854775807 )) prints exactly what bash prints.
function parseNumber(text) {
  try {
    if (text.includes('#')) {
      const at = text.indexOf('#');
      const radix = Number(text.slice(0, at));
      const digits = text.slice(at + 1);
      if (!Number.isInteger(radix) || radix < 2 || radix > 36) return 0;
      const parsed = Number.parseInt(digits, radix);
      return Number.isFinite(parsed) ? fromLiteral(BigInt(parsed)) : 0;
    }
    if (/^0[xX]/.test(text)) return fromLiteral(BigInt(text));
    if (/^0[oO]/.test(text)) return fromLiteral(BigInt(text));
    if (/^0[0-7]+$/.test(text)) return fromLiteral(BigInt('0o' + text.slice(1)));
    if (/^0[0-9]+$/.test(text)) return fromLiteral(BigInt(text));
    return fromLiteral(BigInt(text));
  } catch {
    return 0;
  }
}

const BINARY = {
  ',': 1,
  '=': 2, '+=': 2, '-=': 2, '*=': 2, '/=': 2, '%=': 2, '<<=': 2, '>>=': 2, '&=': 2, '^=': 2, '|=': 2,
  '?': 3,
  '||': 4,
  '&&': 5,
  '|': 6,
  '^': 7,
  '&': 8,
  '==': 9, '!=': 9,
  '<': 10, '>': 10, '<=': 10, '>=': 10,
  '<<': 11, '>>': 11,
  '+': 12, '-': 12,
  '*': 13, '/': 13, '%': 13,
  '**': 14,
};

const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '^=', '|=']);

export function evalArith(src, scope, depth = 0) {
  if (depth > 32) throw new Error('arithmetic recursion too deep: ' + src);
  const tokens = lex(String(src));
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (value) => {
    const token = next();
    if (!token || token.v !== value) throw new Error('arithmetic syntax error near ' + (token ? token.v : 'end of expression'));
    return token;
  };

  function getVariable(name) {
    const raw = scope.getVar(name);
    if (raw === undefined) return 0;
    if (/^\s*[+-]?(\d+|0[xX][0-9a-fA-F]+)$/.test(String(raw))) return parseNumber(String(raw).trim());
    if (String(raw).trim() === '') return 0;
    return Number(evalArith(String(raw), scope, depth + 1)) || 0;
  }

  function prefix() {
    const token = next();
    if (!token) throw new Error('arithmetic syntax error: unexpected end of expression');
    if (token.t === 'num') return parseNumber(token.v);
    if (token.t === 'name') {
      if (peek() && peek().v === '++') { next(); const old = getVariable(token.v); scope.setVar(token.v, String(apply('+', old, 1))); return old; }
      if (peek() && peek().v === '--') { next(); const old = getVariable(token.v); scope.setVar(token.v, String(apply('-', old, 1))); return old; }
      return getVariable(token.v);
    }
    if (token.v === '(') { const value = expression(1); expect(')'); return value; }
    if (token.v === '!') return toBig(valueOf(prefix())) === 0n ? 1 : 0;
    if (token.v === '~') return normalize(~toBig(valueOf(prefix())));
    if (token.v === '-') return normalize(-toBig(valueOf(prefix())));
    if (token.v === '+') return valueOf(prefix());
    if (token.v === '++') { const name = next(); if (!name || name.t !== 'name') throw new Error('arithmetic syntax error: ++ needs a variable'); const value = apply('+', getVariable(name.v), 1); scope.setVar(name.v, String(value)); return value; }
    if (token.v === '--') { const name = next(); if (!name || name.t !== 'name') throw new Error('arithmetic syntax error: -- needs a variable'); const value = apply('-', getVariable(name.v), 1); scope.setVar(name.v, String(value)); return value; }
    throw new Error('arithmetic syntax error near ' + token.v);
  }

  function valueOf(value) { return value && typeof value === 'object' ? value.value : value; }
  function toInt(value) { const number = Number(valueOf(value)); return Number.isFinite(number) ? Math.trunc(number) : 0; }

  function apply(op, left, right) {
    const a = toBig(valueOf(left));
    const b = toBig(valueOf(right));
    switch (op) {
      case '+': return normalize(a + b);
      case '-': return normalize(a - b);
      case '*': return normalize(a * b);
      case '/': if (b === 0n) throw new Error('division by 0'); return normalize(a / b);
      case '%': if (b === 0n) throw new Error('division by 0'); return normalize(a % b);
      case '**': return normalize(powBig(a, b));
      case '<<': return normalize(a << (b & 63n));
      case '>>': return normalize(a >> (b & 63n));
      case '&': return normalize(a & b);
      case '|': return normalize(a | b);
      case '^': return normalize(a ^ b);
      case '==': return a === b ? 1 : 0;
      case '!=': return a !== b ? 1 : 0;
      case '<': return a < b ? 1 : 0;
      case '>': return a > b ? 1 : 0;
      case '<=': return a <= b ? 1 : 0;
      case '>=': return a >= b ? 1 : 0;
      case '&&': return a !== 0n && b !== 0n ? 1 : 0;
      case '||': return a !== 0n || b !== 0n ? 1 : 0;
      case ',': return normalize(b);
      default: throw new Error('arithmetic syntax error: ' + op);
    }
  }

  function expression(minPrecedence) {
    let left = prefix();
    for (;;) {
      const token = peek();
      if (!token || token.t !== 'op') break;
      const op = token.v;
      if (op === ')' || op === ':' || op === ',') break;
      const precedence = BINARY[op];
      if (precedence === undefined) break;
      if (ASSIGN.has(op)) {
        if (minPrecedence > 2) break;
        next();
        const right = expression(2);
        if (!left || left.node !== 'ref') throw new Error('arithmetic syntax error: assignment needs a variable');
        const current = getVariable(left.name);
        const rightValue = valueOf(right);
        const value = op === '=' ? rightValue : apply(op.slice(0, -1), current, rightValue);
        scope.setVar(left.name, String(value));
        left = { value, node: undefined };
        continue;
      }
      if (op === '?') {
        if (minPrecedence > 3) break;
        next();
        const yes = expression(1);
        expect(':');
        const no = expression(3);
        left = { value: left.value ? yes.value ?? yes : no.value ?? no };
        continue;
      }
      if (precedence < minPrecedence) break;
      next();
      const right = expression(op === '**' ? precedence : precedence + 1);
      left = { value: apply(op, valueOf(left), valueOf(right)) };
    }
    return left;
  }

  // Variables need to be addressable for assignment: wrap names.
  const originalPrefix = prefix;
  pos = 0;
  // Re-run with a reference-aware prefix by redefining lookup through the name node.

  function prefixRef() {
    const token = peek();
    if (token && token.t === 'name' && peekAhead() && ASSIGN.has(peekAhead().v)) {
      next();
      return { value: getVariable(token.v), name: token.v, node: 'ref' };
    }
    const raw = originalPrefix();
    const value = raw && typeof raw === 'object' ? raw.value : raw;
    return { value, node: undefined };
  }
  function peekAhead() { return tokens[pos + 1]; }
  // Swap prefix for the reference-aware variant used by expression().
  const saved = prefix;
  // eslint-disable-next-line no-func-assign
  prefix = prefixRef;
  try {
    const result = expression(1);
    return result && typeof result === 'object' ? result.value : result;
  } finally {
    prefix = saved;
  }
}
