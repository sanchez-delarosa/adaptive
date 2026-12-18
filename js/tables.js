// Built-in reference tables, computed rather than copied, so values are exact.
window.App = window.App || {};

App.tables = (function () {
  // Standard normal CDF, double precision (Hart 1968, as given by West 2005).
  function normCdf(x) {
    const a = Math.abs(x);
    let c;
    if (a > 37) c = 0;
    else {
      const e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        let b = 3.52624965998911e-2 * a + 0.700383064443688;
        b = b * a + 6.37396220353165;
        b = b * a + 33.912866078383;
        b = b * a + 112.079291497871;
        b = b * a + 221.213596169931;
        b = b * a + 220.206867912376;
        c = e * b;
        b = 8.83883476483184e-2 * a + 1.75566716318264;
        b = b * a + 16.064177579207;
        b = b * a + 86.7807322029461;
        b = b * a + 296.564248779674;
        b = b * a + 637.333633378831;
        b = b * a + 793.826512519948;
        b = b * a + 440.413735824752;
        c = c / b;
      } else {
        let b = a + 0.65;
        b = a + 4 / b; b = a + 3 / b; b = a + 2 / b; b = a + 1 / b;
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  }

  function normalTableHtml() {
    const cols = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    let rows = '';
    for (let r = 0; r <= 34; r++) {
      const z0 = r / 10;
      rows += `<tr><th>${z0.toFixed(1)}</th>` + cols.map((c) => `<td>${normCdf(z0 + c / 100).toFixed(4)}</td>`).join('') + '</tr>';
    }
    const pct = [[0.8, 0.842], [0.85, 1.036], [0.9, 1.282], [0.95, 1.645], [0.975, 1.96], [0.99, 2.326], [0.995, 2.576]];
    return `
      <div class="reftable">
        <h4>Standard normal distribution</h4>
        <p class="muted small">Entries are Φ(z) = Pr(Z &lt; z). The row gives z to one decimal, the column gives the second decimal.
        For negative z use Φ(−z) = 1 − Φ(z).</p>
        <table class="ztable"><thead><tr><th>z</th>${cols.map((c) => `<th>0.0${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
        <h4>Selected percentiles</h4>
        <table class="ztable small-t"><thead><tr><th>Pr(Z &lt; z)</th>${pct.map((p) => `<th>${p[0].toFixed(3)}</th>`).join('')}</tr></thead>
        <tbody><tr><th>z</th>${pct.map((p) => `<td>${p[1].toFixed(3)}</td>`).join('')}</tr></tbody></table>
      </div>`;
  }

  // ---- Student's t and chi-square (via regularized incomplete beta / gamma) ----
  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1;
    let a = LANCZOS[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  const TINY = 1e-300;
  function betacf(a, b, x) { // continued fraction for the incomplete beta function
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - (qab * x) / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 500; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }
  function betaReg(a, b, x) { // I_x(a, b)
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
  }
  function gammaRegLower(a, x) { // P(a, x)
    if (x <= 0) return 0;
    const front = Math.exp(-x + a * Math.log(x) - lgamma(a));
    if (x < a + 1) {
      let sum = 1 / a, del = sum, ap = a;
      for (let n = 0; n < 2000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
      return sum * front;
    }
    let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d;
    for (let i = 1; i < 2000; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
      c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return 1 - front * h;
  }
  const tUpper = (t, df) => (t <= 0 ? 1 - tUpper(-t, df) : 0.5 * betaReg(df / 2, 0.5, df / (df + t * t)));
  const chiUpper = (x, df) => 1 - gammaRegLower(df / 2, x / 2);
  // Solve upperTail(x) = p for x by bisection (upperTail is decreasing in x).
  function quantile(upperTail, p, hi) {
    let lo = 0;
    while (upperTail(hi) > p) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (upperTail(mid) > p) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const tQuantile = (p, df) => (df === Infinity ? quantile((z) => 1 - normCdf(z), p, 10) : quantile((t) => tUpper(t, df), p, 50));
  const chiQuantile = (p, df) => quantile((x) => chiUpper(x, df), p, df + 50);

  function tTableHtml() {
    const ps = [0.1, 0.05, 0.025, 0.01, 0.005];
    const dfs = [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 60, 120, Infinity];
    const rows = dfs.map((df) => `<tr><th>${df === Infinity ? '∞' : df}</th>${ps.map((p) => `<td>${tQuantile(p, df).toFixed(3)}</td>`).join('')}</tr>`).join('');
    return `
      <div class="reftable">
        <h4>Student's t distribution</h4>
        <p class="muted small">Entries are t such that Pr(T &gt; t) = the column probability, for the given degrees of freedom (df).
        For two-sided intervals, use the column for half the total tail probability.</p>
        <table class="ztable"><thead><tr><th>df</th>${ps.map((p) => `<th>${p}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      </div>`;
  }

  function chiSquareTableHtml() {
    const ps = [0.995, 0.99, 0.975, 0.95, 0.9, 0.1, 0.05, 0.025, 0.01, 0.005];
    const dfs = [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 50, 60, 70, 80, 90, 100];
    const fmt = (x) => (x < 0.01 ? x.toFixed(5) : x < 1 ? x.toFixed(4) : x.toFixed(3));
    const rows = dfs.map((df) => `<tr><th>${df}</th>${ps.map((p) => `<td>${fmt(chiQuantile(p, df))}</td>`).join('')}</tr>`).join('');
    return `
      <div class="reftable">
        <h4>Chi-square distribution</h4>
        <p class="muted small">Entries are x such that Pr(χ² &gt; x) = the column probability, for the given degrees of freedom (df).</p>
        <table class="ztable"><thead><tr><th>df</th>${ps.map((p) => `<th>${p}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      </div>`;
  }

  const memo = (fn) => { let v; return () => (v === undefined ? (v = fn()) : v); };

  // Built-in reference types that exams can use without uploading anything.
  const BUILTIN = {
    'normal-table': { name: 'Standard normal table', html: memo(normalTableHtml) },
    't-table': { name: "Student's t table", html: memo(tTableHtml) },
    'chi-square-table': { name: 'Chi-square table', html: memo(chiSquareTableHtml) },
  };

  return { normCdf, tUpper, chiUpper, tQuantile, chiQuantile, normalTableHtml, tTableHtml, chiSquareTableHtml, BUILTIN };
})();
