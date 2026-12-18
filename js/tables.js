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

  // Built-in reference types that exams can use without uploading anything.
  const BUILTIN = {
    'normal-table': { name: 'Standard normal table', html: normalTableHtml },
  };

  return { normCdf, normalTableHtml, BUILTIN };
})();
