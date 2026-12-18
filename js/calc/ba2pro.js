// Simulator of the BA II Plus Professional financial calculator, for exam practice.
// Original code. The key layout, worksheets and formulas follow TI's published
// guidebook; no TI software, ROM or artwork is used.
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  App.calc = App.calc || {};

  class BAError extends Error { constructor(code) { super('Error ' + code); this.code = code; } }
  const err = (code) => { throw new BAError(code); };
  const r13 = (x) => (x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(13)));
  function chk(x) {
    if (Number.isNaN(x)) err(2);
    if (!Number.isFinite(x) || Math.abs(x) > 9.9999999999999e99) err(1);
    return Math.abs(x) < 1e-99 ? 0 : r13(x);
  }

  // ================================================================ formatting
  function decomp(x) {
    const s = Math.abs(x).toExponential(12), i = s.indexOf('e');
    return { d: s.slice(0, i).replace('.', ''), e: Number(s.slice(i + 1)) };
  }
  function roundDigits(d, k) { // keep k ≥ 1 significant digits, half up
    if (k >= d.length) return { d: d.padEnd(k, '0'), carry: 0 };
    const a = d.slice(0, k).split('').map(Number);
    if (Number(d[k]) >= 5) {
      let i = k - 1;
      for (; i >= 0; i--) { if (a[i] === 9) a[i] = 0; else { a[i]++; break; } }
      if (i < 0) { a.unshift(1); a.pop(); return { d: a.join(''), carry: 1 }; }
    }
    return { d: a.join(''), carry: 0 };
  }
  function place(d, e) {
    if (e >= 0) return d.length <= e + 1 ? d.padEnd(e + 1, '0') : d.slice(0, e + 1) + '.' + d.slice(e + 1);
    return '0.' + '0'.repeat(-e - 1) + d;
  }
  const strip = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  function fixDec(s, n) { const [i, f = ''] = s.split('.'); return n > 0 ? i + '.' + f.padEnd(n, '0').slice(0, n) : i; }
  function roundTo(x, n) { // round half up to n decimals using the 13-digit value
    if (x === 0 || n >= 9) return x;
    const { d, e } = decomp(x), k = e + 1 + n;
    if (k <= 0) return k === 0 && Number(d[0]) >= 5 ? Math.sign(x) * 10 ** -n : 0;
    const r = roundDigits(d, k);
    return Math.sign(x) * Number(place(r.d, e + r.carry));
  }
  function group(intPart, sep) { return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep); }
  function localize(s, f) { // "1234.5" → "1,234.5" (US) or "1.234,5" (Eur)
    const neg = s.startsWith('-'), body = neg ? s.slice(1) : s;
    const [i, frac] = body.split('.');
    const th = f.eurSep ? '.' : ',', dp = f.eurSep ? ',' : '.';
    return (neg ? '-' : '') + group(i, th) + (frac !== undefined ? dp + frac : '');
  }
  // Display a value: DEC 0–8 fixed, 9 floating; up to 10 digits, else scientific.
  function fmtNum(x, f) {
    const dec = f.dec;
    if (x === 0) return dec >= 9 ? '0' : localize(fixDec('0', dec), f);
    const neg = x < 0, { d, e } = decomp(x);
    const sci = () => {
      const k = dec >= 9 ? 7 : Math.min(dec, 6) + 1;
      const r = roundDigits(d, k);
      let m = place(r.d, 0);
      m = dec >= 9 ? strip(m) : fixDec(m, Math.min(dec, 6));
      return (neg ? '-' : '') + localize(m, f) + ' ' + (e + r.carry);
    };
    if (e >= 10) return sci();
    if (dec >= 9) {
      const k = e >= 0 ? 10 : 10 + e;
      if (k < 1) return sci();
      const r = roundDigits(d, k);
      if (e + r.carry >= 10) return sci();
      return (neg ? '-' : '') + localize(strip(place(r.d, e + r.carry)), f);
    }
    const n = Math.max(0, Math.min(dec, 9 - Math.max(e, 0)));
    const k = e + 1 + n;
    if (k < 1) return localize(fixDec('0', n), f);
    const r = roundDigits(d, k);
    if (e + r.carry >= 10) return sci();
    const s = fixDec(place(r.d, e + r.carry), n);
    return (neg && /[1-9]/.test(s) ? '-' : '') + localize(s, f);
  }

  // ===================================================================== dates
  const DAYS = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
  const fromDays = (n) => { const t = new Date(n * 864e5); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  function parseDate(entry, f) { // mm.ddyy (US) or dd.mmyy (Eur)
    const [a, b = ''] = String(entry).replace('-', '').split('.');
    const p = Number(a), q = Number(b.padEnd(4, '0').slice(0, 2)), yy = Number(b.padEnd(4, '0').slice(2, 4));
    const m = f.eurDate ? q : p, d = f.eurDate ? p : q, y = yy < 50 ? 2000 + yy : 1900 + yy;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m)) || b.length > 4) err(6);
    return [y, m, d];
  }
  const fmtDate = ([y, m, d], f) => (f.eurDate ? `${d}-${String(m).padStart(2, '0')}-${y}` : `${m}-${String(d).padStart(2, '0')}-${y}`);
  function days360([y1, m1, d1], [y2, m2, d2]) {
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 >= 30) d2 = 30;
    return (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1);
  }
  function addMonths([y, m, d], k, eom) {
    let mm = m - 1 + k;
    const yy = y + Math.floor(mm / 12);
    mm = ((mm % 12) + 12) % 12 + 1;
    const last = lastDay(yy, mm);
    return [yy, mm, eom ? last : Math.min(d, last)];
  }
  const dnum = (dt) => DAYS(dt[0], dt[1], dt[2]);

  // ============================================================ financial math
  function tvmRate(t) { return Math.pow(1 + t.IY / 100 / t.CY, t.CY / t.PY) - 1; } // per payment period
  function tvmSolve(t, v) {
    const k = t.bgn ? 1 : 0;
    let i = tvmRate(t);
    const { N, PV, PMT, FV } = t;
    if (v === 'IY') {
      if ((FV >= 0) === (N * PMT >= 0) && (N * PMT >= 0) === (PV >= 0) && !(FV === 0 && PMT === 0 && PV === 0)) err(5);
      const f = (r) => {
        if (Math.abs(r) < 1e-12) return PV + PMT * N + FV;
        const v1 = Math.pow(1 + r, -N);
        return PV + PMT * (1 + r * k) * (1 - v1) / r + FV * v1;
      };
      const r = solveRoot(f, i || 0.01);
      if (r === null) err(7);
      return 100 * t.CY * (Math.pow(1 + r, t.PY / t.CY) - 1);
    }
    const G = 1 + i * k;
    if (Math.abs(i) < 1e-15) i = 0;
    switch (v) {
      case 'N': {
        if (i === 0) { if (PMT === 0) err(5); return -(PV + FV) / PMT; }
        const num = PMT * G - FV * i, den = PMT * G + PV * i;
        if (den === 0 || num / den <= 0) err(5);
        return Math.log(num / den) / Math.log(1 + i);
      }
      case 'PMT':
        if (i === 0) { if (N === 0) err(1); return -(PV + FV) / N; }
        return (-i / G) * (PV + (PV + FV) / (Math.pow(1 + i, N) - 1));
      case 'PV':
        if (i === 0) return -(FV + PMT * N);
        return (PMT * G / i - FV) / Math.pow(1 + i, N) - PMT * G / i;
      case 'FV':
        if (i === 0) return -(PV + PMT * N);
        return PMT * G / i - Math.pow(1 + i, N) * (PV + PMT * G / i);
    }
  }
  // Root of f near a guess: Newton first, then a scan with bisection (closest root to zero).
  function solveRoot(f, guess, lo = -0.999999, hi = 100) {
    let r = guess;
    for (let it = 0; it < 60; it++) {
      const y = f(r), h = Math.max(1e-7, Math.abs(r) * 1e-7), d = (f(r + h) - f(r - h)) / (2 * h);
      if (!Number.isFinite(y) || !Number.isFinite(d) || d === 0) break;
      const nr = r - y / d;
      if (!(nr > lo && nr < hi)) break;
      if (Math.abs(nr - r) < 1e-14 * Math.max(1, Math.abs(r))) return nr;
      r = nr;
    }
    const pts = [];
    for (let j = 0; j <= 600; j++) { const u = j / 600; pts.push(lo + (hi - lo) * u * u * u); }
    pts.push(0);
    pts.sort((a, b) => a - b);
    let best = null;
    for (let j = 1; j < pts.length; j++) {
      let a = pts[j - 1], b = pts[j], fa = f(a), fb = f(b);
      if (!Number.isFinite(fa) || !Number.isFinite(fb) || fa * fb > 0) continue;
      for (let it = 0; it < 200; it++) { const m = (a + b) / 2, fm = f(m); if (fa * fm <= 0) { b = m; fb = fm; } else { a = m; fa = fm; } }
      const root = (a + b) / 2;
      if (best === null || Math.abs(root) < Math.abs(best)) best = root;
    }
    return best;
  }
  function cfList(cf) { // [[amount, frequency], …] after CF0
    return cf.C.map((c, j) => [c, cf.F[j]]);
  }
  function npvAt(cf, i) {
    let s = cf.CF0, t = 0;
    for (const [c, n] of cfList(cf)) {
      s += Math.abs(i) < 1e-15 ? c * n : c * Math.pow(1 + i, -t) * (1 - Math.pow(1 + i, -n)) / i;
      t += n;
    }
    return s;
  }
  function cfPeriods(cf) { return cfList(cf).reduce((a, [, n]) => a + n, 0); }
  function payback(cf, i) { // first time the running (discounted) total reaches zero
    let cum = cf.CF0, t = 0;
    if (cum >= 0) return 0;
    for (const [c, n] of cfList(cf)) {
      for (let q = 0; q < Math.round(n); q++) {
        t++;
        const v = i === null ? c : c * Math.pow(1 + i, -t);
        if (cum + v >= 0 && v > 0) return t - 1 + -cum / v;
        cum += v;
      }
    }
    err(7);
  }

  // ===================================================================== keypad
  const KEYS = [
    [['cpt', 'CPT', 'QUIT'], ['enter', 'ENTER', 'SET'], ['up', '↑', 'DEL'], ['down', '↓', 'INS'], ['onoff', 'ON|OFF', null, 'kon']],
    [['2nd', '2ND', null, 'k2nd'], ['cf', 'CF', null], ['npv', 'NPV', null], ['irr', 'IRR', null], ['bs', '→', null]],
    [['n', 'N', 'xP/Y', 'ktvm'], ['iy', 'I/Y', 'P/Y', 'ktvm'], ['pv', 'PV', 'AMORT', 'ktvm'], ['pmt', 'PMT', 'BGN', 'ktvm'], ['fv', 'FV', 'CLR TVM', 'ktvm']],
    [['pct', '%', 'K'], ['sqrt', '√x', null], ['sq', 'x²', null], ['recip', '1/x', null], ['div', '÷', 'RAND', 'kop']],
    [['inv', 'INV', 'HYP'], ['lp', '(', 'SIN'], ['rp', ')', 'COS'], ['pow', 'yˣ', 'TAN'], ['mul', '×', 'x!', 'kop']],
    [['ln', 'LN', 'eˣ'], ['7', '7', 'DATA', 'knum'], ['8', '8', 'STAT', 'knum'], ['9', '9', 'BOND', 'knum'], ['sub', '−', 'nPr', 'kop']],
    [['sto', 'STO', 'ROUND'], ['4', '4', 'DEPR', 'knum'], ['5', '5', 'Δ%', 'knum'], ['6', '6', 'BRKEVN', 'knum'], ['add', '+', 'nCr', 'kop']],
    [['rcl', 'RCL', null], ['1', '1', 'DATE', 'knum'], ['2', '2', 'ICONV', 'knum'], ['3', '3', 'PROFIT', 'knum'], ['eq', '=', 'ANS', 'keq']],
    [['ce', 'CE|C', 'CLR WORK'], ['0', '0', 'MEM', 'knum'], ['.', '·', 'FORMAT', 'knum'], ['neg', '+|−', 'RESET', 'knum']],
  ];
  const SECOND = {
    cpt: 'quit', enter: 'set', up: 'del', down: 'ins', n: 'xpy', iy: 'py', pv: 'amort', pmt: 'bgn', fv: 'clrtvm',
    pct: 'K', div: 'rand', inv: 'hyp', lp: 'sin', rp: 'cos', pow: 'tan', mul: 'fact', ln: 'exp',
    7: 'data', 8: 'stat', 9: 'bond', sub: 'npr', sto: 'round', 4: 'depr', 5: 'dpct', 6: 'brkevn', add: 'ncr',
    1: 'date', 2: 'iconv', 3: 'profit', eq: 'ans', ce: 'clrwork', 0: 'mem', '.': 'format', neg: 'reset',
  };
  const PHYSICAL = new Set();
  for (const row of KEYS) for (const k of row) PHYSICAL.add(k[0]);
  const OPS = { add: '+', sub: '-', mul: '*', div: '/', pow: '^', npr: 'P', ncr: 'C' };
  const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3, P: 4, C: 4 };
  const TVMK = { n: 'N', iy: 'IY', pv: 'PV', pmt: 'PMT', fv: 'FV' };
  const TVML = { N: 'N', IY: 'I/Y', PV: 'PV', PMT: 'PMT', FV: 'FV' };
  const WS_KEYS = { cf: 'cf', npv: 'npv', irr: 'irr', py: 'py', bgn: 'bgn', amort: 'amort', data: 'data', stat: 'stat', bond: 'bond',
    depr: 'depr', dpct: 'dpct', brkevn: 'brkevn', date: 'date', iconv: 'iconv', profit: 'profit', mem: 'mem', format: 'format' };
  const KBD = {
    Enter: 'ENTER_OR_EQ', '=': 'eq', Backspace: 'bs', Delete: 'bs', Escape: 'ce', ArrowUp: 'up', ArrowDown: 'down',
    '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '^': 'pow', '(': 'lp', ')': 'rp', '%': 'pct', n: 'neg', c: 'cpt',
  };
  for (const d of '0123456789.') KBD[d] = d;
  function combi(n, r, perm) {
    if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0) err(2);
    if (r > n) return 0;
    let v = 1;
    if (perm) for (let i = 0; i < r; i++) v *= n - i;
    else { const k = Math.min(r, n - r); for (let i = 1; i <= k; i++) v = (v * (n - k + i)) / i; }
    return Math.round(v);
  }
  function applyOp(a, op, b) {
    switch (op) {
      case '+': return chk(a + b);
      case '-': { const v = a - b; return chk(Math.abs(v) < 1e-12 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : v); }
      case '*': return chk(a * b);
      case '/': if (b === 0) err(1); return chk(a / b);
      case '^': {
        if (a < 0 && !Number.isInteger(b)) { const q = 1 / b; if (!(Number.isInteger(Math.round(q * 1e9) / 1e9) && Math.round(q) % 2 !== 0)) err(2); return chk(-Math.pow(-a, b)); }
        if (a === 0 && b < 0) err(1);
        return chk(Math.pow(a, b));
      }
      case 'P': return chk(combi(a, b, true));
      case 'C': return chk(combi(a, b, false));
    }
  }

  // ================================================================ calculator
  class BA2Pro {
    constructor(opts = {}) {
      this.storageKey = opts.storageKey || 'adaptive.calc.ba2pro';
      this.el = document.createElement('div');
      this.el.className = 'ba2';
      this.el.tabIndex = 0;
      this.el.setAttribute('aria-label', 'BA II Plus Professional simulator');
      this.el.innerHTML = '<div class="ba2-bezel"><div class="ba2-screen"><div class="ba2-ind"></div><div class="ba2-main"></div></div></div>' + this.keysHtml();
      this.ind = this.el.querySelector('.ba2-ind');
      this.main = this.el.querySelector('.ba2-main');
      this.scr = this.el.querySelector('.ba2-screen');
      this.el.addEventListener('mousedown', (e) => { if (e.target.closest('[data-k]')) e.preventDefault(); });
      this.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-k]');
        if (!b) return;
        b.classList.add('down');
        setTimeout(() => b.classList.remove('down'), 120);
        this.press(b.dataset.k);
        this.el.focus({ preventScroll: true });
      });
      this.el.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        let id = KBD[e.key];
        if (id === 'ENTER_OR_EQ') id = this.ws ? 'enter' : 'eq';
        if (id) { e.preventDefault(); this.press(id); }
        if (id || e.key.length === 1) e.stopPropagation();
      });
      this.defaults();
      this.load();
      this.render();
      if (document.fonts) document.fonts.ready.then(() => this.render()); // re-fit once the segment font arrives
    }
    keysHtml() {
      let h = '<div class="ba2-keys">';
      for (const row of KEYS) for (const [id, label, sec, cls] of row) {
        h += `<div class="kc${id === 'eq' ? ' kc-eq' : ''}"><span class="k2">${sec || '&nbsp;'}</span><button type="button" tabindex="-1" class="k ${cls || 'kfn'}" data-k="${id}">${label}</button></div>`;
      }
      return h + '</div>';
    }
    focus() { this.el.focus({ preventScroll: true }); }

    // ---------------------------------------------------------------- state
    defaults() {
      this.on = true;
      this.fmt = { dec: 2, rad: false, eurDate: false, eurSep: false, aos: false };
      this.tvm = { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: 1, CY: 1, bgn: false };
      this.am = { P1: 1, P2: 1 };
      this.cf = { CF0: 0, C: [], F: [], I: 0, RI: 0 };
      this.bd = { SDT: [1990, 12, 31], CPN: 0, RDT: [1990, 12, 31], RV: 100, act: true, two: true, YLD: 0, PRI: 0 };
      this.dp = { m: 'SL', db: 200, dbx: 200, LIF: 1, M01: 1, CST: 0, SAL: 0, YR: 1 };
      this.st = { X: [], Y: [], m: 'LIN', Xp: 0, Yp: 0 };
      this.pc = { OLD: 0, NEW: 0, CH: 0, PD: 1 };
      this.ic = { NOM: 0, EFF: 0, CY: 1 };
      this.dt = { DT1: [1990, 12, 31], DT2: [1990, 12, 31], DBD: 0, act: true };
      this.pm = { CST: 0, SEL: 0, MAR: 0 };
      this.be = { FC: 0, VC: 0, P: 0, PFT: 0, Q: 0 };
      this.mem = Array(10).fill(0);
      this.ans = 0;
      this.seed = 12345;
      this.contrast = 0;
      this.ws = null;
      this.marks = {};
      this.res = {};
      this._defs = null;
      this.clearCalc();
    }
    clearCalc() {
      this.x = 0;
      this.entry = null;
      this.frames = [[]];
      this.lastOp = false;
      this.second = false;
      this.inv = false;
      this.hyp = false;
      this.cpt = false;
      this.pend = null;
      this.K = null;
      this.label = null;
      this.error = null;
      this.rst = null;
    }
    save() {
      try {
        const s = {};
        for (const k of ['fmt', 'tvm', 'am', 'cf', 'bd', 'dp', 'st', 'pc', 'ic', 'dt', 'pm', 'be', 'mem', 'ans', 'seed', 'contrast']) s[k] = this[k];
        localStorage.setItem(this.storageKey, JSON.stringify(s));
      } catch (e) { /* storage unavailable */ }
    }
    load() {
      try {
        const s = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
        if (s) for (const k of Object.keys(s)) if (k in this) this[k] = typeof this[k] === 'object' && !Array.isArray(this[k]) ? { ...this[k], ...s[k] } : s[k];
      } catch (e) { this.defaults(); }
      this._defs = null;
    }
    RND(x) { return roundTo(x, this.fmt.dec); }
    cur() { return this.entry !== null ? r13(Number(this.entry.replace(/\.$/, '') || '0')) : this.x; }
    setX(v) { this.x = chk(v); this.entry = null; this.lastOp = false; }

    // ----------------------------------------------------------------- keys
    press(id) {
      if (!this.on) { if (id === 'onoff') { this.on = true; this.clearCalc(); this.ws = null; } this.render(); return; }
      let k = id;
      if (PHYSICAL.has(id)) {
        if (id === '2nd') { this.second = !this.second; this.render(); return; }
        if (this.second) { k = SECOND[id] || id; this.second = false; }
      }
      // After INV or HYP, the ( ) yˣ keys act as SIN COS TAN.
      if ((this.inv || this.hyp) && { lp: 1, rp: 1, pow: 1 }[k]) k = { lp: 'sin', rp: 'cos', pow: 'tan' }[k];
      try { this.handle(k); }
      catch (e) {
        if (!(e instanceof BAError)) { console.error(e); e = new BAError(2); }
        this.error = e.code;
        this.frames = [[]];
        this.entry = null;
        this.cpt = false;
        this.pend = null;
      }
      this.render();
      this.save();
    }
    keys(seq) { for (const k of seq.trim().split(/\s+/)) this.press(k); return this.text(); }
    text() { return (this.lbl ? this.lbl + ' ' : '') + this.shown; }
    handle(k) {
      if (k === 'onoff') { this.on = false; this.ws = null; this.clearCalc(); return; }
      if (this.error) { if (k === 'ce') { this.error = null; this.x = 0; } return; }
      if (k === 'contrastUp' || k === 'contrastDown') return;
      if (this.rst) {
        if (k === 'enter') { this.defaults(); this.rst = 'done'; return; } // factory defaults for everything
        if (k === 'quit' || k === 'ce') { this.rst = null; this.x = 0; return; }
        if (this.rst === 'done') this.rst = null; else return;
      }
      if (k === 'reset') { this.ws = null; this.clearCalc(); this.rst = 'ask'; return; }
      if (k === 'quit') { this.ws = null; this.clearCalc(); return; }
      // STO / RCL waiting for a memory number (or an operator for memory arithmetic)
      if (this.pend) {
        const p = this.pend;
        this.pend = null;
        if (/^[0-9]$/.test(k)) {
          const m = Number(k);
          if (p === 'rcl') { this.setX(this.mem[m]); this.label = null; return; }
          const v = this.cur();
          this.mem[m] = p === 'sto' ? v : applyOp(this.mem[m], p.op, v);
          if (p === 'sto') this.setX(v);
          return;
        }
        if (p === 'sto' && OPS[k] && OPS[k] !== 'P' && OPS[k] !== 'C') { this.pend = { op: OPS[k] }; return; }
        if (p === 'sto' && k === 'rand') { this.seed = Math.max(1, Math.floor(Math.abs(this.cur())) % 2147483646); this.setX(this.cur()); return; }
        if (p === 'rcl' && TVMK[k]) { const v = TVMK[k]; this.setX(this.tvm[v]); this.label = { t: TVML[v], m: '=' }; return; }
      }
      if (WS_KEYS[k]) return this.openWs(WS_KEYS[k]);
      if (this.ws && this.wsKey(k)) return;
      this.calcKey(k);
    }
    calcKey(k) {
      const wasCpt = this.cpt;
      this.cpt = false;
      this.fresh = false; // the display now holds something other than the worksheet value
      if (/^[0-9.]$/.test(k)) return this.digit(k);
      if (OPS[k]) { this.label = null; return this.binop(OPS[k]); }
      switch (k) {
        case 'neg':
          if (this.entry !== null) this.entry = this.entry.startsWith('-') ? this.entry.slice(1) : '-' + this.entry;
          else this.setX(-this.x);
          return;
        case 'bs': if (this.entry !== null) this.entry = this.entry.slice(0, -1); return;
        case 'ce':
          if (this.entry !== null && this.entry !== '') { this.entry = null; this.x = 0; return; }
          this.clearCalc();
          return;
        case 'eq': this.label = null; return this.equals();
        case 'lp':
          if (this.frames.length > 15) err(3);
          this.frames.push([]);
          this.entry = null;
          this.lastOp = false;
          return;
        case 'rp': {
          let v = this.cur();
          const fr = this.frames[this.frames.length - 1];
          while (fr.length) { const [a, o] = fr.pop(); v = applyOp(a, o, v); }
          if (this.frames.length > 1) this.frames.pop();
          return this.setX(v);
        }
        case 'pct': {
          const fr = this.frames[this.frames.length - 1], p = fr[fr.length - 1], v = this.cur();
          return this.setX(p && (p[1] === '+' || p[1] === '-') ? (p[0] * v) / 100 : v / 100);
        }
        case 'cpt': this.cpt = true; return;
        case 'sto': this.pend = 'sto'; return;
        case 'rcl': this.pend = 'rcl'; return;
        case 'ans': return this.setX(this.ans);
        case 'rand': this.seed = (this.seed * 16807) % 2147483647; return this.setX(this.seed / 2147483647);
        case 'K': {
          const fr = this.frames[this.frames.length - 1], p = fr[fr.length - 1];
          if (p) this.K = { op: p[1], c: this.cur() };
          return;
        }
        case 'xpy': return this.setX(this.cur() * this.tvm.PY);
        case 'clrtvm': Object.assign(this.tvm, { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0 }); this.setX(0); this.label = null; return;
        case 'inv': this.inv = !this.inv; return;
        case 'hyp': this.hyp = !this.hyp; return;
        case 'set': case 'enter': case 'up': case 'down': case 'del': case 'ins': case 'clrwork': return;
      }
      if (TVMK[k]) return this.tvmKey(TVMK[k], wasCpt);
      this.unary(k);
    }
    digit(ch) {
      if (this.entry === null || this.entry === undefined) { this.entry = ''; this.label = this.ws ? this.label : null; }
      const digits = this.entry.replace(/[^0-9]/g, '').length;
      if (ch === '.') { if (this.entry.includes('.')) return; this.entry += this.entry === '' || this.entry === '-' ? '0.' : '.'; return; }
      if (digits >= 10) return;
      if (this.entry === '0') this.entry = '';
      if (this.entry === '-0') this.entry = '-';
      this.entry += ch;
      this.lastOp = false;
    }
    binop(op) {
      const fr = this.frames[this.frames.length - 1];
      if (this.lastOp && fr.length) { fr[fr.length - 1][1] = op; return; }
      let v = this.cur();
      if (this.fmt.aos) {
        while (fr.length && PREC[fr[fr.length - 1][1]] >= PREC[op]) { const [a, o] = fr.pop(); v = applyOp(a, o, v); }
      } else {
        while (fr.length) { const [a, o] = fr.pop(); v = applyOp(a, o, v); }
      }
      if (fr.length >= 8) err(3);
      fr.push([v, op]);
      this.x = v;
      this.entry = null;
      this.lastOp = true;
      this.K = null;
    }
    equals() {
      let v = this.cur();
      const pending = this.frames.some((f) => f.length);
      if (!pending && this.K) v = applyOp(v, this.K.op, this.K.c);
      else {
        for (let f = this.frames.length - 1; f >= 0; f--) {
          const fr = this.frames[f];
          while (fr.length) { const [a, o] = fr.pop(); v = applyOp(a, o, v); }
        }
      }
      this.frames = [[]];
      this.setX(v);
      this.ans = this.x;
      return this.x;
    }
    unary(k) {
      const v = this.cur(), rad = this.fmt.rad;
      const toR = (a) => (rad ? a : (a * Math.PI) / 180), fromR = (a) => (rad ? a : (a * 180) / Math.PI);
      const inv = this.inv, hyp = this.hyp;
      this.inv = false;
      this.hyp = false;
      let r;
      switch (k) {
        case 'sq': r = v * v; break;
        case 'sqrt': if (v < 0) err(2); r = Math.sqrt(v); break;
        case 'recip': if (v === 0) err(1); r = 1 / v; break;
        case 'ln': if (inv) { r = Math.exp(v); break; } if (v <= 0) err(2); r = Math.log(v); break;
        case 'exp': r = Math.exp(v); break;
        case 'fact': {
          if (!Number.isInteger(v) || v < 0 || v > 69) err(2);
          r = 1;
          for (let i = 2; i <= v; i++) r *= i;
          break;
        }
        case 'round': r = this.RND(v); break;
        case 'sin': case 'cos': case 'tan': {
          if (hyp) {
            if (!inv) r = Math[k + 'h'](v);
            else if (k === 'sin') r = Math.asinh(v);
            else if (k === 'cos') { if (v < 1) err(2); r = Math.acosh(v); }
            else { if (Math.abs(v) >= 1) err(2); r = Math.atanh(v); }
          } else if (inv) {
            if (k !== 'tan' && Math.abs(v) > 1) err(2);
            r = fromR(Math['a' + k](v));
          } else {
            const t = rad ? v / (2 * Math.PI) : v / 360, f = t - Math.floor(t);
            const s = Math.sin(2 * Math.PI * f), c = Math.cos(2 * Math.PI * f);
            const snap = (y) => (Math.abs(y) < 1e-13 ? 0 : Math.abs(Math.abs(y) - 0.5) < 1e-13 ? Math.sign(y) * 0.5 : Math.abs(Math.abs(y) - 1) < 1e-13 ? Math.sign(y) : y);
            if (k === 'sin') r = snap(s);
            else if (k === 'cos') r = snap(c);
            else { if (Math.abs(c) < 1e-13) err(1); r = snap(s / c); }
          }
          void toR;
          break;
        }
        default: return;
      }
      this.K = null;
      this.label = null;
      this.setX(r);
    }
    tvmKey(v, compute) {
      if (this.ws && compute) return; // TVM values are computed in the standard-calculator mode
      if (compute) {
        const r = chk(tvmSolve(this.tvm, v));
        this.tvm[v] = r;
        this.setX(r);
        this.ans = r;
        this.label = { t: TVML[v], m: '*' };
        return;
      }
      const val = this.cur();
      this.tvm[v] = val;
      this.setX(val);
      this.ans = val;
      if (!this.ws) this.label = { t: TVML[v], m: '=' };
    }

    // ------------------------------------------------------------ worksheets
    openWs(id) {
      if (id === 'bgn' && this.ws && this.ws.id === 'bgn') return;
      this.clearCalc();
      this.ws = { id, i: 0 };
      this.wsLoad();
    }
    wsVars() { return this.defs()[this.ws.id](); }
    cv() { const vs = this.wsVars(); this.ws.i = Math.max(0, Math.min(this.ws.i, vs.length - 1)); return vs[this.ws.i]; }
    mk(v) { return this.ws.id + '.' + v.k; }
    wsLoad() { // show the current variable; auto-compute ones are computed on display
      const v = this.cv();
      this.entry = null;
      this.frames = [[]];
      this.lastOp = false;
      this.fresh = true;
      if (v.auto) {
        const r = chk(v.auto());
        this.marks[this.mk(v)] = 'c';
        this.x = r;
        this.ans = r;
      } else if (v.kind === 'compute') this.x = this.res[this.mk(v)] || 0;
      else if (v.get) this.x = v.kind === 'date' || v.kind === 'setting' ? 0 : chk(v.get());
    }
    wsKey(k) {
      const vs = this.wsVars();
      const v = this.cv();
      switch (k) {
        case 'up': case 'down':
          if (k === 'down' && v.next) this.ws.i = vs.findIndex((x) => x.k === v.next); // e.g. RDV ↓ returns to YR
          else this.ws.i = (this.ws.i + (k === 'down' ? 1 : vs.length - 1)) % vs.length;
          this.wsLoad();
          return true;
        case 'enter': {
          if (!v.set || v.kind === 'setting' && !v.num) return true;
          if (v.kind === 'date') { if (this.entry === null) return true; v.set(parseDate(this.entry, this.fmt)); }
          else {
            if (this.fresh && this.entry === null && !this.frames.some((f) => f.length)) return true;
            const val = this.frames.some((f) => f.length) ? this.equals() : this.cur();
            v.set(chk(val));
            this.ans = this.cur();
          }
          for (const key of Object.keys(this.marks)) if (key.startsWith(this.ws.id + '.') && this.marks[key] === 'c') delete this.marks[key];
          this.marks[this.mk(v)] = 'e';
          this.after(v);
          const nv = this.cv();
          this.entry = null;
          if (nv.kind !== 'date' && nv.kind !== 'setting') this.x = chk(nv.get ? nv.get() : this.x);
          return true;
        }
        case 'cpt':
          if (v.cpt) {
            const r = v.cpt();
            this.marks[this.mk(v)] = 'c';
            if (r !== undefined) { this.x = chk(r); this.ans = this.x; if (v.kind === 'compute') this.res[this.mk(v)] = this.x; }
            else this.wsLoad();
            this.entry = null;
          }
          return true;
        case 'set':
          if (v.options) { v.cycle(); this.marks[this.mk(v)] = null; this.after(v); }
          return true;
        case 'clrwork': this.defs()[this.ws.id].clear(); this.marks = Object.fromEntries(Object.entries(this.marks).filter(([kk]) => !kk.startsWith(this.ws.id + '.'))); this.ws.i = 0; this.wsLoad(); return true;
        case 'del': if (v.del) { v.del(); this.wsLoad(); } return true;
        case 'ins': if (v.ins) { v.ins(); this.wsLoad(); } return true;
        case 'ce':
          if (this.entry !== null || this.frames.some((f) => f.length)) { this.wsLoad(); return true; }
          return true;
        case 'eq':
          if (this.frames.some((f) => f.length)) { this.equals(); return true; }
          return true;
      }
      return false;
    }
    after(v) { if (v.after) v.after(); }

    // Worksheet definitions: each returns the list of variables currently shown.
    defs() {
      if (this._defs) return this._defs;
      const self = this;
      const num = (obj, key, label, extra = {}) => ({ k: key, label, kind: 'num', get: () => obj()[key], set: (x) => { obj()[key] = x; }, ...extra });
      const outRange = (cond) => { if (cond) err(4); };
      const D = {};
      const tv = () => this.tvm;
      D.py = Object.assign(() => [
        num(tv, 'PY', 'P/Y', { set: (x) => { outRange(x <= 0); this.tvm.PY = x; this.tvm.CY = x; } }),
        num(tv, 'CY', 'C/Y', { set: (x) => { outRange(x <= 0); this.tvm.CY = x; } }),
      ], { clear: () => { this.tvm.PY = 1; this.tvm.CY = 1; } });
      D.bgn = Object.assign(() => [{ k: 'bgn', kind: 'setting', label: '', show: () => (this.tvm.bgn ? 'BGN' : 'END'), options: true, cycle: () => { this.tvm.bgn = !this.tvm.bgn; } }],
        { clear: () => { this.tvm.bgn = false; } });
      // Amortization
      const amort = () => {
        const t = this.tvm, i = tvmRate(t), p1 = this.am.P1, p2 = this.am.P2;
        if (p2 < p1) err(2);
        const pmt = this.RND(t.PMT);
        let bal = this.RND(t.PV), b0 = bal;
        for (let m = 1; m <= p2; m++) {
          if (m === p1) b0 = bal;
          const im = t.bgn && m === 1 ? 0 : this.RND(roundTo(-i * bal, 12));
          bal = bal - im + pmt;
        }
        const prn = bal - b0;
        return { bal, prn, int: (p2 - p1 + 1) * pmt - prn };
      };
      const am = () => this.am;
      const advance = () => { const n = this.am.P2 - this.am.P1 + 1; this.am.P1 += n; this.am.P2 += n; };
      D.amort = Object.assign(() => [
        num(am, 'P1', 'P1', { set: (x) => { outRange(x < 1 || x > 9999 || !Number.isInteger(x)); this.am.P1 = x; }, cpt: () => { advance(); return this.am.P1; } }),
        num(am, 'P2', 'P2', { set: (x) => { outRange(x < 1 || x > 9999 || !Number.isInteger(x)); this.am.P2 = x; }, cpt: () => { advance(); return this.am.P2; } }),
        { k: 'BAL', label: 'BAL', kind: 'auto', auto: () => amort().bal },
        { k: 'PRN', label: 'PRN', kind: 'auto', auto: () => amort().prn },
        { k: 'INT', label: 'INT', kind: 'auto', auto: () => amort().int },
      ], { clear: () => { this.am.P1 = 1; this.am.P2 = 1; } });
      // Cash flows
      const cf = () => this.cf;
      D.cf = Object.assign(() => {
        const c = this.cf, out = [num(cf, 'CF0', 'CFo')];
        const n = c.C.length;
        for (let j = 0; j <= Math.min(n, 31); j++) { // entered flows plus one empty slot
          const lbl = String(j + 1).padStart(2, '0');
          const isNew = j === n;
          out.push({
            k: 'C' + lbl, label: 'C' + lbl, kind: 'num', get: () => (isNew ? 0 : c.C[j]),
            set: (x) => { if (isNew) { c.C.push(x); c.F.push(1); } else c.C[j] = x; },
            del: () => { if (!isNew) { c.C.splice(j, 1); c.F.splice(j, 1); } },
            ins: () => { if (n < 32) { c.C.splice(j, 0, 0); c.F.splice(j, 0, 1); } },
          });
          if (j < 32) out.push({
            k: 'F' + lbl, label: 'F' + lbl, kind: 'num', get: () => (isNew ? 1 : c.F[j]),
            set: (x) => { outRange(x < 0.5 || x > 9999); if (isNew) { c.C.push(0); c.F.push(x); } else c.F[j] = x; },
            del: () => { if (!isNew) { c.C.splice(j, 1); c.F.splice(j, 1); } },
          });
        }
        return out;
      }, { clear: () => { Object.assign(this.cf, { CF0: 0, C: [], F: [] }); } });
      const rate = () => this.cf.I / 100;
      const npv = () => npvAt(this.cf, rate());
      D.npv = Object.assign(() => [
        num(cf, 'I', 'I'),
        { k: 'NPV', label: 'NPV', kind: 'compute', get: () => 0, cpt: () => npv() },
        { k: 'NFV', label: 'NFV', kind: 'compute', get: () => 0, cpt: () => npv() * Math.pow(1 + rate(), cfPeriods(this.cf)) },
        { k: 'PB', label: 'PB', kind: 'compute', get: () => 0, cpt: () => payback(this.cf, null) },
        { k: 'DPB', label: 'DPB', kind: 'compute', get: () => 0, cpt: () => payback(this.cf, rate()) },
      ], { clear: () => { this.cf.I = 0; } });
      const irr = () => {
        const all = [this.cf.CF0, ...this.cf.C.filter((_, j) => this.cf.F[j] > 0)].filter((v) => v !== 0);
        if (!all.some((v) => v > 0) || !all.some((v) => v < 0)) err(5);
        const r = solveRoot((i) => npvAt(this.cf, i), 0.1);
        if (r === null) err(7);
        return r * 100;
      };
      const mod = () => {
        const N = cfPeriods(this.cf), rr = this.cf.RI / 100, fr = rate();
        const part = (sign, i) => {
          const c = { CF0: sign * this.cf.CF0 > 0 ? this.cf.CF0 : 0, C: this.cf.C.map((v) => (sign * v > 0 ? v : 0)), F: this.cf.F };
          return npvAt(c, i);
        };
        const pos = part(1, rr), negv = part(-1, fr);
        if (negv === 0 || pos === 0) err(5);
        return (Math.pow((-pos * Math.pow(1 + rr, N)) / negv, 1 / N) - 1) * 100;
      };
      D.irr = Object.assign(() => [
        { k: 'IRR', label: 'IRR', kind: 'compute', get: () => 0, cpt: irr },
        num(cf, 'RI', 'RI'),
        { k: 'MOD', label: 'MOD', kind: 'auto', auto: mod },
      ], { clear: () => { this.cf.RI = 0; } });
      // Bonds
      const bd = () => this.bd;
      const bond = () => {
        const b = this.bd, M = b.two ? 2 : 1, R = b.CPN / 100;
        if (dnum(b.RDT) <= dnum(b.SDT)) err(6);
        const eom = b.RDT[2] === lastDay(b.RDT[0], b.RDT[1]);
        let k = 0, ncd = b.RDT;
        while (dnum(addMonths(b.RDT, -(k + 1) * (12 / M), eom)) > dnum(b.SDT)) k++;
        ncd = addMonths(b.RDT, -k * (12 / M), eom);
        const pcd = addMonths(b.RDT, -(k + 1) * (12 / M), eom);
        const N = k + 1;
        const E = b.act ? dnum(ncd) - dnum(pcd) : 360 / M;
        const A = b.act ? dnum(b.SDT) - dnum(pcd) : days360(pcd, b.SDT);
        const DSC = b.act ? dnum(ncd) - dnum(b.SDT) : E - A;
        const DSR = b.act ? dnum(b.RDT) - dnum(b.SDT) : days360(b.SDT, b.RDT);
        return { M, R, N, E, A, DSC, DSR, RV: b.RV };
      };
      const price = (Y, g) => {
        const { M, R, N, E, A, DSC, DSR, RV } = g, c = (100 * R) / M;
        if (N <= 1) return (RV + c) / (1 + (DSR / E) * (Y / M)) - (A / E) * c;
        let p = RV / Math.pow(1 + Y / M, N - 1 + DSC / E);
        for (let K = 1; K <= N; K++) p += c / Math.pow(1 + Y / M, K - 1 + DSC / E);
        return p - c * (A / E);
      };
      const yld = (g) => {
        const P = this.bd.PRI;
        if (P <= 0) err(4);
        const { M, R, N, E, A, DSR, RV } = g, c = (100 * R) / M;
        if (N <= 1) return ((RV / 100 + R / M - (P / 100 + (A / E) * (R / M))) / (P / 100 + (A / E) * (R / M))) * ((M * E) / DSR) * 100;
        const y = solveRoot((Y) => price(Y, g) - P, 0.05, -0.99, 10);
        if (y === null) err(7);
        void c;
        return y * 100;
      };
      // Modified duration, as in TI's formula: weighted cash-flow times over the (clean) price PRI.
      const dur = () => {
        const g = bond(), Y = this.bd.YLD / 100, { M, R, N, E, DSC, DSR, RV } = g, c = (100 * R) / M;
        const pri = price(Y, g);
        if (pri <= 0) err(4);
        if (N <= 1) return (DSR * (RV + c)) / (Math.pow(1 + (DSR * Y) / (E * M), 2) * E * M * pri);
        let tw = 0;
        for (let K = 1; K <= N; K++) {
          const t = K - 1 + DSC / E, cf2 = c + (K === N ? RV : 0);
          tw += (t * cf2) / Math.pow(1 + Y / M, t);
        }
        return tw / pri / M / (1 + Y / M);
      };
      D.bond = Object.assign(() => [
        { k: 'SDT', label: 'SDT', kind: 'date', get: () => this.bd.SDT, set: (d) => { this.bd.SDT = d; } },
        num(bd, 'CPN', 'CPN', { set: (x) => { outRange(x < 0); this.bd.CPN = x; } }),
        { k: 'RDT', label: 'RDT', kind: 'date', get: () => this.bd.RDT, set: (d) => { this.bd.RDT = d; } },
        num(bd, 'RV', 'RV', { set: (x) => { outRange(x <= 0); this.bd.RV = x; } }),
        { k: 'dc', kind: 'setting', label: '', show: () => (this.bd.act ? 'ACT' : '360'), options: true, cycle: () => { this.bd.act = !this.bd.act; } },
        { k: 'cy', kind: 'setting', label: '', show: () => (this.bd.two ? '2/Y' : '1/Y'), options: true, cycle: () => { this.bd.two = !this.bd.two; } },
        num(bd, 'YLD', 'YLD', { cpt: () => { this.bd.YLD = r13(yld(bond())); return this.bd.YLD; } }),
        num(bd, 'PRI', 'PRI', { set: (x) => { outRange(x <= 0); this.bd.PRI = x; }, cpt: () => { this.bd.PRI = r13(price(this.bd.YLD / 100, bond())); return this.bd.PRI; } }),
        { k: 'AI', label: 'AI', kind: 'auto', auto: () => { const g = bond(); return (100 * g.R / g.M) * (g.A / g.E); } },
        { k: 'DUR', label: 'DUR', kind: 'auto', auto: dur },
      ], { clear: () => { Object.assign(this.bd, { CPN: 0, RV: 100, act: true, two: true, YLD: 0, PRI: 0 }); } });
      // Depreciation
      const dpv = () => this.dp;
      const METHODS = ['SL', 'SYD', 'DB', 'DBX'];
      const depr = () => {
        const d = this.dp, R = (x) => this.RND(x);
        if (d.SAL > d.CST) err(2);
        const L = d.LIF, F = (13 - d.M01) / 12, base = d.CST - d.SAL, syd = (L * (L + 1)) / 2;
        const lastYr = Math.ceil(L + 1 - F - 1e-9);
        let rbv = R(d.CST), acc = 0, dep = 0, cross = false;
        for (let y = 1; y <= d.YR; y++) {
          const rdv = R(d.CST - d.SAL - acc);
          if (rdv <= 0) { dep = 0; continue; }
          if (y >= lastYr) dep = rdv;
          else if (d.m === 'SL') dep = (base / L) * (y === 1 ? F : 1);
          else if (d.m === 'SYD') dep = y === 1 ? ((L * base) / syd) * F : ((L + 2 - y - F) * base) / syd;
          else {
            const pct = d.m === 'DB' ? d.db : d.dbx;
            dep = y === 1 ? ((d.CST * pct) / (L * 100)) * F : (rbv * pct) / (L * 100);
            if (d.m === 'DBX') { // switch to straight line once it gives the larger deduction
              const sl = y === 1 ? (base / L) * F : rdv / Math.max(1e-9, L - (y - 2 + F));
              if (cross || sl > dep) { cross = true; dep = sl; }
            }
          }
          dep = R(Math.min(dep, rdv));
          acc += dep;
          rbv = R(d.CST - acc);
        }
        return { dep, rbv: R(d.CST - acc), rdv: R(d.CST - d.SAL - acc) };
      };
      D.depr = Object.assign(() => {
        const d = this.dp, isDB = d.m === 'DB' || d.m === 'DBX';
        return [
          { k: 'm', kind: 'setting', num: isDB, label: isDB ? d.m : '', show: () => (isDB ? null : d.m), options: true,
            cycle: () => { d.m = METHODS[(METHODS.indexOf(d.m) + 1) % METHODS.length]; },
            get: () => (d.m === 'DB' ? d.db : d.dbx), set: (x) => { outRange(x <= 0); if (d.m === 'DB') d.db = x; else d.dbx = x; } },
          num(dpv, 'LIF', 'LIF', { set: (x) => { outRange(x <= 0 || (d.m !== 'SL' && !Number.isInteger(x))); d.LIF = x; } }),
          num(dpv, 'M01', 'M01', { set: (x) => { outRange(x < 1 || x >= 13); d.M01 = x; } }),
          num(dpv, 'CST', 'CST', { set: (x) => { outRange(x < 0); d.CST = x; } }),
          num(dpv, 'SAL', 'SAL', { set: (x) => { outRange(x < 0); d.SAL = x; } }),
          num(dpv, 'YR', 'YR', { set: (x) => { outRange(x <= 0 || !Number.isInteger(x)); d.YR = x; }, cpt: () => { d.YR += 1; return d.YR; } }),
          { k: 'DEP', label: 'DEP', kind: 'auto', auto: () => depr().dep },
          { k: 'RBV', label: 'RBV', kind: 'auto', auto: () => depr().rbv },
          { k: 'RDV', label: 'RDV', kind: 'auto', auto: () => depr().rdv, next: 'YR' },
        ];
      }, { clear: () => { Object.assign(this.dp, { LIF: 1, M01: 1, CST: 0, SAL: 0, YR: 1, db: 200, dbx: 200 }); } });
      // Statistics: data entry and results
      const st = () => this.st;
      D.data = Object.assign(() => {
        const s = this.st, n = s.X.length, out = [];
        for (let j = 0; j <= Math.min(n, 49); j++) {
          const lbl = String(j + 1).padStart(2, '0'), isNew = j === n;
          const del = () => { if (!isNew) { s.X.splice(j, 1); s.Y.splice(j, 1); } };
          const ins = () => { if (n < 50) { s.X.splice(j, 0, 0); s.Y.splice(j, 0, 1); } };
          out.push({ k: 'X' + lbl, label: 'X' + lbl, kind: 'num', get: () => (isNew ? 0 : s.X[j]), set: (x) => { if (isNew) { s.X.push(x); s.Y.push(1); } else s.X[j] = x; }, del, ins });
          out.push({ k: 'Y' + lbl, label: 'Y' + lbl, kind: 'num', get: () => (isNew ? 1 : s.Y[j]), set: (x) => { if (isNew) { s.X.push(0); s.Y.push(x); } else s.Y[j] = x; }, del, ins });
        }
        return out;
      }, { clear: () => { Object.assign(this.st, { X: [], Y: [] }); } });
      const stats = () => {
        const s = this.st;
        if (!s.X.length) err(1);
        const m = s.m;
        if (m === '1-V') {
          let n = 0, sx = 0, sx2 = 0;
          s.X.forEach((x, j) => { const f = s.Y[j]; n += f; sx += f * x; sx2 += f * x * x; });
          const mean = sx / n, ss = s.X.reduce((a, x, j) => a + s.Y[j] * (x - mean) ** 2, 0);
          return { n, xbar: mean, Sx: n > 1 ? Math.sqrt(ss / (n - 1)) : err(1), sx: Math.sqrt(ss / n), Sum: sx, Sum2: sx2 };
        }
        const tx = (x) => { if (m === 'Ln' || m === 'PWR') { if (x <= 0) err(2); return Math.log(x); } return x; };
        const ty = (y) => { if (m === 'EXP' || m === 'PWR') { if (y <= 0) err(2); return Math.log(y); } return y; };
        const X = s.X.map(tx), Yv = s.Y.map(ty), n = X.length;
        const sum = (a) => a.reduce((p, q) => p + q, 0);
        const SX = sum(X), SY = sum(Yv), SX2 = sum(X.map((x) => x * x)), SY2 = sum(Yv.map((y) => y * y)), SXY = sum(X.map((x, j) => x * Yv[j]));
        const mx = SX / n, my = SY / n;
        const Sxx = sum(X.map((x) => (x - mx) ** 2)), Syy = sum(Yv.map((y) => (y - my) ** 2)), Sxy = sum(X.map((x, j) => (x - mx) * (Yv[j] - my)));
        if (Sxx === 0 || n < 2) err(1);
        const b = Sxy / Sxx, a = my - b * mx;
        const A = m === 'EXP' || m === 'PWR' ? Math.exp(a) : a, Bc = m === 'EXP' ? Math.exp(b) : b;
        return {
          n, xbar: mx, Sx: Math.sqrt(Sxx / (n - 1)), sx: Math.sqrt(Sxx / n), ybar: my, Sy: Math.sqrt(Syy / (n - 1)), sy: Math.sqrt(Syy / n),
          a: A, b: Bc, r: Syy === 0 ? err(1) : Sxy / Math.sqrt(Sxx * Syy), Sum: SX, Sum2: SX2, SumY: SY, SumY2: SY2, SumXY: SXY,
        };
      };
      const predictY = (x) => { const r = stats(), m = this.st.m; return m === 'LIN' ? r.a + r.b * x : m === 'Ln' ? r.a + r.b * Math.log(x) : m === 'EXP' ? r.a * Math.pow(r.b, x) : r.a * Math.pow(x, r.b); };
      const predictX = (y) => { const r = stats(), m = this.st.m; if (r.b === 0) err(1); return m === 'LIN' ? (y - r.a) / r.b : m === 'Ln' ? Math.exp((y - r.a) / r.b) : m === 'EXP' ? Math.log(y / r.a) / Math.log(r.b) : Math.pow(y / r.a, 1 / r.b); };
      const SM = ['LIN', 'Ln', 'EXP', 'PWR', '1-V'];
      D.stat = Object.assign(() => {
        const one = this.st.m === '1-V';
        const a = (k, label) => ({ k, label, kind: 'auto', auto: () => stats()[k] });
        const list = [{ k: 'm', kind: 'setting', label: '', show: () => this.st.m, options: true, cycle: () => { this.st.m = SM[(SM.indexOf(this.st.m) + 1) % SM.length]; } },
          a('n', 'n'), a('xbar', 'x̄'), a('Sx', 'Sx'), a('sx', 'σx')];
        if (!one) list.push(a('ybar', 'ȳ'), a('Sy', 'Sy'), a('sy', 'σy'), a('a', 'a'), a('b', 'b'), a('r', 'r'),
          num(st, 'Xp', "X'", { cpt: () => { this.st.Xp = r13(predictX(this.st.Yp)); return this.st.Xp; } }),
          num(st, 'Yp', "Y'", { cpt: () => { this.st.Yp = r13(predictY(this.st.Xp)); return this.st.Yp; } }));
        list.push(a('Sum', 'ΣX'), a('Sum2', 'ΣX²'));
        if (!one) list.push(a('SumY', 'ΣY'), a('SumY2', 'ΣY²'), a('SumXY', 'ΣXY'));
        return list;
      }, { clear: () => { this.st.m = 'LIN'; this.st.Xp = 0; this.st.Yp = 0; } });
      // Percent change / compound interest
      const pc = () => this.pc;
      const g = () => 1 + this.pc.CH / 100;
      D.dpct = Object.assign(() => [
        num(pc, 'OLD', 'OLD', { cpt: () => (this.pc.OLD = r13(this.pc.NEW / Math.pow(g(), this.pc.PD))) }),
        num(pc, 'NEW', 'NEW', { cpt: () => (this.pc.NEW = r13(this.pc.OLD * Math.pow(g(), this.pc.PD))) }),
        num(pc, 'CH', '%CH', { cpt: () => { if (this.pc.OLD === 0 || this.pc.PD === 0) err(1); const q = this.pc.NEW / this.pc.OLD; if (q < 0 && !Number.isInteger(1 / this.pc.PD)) err(2); return (this.pc.CH = r13((Math.pow(q, 1 / this.pc.PD) - 1) * 100)); } }),
        num(pc, 'PD', '#PD', { cpt: () => { const q = this.pc.NEW / this.pc.OLD; if (!(q > 0) || g() <= 0) err(5); return (this.pc.PD = r13(Math.log(q) / Math.log(g()))); } }),
      ], { clear: () => { Object.assign(this.pc, { OLD: 0, NEW: 0, CH: 0, PD: 1 }); } });
      // Interest conversion
      const ic = () => this.ic;
      D.iconv = Object.assign(() => [
        num(ic, 'NOM', 'NOM', { cpt: () => (this.ic.NOM = r13(100 * this.ic.CY * (Math.exp(Math.log(1 + this.ic.EFF / 100) / this.ic.CY) - 1))) }),
        num(ic, 'EFF', 'EFF', { cpt: () => (this.ic.EFF = r13(100 * (Math.exp(this.ic.CY * Math.log(1 + this.ic.NOM / (100 * this.ic.CY))) - 1))) }),
        num(ic, 'CY', 'C/Y', { set: (x) => { outRange(x <= 0); this.ic.CY = x; } }),
      ], { clear: () => { this.ic.NOM = 0; this.ic.EFF = 0; } });
      // Dates
      const inRange = (d) => { if (d[0] < 1950 || d[0] > 2049) err(4); return d; };
      const dbd = () => (this.dt.act ? dnum(this.dt.DT2) - dnum(this.dt.DT1) : days360(this.dt.DT1, this.dt.DT2));
      D.date = Object.assign(() => [
        { k: 'DT1', label: 'DT1', kind: 'date', get: () => this.dt.DT1, set: (d) => { this.dt.DT1 = d; }, cpt: () => { if (!this.dt.act) err(5); this.dt.DT1 = inRange(fromDays(dnum(this.dt.DT2) - this.dt.DBD)); } },
        { k: 'DT2', label: 'DT2', kind: 'date', get: () => this.dt.DT2, set: (d) => { this.dt.DT2 = d; }, cpt: () => { if (!this.dt.act) err(5); this.dt.DT2 = inRange(fromDays(dnum(this.dt.DT1) + this.dt.DBD)); } },
        num(() => this.dt, 'DBD', 'DBD', { cpt: () => (this.dt.DBD = dbd()) }),
        { k: 'dc', kind: 'setting', label: '', show: () => (this.dt.act ? 'ACT' : '360'), options: true, cycle: () => { this.dt.act = !this.dt.act; } },
      ], { clear: () => { Object.assign(this.dt, { DT1: [1990, 12, 31], DT2: [1990, 12, 31], DBD: 0 }); } });
      // Profit margin
      const pm = () => this.pm;
      D.profit = Object.assign(() => [
        num(pm, 'CST', 'CST', { cpt: () => (this.pm.CST = r13(this.pm.SEL * (1 - this.pm.MAR / 100))) }),
        num(pm, 'SEL', 'SEL', { cpt: () => { if (this.pm.MAR === 100) err(1); return (this.pm.SEL = r13(this.pm.CST / (1 - this.pm.MAR / 100))); } }),
        num(pm, 'MAR', 'MAR', { cpt: () => { if (this.pm.SEL === 0) err(1); return (this.pm.MAR = r13(((this.pm.SEL - this.pm.CST) / this.pm.SEL) * 100)); } }),
      ], { clear: () => { Object.assign(this.pm, { CST: 0, SEL: 0, MAR: 0 }); } });
      // Breakeven
      const be = () => this.be;
      D.brkevn = Object.assign(() => {
        const b = this.be;
        return [
          num(be, 'FC', 'FC', { cpt: () => (b.FC = r13(b.P * b.Q - b.VC * b.Q - b.PFT)) }),
          num(be, 'VC', 'VC', { cpt: () => { if (b.Q === 0) err(1); return (b.VC = r13((b.P * b.Q - b.FC - b.PFT) / b.Q)); } }),
          num(be, 'P', 'P', { cpt: () => { if (b.Q === 0) err(1); return (b.P = r13((b.PFT + b.FC + b.VC * b.Q) / b.Q)); } }),
          num(be, 'PFT', 'PFT', { cpt: () => (b.PFT = r13(b.P * b.Q - (b.FC + b.VC * b.Q))) }),
          num(be, 'Q', 'Q', { cpt: () => { if (b.P === b.VC) err(1); return (b.Q = r13((b.FC + b.PFT) / (b.P - b.VC))); } }),
        ];
      }, { clear: () => { Object.assign(this.be, { FC: 0, VC: 0, P: 0, PFT: 0, Q: 0 }); } });
      // Memory
      D.mem = Object.assign(() => this.mem.map((_, j) => ({ k: 'M' + j, label: 'M' + j, kind: 'num', get: () => this.mem[j], set: (x) => { this.mem[j] = x; } })),
        { clear: () => { this.mem = Array(10).fill(0); } });
      // Formats
      const f = this.fmt;
      D.format = Object.assign(() => [
        { k: 'DEC', label: 'DEC', kind: 'num', get: () => f.dec, set: (x) => { outRange(!Number.isInteger(x) || x < 0 || x > 9); f.dec = x; } },
        { k: 'ang', kind: 'setting', label: '', show: () => (f.rad ? 'RAD' : 'DEG'), options: true, cycle: () => { f.rad = !f.rad; } },
        { k: 'dt', kind: 'setting', label: '', show: () => (f.eurDate ? 'Eur' : 'US'), options: true, cycle: () => { f.eurDate = !f.eurDate; } },
        { k: 'sep', kind: 'setting', label: '', show: () => (f.eurSep ? '1.000,00' : '1,000.00'), options: true, cycle: () => { f.eurSep = !f.eurSep; } },
        { k: 'calc', kind: 'setting', label: '', show: () => (f.aos ? 'AOS' : 'Chn'), options: true, cycle: () => { f.aos = !f.aos; } },
      ], { clear: () => { Object.assign(f, { dec: 2, rad: false, eurDate: false, eurSep: false, aos: false }); } });
      for (const k of Object.keys(D)) { const fn = D[k]; D[k] = Object.assign(() => fn.call(self), { clear: fn.clear }); }
      this._defs = D;
      return D;
    }

    // ================================================================ render
    render() {
      const c = this.contrast;
      this.scr.style.setProperty('--ba-ink', String(c < 0 ? 0.88 + c * 0.13 : 0.88 + c * 0.03));
      this.scr.classList.toggle('off', !this.on);
      if (!this.on) { this.ind.innerHTML = ''; this.main.innerHTML = ''; this.lbl = ''; this.shown = ''; return; }
      const f = this.fmt;
      let lbl = '', mark = '', val = '', sign = false;
      const flags = { '2nd': this.second, INV: this.inv, HYP: this.hyp, COMPUTE: false, ENTER: false, SET: false, '↑': false, '↓': false, DEL: false, INS: false, BGN: this.tvm.bgn, RAD: f.rad };
      // '↑'/'↓' share one spot on the LCD; they're joined when rendered.
      const numText = (x) => fmtNum(x, f);
      const entryText = () => {
        const e = this.entry === '' ? '0' : this.entry;
        return localize(e, f);
      };
      if (this.error) val = 'Error ' + this.error;
      else if (this.rst) { lbl = 'RST'; val = this.rst === 'ask' ? '?' : numText(0); flags.ENTER = this.rst === 'ask'; }
      else if (this.ws) {
        const v = this.cv();
        flags['↑'] = flags['↓'] = true;
        const editing = this.entry !== null || this.frames.some((fr) => fr.length) || this.lastOp;
        if (v.kind === 'setting') {
          flags.SET = true;
          if (v.num) { lbl = v.label; flags.ENTER = true; val = editing ? (this.entry !== null ? entryText() : numText(this.x)) : numText(v.get()); }
          else val = v.show();
        } else {
          lbl = v.label;
          if (v.kind === 'date') {
            flags.ENTER = !!v.set;
            flags.COMPUTE = !!v.cpt;
            if (this.entry !== null) val = entryText();
            else { const d = v.get(); val = (this.marks[this.mk(v)] === 'c' ? WEEK[new Date(dnum(d) * 864e5).getUTCDay()] + ' ' : '') + fmtDate(d, f); }
          } else {
            flags.ENTER = !!v.set;
            flags.COMPUTE = !!v.cpt && v.kind !== 'auto';
            val = this.entry !== null ? entryText() : numText(this.x);
          }
          if (!editing) {
            const m = this.marks[this.mk(v)];
            mark = m === 'c' ? '*' : m === 'e' ? '▪' : '';
            if (v.kind !== 'compute' || m) lbl += '=';
          }
        }
        if ((this.ws.id === 'cf' || this.ws.id === 'data') && v.del) { flags.DEL = true; flags.INS = !!v.ins; }
      } else {
        flags.COMPUTE = this.cpt;
        if (this.label && this.entry === null && !this.lastOp) { lbl = this.label.t + '='; mark = this.label.m === '*' ? '*' : ''; }
        val = this.entry !== null ? entryText() : numText(this.x);
      }
      if (val.startsWith('-')) { sign = true; val = val.slice(1); }
      const ind = (k, on) => `<span class="${on ? 'on' : ''}">${k}</span>`;
      this.ind.innerHTML = ['2nd', 'INV', 'HYP', 'COMPUTE', 'ENTER', 'SET'].map((k) => ind(k, flags[k])).join('')
        + `<span class="ud"><span class="${flags['↑'] ? 'on' : ''}">↑</span><span class="${flags['↓'] ? 'on' : ''}">↓</span></span>`
        + ['DEL', 'INS', 'BGN', 'RAD'].map((k) => ind(k, flags[k])).join('')
        + `<span class="mk on">${mark}</span>`;
      // Numbers use seven-segment digits; words (settings, Error, dates with weekdays) use fourteen-segment letters.
      const numeric = /^[0-9.,\s]+$/.test(val);
      if (numeric) { // the LCD always lights the decimal point, even after whole numbers ("1,234,567,890.")
        const dp = f.eurSep ? ',' : '.', [mant, ...exp] = val.split(' ');
        if (!mant.includes(dp)) val = [mant + dp, ...exp].join(' ');
      }
      const digits = numeric ? val.replace(/,/g, '<span class="sep">,</span>') : val;
      this.main.innerHTML = `<span class="ba2-lbl">${lbl.replace('=', '<span class="eq">=</span>')}</span>`
        + `<span class="ba2-val${numeric ? '' : ' txt'}"><span class="ba2-neg">${sign ? '-' : ''}</span>${digits}</span>`;
      // Long values with a label: shrink the digits just enough to fit the screen.
      const ve = this.main.querySelector('.ba2-val');
      const base = parseFloat(getComputedStyle(ve).fontSize) || 30;
      for (let px = base; px > 14 && this.main.scrollWidth > this.main.clientWidth; px--) ve.style.fontSize = px - 1 + 'px';
      this.lbl = lbl;
      this.shown = (sign ? '-' : '') + val;
    }
  }

  App.calc.BA2Pro = BA2Pro;
  App.calc.ba2proInternals = { fmtNum, tvmSolve, npvAt, payback, roundTo };
})();
