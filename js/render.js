// Markdown + LaTeX rendering.
// Math: $...$ or \(...\) inline, $$...$$ or \[...\] display.
// A literal dollar sign (currency) must be written as \$  e.g. "a deductible of \$500".
window.App = window.App || {};

(function () {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  marked.setOptions({ gfm: true, breaks: false });

  App.renderMd = function (src, inline) {
    if (src == null || src === '') return '';
    const math = [];
    const keep = (tex, display) => { math.push({ tex, display }); return '@@MATH' + (math.length - 1) + '@@'; };

    let s = String(src).replace(/\\\$/g, '@@DOLLAR@@');
    s = s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (m, a, b) => keep(a != null ? a : b, true));
    s = s.replace(/\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g, (m, a, b) => keep(a != null ? a : b, false));

    let out = inline ? marked.parseInline(s) : marked.parse(s);
    // In short inline text (answer choices) a line break is always intentional, e.g. one region per line.
    if (inline) out = out.replace(/\n/g, '<br>');
    out = out.replace(/@@MATH(\d+)@@/g, (m, i) => {
      const it = math[+i];
      const tex = it.tex.replace(/@@DOLLAR@@/g, '\\$');
      try { return katex.renderToString(tex, { displayMode: it.display, throwOnError: false }); }
      catch (e) { return '<code>' + esc(tex) + '</code>'; }
    });
    return out.replace(/@@DOLLAR@@/g, () => '$');
  };

  App.plainText = function (src, max) {
    const t = String(src || '').replace(/\$\$?|\\[()[\]]/g, '').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
    return max && t.length > max ? t.slice(0, max) + '…' : t;
  };
})();
