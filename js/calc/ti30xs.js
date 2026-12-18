// Simulator of the TI-30XS MultiView scientific calculator, for exam practice.
// Original code. The key layout and behaviour follow TI's published guidebook;
// no TI software, ROM or artwork is used.
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  App.calc = App.calc || {};

  // ===================================================================== errors
  class CalcError extends Error { constructor(name) { super(name); this.calc = name; } }
  const fail = (name) => { throw new CalcError(name); };

  // ======================================================= exact values (BigInt)
  // An exact value is n/d · √k · π^p, with k square-free. Results the calculator
  // can show exactly (fractions, simple roots, multiples of π) come from these.
  const B = BigInt;
  const LIM = 10n ** 30n;
  const babs = (a) => (a < 0n ? -a : a);
  const bgcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
  function X(n, d = 1n, k = 1, p = 0) {
    if (d === 0n) return null;
    if (d < 0n) { n = -n; d = -d; }
    if (n === 0n) return { n: 0n, d: 1n, k: 1, p: 0 };
    const g = bgcd(n, d); n /= g; d /= g;
    if (babs(n) > LIM || d > LIM || Math.abs(p) > 2 || k > 1e6) return null;
    return { n, d, k, p };
  }
  function sqrtSplit(m) { // m = s²·k with k square-free
    let s = 1, k = m;
    for (let i = 2; i * i <= k; i++) { const q = i * i; while (k % q === 0) { k /= q; s *= i; } }
    return [s, k];
  }
  const xnum = (x) => (Number(x.n) / Number(x.d)) * Math.sqrt(x.k) * Math.PI ** x.p;
  const xint = (n) => X(B(n));
  const xIsRat = (x) => !!x && x.k === 1 && x.p === 0;
  function xmul(a, b) {
    if (!a || !b) return null;
    const [s, k] = sqrtSplit(a.k * b.k);
    return X(a.n * b.n * B(s), a.d * b.d, k, a.p + b.p);
  }
  function xdiv(a, b) {
    if (!a || !b || b.n === 0n) return null;
    const [s, k] = sqrtSplit(a.k * b.k);
    return X(a.n * b.d * B(s), a.d * b.n * B(b.k), k, a.p - b.p);
  }
  function xadd(a, b) {
    if (!a || !b) return null;
    if (a.n === 0n) return b;
    if (b.n === 0n) return a;
    if (a.k !== b.k || a.p !== b.p) return null;
    return X(a.n * b.d + b.n * a.d, a.d * b.d, a.k, a.p);
  }
  const xneg = (a) => a && { ...a, n: -a.n };
  function xpow(a, e) { // integer exponent
    if (!a) return null;
    if (e === 0) return xint(1);
    if (a.n === 0n) return e > 0 ? a : null;
    const m = Math.abs(e);
    if (m > 400 || (babs(a.n).toString().length + a.d.toString().length) * m > 80) return null;
    const n = a.n ** B(m) * B(a.k) ** B(Math.floor(m / 2));
    let r = X(n, a.d ** B(m), m % 2 ? a.k : 1, a.p * m);
    if (e < 0) r = r && xdiv(xint(1), r);
    return r;
  }
  function xsqrt(a) {
    if (!xIsRat(a) || a.n < 0n) return null;
    const m = a.n * a.d;
    if (m > 10n ** 12n) return null;
    const [s, k] = sqrtSplit(Number(m));
    return X(B(s), a.d, k, 0);
  }
  function bigRoot(n, r) {
    const g = B(Math.round(Number(n) ** (1 / r)));
    for (const c of [g - 1n, g, g + 1n]) if (c >= 0n && c ** B(r) === n) return c;
    return null;
  }
  function xroot(a, r) { // r: positive integer
    if (!xIsRat(a)) return null;
    const neg = a.n < 0n;
    if (neg && r % 2 === 0) return null;
    const rn = bigRoot(babs(a.n), r), rd = bigRoot(a.d, r);
    if (rn === null || rd === null) return r === 2 ? xsqrt(a) : null;
    return X(neg ? -rn : rn, rd);
  }

  // ===================================================================== values
  // A value is { v: number rounded to 13 digits, x: exact form or null, fr: typed with n/d }.
  function mk(v, x, fr) {
    if (x) v = xnum(x);
    if (Number.isNaN(v)) fail('DOMAIN');
    if (!Number.isFinite(v) || Math.abs(v) >= 1e100) fail('OVERFLOW');
    if (Math.abs(v) < 1e-99) { v = 0; if (x && x.n !== 0n) x = null; }
    return { v: v === 0 ? 0 : Number(v.toPrecision(13)), x: x || null, fr: !!fr };
  }
  const ZERO = () => mk(0, xint(0));
  const ONE = () => mk(0, xint(1));
  const add = (a, b) => {
    let v = a.v + b.v;
    if (Math.abs(v) < 1e-12 * Math.max(Math.abs(a.v), Math.abs(b.v))) v = 0;
    return mk(v, xadd(a.x, b.x), a.fr || b.fr);
  };
  const neg = (a) => mk(-a.v, xneg(a.x), a.fr);
  const mul = (a, b) => mk(a.v * b.v, xmul(a.x, b.x), a.fr || b.fr);
  const div = (a, b) => { if (b.v === 0) fail('DIVIDE BY 0'); return mk(a.v / b.v, xdiv(a.x, b.x), a.fr || b.fr); };
  function pow(a, b) {
    if (a.v === 0 && b.v === 0) fail('DOMAIN');
    if (a.v === 0 && b.v < 0) fail('DIVIDE BY 0');
    const bi = Number.isInteger(b.v);
    if (a.v < 0 && !bi) fail('DOMAIN');
    let x = null;
    if (a.x && b.x && xIsRat(b.x)) {
      if (bi) x = xpow(a.x, b.v);
      else if (xIsRat(a.x) && b.x.d <= 12n) { const r = xroot(a.x, Number(b.x.d)); x = r && xpow(r, Number(b.x.n)); }
    }
    return mk(Math.pow(a.v, b.v), x, a.fr || b.fr);
  }
  function root(n, a) { // n-th root of a
    if (n.v === 0) fail('DOMAIN');
    const ni = Number.isInteger(n.v);
    if (a.v < 0 && !(ni && Math.abs(n.v) % 2 === 1)) fail('DOMAIN');
    let v = Math.sign(a.v) * Math.pow(Math.abs(a.v), 1 / n.v);
    const rv = Math.round(v);
    if (Math.abs(v - rv) < 1e-12 * Math.max(1, Math.abs(v))) v = rv;
    const x = ni && n.v > 0 && n.x && a.x ? xroot(a.x, n.v) : null;
    return mk(v, x, a.fr);
  }
  const sqrtV = (a) => { if (a.v < 0) fail('DOMAIN'); return mk(Math.sqrt(a.v), xsqrt(a.x), a.fr); };
  const tenpow = (a) => mk(Math.pow(10, a.v), a.x && Number.isInteger(a.v) && xIsRat(a.x) ? xpow(xint(10), a.v) : null);
  function fact(a) {
    if (!Number.isInteger(a.v) || a.v < 0 || a.v > 69) fail('DOMAIN');
    let p = 1n, f = 1;
    for (let i = 2; i <= a.v; i++) { p *= B(i); f *= i; }
    return mk(f, X(p));
  }
  function combi(n, r, kind) {
    if (!Number.isInteger(n.v) || !Number.isInteger(r.v) || n.v < 0 || r.v < 0) fail('DOMAIN');
    if (r.v > n.v) return ZERO();
    const N = n.v, R = r.v;
    let p = 1n, f = 1;
    if (kind === 'P') {
      if (R > 3000) fail('OVERFLOW');
      for (let i = 0; i < R; i++) { p *= B(N - i); f *= N - i; }
    } else {
      const k = Math.min(R, N - R);
      if (k > 3000) fail('OVERFLOW');
      for (let i = 1; i <= k; i++) { p = (p * B(N - k + i)) / B(i); f = (f * (N - k + i)) / i; }
    }
    return mk(f, X(p));
  }

  // -------------------------------------------------------------------- angles
  const turns = (v, mode) => (mode === 'DEG' ? v / 360 : mode === 'GRAD' ? v / 400 : v / (2 * Math.PI));
  const fromRad = (r, mode) => (mode === 'DEG' ? (r * 180) / Math.PI : mode === 'GRAD' ? (r * 200) / Math.PI : r);
  function snap(y) {
    for (const s of [0, 0.5, 1]) if (Math.abs(Math.abs(y) - s) < 1e-13) return s === 0 ? 0 : Math.sign(y) * s;
    return y;
  }
  const sinT = (t) => { t -= Math.floor(t); return snap(Math.sin(2 * Math.PI * t)); };
  function exactTurns(x, mode) {
    if (!x) return null;
    if (mode === 'DEG' && xIsRat(x)) return X(x.n, x.d * 360n);
    if (mode === 'GRAD' && xIsRat(x)) return X(x.n, x.d * 400n);
    if (mode === 'RAD' && x.k === 1 && x.p === 1) return X(x.n, x.d * 2n);
    return null;
  }
  const H = (n, d, k) => X(B(n), B(d), k || 1);
  const SIN12 = [H(0, 1), H(1, 2), H(1, 2, 3), H(1, 1), H(1, 2, 3), H(1, 2), H(0, 1), H(-1, 2), H(-1, 2, 3), H(-1, 1), H(-1, 2, 3), H(-1, 2)];
  const SIN8 = [H(0, 1), H(1, 2, 2), H(1, 1), H(1, 2, 2), H(0, 1), H(-1, 2, 2), H(-1, 1), H(-1, 2, 2)];
  function sinExact(t) { // t: exact number of turns
    if (!t) return null;
    const r = ((t.n % t.d) + t.d) % t.d;
    if ((12n * r) % t.d === 0n) return SIN12[Number((12n * r) / t.d)];
    if ((8n * r) % t.d === 0n) return SIN8[Number((8n * r) / t.d)];
    return null;
  }
  function trig(fn, a, mode) {
    if (Math.abs(a.v) >= 1e10) fail('OVERFLOW');
    const t = exactTurns(a.x, mode);
    if (t) {
      const s = sinExact(t), c = sinExact(X(t.n * 4n + t.d, t.d * 4n));
      if (s && c) {
        if (fn === 'sin') return mk(0, s);
        if (fn === 'cos') return mk(0, c);
        if (c.n === 0n) fail('DOMAIN');
        return mk(0, xdiv(s, c));
      }
    }
    const tt = turns(a.v, mode), s = sinT(tt), c = sinT(tt + 0.25);
    if (fn === 'sin') return mk(s, null);
    if (fn === 'cos') return mk(c, null);
    if (Math.abs(c) < 1e-13) fail('DOMAIN');
    return mk(snap(s / c), null);
  }
  function angleUnit(o, a, mode) { // °, ′, ″, r, g: convert to the current angle mode
    const unit = o === 'ʳ' ? 'r' : o === 'ᵍ' ? 'g' : 'd';
    let f;
    if (unit === 'd') f = mode === 'DEG' ? X(1n) : mode === 'RAD' ? X(1n, 180n, 1, 1) : X(10n, 9n);
    else if (unit === 'r') f = mode === 'DEG' ? X(180n, 1n, 1, -1) : mode === 'RAD' ? X(1n) : X(200n, 1n, 1, -1);
    else f = mode === 'DEG' ? X(9n, 10n) : mode === 'RAD' ? X(1n, 200n, 1, 1) : X(1n);
    if (o === "'") f = xmul(f, X(1n, 60n));
    if (o === '"') f = xmul(f, X(1n, 3600n));
    return mk(a.v * xnum(f), xmul(a.x, f), a.fr);
  }

  // ================================================================ formatting
  const NEG = '⁻';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function decomp(x) {
    const s = Math.abs(x).toExponential(12);
    const i = s.indexOf('e');
    return { d: s.slice(0, i).replace('.', ''), e: Number(s.slice(i + 1)) };
  }
  function roundDigits(d, k) { // keep k ≥ 1 significant digits, rounding half up
    if (k >= d.length) return { d: d.padEnd(k, '0'), carry: 0 };
    const a = d.slice(0, k).split('').map(Number);
    if (Number(d[k]) >= 5) {
      let i = k - 1;
      for (; i >= 0; i--) { if (a[i] === 9) a[i] = 0; else { a[i]++; break; } }
      if (i < 0) { a.unshift(1); a.pop(); return { d: a.join(''), carry: 1 }; }
    }
    return { d: a.join(''), carry: 0 };
  }
  function place(d, e) { // digits with the first one at 10^e
    if (e >= 0) return d.length <= e + 1 ? d.padEnd(e + 1, '0') : d.slice(0, e + 1) + '.' + d.slice(e + 1);
    return '0.' + '0'.repeat(-e - 1) + d;
  }
  const strip = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  function fixDec(s, n) { const [i, f = ''] = s.split('.'); return n > 0 ? i + '.' + f.padEnd(n, '0').slice(0, n) : i; }
  // Decimal display: FLOAT shows up to 10 digits; SCI/ENG and large or tiny values use ×10ⁿ.
  function fmtDec(x, f) {
    const fix = f.fix;
    if (x === 0) return { m: fix != null ? fixDec('0', fix) : '0', e: f.nota === 'NORM' ? null : 0, neg: false };
    const neg = x < 0;
    const { d, e } = decomp(x);
    const sci = (k) => {
      const r = roundDigits(d, k);
      const m = place(r.d, 0);
      return { m: fix != null ? fixDec(m, fix) : strip(m), e: e + r.carry, neg };
    };
    if (f.nota === 'NORM') {
      if (e < 10) {
        const k = fix != null ? e + 1 + fix : e >= 0 ? 10 : 10 + e;
        if (k >= 1) {
          const r = roundDigits(d, k), ee = e + r.carry;
          if (ee < 10) { const m = place(r.d, ee); return { m: fix != null ? fixDec(m, fix) : strip(m), e: null, neg }; }
        } else if (fix != null) return { m: fixDec('0', fix), e: null, neg: false };
      }
      return sci(fix != null ? fix + 1 : 10);
    }
    if (f.nota === 'SCI') return sci(fix != null ? fix + 1 : 10);
    const e3 = Math.floor(e / 3) * 3;
    const r = roundDigits(d, fix != null ? e - e3 + 1 + fix : 10);
    const ee = e + r.carry, e3n = Math.floor(ee / 3) * 3;
    const m = place(r.d, ee - e3n);
    return { m: fix != null ? fixDec(m, fix) : strip(m), e: e3n, neg };
  }
  const supE = (e) => `<span class="ms">${e < 0 ? NEG + -e : e}</span>`;
  function decHtml(x, f) {
    const r = fmtDec(x, f);
    return (r.neg ? NEG : '') + r.m + (r.e != null ? '*10' + supE(r.e) : ''); // the LCD writes 1.234*10³
  }
  function decText(x, f) {
    const r = fmtDec(x, f);
    return (r.neg ? NEG : '') + r.m + (r.e != null ? 'E' + (r.e < 0 ? NEG + -r.e : r.e) : '');
  }
  function compact(v, w) { // short plain text for narrow cells
    if (v === 0) return '0';
    const sg = v < 0 ? NEG : '', a = Math.abs(v), W = w - sg.length, e = Math.floor(Math.log10(a));
    for (let p = 10; p >= 1; p--) {
      const dec = p - 1 - e;
      if (dec < 0 || dec > 20) continue;
      const s = strip(Number(a.toPrecision(p)).toFixed(dec));
      if (s.length <= W) return sg + s;
    }
    const es = 'E' + (e < 0 ? NEG + -e : e);
    for (let k = 6; k >= 0; k--) {
      const s = strip((a / 10 ** e).toFixed(k)) + es;
      if (s.length <= W || k === 0) return sg + s;
    }
  }
  const fracH = (a, b) => `<span class="mf"><span class="mn">${a}</span><span class="md">${b}</span></span>`;
  const sqrtH = (a) => `<span class="msq"><span class="msr">√</span><span class="msa">${a}</span></span>`;
  function exactHtml(x, mp, mixed) {
    const sg = x.n < 0n ? NEG : '';
    const n = babs(x.n);
    if (mixed && xIsRat(x) && n > x.d) {
      const w = n / x.d, r = n % x.d;
      if (r === 0n) return sg + w;
      return sg + (mp ? w + fracH(r, x.d) : w + 'u' + r + '⁄' + x.d);
    }
    const top = (n === 1n && (x.k > 1 || x.p === 1) ? '' : String(n)) + (x.k > 1 ? sqrtH(x.k) : '') + (x.p === 1 ? 'π' : '');
    if (x.d === 1n) return sg + top;
    return sg + (mp ? fracH(top, x.d) : top + '⁄' + x.d);
  }
  const FRAC_MAX_DEN = 1000n; // fraction results switch to decimals beyond this denominator
  function displayable(x, mp) {
    if (!x || (x.p !== 0 && x.p !== 1)) return false;
    if (x.d > FRAC_MAX_DEN || babs(x.n) >= 10n ** 10n || x.k > 9999) return false;
    if (x.k > 1 && x.p === 1) return false;
    if (xIsRat(x) && x.d === 1n) return false; // integers are shown as numbers
    if (!mp && !xIsRat(x)) return false;
    return true;
  }
  function ratApprox(x, maxDen) {
    const tol = 1e-11 * Math.max(1, x);
    let h0 = 0, h1 = 1, k0 = 1, k1 = 0, y = x;
    for (let it = 0; it < 64; it++) {
      const a = Math.floor(y);
      const h2 = a * h1 + h0, k2 = a * k1 + k0;
      if (k2 > maxDen) break;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (Math.abs(x - h1 / k1) <= tol) return h1 < 1e10 ? [h1, k1] : null;
      const fr = y - a;
      if (fr < 1e-14) break;
      y = 1 / fr;
    }
    return null;
  }
  function recognize(v, mp) { // a decimal → exact form, for the toggle and F◂▸D keys
    if (!v || !Number.isFinite(v)) return null;
    const s = v < 0 ? -1n : 1n, a = Math.abs(v);
    let r = ratApprox(a, 1000);
    if (r) return r[1] > 1 ? X(s * B(r[0]), B(r[1])) : null;
    if (!mp) return null;
    r = ratApprox(a / Math.PI, 1000);
    if (r) return X(s * B(r[0]), B(r[1]), 1, 1);
    r = ratApprox(a * a, 1000);
    if (r) { const x = xsqrt(X(B(r[0]), B(r[1]))); if (x && x.k > 1) return { ...x, n: s * x.n }; }
    return null;
  }
  function dmsHtml(v, f) {
    const sg = v < 0 ? NEG : '';
    const a = Math.abs(v);
    let D = Math.floor(a), mm = (a - D) * 60, M = Math.floor(mm + 1e-9), S = Number(((mm - M) * 60).toPrecision(12));
    if (S >= 60 - 1e-9) { S = 0; M++; }
    if (M >= 60) { M = 0; D++; }
    return sg + D + '°' + M + "'" + fmtDec(S, { nota: 'NORM', fix: f.fix }).m + '"';
  }
  // How a result appears: exact form or decimal, after any conversion and answer toggle.
  function resultHtml(val, f, conv, view) {
    const mp = f.mp;
    if (conv === 'dms') return dmsHtml(val.v, f);
    if (conv === 'pct') return decHtml(Number((val.v * 100).toPrecision(13)), f) + '%';
    if (conv === 'mixed') {
      const x = val.x && xIsRat(val.x) && displayable(val.x, true) ? val.x : null;
      return x ? exactHtml(x, mp, true) : decHtml(val.v, f);
    }
    const auto = val.x && displayable(val.x, mp) && (mp || val.fr) ? val.x : null;
    let alt = conv === 'fd';
    if (view === 'alt') alt = !alt;
    let show = auto;
    if (alt) show = auto ? null : val.x && displayable(val.x, mp) ? val.x : recognize(val.v, mp);
    return show ? exactHtml(show, mp, false) : decHtml(val.v, f);
  }

  // ============================================================ entry rows
  // A row is a list of items: { t:'c', v } tokens, { t:'val' } pasted values, and
  // MathPrint templates with slots (frac, mixed, pow, sqrt, root, epow, tenpow, sci).
  const SLOTS = { frac: ['a', 'b'], mixed: ['w', 'a', 'b'], pow: ['a'], sqrt: ['a'], root: ['i', 'a'], epow: ['a'], tenpow: ['a'], sci: ['a'] };
  const tok = (v) => ({ t: 'c', v });
  const clone = (o) => structuredClone(o);
  const isDigitTok = (it) => !!it && it.t === 'c' && /^[0-9.]$/.test(it.v);
  const VARS = ['x', 'y', 'z', 't', 'a', 'b', 'c'];
  const FUNCS = new Set(['sin(', 'cos(', 'tan(', 'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(', 'sinh(', 'cosh(', 'tanh(', 'sinh⁻¹(', 'cosh⁻¹(', 'tanh⁻¹(',
    'log(', 'ln(', '√(', 'e^(', '10^(', 'randint(', 'R▸Pr(', 'R▸Pθ(', 'P▸Rx(', 'P▸Ry(', "x'(", "y'("]);
  const TWO_ARG = new Set(['randint(', 'R▸Pr(', 'R▸Pθ(', 'P▸Rx(', 'P▸Ry(']);
  const CONSTS = new Set(['π', 'Ans', 'rand', 'L1', 'L2', 'L3', ...VARS]);
  const POSTFIX = new Set(['²', '⁻¹', '!', '%', '°', "'", '"', 'ʳ', 'ᵍ']);
  const CONVS = { '▸DMS': 'dms', '▸%': 'pct', '▸n/d◂▸Un/d': 'mixed', '▸F◂▸D': 'fd' };
  const ATOM_T = new Set(['frac', 'mixed', 'sqrt', 'root', 'epow', 'tenpow', 'val']);
  function startsAtom(it) {
    if (!it) return false;
    if (it.t !== 'c') return ATOM_T.has(it.t);
    return isDigitTok(it) || it.v === '(' || it.v === 'neg' || FUNCS.has(it.v) || CONSTS.has(it.v) || !!it.sv;
  }

  // =================================================================== parser
  // EOS order: parentheses, functions, fractions, postfix (x², °…), ^ and ˣ√,
  // negation, nPr/nCr, × ÷ and implied ×, + −, then conversions.
  class Parser {
    constructor(row, env) { this.r = row; this.i = 0; this.env = env; }
    peek() { return this.r[this.i]; }
    pv() { const t = this.r[this.i]; return t && t.t === 'c' ? t.v : null; }
    next() { return this.r[this.i++]; }
    done() { return this.i >= this.r.length; }
    sub(row) {
      if (!row.length) fail('SYNTAX');
      const p = new Parser(row, this.env);
      const v = p.sum();
      if (!p.done()) fail('SYNTAX');
      return v;
    }
    statement() {
      if (!this.r.length) fail('SYNTAX');
      const val = this.sum();
      let conv = null, store = null;
      while (CONVS[this.pv()]) conv = CONVS[this.next().v];
      if (this.pv() === '→') {
        this.next();
        const t = this.next();
        if (!t || t.t !== 'c' || !(VARS.includes(t.v) || t.v === 'rand')) fail('SYNTAX');
        store = t.v;
      }
      if (!this.done()) fail('SYNTAX');
      return { val, conv, store };
    }
    sum() {
      let a = this.prod();
      for (;;) {
        const o = this.pv();
        if (o !== '+' && o !== '−') return a;
        this.next();
        const b = this.prod();
        a = o === '+' ? add(a, b) : add(a, neg(b));
      }
    }
    prod() {
      let a = this.comb();
      for (;;) {
        const o = this.pv();
        if (o === '×' || o === '÷') { this.next(); const b = this.comb(); a = o === '×' ? mul(a, b) : div(a, b); }
        else if (startsAtom(this.peek())) a = mul(a, this.comb());
        else return a;
      }
    }
    comb() {
      let a = this.negp();
      for (;;) {
        const o = this.pv();
        if (o !== 'nPr' && o !== 'nCr') return a;
        this.next();
        a = combi(a, this.negp(), o === 'nPr' ? 'P' : 'C');
      }
    }
    negp() {
      if (this.pv() === 'neg') { this.next(); return neg(this.negp()); }
      return this.powp();
    }
    powp() {
      const base = this.post();
      if (this.env.mp) { // MathPrint: right to left, 2^3^2 = 2^(3^2)
        const exps = [];
        while (this.peek() && this.peek().t === 'pow') exps.push(this.sub(this.next().a));
        if (!exps.length) return base;
        let e = exps[exps.length - 1];
        for (let j = exps.length - 2; j >= 0; j--) e = pow(exps[j], e);
        return this.postOps(pow(base, e));
      }
      let a = base; // Classic: left to right, 2^3^2 = (2^3)^2
      for (;;) {
        const o = this.pv();
        if (o === '^') { this.next(); a = pow(a, this.powOperand()); }
        else if (o === 'ˣ√') { this.next(); a = root(a, this.powOperand()); }
        else return a;
      }
    }
    powOperand() {
      if (this.pv() === 'neg') { this.next(); return neg(this.powOperand()); }
      return this.post();
    }
    post() { return this.postOps(this.atom()); }
    postOps(a) {
      for (;;) {
        const o = this.pv();
        if (!POSTFIX.has(o)) return a;
        this.next();
        a = postfix(o, a, this.env);
        if (o === '°' || o === "'") { // 12°31'45": minutes and seconds add on
          for (const unit of o === '°' ? ["'", '"'] : ['"']) {
            if (!isDigitTok(this.peek())) break;
            const save = this.i;
            const b = this.numberLit();
            if (this.pv() === unit) { this.next(); a = add(a, postfix(unit, b, this.env)); }
            else { this.i = save; if (unit !== "'") break; }
          }
        }
      }
    }
    digits() {
      let s = '';
      while (isDigitTok(this.peek())) s += this.next().v;
      if (!s || s === '.' || (s.match(/\./g) || []).length > 1) fail('SYNTAX');
      return s.includes('.') ? mk(parseFloat(s), null) : mk(0, xint(B(s)));
    }
    numberLit() {
      let val = this.digits();
      const nx = this.peek();
      if (nx && nx.t === 'sci') {
        this.next();
        const e = this.sub(nx.a);
        if (!Number.isInteger(e.v)) fail('SYNTAX');
        val = mul(val, tenpow(e));
      } else if (this.pv() === 'E') {
        this.next();
        let sg = 1;
        if (this.pv() === 'neg') { this.next(); sg = -1; }
        const e = this.digits();
        if (!Number.isInteger(e.v)) fail('SYNTAX');
        val = mul(val, tenpow(mk(0, xint(sg * e.v))));
      }
      if (this.pv() === 'u') { // Classic mixed number: w u n ⁄ d
        this.next();
        const n = this.digits();
        if (this.pv() !== '⁄') fail('SYNTAX');
        this.next();
        const f = div(n, this.digits());
        val = add(val, f);
        val.fr = true;
      } else if (this.pv() === '⁄') { // Classic fraction: n ⁄ d
        this.next();
        val = div(val, this.digits());
        val.fr = true;
      }
      return val;
    }
    atom() {
      const it = this.peek();
      if (!it) fail('SYNTAX');
      if (it.t === 'c') {
        if (isDigitTok(it)) return this.numberLit();
        const v = it.v;
        if (v === '(') {
          this.next();
          const a = this.sum();
          if (this.pv() === ')') this.next();
          else if (!this.done()) fail('SYNTAX');
          return a;
        }
        if (FUNCS.has(v)) {
          this.next();
          const args = [this.sum()];
          while (this.pv() === ',') { this.next(); args.push(this.sum()); }
          if (this.pv() === ')') this.next();
          else if (!this.done()) fail('SYNTAX');
          return callFunc(v, args, this.env);
        }
        this.next();
        if (v === 'π') return mk(0, X(1n, 1n, 1, 1));
        if (v === 'Ans') return this.env.ans;
        if (VARS.includes(v)) return this.env.getVar(v);
        if (v === 'rand') return mk(this.env.rand(), null);
        if (/^L[123]$/.test(v)) return this.env.listElem(v);
        if (it.sv) return this.env.statVar(it.sv);
        fail('SYNTAX');
      }
      this.next();
      switch (it.t) {
        case 'val': return it.val;
        case 'frac': { const r = div(this.sub(it.a), this.sub(it.b)); r.fr = true; return r; }
        case 'mixed': {
          const w = this.sub(it.w), f = div(this.sub(it.a), this.sub(it.b));
          const r = w.v < 0 ? add(w, neg(f)) : add(w, f);
          r.fr = true;
          return r;
        }
        case 'sqrt': return sqrtV(this.sub(it.a));
        case 'root': return root(this.sub(it.i), this.sub(it.a));
        case 'epow': return mk(Math.exp(this.sub(it.a).v), null);
        case 'tenpow': return tenpow(this.sub(it.a));
      }
      fail('SYNTAX');
    }
  }
  function postfix(o, a, env) {
    switch (o) {
      case '²': return mk(a.v * a.v, xpow(a.x, 2), a.fr);
      case '⁻¹': if (a.v === 0) fail('DIVIDE BY 0'); return mk(1 / a.v, a.x && xdiv(xint(1), a.x), a.fr);
      case '!': return fact(a);
      case '%': return mk(a.v / 100, xmul(a.x, X(1n, 100n)), a.fr);
      default: return angleUnit(o, a, env.angle);
    }
  }
  function callFunc(name, args, env) {
    if (args.length !== (TWO_ARG.has(name) ? 2 : 1)) fail('ARGUMENT');
    const [a, b] = args;
    const m = env.angle;
    switch (name) {
      case 'sin(': return trig('sin', a, m);
      case 'cos(': return trig('cos', a, m);
      case 'tan(': return trig('tan', a, m);
      case 'sin⁻¹(': if (Math.abs(a.v) > 1) fail('DOMAIN'); return mk(fromRad(Math.asin(a.v), m), null);
      case 'cos⁻¹(': if (Math.abs(a.v) > 1) fail('DOMAIN'); return mk(fromRad(Math.acos(a.v), m), null);
      case 'tan⁻¹(': return mk(fromRad(Math.atan(a.v), m), null);
      case 'sinh(': if (Math.abs(a.v) >= 1e10) fail('OVERFLOW'); return mk(Math.sinh(a.v), null);
      case 'cosh(': if (Math.abs(a.v) >= 1e10) fail('OVERFLOW'); return mk(Math.cosh(a.v), null);
      case 'tanh(': return mk(Math.tanh(a.v), null);
      case 'sinh⁻¹(': return mk(Math.asinh(a.v), null);
      case 'cosh⁻¹(': if (a.v < 1) fail('DOMAIN'); return mk(Math.acosh(a.v), null);
      case 'tanh⁻¹(': if (Math.abs(a.v) >= 1) fail('DOMAIN'); return mk(Math.atanh(a.v), null);
      case 'log(': if (a.v <= 0) fail('DOMAIN'); return mk(Math.log10(a.v), null);
      case 'ln(': if (a.v <= 0) fail('DOMAIN'); return mk(Math.log(a.v), null);
      case '√(': return sqrtV(a);
      case 'e^(': return mk(Math.exp(a.v), null);
      case '10^(': return tenpow(a);
      case 'randint(': {
        if (!Number.isInteger(a.v) || !Number.isInteger(b.v)) fail('DOMAIN');
        const lo = Math.min(a.v, b.v), hi = Math.max(a.v, b.v);
        return mk(0, xint(lo + Math.floor(env.rand() * (hi - lo + 1))));
      }
      case 'R▸Pr(': return mk(Math.hypot(a.v, b.v), null);
      case 'R▸Pθ(': return mk(fromRad(Math.atan2(b.v, a.v), m), null);
      case 'P▸Rx(': return mk(a.v * trig('cos', b, m).v, null);
      case 'P▸Ry(': return mk(a.v * trig('sin', b, m).v, null);
      case "x'(": { const s = env.reg(); if (s.a === 0) fail('DIVIDE BY 0'); return mk((a.v - s.b) / s.a, null); }
      case "y'(": { const s = env.reg(); return mk(s.a * a.v + s.b, null); }
    }
    fail('SYNTAX');
  }

  // =================================================================== editor
  class Ed {
    constructor(row) { this.set(row || []); }
    set(row) { this.root = row; this.path = []; this.i = row.length; }
    clear() { this.set([]); }
    empty() { return this.root.length === 0; }
    rowAt(depth) { let r = this.root; for (let q = 0; q < depth; q++) { const [j, s] = this.path[q]; r = r[j][s]; } return r; }
    row() { return this.rowAt(this.path.length); }
    put(item, ins) {
      const r = this.row();
      if (!ins && this.i < r.length && r[this.i].t === 'c' && item.t === 'c') r.splice(this.i, 1, item);
      else r.splice(this.i, 0, item);
      this.i++;
    }
    putTemplate(item, slot) {
      const r = this.row();
      r.splice(this.i, 0, item);
      this.path.push([this.i, slot]);
      this.i = item[slot].length;
    }
    takeNumber() { // the number just before the cursor (it becomes a numerator, whole part or index)
      const r = this.row();
      let j = this.i;
      while (j > 0 && (isDigitTok(r[j - 1]) || (r[j - 1].t === 'c' && r[j - 1].v === 'π'))) j--;
      const got = r.splice(j, this.i - j);
      this.i = j;
      return got;
    }
    prevItem() { const r = this.row(); return this.i > 0 ? r[this.i - 1] : null; }
    right() {
      const r = this.row();
      if (this.i < r.length) {
        const it = r[this.i];
        if (SLOTS[it.t]) { this.path.push([this.i, SLOTS[it.t][0]]); this.i = 0; } else this.i++;
        return;
      }
      if (!this.path.length) return;
      const [j, s] = this.path.pop();
      const tp = this.row()[j], sl = SLOTS[tp.t], q = sl.indexOf(s);
      if (q < sl.length - 1) { this.path.push([j, sl[q + 1]]); this.i = 0; } else this.i = j + 1;
    }
    left() {
      const r = this.row();
      if (this.i > 0) {
        const it = r[this.i - 1];
        if (SLOTS[it.t]) { const sl = SLOTS[it.t], last = sl[sl.length - 1]; this.path.push([this.i - 1, last]); this.i = it[last].length; } else this.i--;
        return;
      }
      if (!this.path.length) return;
      const [j, s] = this.path.pop();
      const tp = this.row()[j], sl = SLOTS[tp.t], q = sl.indexOf(s);
      if (q > 0) { this.path.push([j, sl[q - 1]]); this.i = tp[sl[q - 1]].length; } else this.i = j;
    }
    home() { this.path = []; this.i = 0; }
    end() { this.path = []; this.i = this.root.length; }
    vert(dir) { // ▲/▼ between a numerator and its denominator; false when not in a fraction
      for (let lvl = this.path.length - 1; lvl >= 0; lvl--) {
        const [j, s] = this.path[lvl];
        const it = this.rowAt(lvl)[j];
        if ((it.t === 'frac' || it.t === 'mixed') && ((dir < 0 && s === 'b') || (dir > 0 && s === 'a'))) {
          this.path = this.path.slice(0, lvl);
          this.path.push([j, dir < 0 ? 'a' : 'b']);
          this.i = this.row().length;
          return true;
        }
      }
      return false;
    }
    del() {
      const r = this.row();
      if (this.i < r.length) { r.splice(this.i, 1); return; }
      if (this.i > 0) { r.splice(this.i - 1, 1); this.i--; return; }
      if (this.path.length) { // in an empty slot: remove the template once all its slots are empty
        const pr = this.rowAt(this.path.length - 1), [j] = this.path[this.path.length - 1], it = pr[j];
        if (SLOTS[it.t].every((s) => it[s].length === 0)) { this.path.pop(); pr.splice(j, 1); this.i = j; }
      }
    }
  }
  const samePath = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);
  const TOKTXT = { '×': '*', '÷': '/', '−': '-', neg: NEG, nPr: ' nPr ', nCr: ' nCr ' };
  function rowHtml(row, ed, ins, pre = []) {
    const here = ed && samePath(ed.path, pre);
    let s = '';
    for (let j = 0; j <= row.length; j++) {
      if (here && ed.i === j) s += `<span class="cur${ins ? ' ins' : ''}"></span>`;
      if (j === row.length) break;
      const it = row[j];
      if (it.t === 'c') { s += esc(TOKTXT[it.v] ?? it.v); continue; }
      if (it.t === 'val') { s += `<span class="pv">${it.h}</span>`; continue; }
      const sl = (name) => {
        const p2 = pre.concat([[j, name]]);
        const inner = rowHtml(it[name], ed, ins, p2);
        const curHere = ed && samePath(ed.path, p2) ? ' has-cur' : ''; // the cursor fills an empty slot
        return `<span class="sl${it[name].length ? '' : ' empty' + curHere}">${inner}</span>`;
      };
      switch (it.t) {
        case 'frac': s += fracH(sl('a'), sl('b')); break;
        case 'mixed': s += sl('w') + fracH(sl('a'), sl('b')); break;
        case 'pow': s += `<span class="ms">${sl('a')}</span>`; break;
        case 'sqrt': s += sqrtH(sl('a')); break;
        case 'root': s += `<span class="ms mri">${sl('i')}</span>` + sqrtH(sl('a')); break;
        case 'epow': s += `e<span class="ms">${sl('a')}</span>`; break;
        case 'tenpow': s += `10<span class="ms">${sl('a')}</span>`; break;
        case 'sci': s += `*10<span class="ms">${sl('a')}</span>`; break;
      }
    }
    return s;
  }
  function listRefs(row, out = new Set()) {
    for (const it of row) {
      if (it.t === 'c' && /^L[123]$/.test(it.v)) out.add(it.v);
      else if (SLOTS[it.t]) for (const s of SLOTS[it.t]) listRefs(it[s], out);
    }
    return out;
  }

  // ================================================================== keypad
  const NDL = '<span class="kfr"><span>n</span><span>d</span></span>';
  const NDS = '<span class="kfr s"><span>n</span><span>d</span></span>';
  const KEYS = [
    [['2nd', '2nd', null, 'k2nd'], ['mode', 'mode', 'quit'], ['delete', 'delete', 'insert'], 'PAD'],
    [['log', 'log', '10<sup>x</sup>'], ['prb', 'prb', 'angle'], ['data', 'data', 'stat']],
    [['ln', 'ln', 'e<sup>x</sup>'], ['nd', NDL, 'U' + NDS], ['x10', '×10<sup>n</sup>', NDS + '◂▸U' + NDS], ['table', 'table', 'f◂▸d'], ['clear', 'clear', null]],
    [['pi', 'π', 'hyp'], ['sin', 'sin', 'sin<sup>-1</sup>'], ['cos', 'cos', 'cos<sup>-1</sup>'], ['tan', 'tan', 'tan<sup>-1</sup>'], ['div', '÷', 'K', 'kop']],
    [['pow', '^', '<sup>x</sup>√'], ['inv', 'x<sup>-1</sup>', null], ['lp', '(', '%'], ['rp', ')', '▸%'], ['mul', '×', null, 'kop']],
    [['sq', 'x<sup>2</sup>', '√'], ['7', '7', null, 'knum'], ['8', '8', null, 'knum'], ['9', '9', null, 'knum'], ['sub', '−', '◂◐', 'kop']],
    [['var', '<i>x</i><span class="kvar"><span>yzt</span><span>abc</span></span>', 'clear var'], ['4', '4', null, 'knum'], ['5', '5', null, 'knum'], ['6', '6', null, 'knum'], ['add', '+', '◐▸', 'kop']],
    [['sto', 'sto▸', 'recall'], ['1', '1', null, 'knum'], ['2', '2', null, 'knum'], ['3', '3', null, 'knum'], ['toggle', '◂▸', null, 'ktog']],
    [['on', 'on', 'off'], ['0', '0', 'reset', 'knum'], ['.', '.', ',', 'knum'], ['neg', '(−)', 'ans', 'knum'], ['enter', 'enter', null, 'kenter']],
  ];
  const SECOND = {
    mode: 'quit', delete: 'insert', log: '10x', prb: 'angle', data: 'stat', ln: 'ex', nd: 'und', x10: 'ndund', table: 'fd',
    pi: 'hyp', sin: 'asin', cos: 'acos', tan: 'atan', div: 'K', pow: 'xroot', lp: 'pct', rp: 'topct', sq: 'sqrt',
    sub: 'contrastDown', var: 'clearvar', add: 'contrastUp', sto: 'recall', on: 'off', 0: 'reset', '.': 'comma', neg: 'ans',
    left: 'home', right: 'end', up: 'top', down: 'bottom',
  };
  const PHYSICAL = new Set(['up', 'down', 'left', 'right']);
  for (const row of KEYS) for (const k of row) if (k !== 'PAD') PHYSICAL.add(k[0]);
  const HYP = { sin: 'sinh', cos: 'cosh', tan: 'tanh', asin: 'asinh', acos: 'acosh', atan: 'atanh' };
  const TOK = {
    add: '+', sub: '−', mul: '×', div: '÷', neg: 'neg', lp: '(', rp: ')', comma: ',', pi: 'π', ans: 'Ans', sq: '²', inv: '⁻¹',
    pct: '%', topct: '▸%', sto: '→', ndund: '▸n/d◂▸Un/d', fd: '▸F◂▸D', fact: '!',
  };
  const AUTO_ANS = new Set(['add', 'sub', 'mul', 'div', 'sq', 'inv', 'pct', 'topct', 'sto', 'ndund', 'fd', 'fact', 'pow']);
  const FN = {
    log: 'log(', ln: 'ln(', sin: 'sin(', cos: 'cos(', tan: 'tan(', asin: 'sin⁻¹(', acos: 'cos⁻¹(', atan: 'tan⁻¹(',
    sinh: 'sinh(', cosh: 'cosh(', tanh: 'tanh(', asinh: 'sinh⁻¹(', acosh: 'cosh⁻¹(', atanh: 'tanh⁻¹(',
  };
  const KBD = {
    Enter: 'enter', '=': 'enter', Backspace: 'delete', Delete: 'delete', Escape: 'clear',
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '^': 'pow', '(': 'lp', ')': 'rp', ',': 'comma',
    '%': 'pct', '!': 'fact', p: 'pi', n: 'neg', s: 'sin', c: 'cos', t: 'tan', l: 'ln', g: 'log', r: 'sqrt', x: 'var', f: 'nd',
  };
  for (const d of '0123456789.') KBD[d] = d;
  const MODE_ROWS = [['DEG', 'RAD', 'GRAD'], ['NORM', 'SCI', 'ENG'], ['FLOAT', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], ['CLASSIC', 'MATHPRINT']];
  const idxChar = (i) => (i < 9 ? String(i + 1) : String.fromCharCode(56 + i)); // 1–9, then A, B, …
  const replacer = (k, v) => (typeof v === 'bigint' ? { $b: v.toString() } : v);
  const reviver = (k, v) => (v && typeof v === 'object' && '$b' in v ? B(v.$b) : v);

  // =============================================================== calculator
  class TI30XS {
    constructor(opts = {}) {
      this.storageKey = opts.storageKey || 'adaptive.calc.ti30xs';
      this.el = document.createElement('div');
      this.el.className = 'ti30';
      this.el.tabIndex = 0;
      this.el.setAttribute('aria-label', 'TI-30XS MultiView simulator');
      this.el.innerHTML = '<div class="ti30-screen"><div class="ti30-ind"></div><div class="ti30-lines"></div></div>' + this.keysHtml();
      this.scr = this.el.querySelector('.ti30-screen');
      this.ind = this.el.querySelector('.ti30-ind');
      this.lines = this.el.querySelector('.ti30-lines');
      this.el.addEventListener('mousedown', (e) => { if (e.target.closest('[data-k]')) e.preventDefault(); });
      this.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-k]');
        if (!b) return;
        this.flash(b);
        this.press(b.dataset.k);
        this.el.focus({ preventScroll: true });
      });
      this.el.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const id = KBD[e.key];
        if (id) { e.preventDefault(); this.press(id); }
        if (id || e.key.length === 1) e.stopPropagation(); // keep exam shortcuts (A–E, arrows) out
      });
      this.defaults();
      this.load();
      this.render();
      if (document.fonts) document.fonts.ready.then(() => this.render()); // re-measure lines once the LCD font arrives
    }
    keysHtml() {
      let h = '<div class="ti30-keys">';
      for (const row of KEYS) for (const k of row) {
        if (k === 'PAD') {
          h += '<div class="ti30-pad">' + ['up', 'left', 'right', 'down'].map((d) => `<button type="button" tabindex="-1" class="pk pk-${d}" data-k="${d}" aria-label="${d}"></button>`).join('') + '</div>';
          continue;
        }
        const [id, label, sec, cls] = k;
        h += `<div class="kc"><span class="k2">${sec || '&nbsp;'}</span><button type="button" tabindex="-1" class="k ${cls || 'kfn'}" data-k="${id}">${label}</button></div>`;
      }
      return h + '</div>';
    }
    flash(b) { b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 120); }
    focus() { this.el.focus({ preventScroll: true }); }

    // ---------------------------------------------------------------- state
    defaults() {
      this.on = true;
      this.mode = { angle: 'DEG', nota: 'NORM', fix: null, mp: true };
      this.hist = [];
      this.clearedAt = 0;
      this.ans = ZERO();
      this.vars = Object.fromEntries(VARS.map((v) => [v, ZERO()]));
      this.K = null;
      this.Kprev = null;
      this.lists = [[], [], []];
      this.formulas = [null, null, null];
      this.stat = null;
      this.statCfg = { data: 0, frq: -1, xd: 0, yd: 1 };
      this.tb = { f: [], start: ZERO(), step: ONE(), auto: true, askX: [] };
      this.seed = 12345;
      this.contrast = 0;
      this.home = new Ed();
      this.screen = 'home';
      this.second = false;
      this.hyp = false;
      this.ins = false;
      this.sel = null;
      this.menu = null;
      this.lastKey = null;
    }
    save() {
      try {
        const s = {
          v: 1, mode: this.mode, hist: this.hist.slice(-30), clearedAt: Math.max(0, this.clearedAt - Math.max(0, this.hist.length - 30)),
          ans: this.ans, vars: this.vars, K: this.K, Kprev: this.Kprev, lists: this.lists, formulas: this.formulas, stat: this.stat,
          statCfg: this.statCfg, tb: this.tb, seed: this.seed, contrast: this.contrast, home: this.home.root,
        };
        localStorage.setItem(this.storageKey, JSON.stringify(s, replacer));
      } catch (e) { /* storage full or unavailable */ }
    }
    load() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        if (!raw) return;
        const s = JSON.parse(raw, reviver);
        for (const k of ['mode', 'hist', 'clearedAt', 'ans', 'vars', 'K', 'Kprev', 'lists', 'formulas', 'stat', 'statCfg', 'tb', 'seed', 'contrast']) if (s[k] !== undefined) this[k] = s[k];
        this.home = new Ed(s.home || []);
      } catch (e) { this.defaults(); }
    }
    get fmt() { return { nota: this.mode.nota, fix: this.mode.fix, mp: this.mode.mp, angle: this.mode.angle }; }
    env(extra = {}) {
      return {
        mp: this.mode.mp,
        angle: this.mode.angle,
        ans: this.ans,
        getVar: (v) => (extra.x && v === 'x' ? extra.x : this.vars[v]),
        statVar: (key) => this.statVal(key),
        listElem: (name) => { if (!extra.elem) fail('SYNTAX'); return extra.elem[name] || fail('DIM MISMATCH'); },
        rand: () => this.nextRand(),
        reg: () => { if (!this.stat || this.stat.type !== 2) fail('STAT'); return this.stat.reg; },
      };
    }
    evaluate(row, extra) { return new Parser(row, this.env(extra)).statement(); }
    evalValue(row, extra) { const r = this.evaluate(row, extra); if (r.store) fail('SYNTAX'); return r.val; }
    nextRand() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
    statVal(key) {
      const it = this.stat && this.stat.items.find((i) => i[0] === key);
      if (!it) fail('STAT');
      return mk(it[2], key === 'n' && Number.isInteger(it[2]) ? xint(it[2]) : null);
    }
    resHtml(h) { return resultHtml(h.val, h.f, h.conv, h.view); }

    // ----------------------------------------------------------------- keys
    press(id) {
      if (!this.on) { if (id === 'on') this.on = true; this.render(); return; }
      let k = id;
      if (PHYSICAL.has(id)) {
        if (id === '2nd') { this.second = !this.second; this.render(); return; }
        if (this.second) { k = SECOND[id] || id; this.second = false; }
      }
      const hypWas = this.hyp;
      this.hyp = false;
      if (hypWas && HYP[k]) k = HYP[k];
      if (k === 'hyp') this.hyp = !hypWas;
      try { this.handle(k); }
      catch (e) {
        if (!(e instanceof CalcError)) console.error(e);
        this.showError(e instanceof CalcError ? e.calc : 'SYNTAX');
      }
      this.lastKey = k;
      this.render();
      this.save();
    }
    keys(seq) { for (const k of seq.trim().split(/\s+/)) this.press(k); return this.text(); }
    text() { return [...this.lines.children].map((n) => n.innerText.replace(/\s+/g, ' ').trim()); }
    showError(name) {
      this.errName = name;
      this.errBack = this.screen === 'menu' && this.menu ? this.menu.back : this.screen === 'error' ? this.errBack : this.screen;
      this.menu = null;
      this.screen = 'error';
    }
    goHome() { this.screen = 'home'; this.menu = null; this.sel = null; if (this.dv) { this.dv.editing = false; this.dv.fedit = false; } }
    handle(k) {
      if (k === 'off') { this.on = false; this.second = false; return; }
      if (k === 'contrastUp') { this.contrast = Math.min(5, this.contrast + 1); return; } // 2nd + : darker
      if (k === 'contrastDown') { this.contrast = Math.max(-5, this.contrast - 1); return; } // 2nd − : lighter
      if (this.screen === 'error' || this.screen === 'msg') { this.screen = this.errBack || 'home'; if (!['home', 'data', 'kedit', 'tfunc', 'tsetup', 'tview', 'statsetup', 'statvars', 'mode'].includes(this.screen)) this.screen = 'home'; return; }
      if (k === 'on') return;
      if (k === 'quit') return this.goHome();
      if (k === 'reset') return this.openMenu({ tabs: [{ name: 'Reset', items: [['No', () => {}], ['Yes', () => this.resetAll()]] }] });
      if (k === 'mode' && this.screen !== 'mode') {
        this.modeBack = this.screen === 'menu' ? this.menu.back : this.screen;
        this.menu = null;
        this.screen = 'mode';
        this.mcur = { r: 0, c: this.modeSel(0) };
        return;
      }
      return this['k_' + this.screen](k);
    }
    resetAll() { // factory defaults for everything, including the screen contrast
      this.defaults();
      this.dv = null;
      this.msgText = 'MEM CLEARED';
      this.errBack = 'home';
      this.screen = 'msg';
    }
    // Keys that edit an expression; shared by every screen with an entry line.
    editKey(k, ed, autoAns) {
      const mp = this.mode.mp, ins = this.ins;
      const aa = () => { if (autoAns && ed.empty()) ed.put(tok('Ans'), true); };
      if (/^[0-9.]$/.test(k)) return ed.put(tok(k), ins);
      if (TOK[k]) { if (AUTO_ANS.has(k)) aa(); return ed.put(tok(TOK[k]), ins); }
      if (FN[k]) return ed.put(tok(FN[k]), ins);
      const deep = mp && ed.path.length >= 4; // MathPrint nests at most four levels
      switch (k) {
        case 'left': return ed.left();
        case 'right': return ed.right();
        case 'home': return ed.home();
        case 'end': return ed.end();
        case 'up': return ed.vert(-1);
        case 'down': return ed.vert(1);
        case 'delete': return ed.del();
        case 'insert': this.ins = !this.ins; return;
        case 'var': {
          const p = ed.prevItem();
          if (this.lastKey === 'var' && p && p.t === 'c' && VARS.includes(p.v)) p.v = VARS[(VARS.indexOf(p.v) + 1) % VARS.length];
          else ed.put(tok('x'), ins);
          return;
        }
        case 'prb': return this.openMenu(this.menuPrb(ed, aa));
        case 'angle': return this.openMenu(this.menuAngle(ed, aa));
        case 'recall': return this.openMenu(this.menuRecall(ed));
        case 'pow': aa(); if (!mp) return ed.put(tok('^'), ins); if (!deep) ed.putTemplate({ t: 'pow', a: [] }, 'a'); return;
        case 'xroot':
          if (!mp) { aa(); return ed.put(tok('ˣ√'), ins); }
          if (!deep) { const n = ed.takeNumber(); ed.putTemplate({ t: 'root', i: n, a: [] }, n.length ? 'a' : 'i'); }
          return;
        case 'sqrt': if (!mp) return ed.put(tok('√('), ins); if (!deep) ed.putTemplate({ t: 'sqrt', a: [] }, 'a'); return;
        case '10x': if (!mp) return ed.put(tok('10^('), ins); if (!deep) ed.putTemplate({ t: 'tenpow', a: [] }, 'a'); return;
        case 'ex': if (!mp) return ed.put(tok('e^('), ins); if (!deep) ed.putTemplate({ t: 'epow', a: [] }, 'a'); return;
        case 'x10': if (!mp) return ed.put(tok('E'), ins); if (!deep) ed.putTemplate({ t: 'sci', a: [] }, 'a'); return;
        case 'nd':
          if (!mp) return ed.put(tok('⁄'), ins);
          if (!deep) { const n = ed.takeNumber(); ed.putTemplate({ t: 'frac', a: n, b: [] }, n.length ? 'b' : 'a'); }
          return;
        case 'und':
          if (!mp) return ed.put(tok('u'), ins);
          if (!deep) { const n = ed.takeNumber(); ed.putTemplate({ t: 'mixed', w: n, a: [], b: [] }, n.length ? 'a' : 'w'); }
          return;
      }
    }

    // ------------------------------------------------------------ home screen
    k_home(k) {
      if (this.sel) {
        if (k === 'up' || k === 'down') return this.moveSel(k);
        if (k === 'enter') return this.pasteSel();
        this.sel = null;
        if (k === 'clear') return;
      }
      switch (k) {
        case 'enter': return this.enterHome();
        case 'clear': if (!this.home.empty()) this.home.clear(); else this.clearedAt = this.hist.length; this.ins = false; return;
        case 'toggle': return this.toggleAns();
        case 'up': if (!this.home.vert(-1)) this.moveSel('up'); return;
        case 'down': this.home.vert(1); return;
        case 'data': return this.openData();
        case 'stat': return this.openMenu(this.menuStat());
        case 'table': return this.openTable();
        case 'clearvar': return this.openMenu({ tabs: [{ name: 'Clear Var', items: [['Yes', () => { this.vars = Object.fromEntries(VARS.map((v) => [v, ZERO()])); }], ['No', () => {}]] }] });
        case 'K':
          if (this.K) { this.K = null; return; }
          this.kEd = new Ed(clone(this.Kprev || []));
          this.screen = 'kedit';
          return;
      }
      this.editKey(k, this.home, true);
    }
    enterHome() {
      let row = this.home.root;
      if (this.K) row = (row.length ? row : [tok('Ans')]).concat(clone(this.K));
      else if (!row.length) { // enter on an empty line repeats the last entry
        const last = [...this.hist].reverse().find((h) => h.e);
        if (!last) return;
        row = clone(last.e);
      }
      const r = this.evaluate(row);
      if (r.store === 'rand') this.seed = Math.max(1, Math.floor(Math.abs(r.val.v)) % 2147483647);
      else if (r.store) this.vars[r.store] = r.val;
      this.hist.push({ e: clone(row), val: r.val, f: this.fmt, conv: r.conv, view: null });
      if (this.hist.length > 60) { this.hist.splice(0, 20); this.clearedAt = Math.max(0, this.clearedAt - 20); }
      this.ans = r.val;
      this.home.clear();
      this.ins = false;
    }
    toggleAns() {
      if (!this.home.empty()) {
        this.enterHome();
        const h = this.hist[this.hist.length - 1];
        if (this.resHtml({ ...h, view: 'alt' }) !== this.resHtml(h)) h.view = 'alt';
        return;
      }
      const last = this.hist[this.hist.length - 1];
      if (!last || last.conv === 'dms' || last.conv === 'pct') return;
      const view = last.view === 'alt' ? null : 'alt';
      const cur = this.resHtml(last), next = { eh: cur + '▸', val: last.val, f: last.f, conv: last.conv, view };
      if (this.resHtml(next) === cur) return;
      this.hist.push(next);
    }
    moveSel(dir) {
      const Hs = this.hist;
      if (!Hs.length) return;
      let s = this.sel;
      if (dir === 'up') {
        if (!s) s = { i: Hs.length - 1, p: 'r' };
        else if (s.p === 'r' && Hs[s.i].e) s = { i: s.i, p: 'e' };
        else if (s.i > 0) s = { i: s.i - 1, p: 'r' };
      } else if (s) {
        if (s.p === 'e') s = { i: s.i, p: 'r' };
        else if (s.i < Hs.length - 1) s = { i: s.i + 1, p: Hs[s.i + 1].e ? 'e' : 'r' };
        else s = null;
      }
      this.sel = s;
    }
    pasteSel() {
      const h = this.hist[this.sel.i];
      if (this.sel.p === 'e') {
        const items = clone(h.e), r = this.home.row();
        r.splice(this.home.i, 0, ...items);
        this.home.i += items.length;
      } else this.home.put({ t: 'val', val: h.val, h: this.resHtml(h) }, true);
      this.sel = null;
    }

    // -------------------------------------------------------------- constant
    k_kedit(k) {
      if (k === 'enter') {
        if (this.kEd.empty()) this.K = null;
        else { this.K = clone(this.kEd.root); this.Kprev = clone(this.K); }
        this.screen = 'home';
        return;
      }
      if (k === 'clear') { if (this.kEd.empty()) this.screen = 'home'; else this.kEd.clear(); return; }
      this.editKey(k, this.kEd, false);
    }

    // ------------------------------------------------------------------ menus
    openMenu(m) {
      m.back = m.back || (this.screen === 'menu' && this.menu ? this.menu.back : this.screen);
      m.tab = 0;
      m.sel = 0;
      this.menu = m;
      this.screen = 'menu';
    }
    k_menu(k) {
      const m = this.menu, tab = m.tabs[m.tab], n = tab.items.length;
      if (k === 'left' || k === 'right') {
        if (m.tabs.length > 1) { m.tab = (m.tab + (k === 'right' ? 1 : m.tabs.length - 1)) % m.tabs.length; m.sel = 0; }
        return;
      }
      if (k === 'up') { m.sel = (m.sel + n - 1) % n; return; }
      if (k === 'down') { m.sel = (m.sel + 1) % n; return; }
      if (k === 'clear') { this.screen = m.back; this.menu = null; return; }
      let pick = -1;
      if (/^[1-9]$/.test(k)) pick = Number(k) - 1;
      else if (k === 'enter') pick = m.sel;
      if (pick < 0 || pick >= n) return;
      this.menu = null;
      this.screen = m.back;
      tab.items[pick][1]();
    }
    menuPrb(ed, aa) {
      const put = (v, autoAns) => () => { if (autoAns) aa(); ed.put(tok(v), this.ins); };
      return { tabs: [
        { name: 'PRB', items: [['nPr', put('nPr', true)], ['nCr', put('nCr', true)], ['!', put('!', true)]] },
        { name: 'RAND', items: [['rand', put('rand')], ['randint(', put('randint(')]] },
      ] };
    }
    menuAngle(ed, aa) {
      const put = (v, autoAns) => () => { if (autoAns) aa(); ed.put(tok(v), this.ins); };
      return { tabs: [
        { name: 'DMS', items: [['°', put('°', true)], ["'", put("'", true)], ['"', put('"', true)], ['r', put('ʳ', true)], ['g', put('ᵍ', true)], ['▸DMS', put('▸DMS', true)]] },
        { name: 'R◂▸P', items: [['R▸Pr(', put('R▸Pr(')], ['R▸Pθ(', put('R▸Pθ(')], ['P▸Rx(', put('P▸Rx(')], ['P▸Ry(', put('P▸Ry(')]] },
      ] };
    }
    menuRecall(ed) {
      return { tabs: [{ name: 'Recall Var', items: VARS.map((v) => [`${v}=${compact(this.vars[v].v, 12)}`, () => {
        const val = this.vars[v];
        ed.put({ t: 'val', val, h: resultHtml(val, this.fmt, null, null) }, this.ins);
      }]) }] };
    }
    menuStat() {
      const items = [['1-Var Stats', () => this.openStatSetup(1)], ['2-Var Stats', () => this.openStatSetup(2)]];
      if (this.stat) items.push(['StatVars', () => this.openStatVars()]);
      return { tabs: [{ name: 'STATS', items }] };
    }

    // ------------------------------------------------------------------- mode
    modeSel(r) {
      const m = this.mode;
      return [MODE_ROWS[0].indexOf(m.angle), MODE_ROWS[1].indexOf(m.nota), m.fix == null ? 0 : m.fix + 1, m.mp ? 1 : 0][r];
    }
    k_mode(k) {
      const c = this.mcur;
      if (k === 'up' || k === 'down') { c.r = (c.r + (k === 'up' ? 3 : 1)) % 4; c.c = this.modeSel(c.r); }
      else if (k === 'left') c.c = Math.max(0, c.c - 1);
      else if (k === 'right') c.c = Math.min(MODE_ROWS[c.r].length - 1, c.c + 1);
      else if (k === 'enter') {
        const m = this.mode;
        if (c.r === 0) m.angle = MODE_ROWS[0][c.c];
        else if (c.r === 1) m.nota = MODE_ROWS[1][c.c];
        else if (c.r === 2) m.fix = c.c === 0 ? null : c.c - 1;
        else if (m.mp !== (c.c === 1)) { m.mp = c.c === 1; this.home.clear(); this.K = null; this.Kprev = null; }
      } else if (k === 'clear' || k === 'mode') this.screen = this.modeBack || 'home';
    }

    // ------------------------------------------------------------ data editor
    openData() { // opens at L1(1), as in the guidebook's examples
      this.dv = { c: 0, r: 0, top: 0, editing: false, fedit: false };
      this.screen = 'data';
    }
    menuData() {
      const clr = (i) => () => { this.lists[i] = []; this.dv.r = 0; this.recalc(); };
      const clrF = (i) => () => { this.formulas[i] = null; };
      return { tabs: [
        { name: 'CLEAR', items: [['Clear L1', clr(0)], ['Clear L2', clr(1)], ['Clear L3', clr(2)], ['Clear ALL', () => { this.lists = [[], [], []]; this.dv.r = 0; this.recalc(); }]] },
        { name: 'FORMULA', items: [
          ['Add/Edit Frmla', () => { this.dv.fedit = true; this.dv.fed = new Ed(clone(this.formulas[this.dv.c] || [])); }],
          ['Clear L1 Frmla', clrF(0)], ['Clear L2 Frmla', clrF(1)], ['Clear L3 Frmla', clrF(2)],
          ['Clear ALL', () => { this.formulas = [null, null, null]; }],
        ] },
      ] };
    }
    k_data(k) {
      const d = this.dv;
      if (d.fedit) {
        if (k === 'enter') return this.commitFormula();
        if (k === 'clear') { if (d.fed.empty()) d.fedit = false; else d.fed.clear(); return; }
        if (k === 'data') return this.openMenu({ tabs: [{ name: 'Ls', items: [1, 2, 3].map((i) => ['L' + i, () => d.fed.put(tok('L' + i), this.ins)]) }] });
        return this.editKey(k, d.fed, false);
      }
      const col = this.lists[d.c], isF = !!this.formulas[d.c];
      const maxR = () => Math.min(this.lists[d.c].length, 41);
      switch (k) {
        case 'data': if (d.editing) this.commitCell(); return this.openMenu(this.menuData());
        case 'stat': if (d.editing) this.commitCell(); return this.openMenu(this.menuStat());
        case 'table': return this.openTable();
        case 'clear':
          if (d.editing) { if (d.ed.empty()) d.editing = false; else d.ed.clear(); }
          else if (!isF) { d.editing = true; d.ed = new Ed(); }
          return;
        case 'enter': if (d.editing) this.commitCell(); d.r = Math.min(d.r + 1, maxR()); return;
        case 'down': if (d.editing) { if (d.ed.vert(1)) return; this.commitCell(); } d.r = Math.min(d.r + 1, maxR()); return;
        case 'up': if (d.editing) { if (d.ed.vert(-1)) return; this.commitCell(); } d.r = Math.max(0, d.r - 1); return;
        case 'left': case 'right':
          if (d.editing) this.commitCell();
          d.c = (d.c + (k === 'right' ? 1 : 2)) % 3;
          d.r = Math.min(d.r, Math.min(this.lists[d.c].length, 41));
          return;
        case 'top': if (d.editing) this.commitCell(); d.r = 0; return;
        case 'bottom': if (d.editing) this.commitCell(); d.r = maxR(); return;
        case 'delete':
          if (d.editing) return d.ed.del();
          if (!isF && d.r < col.length) { col.splice(d.r, 1); this.recalc(); }
          return;
        case 'insert': if (!d.editing && !isF && d.r < col.length && col.length < 42) { col.splice(d.r, 0, ZERO()); this.recalc(); } return;
      }
      if (isF) return; // formula lists are computed, not typed
      if (!d.editing) { d.editing = true; d.ed = new Ed(); }
      this.editKey(k, d.ed, false);
    }
    commitCell() {
      const d = this.dv;
      if (!d.editing) return;
      if (d.ed.empty()) { d.editing = false; return; }
      const val = this.evalValue(d.ed.root);
      const col = this.lists[d.c];
      if (d.r >= col.length) col.push(val); else col[d.r] = val;
      d.editing = false;
      this.recalc();
    }
    commitFormula() {
      const d = this.dv, row = d.fed.root;
      const refs = listRefs(row);
      if (!refs.size || refs.has('L' + (d.c + 1))) fail('FORMULA');
      const prev = this.formulas[d.c];
      this.formulas[d.c] = clone(row);
      try { this.recalc(); } catch (e) { this.formulas[d.c] = prev; throw e; }
      d.fedit = false;
    }
    recalc() {
      for (let pass = 0; pass < 2; pass++) {
        this.formulas.forEach((f, c) => {
          if (!f) return;
          const refs = [...listRefs(f)];
          const lens = refs.map((n) => this.lists[Number(n[1]) - 1].length);
          if (new Set(lens).size > 1) fail('DIM MISMATCH');
          const out = [];
          for (let i = 0; i < lens[0]; i++) {
            const elem = { L1: this.lists[0][i], L2: this.lists[1][i], L3: this.lists[2][i] };
            out.push(this.evalValue(f, { elem }));
          }
          this.lists[c] = out;
        });
      }
    }

    // -------------------------------------------------------------- statistics
    openStatSetup(type) {
      const cfg = this.statCfg;
      this.ss = { type, row: 0, col: type === 1 ? cfg.data : cfg.xd };
      this.screen = 'statsetup';
    }
    statRows() {
      const cfg = this.statCfg, L = ['L1', 'L2', 'L3'];
      return this.ss.type === 1
        ? [{ name: 'DATA:', opts: L, get: () => cfg.data, set: (c) => { cfg.data = c; } },
           { name: 'FRQ:', opts: ['ONE', ...L], get: () => cfg.frq + 1, set: (c) => { cfg.frq = c - 1; } }]
        : [{ name: 'xDATA:', opts: L, get: () => cfg.xd, set: (c) => { cfg.xd = c; } },
           { name: 'yDATA:', opts: L, get: () => cfg.yd, set: (c) => { cfg.yd = c; } }];
    }
    k_statsetup(k) {
      const s = this.ss, rows = this.statRows();
      if (k === 'up' || k === 'down') { s.row = (s.row + (k === 'up' ? 2 : 1)) % 3; if (s.row < 2) s.col = rows[s.row].get(); return; }
      if (s.row < 2 && (k === 'left' || k === 'right')) { s.col = Math.max(0, Math.min(rows[s.row].opts.length - 1, s.col + (k === 'right' ? 1 : -1))); return; }
      if (k === 'enter') { if (s.row < 2) rows[s.row].set(s.col); else this.computeStats(); return; }
      if (k === 'clear') this.goHome();
    }
    computeStats() {
      const cfg = this.statCfg, t = this.ss.type;
      const num = (i) => this.lists[i].map((v) => v.v);
      if (t === 1) {
        const xs = num(cfg.data);
        const fs = cfg.frq < 0 ? xs.map(() => 1) : num(cfg.frq);
        if (!xs.length || fs.length !== xs.length) fail('STAT');
        if (fs.some((f) => f < 0 || f > 99)) fail('FRQ DOMAIN');
        const n = fs.reduce((a, b) => a + b, 0);
        if (n <= 0) fail('STAT');
        let sx = 0, sx2 = 0;
        xs.forEach((x, i) => { sx += fs[i] * x; sx2 += fs[i] * x * x; });
        const mean = sx / n;
        const ss = xs.reduce((a, x, i) => a + fs[i] * (x - mean) ** 2, 0);
        if (n - 1 <= 0) fail('DIVIDE BY 0');
        const q = quartiles(xs, fs);
        this.stat = { type: 1, label: `1-Var:L${cfg.data + 1},${cfg.frq < 0 ? '1' : 'L' + (cfg.frq + 1)}`, items: [
          ['n', 'n', n], ['xbar', 'x̄', mean], ['Sx', 'Sx', Math.sqrt(ss / (n - 1))], ['sx', 'σx', Math.sqrt(ss / n)],
          ['Sigx', 'Σx', sx], ['Sigx2', 'Σx²', sx2], ['MinX', 'MinX', q.min], ['Q1', 'Q1', q.q1], ['Med', 'Med', q.med],
          ['Q3', 'Q3', q.q3], ['MaxX', 'MaxX', q.max]] };
      } else {
        const xs = num(cfg.xd), ys = num(cfg.yd);
        if (!xs.length || xs.length !== ys.length) fail('STAT');
        const n = xs.length;
        if (n < 2) fail('DIVIDE BY 0');
        const S = (f) => xs.reduce((a, x, i) => a + f(x, ys[i]), 0);
        const sx = S((x) => x), sy = S((x, y) => y), sx2 = S((x) => x * x), sy2 = S((x, y) => y * y), sxy = S((x, y) => x * y);
        const mx = sx / n, my = sy / n;
        const Sxx = S((x) => (x - mx) ** 2), Syy = S((x, y) => (y - my) ** 2), Sxy = S((x, y) => (x - mx) * (y - my));
        if (Sxx === 0) fail('DIVIDE BY 0');
        const a = Sxy / Sxx, b = my - a * mx, r = Syy === 0 ? 0 : Sxy / Math.sqrt(Sxx * Syy);
        this.stat = { type: 2, label: `2-Var:L${cfg.xd + 1},L${cfg.yd + 1}`, reg: { a, b }, items: [
          ['n', 'n', n], ['xbar', 'x̄', mx], ['Sx', 'Sx', Math.sqrt(Sxx / (n - 1))], ['sx', 'σx', Math.sqrt(Sxx / n)],
          ['Sigx', 'Σx', sx], ['Sigx2', 'Σx²', sx2], ['ybar', 'ȳ', my], ['Sy', 'Sy', Math.sqrt(Syy / (n - 1))], ['sy', 'σy', Math.sqrt(Syy / n)],
          ['Sigy', 'Σy', sy], ['Sigy2', 'Σy²', sy2], ['Sigxy', 'Σxy', sxy], ['a', 'a', a], ['b', 'b', b], ['r', 'r', r],
          ['xp', "x'", null], ['yp', "y'", null],
          ['MinX', 'MinX', Math.min(...xs)], ['MaxX', 'MaxX', Math.max(...xs)], ['MinY', 'MinY', Math.min(...ys)], ['MaxY', 'MaxY', Math.max(...ys)]] };
      }
      this.openStatVars();
    }
    openStatVars() { this.sv = { sel: 0, top: 0 }; this.screen = 'statvars'; }
    k_statvars(k) {
      const items = this.stat.items, s = this.sv;
      const pick = (i) => {
        const [key, name] = items[i];
        this.screen = 'home';
        const t = key === 'xp' ? tok("x'(") : key === 'yp' ? tok("y'(") : { t: 'c', v: name, sv: key };
        this.home.put(t, this.ins);
      };
      if (k === 'up') s.sel = (s.sel + items.length - 1) % items.length;
      else if (k === 'down') s.sel = (s.sel + 1) % items.length;
      else if (k === 'enter') pick(s.sel);
      else if (/^[1-9]$/.test(k) && Number(k) <= items.length) pick(Number(k) - 1);
      else if (k === 'clear') this.goHome();
      else if (k === 'stat') this.openMenu(this.menuStat());
      if (s.sel < s.top) s.top = s.sel;
      if (s.sel > s.top + 2) s.top = s.sel - 2;
    }

    // ------------------------------------------------------------------ table
    openTable() { this.tfEd = new Ed(clone(this.tb.f)); this.screen = 'tfunc'; }
    k_tfunc(k) {
      if (k === 'enter') {
        if (this.tfEd.empty()) return;
        const row = this.tfEd.root;
        try { this.evalValue(row, { x: ZERO() }); }
        catch (e) { if (!(e instanceof CalcError) || ['SYNTAX', 'ARGUMENT', 'STAT', 'DIM MISMATCH'].includes(e.calc)) fail('INVALID FUNCTION'); }
        this.tb.f = clone(row);
        const fmt = this.fmt;
        this.ts = { field: 0, choice: this.tb.auto ? 0 : 1, eds: [new Ed(numToRow(this.tb.start, fmt)), new Ed(numToRow(this.tb.step, fmt))] };
        this.screen = 'tsetup';
        return;
      }
      if (k === 'clear') { if (this.tfEd.empty()) this.goHome(); else this.tfEd.clear(); return; }
      if (k === 'table') return this.goHome();
      this.editKey(k, this.tfEd, false);
    }
    k_tsetup(k) {
      const s = this.ts;
      if (s.field < 2) {
        const ed = s.eds[s.field];
        if ((k === 'up' || k === 'down') && ed.vert(k === 'up' ? -1 : 1)) return;
        if (k === 'clear') return ed.clear();
        if (k === 'enter') { s.field++; return; }
        if (k !== 'up' && k !== 'down' && k !== 'table') return this.editKey(k, ed, false);
      }
      if (k === 'up') s.field = Math.max(0, s.field - 1);
      else if (k === 'down') s.field = Math.min(3, s.field + 1);
      else if (s.field === 2 && (k === 'left' || k === 'right')) s.choice = k === 'right' ? 1 : 0;
      else if (s.field === 2 && k === 'enter') this.tb.auto = s.choice === 0;
      else if (s.field === 3 && k === 'enter') {
        const start = this.evalValue(s.eds[0].root), step = this.evalValue(s.eds[1].root);
        if (step.v === 0) fail('DOMAIN');
        Object.assign(this.tb, { start, step, askX: this.tb.auto ? [] : this.tb.askX || [] });
        this.tv = { r: 0, top: 0, c: 0, editing: false };
        this.screen = 'tview';
      } else if (k === 'clear') this.goHome();
      else if (k === 'table') this.openTable();
    }
    tableX(i) {
      if (this.tb.auto) return add(this.tb.start, mul(mk(0, xint(i)), this.tb.step));
      return this.tb.askX[i] || null;
    }
    tableY(x) {
      if (!x) return null;
      try { return this.evalValue(this.tb.f, { x }); } catch (e) { return 'ERR'; }
    }
    k_tview(k) {
      const v = this.tv;
      if (v.editing) {
        if (k === 'enter' || k === 'down') {
          if (k === 'down' && v.ed.vert(1)) return;
          if (!v.ed.empty()) this.tb.askX[v.r] = this.evalValue(v.ed.root);
          v.editing = false;
          if (k === 'enter' || k === 'down') v.r = Math.min(v.r + 1, this.tb.askX.length);
        } else if (k === 'clear') { if (v.ed.empty()) v.editing = false; else v.ed.clear(); }
        else if (k === 'up') { if (!v.ed.vert(-1)) { v.editing = false; v.r = Math.max(0, v.r - 1); } }
        else this.editKey(k, v.ed, false);
      } else if (k === 'up') v.r = this.tb.auto ? v.r - 1 : Math.max(0, v.r - 1);
      else if (k === 'down') v.r = this.tb.auto ? v.r + 1 : Math.min(v.r + 1, this.tb.askX.length);
      else if (k === 'left' || k === 'right') v.c = k === 'right' ? 1 : 0;
      else if (k === 'table') return this.openTable();
      else if (k === 'clear') return this.goHome();
      else if (k === 'delete' && !this.tb.auto && v.c === 0 && v.r < this.tb.askX.length) this.tb.askX.splice(v.r, 1);
      else if (!this.tb.auto && v.c === 0 && (/^[0-9.]$/.test(k) || ['neg', 'nd', 'pi', 'lp', 'sqrt'].includes(k))) {
        v.editing = true;
        v.ed = new Ed();
        this.editKey(k, v.ed, false);
      }
      if (v.r < v.top) v.top = v.r;
      if (v.r > v.top + 2) v.top = v.r - 2;
    }

    // ================================================================ render
    render() {
      this.scr.classList.toggle('off', !this.on);
      // LCD contrast: lower levels fade the pixels; higher ones darken them and shade the glass.
      const c = this.contrast;
      this.scr.style.setProperty('--ti-ink', String(c < 0 ? 0.85 + c * 0.13 : 0.85 + c * 0.03));
      this.scr.style.setProperty('--ti-shade', (c > 0 ? c * 8 : 0) + '%');
      if (!this.on) { this.ind.innerHTML = ''; this.lines.innerHTML = ''; return; }
      const m = this.mode, ind = [];
      if (this.second) ind.push('<b class="i2">2nd</b>');
      if (this.hyp) ind.push('HYP');
      if (m.fix != null) ind.push('FIX');
      if (m.nota !== 'NORM') ind.push(m.nota);
      if (this.K) ind.push('K');
      if (this.ins) ind.push('INS');
      this.ind.innerHTML = `<span>${ind.join(' ')}</span><span>${m.angle}</span>`;
      let html = '', top = false, dense = false;
      switch (this.screen) {
        case 'home': ({ html, top } = this.homeHtml()); break;
        case 'error': html = `<div class="ln">${esc(this.errName)}${/ERROR$/.test(this.errName) ? '' : ' ERROR'}</div>`; top = true; break;
        case 'msg': html = `<div class="ln">${esc(this.msgText)}</div>`; top = true; break;
        case 'kedit': html = `<div class="ln entry">K=${rowHtml(this.kEd.root, this.kEd, this.ins)}</div>`; break;
        case 'mode': html = this.modeHtml(); top = true; break;
        case 'menu': html = this.menuHtml(); top = true; break;
        case 'data': html = this.dataHtml(); top = true; dense = true; break;
        case 'statsetup': html = this.statSetupHtml(); top = true; break;
        case 'statvars': html = this.statVarsHtml(); top = true; break;
        case 'tfunc': html = `<div class="ln entry">y=${rowHtml(this.tfEd.root, this.tfEd, this.ins)}</div>`; top = true; break;
        case 'tsetup': html = this.tsetupHtml(); top = true; break;
        case 'tview': html = this.tviewHtml(); top = true; dense = true; break;
      }
      this.lines.className = 'ti30-lines' + (top ? ' top' : '') + (dense ? ' dense' : '');
      this.lines.innerHTML = html;
      // Like the LCD, show only whole lines: hide any line cut off at the top or bottom edge.
      const box = this.lines.getBoundingClientRect();
      if (box.height) for (const ch of this.lines.children) {
        const r = ch.getBoundingClientRect();
        if (r.top < box.top - 1 || r.bottom > box.bottom + 1) ch.style.visibility = 'hidden';
      }
      const cur = this.lines.querySelector('.cur');
      const line = cur && cur.closest('.entry');
      if (line) { // keep the cursor in view on long entries
        const x = cur.offsetLeft;
        if (x < line.scrollLeft + 8) line.scrollLeft = Math.max(0, x - 24);
        else if (x > line.scrollLeft + line.clientWidth - 12) line.scrollLeft = x - line.clientWidth + 24;
      }
    }
    homeHtml() {
      const Hs = this.hist, s = this.sel;
      let from = Math.min(this.clearedAt, Hs.length);
      if (s) from = Math.min(from, s.i);
      let out = '';
      for (let i = from; i < Hs.length; i++) {
        const h = Hs[i];
        const eh = h.e ? rowHtml(h.e, null, false) : h.eh;
        const se = s && s.i === i && s.p === 'e' ? ' sel' : '', sr = s && s.i === i && s.p === 'r' ? ' sel' : '';
        const rh = this.resHtml(h);
        // The LCD is 16 characters wide: when entry and answer don't fit together, the answer goes on the next line.
        const cells = (x) => x.replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ').length;
        const two = cells(eh) + cells(rh) + 1 > 16;
        out += `<div class="hl${two ? ' two' : ''}"><span class="he${se}">${eh}</span><span class="hr${sr}">${rh}</span></div>`;
      }
      out += `<div class="ln entry">${rowHtml(this.home.root, s ? null : this.home, this.ins)}</div>`;
      return { html: out, top: !!s };
    }
    modeHtml() {
      return MODE_ROWS.map((opts, r) => {
        const cur = this.modeSel(r);
        const cells = opts.map((o, c) => `<span class="mo${c === cur ? ' sel' : ''}${this.mcur.r === r && this.mcur.c === c ? ' mc' : ''}">${o}</span>`);
        return `<div class="ln">${r === 2 ? cells[0] + ' ' + cells.slice(1).join('') : cells.join(' ')}</div>`;
      }).join('');
    }
    menuHtml() {
      const m = this.menu, tab = m.tabs[m.tab];
      const head = m.tabs.map((t, i) => `<span class="${i === m.tab ? 'sel' : ''}">${esc(t.name)}</span>`).join(' ');
      const top = Math.max(0, Math.min(m.sel - 1, tab.items.length - 3));
      const items = tab.items.slice(top, top + 3).map(([label], j) => {
        const i = top + j;
        return `<div class="ln"><span class="${i === m.sel ? 'sel' : ''}">${idxChar(i)}:</span>${esc(label)}</div>`;
      });
      return `<div class="ln">${head}</div>` + items.join('');
    }
    cellText(val) {
      if (!val) return '';
      const x = val.x;
      if (this.mode.mp && x && xIsRat(x) && x.d > 1n && x.d <= FRAC_MAX_DEN) {
        const s = (x.n < 0n ? NEG : '') + babs(x.n) + '/' + x.d;
        if (s.length <= 6) return s;
      }
      return compact(val.v, 6);
    }
    dataHtml() {
      const d = this.dv;
      if (d.r < d.top) d.top = d.r;
      if (d.r > d.top + 2) d.top = d.r - 2;
      const head = [0, 1, 2].map((c) => `<span class="dc${this.formulas[c] ? ' fx' : ''}${c === d.c ? ' hc' : ''}">L${c + 1}</span>`).join('');
      let rows = '';
      for (let r = d.top; r < d.top + 3; r++) {
        rows += '<div class="dr">' + [0, 1, 2].map((c) => {
          const v = this.lists[c][r];
          const cur = c === d.c && r === d.r && !d.fedit;
          const text = cur && d.editing ? '' : v ? this.cellText(v) : r === this.lists[c].length ? '' : '';
          return `<span class="dc${cur ? ' sel' : ''}">${esc(text) || (cur ? '&nbsp;' : '')}</span>`;
        }).join('') + '</div>';
      }
      let bottom;
      if (d.fedit) bottom = `L${d.c + 1}=` + rowHtml(d.fed.root, d.fed, this.ins);
      else {
        const v = this.lists[d.c][d.r];
        const label = `<span class="${this.formulas[d.c] ? 'sel' : ''}">L${d.c + 1}(${d.r + 1})=</span>`;
        bottom = label + (d.editing ? rowHtml(d.ed.root, d.ed, this.ins) : v ? resultHtml(v, this.fmt, null, null) : '');
      }
      return `<div class="dr dh">${head}</div>${rows}<div class="ln entry">${bottom}</div>`;
    }
    statSetupHtml() {
      const s = this.ss, rows = this.statRows();
      const lines = rows.map((row, r) => {
        const cur = row.get();
        return `<div class="ln">${row.name} ` + row.opts.map((o, c) => `<span class="mo${c === cur ? ' sel' : ''}${s.row === r && s.col === c ? ' mc' : ''}">${o}</span>`).join(' ') + '</div>';
      });
      return `<div class="ln">${s.type}-VAR STATS</div>` + lines.join('') + `<div class="ln"><span class="mo${s.row === 2 ? ' sel mc' : ''}">CALC</span></div>`;
    }
    statVarsHtml() {
      const st = this.stat, s = this.sv, f = this.fmt;
      const items = st.items.slice(s.top, s.top + 3).map(([, name, val], j) => {
        const i = s.top + j;
        const text = val == null ? name : `${name}=${decText(val, f)}`;
        return `<div class="ln"><span class="${i === s.sel ? 'sel' : ''}">${idxChar(i)}:</span>${esc(text)}</div>`;
      });
      return `<div class="ln"><span class="sel">${esc(st.label)}</span></div>` + items.join('');
    }
    tsetupHtml() {
      const s = this.ts;
      const fld = (i, label) => `<div class="ln entry">${label}${rowHtml(s.eds[i].root, s.field === i ? s.eds[i] : null, this.ins)}</div>`;
      const ch = ['Auto', 'Ask-x'].map((o, c) => `<span class="mo${(this.tb.auto ? 0 : 1) === c ? ' sel' : ''}${s.field === 2 && s.choice === c ? ' mc' : ''}">${o}</span>`).join(' ');
      return fld(0, 'Start=') + fld(1, 'Step=') + `<div class="ln">${ch}</div><div class="ln"><span class="mo${s.field === 3 ? ' sel mc' : ''}">OK</span></div>`;
    }
    tviewHtml() {
      const v = this.tv, f = this.fmt;
      let rows = '';
      for (let r = v.top; r < v.top + 3; r++) {
        const x = this.tableX(r), y = this.tableY(x);
        const cx = v.c === 0 && v.r === r, cy = v.c === 1 && v.r === r;
        const xt = x ? this.cellText(x) : '', yt = y === 'ERR' ? 'ERROR' : y ? this.cellText(y) : '';
        rows += `<div class="dr"><span class="tc${cx ? ' sel' : ''}">${esc(xt) || (cx ? '&nbsp;' : '')}</span><span class="tc${cy ? ' sel' : ''}">${esc(yt) || (cy ? '&nbsp;' : '')}</span></div>`;
      }
      let bottom;
      if (v.editing) bottom = 'x=' + rowHtml(v.ed.root, v.ed, this.ins);
      else {
        const x = this.tableX(v.r), y = this.tableY(x);
        const val = v.c === 0 ? x : y;
        bottom = (v.c === 0 ? 'x=' : 'y=') + (val === 'ERR' ? 'ERROR' : val ? resultHtml(val, f, null, null) : '');
      }
      return `<div class="dr dh"><span class="tc">x</span><span class="tc">y</span></div>${rows}<div class="ln entry">${bottom}</div>`;
    }
  }
  function numToRow(val, f) {
    const x = val.x, row = [];
    if (x && xIsRat(x) && x.d > 1n && f.mp) {
      if (x.n < 0n) row.push(tok('neg'));
      row.push({ t: 'frac', a: [...String(babs(x.n))].map(tok), b: [...String(x.d)].map(tok) });
      return row;
    }
    const s = x && xIsRat(x) ? String(babs(x.n)) : String(Math.abs(val.v));
    if (/e/.test(s)) return [{ t: 'val', val, h: resultHtml(val, f, null, null) }];
    if (val.v < 0) row.push(tok('neg'));
    for (const ch of s) row.push(tok(ch));
    return row;
  }
  function quartiles(xs, fs) { // TI method: medians of the lower and upper halves (the median itself excluded)
    const pts = xs.map((x, i) => [x, fs[i]]).filter((p) => p[1] > 0).sort((a, b) => a[0] - b[0]);
    const N = fs.reduce((a, b) => a + b, 0);
    const at = (k) => { let c = 0; for (const [x, f] of pts) { c += f; if (c >= k - 1e-9) return x; } return pts[pts.length - 1][0]; };
    const medOf = (lo, cnt) => (cnt % 2 ? at(lo + (cnt + 1) / 2) : (at(lo + cnt / 2) + at(lo + cnt / 2 + 1)) / 2);
    const integral = fs.every((f) => Number.isInteger(f));
    if (!integral) { const m = at(N / 2); return { min: pts[0][0], max: pts[pts.length - 1][0], med: m, q1: at(N / 4), q3: at((3 * N) / 4) }; }
    const h = Math.floor(N / 2);
    return {
      min: pts[0][0], max: pts[pts.length - 1][0], med: medOf(0, N),
      q1: h ? medOf(0, h) : pts[0][0], q3: h ? medOf(N - h, h) : pts[pts.length - 1][0],
    };
  }

  App.calc.TI30XS = TI30XS;
  App.calc.ti30xsInternals = { fmtDec, recognize, resultHtml, Parser, mk, X };
})();
