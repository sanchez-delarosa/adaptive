// User interface (Preact + htm, no build step).
(function () {
  const { html, render, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } = htmPreact;
  const E = App.engine;
  const db = App.db;
  const L = E.LETTERS;

  // ---- small helpers ------------------------------------------------------
  const fmtPct = (x) => (Math.round(x * 10) / 10).toFixed(1) + '%';
  const fmtDate = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtDur = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  };
  const sign = (x) => (x > 0 ? '+' : '') + x.toFixed(2);
  const topicName = (exam, id) => (exam.topics.find((t) => t.id === id) || { name: id }).name;
  const go = (h) => { location.hash = h; };

  function download(name, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function Md({ src, inline, cls }) {
    const h = { __html: App.renderMd(src, !!inline) };
    return inline
      ? html`<span class=${'md ' + (cls || '')} dangerouslySetInnerHTML=${h}></span>`
      : html`<div class=${'md ' + (cls || '')} dangerouslySetInnerHTML=${h}></div>`;
  }

  function useHash() {
    const [h, setH] = useState(location.hash || '#/');
    useEffect(() => {
      const f = () => { setH(location.hash || '#/'); window.scrollTo(0, 0); };
      addEventListener('hashchange', f);
      return () => removeEventListener('hashchange', f);
    }, []);
    return h;
  }
  function parseHash(h) {
    const raw = h.replace(/^#/, '');
    const [p, q = ''] = raw.split('?');
    return [p || '/', Object.fromEntries(new URLSearchParams(q))];
  }

  // ---- data loading -------------------------------------------------------
  async function ensureBuiltins() {
    for (const ex of App.builtinExams) {
      const have = await db.get('exams', ex.id);
      if (!have) await db.put('exams', ex);
      else if (have.references === undefined && ex.references) await db.put('exams', { ...have, references: ex.references });
    }
  }
  async function loadAll() {
    await db.migrateLegacy();
    await ensureBuiltins();
    const exams = (await db.getAll('exams')).sort((a, b) => a.id.localeCompare(b.id));
    let examId = (await db.get('kv', 'currentExam'))?.value;
    if (!exams.find((e) => e.id === examId)) examId = exams[0].id;
    const settings = Object.assign({}, E.DEFAULT_SETTINGS, (await db.get('kv', 'settings'))?.value);
    const [qs, ss, as] = await Promise.all([db.getAll('questions'), db.getAll('sessions'), db.getAll('attempts')]);
    const profile = (await db.get('kv', 'profile:' + examId))?.value || { level: settings.startLevel, ability: settings.startLevel };
    return {
      exams, examId, exam: exams.find((e) => e.id === examId), settings, profile,
      questions: qs.filter((q) => q.examId === examId).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
      sessions: ss.filter((s) => s.examId === examId).sort((a, b) => b.startedAt - a.startedAt),
      attempts: as.filter((a) => a.examId === examId),
    };
  }

  // ---- shell --------------------------------------------------------------
  function Root() {
    const [st, setSt] = useState(null);
    const [err, setErr] = useState(null);
    const hash = useHash();
    const reload = useCallback(async () => {
      try { setSt(await loadAll()); } catch (e) { console.error(e); setErr(String(e && e.message || e)); }
    }, []);
    useEffect(() => { reload(); }, []);

    const [navOpen, setNavOpen] = useState(() => window.innerWidth >= 992);
    // During an exam or quiz the sidebar is a closed-by-default overlay, so the question keeps the full width.
    const [sessNav, setSessNav] = useState(false);
    useEffect(() => setSessNav(false), [hash]);
    const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
    const toggleTheme = () => {
      const t = theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = t;
      localStorage.setItem('adaptive.theme', t);
      setTheme(t);
    };
    const [calcOpen, setCalcOpen] = useState(() => localStorage.getItem('adaptive.calc.open') === '1');
    const [calcModel, setCalcModel] = useState(() => (CALC_MODELS[localStorage.getItem('adaptive.calc.model')] ? localStorage.getItem('adaptive.calc.model') : 'ti30xs'));
    const setOpen = (o) => { localStorage.setItem('adaptive.calc.open', o ? '1' : '0'); setCalcOpen(o); };
    const toggleCalc = () => setOpen(!calcOpen);
    // Each top-bar calculator button opens its calculator, switches to it, or closes it if it's already showing.
    const openCalc = (m) => {
      if (calcOpen && calcModel === m) return setOpen(false);
      localStorage.setItem('adaptive.calc.model', m);
      setCalcModel(m);
      setOpen(true);
    };

    if (err) return html`<main class="page-body"><div class="card error">Something went wrong: ${err}</div></main>`;
    if (!st) return html`<main class="page-body"><p>Loading…</p></main>`;

    const [path, query] = parseHash(hash);
    const parts = path.split('/').filter(Boolean);
    const inSession = parts[0] === 'session' || parts[0] === 'grade';
    const closeOnMobile = () => { if (window.innerWidth < 992) setNavOpen(false); };
    let page;
    if (parts[0] === 'session') page = html`<${Runner} key=${parts[1]} st=${st} id=${parts[1]} reload=${reload} calcOpen=${calcOpen} onCalc=${toggleCalc} />`;
    else if (parts[0] === 'results') page = html`<${Results} key=${parts[1]} st=${st} id=${parts[1]} />`;
    else if (parts[0] === 'grade') page = html`<${Grader} key=${parts[1]} st=${st} id=${parts[1]} reload=${reload} />`;
    else if (parts[0] === 'exam') page = html`<${ExamSetup} st=${st} reload=${reload} />`;
    else if (parts[0] === 'quiz') page = html`<${QuizSetup} st=${st} reload=${reload} query=${query} />`;
    else if (parts[0] === 'bank' && parts[1] === 'edit') page = html`<${Editor} key=${parts[2]} st=${st} id=${parts[2]} reload=${reload} />`;
    else if (parts[0] === 'bank') page = html`<${Bank} st=${st} reload=${reload} />`;
    else if (parts[0] === 'settings') page = html`<${Settings} st=${st} reload=${reload} />`;
    else page = html`<${Dashboard} st=${st} />`;

    const meta = pageMeta(parts, st);
    const open = inSession ? sessNav : navOpen;
    const toggleNav = () => (inSession ? setSessNav(!sessNav) : setNavOpen(!navOpen));
    const closeNav = () => (inSession ? setSessNav(false) : setNavOpen(false));

    return html`
      <${Topbar} st=${st} reload=${reload} locked=${inSession} withNav=${!inSession && navOpen} onToggle=${toggleNav} calc=${calcOpen && calcModel} onCalc=${openCalc} theme=${theme} onTheme=${toggleTheme} />
      ${calcOpen && html`<${CalcPanel} model=${calcModel} onClose=${toggleCalc} />`}
      <div class=${'layout' + (open ? ' nav-open' : '') + (inSession ? ' nav-overlay' : '')}>
        <${Sidenav} st=${st} current=${parts[0] || ''} onNavigate=${inSession ? closeNav : closeOnMobile} />
        ${open && html`<div class="nav-scrim" onClick=${closeNav}></div>`}
        <div class="layout-content">
          <${PageHeader} ...${meta} />
          <main class=${'page-body' + (meta.compact ? ' compact' : '')}>${!inSession && html`<${AutoSaveBanner} />`}${page}</main>
          <footer class="footer"><span>Adaptive · personal practice for actuarial exams</span><span>Your data stays in this browser</span></footer>
        </div>
      </div>`;
  }

  // ---- layout: top bar, side navigation, page header ----------------------
  function Brand() {
    return html`<a class="brand" href="#/">
      <svg class="brand-mark" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
        <rect x="0" y="0" width="28" height="28" rx="8" fill="#6c5ce7" />
        <rect x="6" y="15" width="4" height="7" rx="1.5" fill="#fff" opacity=".7" />
        <rect x="12" y="11" width="4" height="11" rx="1.5" fill="#fff" opacity=".85" />
        <rect x="18" y="6" width="4" height="16" rx="1.5" fill="#fff" />
      </svg>
      Adaptive
    </a>`;
  }

  // The header sits beside the sidebar; the logo lives in the sidebar, or here when the sidebar is hidden.
  function Topbar({ st, reload, locked, withNav, onToggle, calc, onCalc, theme, onTheme }) {
    async function switchExam(e) {
      await db.put('kv', { key: 'currentExam', value: e.target.value });
      go('#/');
      await reload();
    }
    return html`
      <nav class=${'topnav' + (withNav ? ' with-nav' : '')}>
        <button class="icon-btn" onClick=${onToggle} title="Toggle menu" aria-label="Toggle menu"><${Icon} name="menu" size=${20} /></button>
        <span class="topnav-brand"><${Brand} /></span>
        <div class="spacer"></div>
        <div class="calc-btns">
          ${Object.entries(CALC_MODELS).map(([id, m]) => html`
            <button class=${'calc-btn' + (calc === id ? ' on' : '')} onClick=${() => onCalc(id)} title=${(calc === id ? 'Close the ' : 'Open the ') + m.name + ' calculator'} aria-pressed=${calc === id}>
              <${Icon} name="calc" size=${17} /><span>${m.short}</span>
            </button>`)}
        </div>
        <button class="icon-btn theme-btn" onClick=${onTheme} title=${theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'} aria-label="Toggle theme">
          <${Icon} name=${theme === 'dark' ? 'sun' : 'moon'} size=${19} />
        </button>
        <label class="exam-picker">
          <${Icon} name="layers" size=${16} />
          <select value=${st.examId} onChange=${switchExam} disabled=${locked} title="Exam">
            ${st.exams.map((e) => html`<option value=${e.id}>${e.name}</option>`)}
          </select>
        </label>
      </nav>`;
  }

  function Sidenav({ st, current, onNavigate }) {
    const item = (href, icon, label, key) => html`
      <a href=${href} class=${'side-link' + (current === key ? ' active' : '')} onClick=${onNavigate}>
        <span class="side-icon"><${Icon} name=${icon} size=${19} /></span>${label}
      </a>`;
    const n = st.questions.length;
    return html`
      <aside class="sidenav">
        <div class="side-brand"><${Brand} /></div>
        <div class="side-menu">
          <div class="side-heading">Core</div>
          ${item('#/', 'activity', 'Dashboard', '')}
          <div class="side-heading">Practice</div>
          ${item('#/exam', 'clipboard', 'Exam', 'exam')}
          ${item('#/quiz', 'zap', 'Quiz', 'quiz')}
          <div class="side-heading">Manage</div>
          ${item('#/bank', 'database', 'Questions', 'bank')}
          ${item('#/settings', 'settings', 'Settings', 'settings')}
        </div>
        <div class="side-footer">
          <span class="side-avatar">${st.exam.id.slice(0, 4)}</span>
          <div class="side-footer-text">
            <div class="side-footer-sub">Studying</div>
            <div class="side-footer-title">${st.exam.name}</div>
            <div class="side-footer-sub">${n} question${n === 1 ? '' : 's'} · level ${st.profile.level.toFixed(2)}</div>
          </div>
        </div>
      </aside>`;
  }

  function pageMeta(parts, st) {
    const { exam, profile, questions } = st;
    switch (parts[0]) {
      case 'session': {
        const s = st.sessions.find((x) => x.id === parts[1]);
        const isExam = s && s.kind === 'exam';
        return { icon: isExam ? 'clipboard' : 'zap', title: isExam ? (s.custom ? 'Custom exam' : 'Exam in progress') : 'Quiz', subtitle: exam.name, compact: true };
      }
      case 'results': return { icon: 'check-circle', title: 'Results', subtitle: 'Review every question and its solution' };
      case 'grade': return { icon: 'edit', title: 'Self-grade', subtitle: `${exam.name} · compare your answers with the model solutions`, compact: true };
      case 'exam': return { icon: 'clipboard', title: 'Practice exam', subtitle: 'Timed, adaptive exams that move your level' };
      case 'quiz': return { icon: 'zap', title: 'Quiz', subtitle: 'Untimed practice with instant feedback' };
      case 'bank':
        if (parts[1] === 'edit') return { icon: 'edit', title: parts[2] === 'new' ? 'New question' : 'Edit question', subtitle: 'Markdown and LaTeX, with a live preview' };
        return { icon: 'database', title: 'Questions', subtitle: `${questions.length} questions for ${exam.name}` };
      case 'settings': return { icon: 'settings', title: 'Settings', subtitle: 'Engine, exams, reference material and your data' };
      default: return {
        icon: 'activity', title: 'Dashboard', subtitle: `${exam.name} overview`,
        aside: questions.length ? html`<div class="header-pill"><${Icon} name="target" size=${16} /> Next exam at difficulty ${profile.level.toFixed(1)}</div>` : null,
      };
    }
  }

  // Page title on the left; a breadcrumb (or a small summary pill) on the right.
  function PageHeader({ title, subtitle, aside, compact }) {
    return html`
      <header class=${'page-header' + (compact ? ' compact' : '')}>
        <div class="page-header-inner">
          <div>
            <h1 class="page-header-title">${title}</h1>
            ${subtitle && html`<div class="page-header-subtitle">${subtitle}</div>`}
          </div>
          ${aside || html`<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><span class="sep">/</span><span>${title}</span></nav>`}
        </div>
      </header>`;
  }

  // ---- icons (24x24 line icons, drawn for this app) ------------------------
  const ICONS = {
    target: html`<circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" />`,
    trend: html`<polyline points="3,17 9,11 13,15 21,7" /><polyline points="15,7 21,7 21,13" />`,
    book: html`<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />`,
    play: html`<circle cx="12" cy="12" r="10" /><polygon points="10,8 16,12 10,16" />`,
    chart: html`<line x1="5" y1="20" x2="5" y2="12" /><line x1="12" y1="20" x2="12" y2="6" /><line x1="19" y1="20" x2="19" y2="10" />`,
    history: html`<polyline points="3,4 3,9 8,9" /><path d="M3.5 9A9 9 0 1 1 3 12" /><polyline points="12,7 12,12 15,14" />`,
    activity: html`<polyline points="22,12 18,12 15,21 9,3 6,12 2,12" />`,
    clipboard: html`<rect x="5" y="4" width="14" height="18" rx="2" /><rect x="9" y="2" width="6" height="4" rx="1" /><line x1="9" y1="12" x2="15" y2="12" /><line x1="9" y1="16" x2="13" y2="16" />`,
    zap: html`<polygon points="13,2 4,14 11,14 10,22 20,9 13,9" />`,
    database: html`<ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />`,
    settings: html`<circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />`,
    menu: html`<line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" />`,
    edit: html`<path d="M4 20h4L19 9l-4-4L4 16z" /><line x1="13" y1="7" x2="17" y2="11" />`,
    'check-circle': html`<circle cx="12" cy="12" r="10" /><polyline points="8,12 11,15 16,9" />`,
    layers: html`<polygon points="12,3 22,8 12,13 2,8" /><polyline points="2,13 12,18 22,13" />`,
    award: html`<circle cx="12" cy="9" r="6" /><polyline points="8.5,14 7,22 12,19 17,22 15.5,14" />`,
    arrow: html`<line x1="5" y1="12" x2="19" y2="12" /><polyline points="13,6 19,12 13,18" />`,
    moon: html`<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />`,
    sun: html`<circle cx="12" cy="12" r="4.5" /><path d="M12 1.5v2.5M12 20v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M1.5 12H4M20 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8" />`,
    calc: html`<rect x="5" y="2" width="14" height="20" rx="2" /><rect x="8" y="5" width="8" height="4" rx="1" /><line x1="9" y1="13" x2="9" y2="13.01" /><line x1="12" y1="13" x2="12" y2="13.01" /><line x1="15" y1="13" x2="15" y2="13.01" /><line x1="9" y1="17" x2="9" y2="17.01" /><line x1="12" y1="17" x2="12" y2="17.01" /><line x1="15" y1="17" x2="15" y2="17.01" />`,
  };
  function Icon({ name, size = 24 }) {
    return html`<svg class="icon" viewBox="0 0 24 24" width=${size} height=${size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  }

  function Card({ title, icon, children, cls }) {
    return html`<div class=${'card has-header ' + (cls || '')}>
      <div class="card-header">${icon && html`<${Icon} name=${icon} size=${16} />`}${title}</div>
      <div class="card-body">${children}</div>
    </div>`;
  }

  // ---- dashboard ----------------------------------------------------------

  function Ring({ value }) {
    const r = 52, c = 2 * Math.PI * r, frac = Math.max(0, Math.min(1, value / 10));
    return html`<svg class="ring" viewBox="0 0 120 120" width="150" height="150">
      <circle cx="60" cy="60" r=${r} class="ring-bg" />
      <circle cx="60" cy="60" r=${r} class="ring-fg" stroke-dasharray=${c} stroke-dashoffset=${c * (1 - frac)} transform="rotate(-90 60 60)" />
      <text x="60" y="69" text-anchor="middle" class="ring-text">${value.toFixed(2)}</text>
    </svg>`;
  }

  function LevelChart({ sessions }) {
    const pts = sessions.filter((s) => s.counted).sort((a, b) => a.finishedAt - b.finishedAt);
    if (!pts.length) return html`<p class="muted">Your level history appears here after your first full exam.</p>`;
    const vals = [pts[0].levelBefore, ...pts.map((s) => s.levelAfter)];
    const W = 640, H = 200, P = 30;
    const x = (i) => P + (vals.length === 1 ? 0 : (i * (W - 2 * P)) / (vals.length - 1));
    const y = (v) => H - P - (v / 10) * (H - 2 * P);
    return html`<svg viewBox=${`0 0 ${W} ${H}`} class="chart">
      ${[0, 2, 4, 6, 8, 10].map((v) => html`<g><line x1=${P} x2=${W - P} y1=${y(v)} y2=${y(v)} class="grid" /><text x=${P - 8} y=${y(v) + 4} text-anchor="end" class="axis">${v}</text></g>`)}
      <polyline points=${vals.map((v, i) => x(i) + ',' + y(v)).join(' ')} class="line" />
      ${vals.map((v, i) => html`<circle cx=${x(i)} cy=${y(v)} r="4" class="dot"><title>${i === 0 ? 'Start' : 'Exam ' + i}: ${v.toFixed(2)}</title></circle>`)}
    </svg>`;
  }

  function HistoryTable({ sessions }) {
    if (!sessions.length) return html`<p class="muted">No exams yet.</p>`;
    return html`<table class="tbl">
      <thead><tr><th>Date</th><th>Difficulty</th><th>Score</th><th>Level</th><th></th></tr></thead>
      <tbody>${sessions.map((s) => html`<tr>
        <td>${fmtDate(s.finishedAt)}${s.custom ? html` <span class="tag">custom</span>` : ''}</td>
        <td>${s.actualDifficulty.toFixed(1)}</td>
        <td>${fmtPct(s.scorePct)} <span class="muted">(${fmtNum(s.correct)}/${s.total})</span></td>
        <td>${s.counted
          ? html`${s.levelAfter.toFixed(2)} <span class=${s.levelDelta > 0 ? 'up' : s.levelDelta < 0 ? 'down' : 'muted'}>(${sign(s.levelDelta)})</span>`
          : html`<span class="muted" title=${s.notCountedReason || ''}>N/A</span>`}</td>
        <td><a href=${'#/results/' + s.id}>Review</a></td>
      </tr>`)}</tbody></table>`;
  }

  function Dashboard({ st }) {
    const { exam, profile, sessions, questions, attempts } = st;
    const m = useMemo(() => E.mastery({ exam, questions, attempts }), [st]);
    const active = sessions.find((s) => s.status === 'active' || s.status === 'grading');
    const activeHref = active && (active.status === 'grading' ? '#/grade/' : '#/session/') + active.id;
    const activeLabel = active && (active.status === 'grading' ? 'Finish grading' : 'Resume ' + (active.kind === 'exam' ? 'exam' : 'quiz'));
    const exams = sessions.filter((s) => s.kind === 'exam' && s.status === 'done');
    const weakest = m.topics.filter((t) => t.pool && t.seen).sort((a, b) => a.score - b.score)[0];
    const answered = attempts.filter((a) => a.answer).length;

    if (!questions.length) return html`
      <div class="card welcome">
        <div class="welcome-body">
          <div>
            <h2 class="welcome-title">Bring your questions, practice adaptively</h2>
            <p>There are no questions for <strong>${exam.name}</strong> yet. This app doesn't include any: import a question file (to try it out, use <code>data/example-p.json</code> from the project) or write questions yourself.</p>
            <div class="row gap"><a class="btn primary" href="#/bank">Import questions</a><a class="btn outline" href="#/bank/edit/new">Write a question</a></div>
            <p class="muted small">Your questions and results are stored only in this browser. See CONVERTING.md for turning PDFs into question files.</p>
          </div>
        </div>
      </div>`;

    const counted = exams.filter((s) => s.counted);
    const last = counted[0];
    const barColor = (score) => (score >= 80 ? 'success' : score >= 60 ? 'primary' : score >= 40 ? 'warning' : 'danger');

    const stat = (color, icon, label, value, href, linkText) => html`
      <div class=${'stat-card ' + color}>
        <div class="stat-body">
          <span class="stat-icon"><${Icon} name=${icon} size=${22} /></span>
          <div>
            <div class="stat-label">${label}</div>
            <div class="stat-value">${value}</div>
          </div>
        </div>
        <a class="stat-footer" href=${href}>${linkText}<${Icon} name="arrow" size=${14} /></a>
      </div>`;

    return html`
      <div class="card welcome">
        <div class="welcome-body">
          <div>
            <h2 class="welcome-title">Your level is ${profile.level.toFixed(2)}</h2>
            <p>Your next exam is built around difficulty ${profile.level.toFixed(1)}. Score above ${st.settings.high}% to move up and below ${st.settings.low}% to move down${last ? html`; your last exam scored ${fmtPct(last.scorePct)}` : ''}.</p>
            <div class="row gap">
              ${active
                ? html`<a class="btn primary" href=${activeHref}>${activeLabel}</a>`
                : html`<a class="btn primary" href="#/exam">Take an exam</a>`}
              <a class="btn outline" href="#/quiz">Start a quiz</a>
              ${weakest && html`<a class="btn link" href=${'#/quiz?topic=' + weakest.id}>Drill weakest topic: ${weakest.name}</a>`}
            </div>
          </div>
          <div class="welcome-visual"><${Ring} value=${profile.level} /></div>
        </div>
      </div>

      ${active && html`<div class="alert row">
        <${Icon} name="clipboard" size=${18} />
        <div>${active.status === 'grading'
          ? `Your exam from ${fmtDate(active.startedAt)} is waiting for you to grade the written answers.`
          : `You have an unfinished ${active.kind === 'exam' ? 'exam' : 'quiz'} from ${fmtDate(active.startedAt)}.`}</div>
        <div class="spacer"></div><a class="btn primary small" href=${activeHref}>${activeLabel}</a></div>`}

      <div class="stat-grid">
        ${stat('primary', 'award', 'Level', profile.level.toFixed(2), '#/exam', 'Take an exam')}
        ${stat('warning', 'target', 'Mastery', html`${m.overall}<small> / 100</small>`, weakest ? '#/quiz?topic=' + weakest.id : '#/quiz', weakest ? 'Drill weakest topic' : 'Start a quiz')}
        ${stat('success', 'trend', 'Practice rating', profile.ability.toFixed(2), '#/quiz?filter=missed', 'Retry missed questions')}
        ${stat('danger', 'database', 'Question bank', questions.length, '#/bank', 'Manage questions')}
      </div>

      <div class="grid2">
        <${Card} title="Mastery by topic" icon="chart">
          ${m.topics.map((t) => html`<div class="progress-item">
            <div class="progress-head"><span>${t.name}</span><strong>${t.score}</strong></div>
            <div class="progress"><div class=${'progress-bar ' + barColor(t.score)} style=${'width:' + t.score + '%'}></div></div>
            <div class="muted small">${t.seen}/${t.pool} seen · ${t.seen ? Math.round(t.accuracy * 100) + '% weighted accuracy' : 'not started'}</div>
          </div>`)}
        <//>
        <${Card} title="Level history" icon="trend">
          <${LevelChart} sessions=${exams} />
          <div class="chart-foot muted small">${counted.length} counted exam${counted.length === 1 ? '' : 's'} · ${answered} answers recorded</div>
        <//>
      </div>

      <${Card} title="Exam history" icon="history">
        <${HistoryTable} sessions=${exams} />
      <//>`;
  }

  // ---- starting sessions --------------------------------------------------
  async function abandonActive(st) {
    const active = st.sessions.find((s) => s.status === 'active' || s.status === 'grading');
    if (!active) return true;
    const what = active.status === 'grading' ? 'exam waiting to be graded' : active.kind;
    if (!confirm(`You have an unfinished ${what}. Discard it and start a new one?`)) return false;
    await db.del('sessions', active.id);
    return true;
  }

  function ExamSetup({ st, reload }) {
    const { exam, profile, questions, attempts, settings } = st;
    const [custom, setCustom] = useState(false);
    const [target, setTarget] = useState(Math.round(profile.level * 10) / 10);
    const [n, setN] = useState(exam.numQuestions);
    const count = Math.min(custom ? Number(n) || 1 : exam.numQuestions, questions.length);
    const minutes = Math.round((exam.durationMin * count) / exam.numQuestions);

    async function start() {
      if (!questions.length) return alert('Import some questions first.');
      if (!(await abandonActive(st))) return;
      const tgt = custom ? Number(target) : profile.level;
      const g = E.generateExam({ exam, questions, attempts, target: tgt, n: count });
      const durationSec = Math.round((exam.durationMin * 60 * g.questionIds.length) / exam.numQuestions);
      const s = {
        id: E.uid(), examId: exam.id, kind: 'exam', custom, targetLevel: tgt, actualDifficulty: g.actualDifficulty,
        questionIds: g.questionIds, answers: {}, flagged: {}, timeSpent: {},
        startedAt: Date.now(), deadline: Date.now() + durationSec * 1000, durationSec, status: 'active',
      };
      await db.put('sessions', s);
      await reload();
      go('#/session/' + s.id);
    }

    return html`
      <div class="card">
        <h2>Exam options</h2>
        <div class="seg">
          <button class=${!custom ? 'on' : ''} onClick=${() => setCustom(false)}>Adaptive exam (counts toward level)</button>
          <button class=${custom ? 'on' : ''} onClick=${() => setCustom(true)}>Custom exam (doesn't count)</button>
        </div>
        ${!custom ? html`
          <p>${count} questions · ${minutes} minutes · built around your level <strong>${profile.level.toFixed(2)}</strong>, following the ${exam.name} syllabus weights.</p>
          <ul class="rules">
            <li>Score above <strong>${settings.high}%</strong> and your level goes up; below <strong>${settings.low}%</strong> and it goes down. In between, it stays.</li>
            <li>If the generated exam is harder or easier than your level, both thresholds shift by ${settings.diffShift} points per level of difference.</li>
            <li>The level change is ${settings.stepPerPoint} per percentage point beyond the threshold (at most ${settings.maxStep}).</li>
            <li>Leave more than ${settings.blankLimit}% blank and the exam doesn't count.</li>
          </ul>`
        : html`
          <div class="form-grid">
            <label>Target difficulty (0–10)<input type="number" step="0.1" min="0" max="10" value=${target} onInput=${(e) => setTarget(e.target.value)} /></label>
            <label>Number of questions<input type="number" min="1" max=${questions.length} value=${n} onInput=${(e) => setN(e.target.value)} /></label>
          </div>
          <p class="muted">${count} questions · ${minutes} minutes. Custom exams are scored and update question ratings, but don't change your level.</p>`}
        ${questions.length < exam.numQuestions && html`<p class="warn-text">Your bank has only ${questions.length} questions, so the exam will use fewer than ${exam.numQuestions}.</p>`}
        <button class="btn primary big-btn" onClick=${start} disabled=${!questions.length}>Start exam</button>
      </div>`;
  }

  function QuizSetup({ st, reload, query }) {
    const { exam, questions, attempts } = st;
    const [topics, setTopics] = useState(query.topic ? [query.topic] : exam.topics.map((t) => t.id));
    const [dmin, setDmin] = useState(0);
    const [dmax, setDmax] = useState(10);
    const [filter, setFilter] = useState(query.filter || 'all');
    const [n, setN] = useState(10);
    const poolSize = useMemo(() => E.quizPool({ questions, attempts, topics, dmin: +dmin, dmax: +dmax, filter }).length, [topics, dmin, dmax, filter, st]);
    const toggle = (id) => setTopics(topics.includes(id) ? topics.filter((t) => t !== id) : [...topics, id]);

    async function start() {
      const ids = E.buildQuiz({ questions, attempts, topics, dmin: +dmin, dmax: +dmax, filter, n: Number(n) || 10 });
      if (!ids.length) return alert('No questions match these filters.');
      if (!(await abandonActive(st))) return;
      const s = { id: E.uid(), examId: exam.id, kind: 'quiz', questionIds: ids, answers: {}, revealed: {}, flagged: {}, timeSpent: {}, startedAt: Date.now(), status: 'active' };
      await db.put('sessions', s);
      await reload();
      go('#/session/' + s.id);
    }

    return html`
      <div class="card">
        <h2>Quiz options</h2>
        <p class="muted">Untimed practice with instant feedback. Quizzes update your mastery and question ratings, but not your level.</p>
        <h4>Topics</h4>
        <div class="chips">${exam.topics.map((t) => html`<label class=${'chip' + (topics.includes(t.id) ? ' on' : '')}><input type="checkbox" checked=${topics.includes(t.id)} onChange=${() => toggle(t.id)} />${t.name}</label>`)}</div>
        <div class="form-grid">
          <label>Min difficulty<input type="number" step="0.5" min="0" max="10" value=${dmin} onInput=${(e) => setDmin(e.target.value)} /></label>
          <label>Max difficulty<input type="number" step="0.5" min="0" max="10" value=${dmax} onInput=${(e) => setDmax(e.target.value)} /></label>
          <label>Questions<select value=${filter} onChange=${(e) => setFilter(e.target.value)}>
            <option value="all">All</option><option value="unseen">Never seen</option><option value="missed">Missed last time</option><option value="flagged">Ever flagged</option>
          </select></label>
          <label>How many<input type="number" min="1" value=${n} onInput=${(e) => setN(e.target.value)} /></label>
        </div>
        <p class="muted">${poolSize} questions match.</p>
        <button class="btn primary big-btn" onClick=${start} disabled=${!poolSize}>Start quiz</button>
      </div>`;
  }

  // ---- reference tables (normal table, uploaded PDFs/images) -------------
  function RefPanel({ exam, onClose }) {
    const refs = exam.references || [];
    const [cur, setCur] = useState(refs[0] && refs[0].id);
    const [url, setUrl] = useState(null);
    const ref = refs.find((r) => r.id === cur) || refs[0];
    useEffect(() => {
      let alive = true, u = null;
      setUrl(null);
      if (ref && ref.type === 'file') {
        db.get('kv', ref.fileKey)
          .then((rec) => (rec ? fetch(rec.value).then((r) => r.blob()) : null))
          .then((b) => { if (b && alive) { u = URL.createObjectURL(b); setUrl(u); } });
      }
      return () => { alive = false; if (u) URL.revokeObjectURL(u); };
    }, [ref && ref.id]);
    if (!ref) return null;
    let body;
    if (ref.type === 'builtin') {
      const b = App.tables.BUILTIN[ref.builtin];
      body = html`<div dangerouslySetInnerHTML=${{ __html: b ? b.html() : '<p>Unknown table.</p>' }}></div>`;
    } else if (!url) body = html`<p class="muted">Loading…</p>`;
    else if (ref.mime === 'application/pdf') body = html`<iframe src=${url} class="refpdf" title=${ref.name}></iframe>`;
    else body = html`<img src=${url} class="refimg" alt=${ref.name} />`;
    return html`<aside class="refpanel">
      <div class="row refhead">
        ${refs.map((r) => html`<button class=${'tab' + (r.id === ref.id ? ' on' : '')} onClick=${() => setCur(r.id)}>${r.name}</button>`)}
        <div class="spacer"></div>
        <button class="btn ghost small" onClick=${onClose}>✕ Close</button>
      </div>
      <div class=${'refbody' + (ref.mime === 'application/pdf' ? ' pdf' : '')}>${body}</div>
    </aside>`;
  }

  // ---- calculator (floating, draggable; keeps its memory between questions) --
  const CALC_MODELS = {
    ti30xs: { name: 'TI-30XS MultiView', short: 'TI-30XS', make: () => new App.calc.TI30XS(), reset: (c) => { c.press('reset'); c.press('2'); } },
    ba2pro: { name: 'BA II Plus Professional', short: 'BA II Plus', make: () => new App.calc.BA2Pro(), reset: (c) => { c.press('reset'); c.press('enter'); } },
  };
  const calcInstances = {};
  function CalcPanel({ model, onClose }) {
    const host = useRef(null), panel = useRef(null);
    const [pos, setPos] = useState(() => { try { return JSON.parse(localStorage.getItem('adaptive.calc.pos')); } catch (e) { return null; } });
    const calcInstance = calcInstances[model] || (calcInstances[model] = CALC_MODELS[model].make());
    useEffect(() => {
      host.current.appendChild(calcInstance.el);
      calcInstance.render(); // lay out again now that the calculator is on the page
      calcInstance.focus();
      return () => calcInstance.el.remove();
    }, [model]);
    // Docked: a full-height panel on the right that the page makes room for. Windowed: floating and draggable.
    const [docked, setDocked] = useState(() => localStorage.getItem('adaptive.calc.dock') !== 'window');
    useEffect(() => {
      document.body.classList.toggle('calc-docked', docked);
      return () => document.body.classList.remove('calc-docked');
    }, [docked]);
    function toggleDock() {
      localStorage.setItem('adaptive.calc.dock', docked ? 'window' : 'dock');
      setDocked(!docked);
      calcInstance.focus();
    }
    // Keep the panel on screen when the window shrinks.
    useEffect(() => {
      const fit = () => setPos((p) => p && clampPos(p, panel.current));
      fit();
      addEventListener('resize', fit);
      return () => removeEventListener('resize', fit);
    }, []);
    function startDrag(e) {
      if (docked || e.target.closest('button') || window.innerWidth <= 600) return;
      const r = panel.current.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (ev) => setPos(clampPos({ x: ev.clientX - dx, y: ev.clientY - dy }, panel.current));
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        setPos((p) => { if (p) localStorage.setItem('adaptive.calc.pos', JSON.stringify(p)); return p; });
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      e.preventDefault();
    }
    function resetCalc() {
      if (!confirm(`Reset the ${CALC_MODELS[model].name}? This clears its memory, worksheets and settings, like 2nd reset.`)) return;
      CALC_MODELS[model].reset(calcInstance);
      calcInstance.focus();
    }
    const style = pos && !docked ? `left:${pos.x}px;top:${pos.y}px;right:auto;bottom:auto` : '';
    return html`<div class=${'calc-float ' + (docked ? 'docked' : 'windowed')} ref=${panel} style=${style} role="dialog" aria-label=${CALC_MODELS[model].name + ' simulator'}>
      <div class="calc-head" onPointerDown=${startDrag}>
        <span>${CALC_MODELS[model].name}</span>
        <span class="spacer"></span>
        <button onClick=${resetCalc} title="Reset the calculator">Reset</button>
        <button class="calc-dock-btn" onClick=${toggleDock} title=${docked ? 'Undock: float the calculator in a window you can move' : 'Dock the calculator to the right side'} aria-label=${docked ? 'Undock calculator' : 'Dock calculator'}>
          ${docked
            ? html`<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="5" width="9" height="9" rx="1.5" /><path d="M6 2h8v8" /></svg>`
            : html`<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1.5" y="2" width="13" height="12" rx="1.5" /><path d="M10 2v12" /></svg>`}
        </button>
        <button onClick=${onClose} title="Close" aria-label="Close calculator">✕</button>
      </div>
      <div class="calc-host" ref=${host}></div>
    </div>`;
  }
  function clampPos(p, el) {
    const w = el ? el.offsetWidth : 344, h = el ? el.offsetHeight : 600;
    return { x: Math.max(4, Math.min(p.x, innerWidth - w - 4)), y: Math.max(4, Math.min(p.y, innerHeight - Math.min(h, 120))) };
  }

  // ---- written-answer questions (self-graded) ------------------------------
  const fmtNum = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
  const gradeLabel = (g) => (E.GRADES.find((x) => x.value === g) || {}).label;

  function GradeButtons({ value, onGrade, points }) {
    return html`<div class="grade-row">
      <span class="muted small">How did you do?</span>
      ${E.GRADES.map((g) => html`<button class=${'grade-btn ' + g.cls + (value === g.value ? ' on' : '')} onClick=${() => onGrade(g.value)}>
        ${g.label}<span class="grade-pts">${fmtNum(points * g.value)} / ${fmtNum(points)}</span></button>`)}
    </div>`;
  }

  // mode: 'answer' (exam, no solutions) · 'quiz' (reveal + grade per part) · 'grade' (after an exam) · 'review' (read-only)
  function WrittenParts({ q, s, mode, setS }) {
    const work = (s.work && s.work[q.id]) || {};
    const notes = work.notes || [];
    const grades = E.writtenGrades(s, q);
    const shown = (s.revealedParts && s.revealedParts[q.id]) || {};
    const editable = mode === 'answer' || mode === 'quiz';
    const setNote = (i, v) => setS((cur) => {
      const w = { ...((cur.work && cur.work[q.id]) || {}) };
      const n = [...(w.notes || [])]; n[i] = v;
      return { ...cur, work: { ...cur.work, [q.id]: { ...w, notes: n } } };
    });
    const setGrade = (i, g) => setS((cur) => {
      const gs = [...((cur.grades && cur.grades[q.id]) || q.parts.map(() => null))]; gs[i] = g;
      return { ...cur, grades: { ...cur.grades, [q.id]: gs } };
    });
    const reveal = (i) => setS((cur) => ({ ...cur, revealedParts: { ...cur.revealedParts, [q.id]: { ...((cur.revealedParts && cur.revealedParts[q.id]) || {}), [i]: true } } }));
    return html`<div class="parts">
      ${q.parts.map((p, i) => {
        const showSol = mode === 'grade' || mode === 'review' || (mode === 'quiz' && shown[i]);
        const g = grades[i];
        return html`<div class=${'part' + (g != null ? ' graded g-' + (E.GRADES.find((x) => x.value === g) || {}).cls : '')}>
          <div class="part-head"><strong>${p.label}</strong><span class="tag">${fmtNum(p.points)} pt${p.points === 1 ? '' : 's'}</span>
            ${mode === 'review' && g != null && html`<span class=${'badge ' + (g === 1 ? 'ok' : g === 0 ? 'bad' : 'partly')}>${gradeLabel(g)} · ${fmtNum(p.points * g)}/${fmtNum(p.points)}</span>`}
          </div>
          <${Md} src=${p.stem} />
          ${editable
            ? html`<textarea class="work" rows="3" placeholder="Your answer or key steps (optional, kept for comparison when grading)" value=${notes[i] || ''} onInput=${(e) => setNote(i, e.target.value)}></textarea>`
            : notes[i] && notes[i].trim() && html`<div class="your-work"><div class="label">Your work</div><pre>${notes[i]}</pre></div>`}
          ${mode === 'quiz' && !shown[i] && html`<button class="btn small" onClick=${() => reveal(i)}>Show model solution</button>`}
          ${showSol && html`<div class="solution"><div class="label">Model solution</div><${Md} src=${p.solution} /></div>`}
          ${(mode === 'grade' || (mode === 'quiz' && shown[i])) && html`<${GradeButtons} value=${g} points=${p.points} onGrade=${(v) => setGrade(i, v)} />`}
        </div>`;
      })}
    </div>`;
  }

  // ---- running a session --------------------------------------------------
  function Runner({ st, id, reload, calcOpen, onCalc }) {
    const orig = st.sessions.find((s) => s.id === id);
    const [s, setS] = useState(orig);
    const [idx, setIdx] = useState(0);
    const [now, setNow] = useState(Date.now());
    const [showRef, setShowRef] = useState(false);
    const viewStart = useRef(Date.now());
    const submitting = useRef(false);
    const qById = useMemo(() => Object.fromEntries(st.questions.map((q) => [q.id, q])), [st.questions]);
    const isExam = !!orig && orig.kind === 'exam';

    useEffect(() => { if (s && s.status === 'active' && !submitting.current) db.put('sessions', s); }, [s]);
    useEffect(() => {
      if (!isExam) return;
      const t = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(t);
    }, [isExam]);
    useEffect(() => { if (isExam && s && s.status === 'active' && now >= s.deadline) submit(true); }, [now]);
    useLayoutEffect(() => {
      const onKey = (e) => {
        if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.toUpperCase();
        if (L.includes(k)) choose(k);
        else if (e.key === 'ArrowRight') goTo(idx + 1);
        else if (e.key === 'ArrowLeft') goTo(idx - 1);
        else if (e.key === 'Enter' && !isExam) check();
      };
      addEventListener('keydown', onKey);
      return () => removeEventListener('keydown', onKey);
    });

    if (!orig) return html`<div class="card">This session no longer exists. <a href="#/">Back to dashboard</a></div>`;
    if (orig.status === 'done') { setTimeout(() => go('#/results/' + id)); return html`<p>Loading…</p>`; }
    if (orig.status === 'grading') { setTimeout(() => go('#/grade/' + id)); return html`<p>Loading…</p>`; }

    const n = s.questionIds.length;
    const qid = s.questionIds[idx];
    const q = qById[qid];
    const written = E.isWritten(q);
    const revealed = !isExam && !written && !!(s.revealed && s.revealed[qid]);
    // A question counts as answered: MC — a choice made (and checked, in a quiz); written — worked (exam) or fully graded (quiz).
    const isAnswered = (x) => {
      const qq = qById[x];
      if (E.isWritten(qq)) return isExam ? E.writtenAttempted(s, x) : E.writtenGrades(s, qq).every((g) => g != null);
      return !!s.answers[x] && (isExam || !!(s.revealed && s.revealed[x]));
    };

    function withTime(cur) {
      const id_ = cur.questionIds[idx];
      const dt = (Date.now() - viewStart.current) / 1000;
      viewStart.current = Date.now();
      return { ...cur, timeSpent: { ...cur.timeSpent, [id_]: (cur.timeSpent[id_] || 0) + dt } };
    }
    function goTo(i) { if (i < 0 || i >= n || i === idx) return; setS(withTime(s)); setIdx(i); }
    // Functional updates so rapid key presses always act on the latest state.
    const isRevealed = (cur) => !isExam && !!(cur.revealed && cur.revealed[qid]);
    function choose(letter) {
      if (!q || L.indexOf(letter) >= q.choices.length) return;
      setS((cur) => (isRevealed(cur) ? cur : { ...cur, answers: { ...cur.answers, [qid]: letter } }));
    }
    function clearAnswer() { setS((cur) => { const a = { ...cur.answers }; delete a[qid]; return { ...cur, answers: a }; }); }
    function toggleFlag() { setS((cur) => ({ ...cur, flagged: { ...cur.flagged, [qid]: !cur.flagged[qid] } })); }
    function check() {
      setS((cur) => (!cur.answers[qid] || isRevealed(cur) ? cur : { ...withTime(cur), revealed: { ...cur.revealed, [qid]: true } }));
    }

    async function submit(auto) {
      if (submitting.current) return;
      let cur = s;
      const hasWritten = cur.questionIds.some((x) => E.isWritten(qById[x]));
      if (!auto) {
        if (isExam) {
          const un = cur.questionIds.filter((x) => !isAnswered(x)).length;
          if (!confirm('Submit this exam?' + (un ? `\n\n${un} question(s) are unanswered.` : '') + (hasWritten ? '\n\nNext you will self-grade the written questions against the model solutions.' : ''))) return;
        } else if (!confirm('End this quiz?')) return;
      }
      submitting.current = true;
      cur = withTime(cur);
      if (isExam && hasWritten) {
        // Written answers are graded by you against the model solutions before the exam is scored.
        cur = { ...cur, status: 'grading', submittedAt: Date.now() };
        await db.put('sessions', cur);
        await reload();
        go('#/grade/' + cur.id);
        return;
      }
      if (!isExam) {
        const ans = {};
        for (const x of cur.questionIds) if (cur.revealed && cur.revealed[x]) ans[x] = cur.answers[x];
        cur = { ...cur, answers: ans };
      }
      const r = E.finishSession({ session: cur, exam: st.exam, questionsById: qById, profile: st.profile, s: st.settings });
      await saveFinished(st, r, reload);
    }
    async function discard() {
      if (!confirm('Discard this session? Nothing from it will be saved.')) return;
      submitting.current = true;
      await db.del('sessions', s.id);
      await reload();
      go('#/');
    }

    const remaining = isExam ? (s.deadline - now) / 1000 : 0;
    const answeredCount = s.questionIds.filter(isAnswered).length;
    const setAttempted = (v) => setS((cur) => ({ ...cur, work: { ...cur.work, [qid]: { ...((cur.work && cur.work[qid]) || {}), attempted: v } } }));
    const hasRefs = (st.exam.references || []).length > 0;

    return html`<div class=${showRef ? 'with-ref' : ''}>
      ${showRef && html`<${RefPanel} exam=${st.exam} onClose=${() => setShowRef(false)} />`}
      <div class="card runner-top row">
        <div><strong>${isExam ? (s.custom ? 'Custom exam' : 'Exam') : 'Quiz'}</strong>
          <span class="muted"> · Question ${idx + 1} of ${n} · ${answeredCount} answered${isExam ? ` · difficulty ${s.actualDifficulty.toFixed(1)}` : ''}</span></div>
        <div class="spacer"></div>
        ${isExam && html`<div class=${'timer' + (remaining < 600 ? ' warn' : '')} title="Time remaining">${fmtDur(remaining)}</div>`}
        ${hasRefs && html`<button class=${'btn' + (showRef ? ' on' : '')} onClick=${() => setShowRef(!showRef)}>${showRef ? 'Hide tables' : 'Tables'}</button>`}
        <button class=${'btn' + (calcOpen ? ' on' : '')} onClick=${onCalc}>${calcOpen ? 'Hide calculator' : 'Calculator'}</button>
        <button class=${'btn' + (s.flagged[qid] ? ' flagged' : '')} onClick=${toggleFlag}>${s.flagged[qid] ? '★ Flagged' : '☆ Flag'}</button>
        <button class="btn primary" onClick=${() => submit(false)}>${isExam ? 'Submit exam' : 'End quiz'}</button>
      </div>

      <div class="card question">
        ${q ? html`
          <div class="q-meta muted small">${q.source || q.id} · ${q.topics.map((t) => topicName(st.exam, t)).join(', ')}${!isExam ? ` · difficulty ${q.rating.toFixed(1)}` : ''}</div>
          ${q.figure && html`<img class="figure" src=${q.figure} alt="Figure" />`}
          ${written ? html`
            <div class="written-note">
              <strong>Written answer · ${fmtNum(E.totalPoints(q))} points.</strong>
              ${isExam
                ? ' Work each part on paper or in the boxes below. After you submit, you will grade yourself against the model solutions.'
                : ' Work a part, then show its model solution and grade yourself.'}
              ${q.excel && html` <span class="tag warn">Excel question: work it in a spreadsheet</span>`}
            </div>
            <${Md} src=${q.stem} />
            <${WrittenParts} q=${q} s=${s} setS=${setS} mode=${isExam ? 'answer' : 'quiz'} />
            ${isExam && html`<label class="small attempted"><input type="checkbox" checked=${!!((s.work && s.work[qid]) || {}).attempted} onChange=${(e) => setAttempted(e.target.checked)} /> I answered this question (on paper or here)</label>`}
            ${!isExam && E.writtenGrades(s, q).every((g) => g != null) && html`
              <div class=${'feedback ' + (E.writtenScore(q, E.writtenGrades(s, q)) >= 0.5 ? 'ok' : 'bad')}>
                You gave yourself ${fmtNum(E.writtenScore(q, E.writtenGrades(s, q)) * E.totalPoints(q))} of ${fmtNum(E.totalPoints(q))} points.</div>`}
          ` : html`
          <${Md} src=${q.stem} />
          <div class="choices">
            ${q.choices.map((c, i) => {
              const letter = L[i];
              const sel = s.answers[qid] === letter;
              let cls = 'choice' + (sel ? ' selected' : '');
              if (revealed) { if (letter === q.answer) cls += ' correct'; else if (sel) cls += ' wrong'; }
              return html`<button class=${cls} onClick=${() => choose(letter)} disabled=${revealed}><span class="letter">${letter}</span><${Md} src=${c} inline /></button>`;
            })}
          </div>
          <div class="row gap">
            ${!isExam && !revealed && html`<button class="btn primary" disabled=${!s.answers[qid]} onClick=${check}>Check answer</button>`}
            ${isExam && s.answers[qid] && html`<button class="btn ghost small" onClick=${clearAnswer}>Clear answer</button>`}
          </div>
          ${revealed && html`
            <div class=${'feedback ' + (s.answers[qid] === q.answer ? 'ok' : 'bad')}>${s.answers[qid] === q.answer ? 'Correct!' : `Not quite. The answer is ${q.answer}.`}</div>
            <div class="solution"><h4>Solution</h4><${Md} src=${q.solution || '_No solution provided._'} /></div>`}
          `}
        ` : html`<p>This question has been deleted from the bank.</p>`}
      </div>

      <div class="row gap">
        <button class="btn" disabled=${idx === 0} onClick=${() => goTo(idx - 1)}>← Previous</button>
        <button class=${'btn' + (revealed ? ' primary' : '')} disabled=${idx === n - 1} onClick=${() => goTo(idx + 1)}>Next →</button>
        <div class="spacer"></div>
        <span class="muted small">${written ? 'Keys: ← → move' : `Keys: A–E choose · ← → move${!isExam ? ' · Enter checks' : ''}`}</span>
        <button class="btn danger" onClick=${discard}
          title=${`Delete this ${isExam ? 'exam' : 'quiz'} without saving it: your answers aren't recorded${isExam ? ', it doesn’t count toward your level' : ''}, and question ratings don't change. You'll be asked to confirm.`}>Discard</button>
      </div>

      <div class="card">
        <div class="navgrid">${s.questionIds.map((x, i) => {
          let c = 'nav';
          if (i === idx) c += ' cur';
          const qq = qById[x];
          if (isExam && isAnswered(x)) c += ' answered';
          if (!isExam && isAnswered(x)) {
            const ok = E.isWritten(qq) ? E.writtenScore(qq, E.writtenGrades(s, qq)) >= 0.5 : s.answers[x] === (qq || {}).answer;
            c += ok ? ' ok' : ' bad';
          }
          if (s.flagged[x]) c += ' flag';
          return html`<button class=${c} onClick=${() => goTo(i)}>${i + 1}</button>`;
        })}</div>
      </div>
    </div>`;
  }

  // ---- self-grading after an exam with written questions --------------------
  async function saveFinished(st, r, reload) {
    await db.put('sessions', r.session);
    if (r.attempts.length) await db.bulkPut('attempts', r.attempts);
    if (r.qUpdates.length) await db.bulkPut('questions', r.qUpdates);
    await db.put('kv', { key: 'profile:' + st.examId, value: r.profile });
    await reload();
    go('#/results/' + r.session.id);
  }

  function Grader({ st, id, reload }) {
    const orig = st.sessions.find((x) => x.id === id);
    const [s, setS] = useState(orig);
    const busy = useRef(false);
    const qById = useMemo(() => Object.fromEntries(st.questions.map((q) => [q.id, q])), [st.questions]);
    useEffect(() => { if (s && s.status === 'grading' && !busy.current) db.put('sessions', s); }, [s]);

    if (!orig) return html`<div class="card">This session no longer exists. <a href="#/">Back to dashboard</a></div>`;
    if (orig.status === 'done') { setTimeout(() => go('#/results/' + id)); return html`<p>Loading…</p>`; }
    if (orig.status === 'active') { setTimeout(() => go('#/session/' + id)); return html`<p>Loading…</p>`; }

    const writtenIds = s.questionIds.filter((x) => E.isWritten(qById[x]));
    const mcCount = s.questionIds.length - writtenIds.length;
    const totalParts = writtenIds.reduce((a, x) => a + qById[x].parts.length, 0);
    const left = E.ungradedParts(s, qById);

    async function finish() {
      if (busy.current) return;
      if (left && !confirm(`${left} part(s) are not graded yet. Count them as missed and finish?`)) return;
      busy.current = true;
      const r = E.finishSession({ session: s, exam: st.exam, questionsById: qById, profile: st.profile, s: st.settings });
      await saveFinished(st, r, reload);
    }

    return html`
      <div class="card runner-top row">
        <div><strong>Self-grading</strong>
          <span class="muted"> · ${totalParts - left} of ${totalParts} parts graded${mcCount ? ` · ${mcCount} multiple-choice question${mcCount === 1 ? '' : 's'} graded automatically` : ''}</span></div>
        <div class="spacer"></div>
        <button class="btn primary" onClick=${finish}>Finish grading</button>
      </div>
      <div class="alert">Compare each part with the model solution and grade yourself honestly: <strong>Got it</strong> earns the part's points, <strong>Partly</strong> half, <strong>Missed</strong> none. Your score and level are calculated when you finish.</div>
      ${writtenIds.map((x) => {
        const q = qById[x];
        const num = s.questionIds.indexOf(x) + 1;
        const grades = E.writtenGrades(s, q);
        const earned = E.writtenScore(q, grades) * E.totalPoints(q);
        return html`<div class="card question">
          <div class="row small q-meta">
            <strong>Question ${num}</strong>
            <span class="muted">${q.source || q.id} · ${topicName(st.exam, q.topics[0])}</span>
            <div class="spacer"></div>
            <span class="tag">${fmtNum(earned)} / ${fmtNum(E.totalPoints(q))} points so far</span>
          </div>
          ${!E.writtenAttempted(s, x) && html`<p class="muted small">You didn't mark this question as answered.</p>`}
          <${Md} src=${q.stem} />
          <${WrittenParts} q=${q} s=${s} setS=${setS} mode="grade" />
        </div>`;
      })}
      <div class="row gap"><div class="spacer"></div><button class="btn primary lg" onClick=${finish}>Finish grading and see results</button></div>`;
  }

  // ---- results ------------------------------------------------------------
  function Results({ st, id }) {
    const s = st.sessions.find((x) => x.id === id);
    const [onlyWrong, setOnlyWrong] = useState(false);
    const [open, setOpen] = useState({});
    const qById = useMemo(() => Object.fromEntries(st.questions.map((q) => [q.id, q])), [st.questions]);
    if (!s) return html`<div class="card">Session not found. <a href="#/">Back</a></div>`;
    if (s.status !== 'done') return html`<div class="card">This session is still in progress. <a href=${'#/session/' + s.id}>Resume</a></div>`;

    const atts = st.attempts.filter((a) => a.sessionId === id);
    const byQ = Object.fromEntries(atts.map((a) => [a.questionId, a]));
    const ids = s.questionIds.filter((x) => byQ[x]);
    const shown = ids.filter((x) => !onlyWrong || E.attemptScore(byQ[x]) < 1);
    const usedSec = Object.values(s.timeSpent || {}).reduce((a, b) => a + b, 0);
    const hasWritten = ids.some((x) => E.isWritten(qById[x]));
    // Points view (written questions carry several points each; MC questions count 1).
    const ptsOf = (x) => (E.isWritten(qById[x]) ? E.totalPoints(qById[x]) : 1);
    const earnedPts = ids.reduce((a, x) => a + E.attemptScore(byQ[x]) * ptsOf(x), 0);
    const totalPts = ids.reduce((a, x) => a + ptsOf(x), 0);

    const byTopic = {};
    for (const x of ids) {
      const q = qById[x]; if (!q) continue;
      const t = q.topics[0];
      byTopic[t] = byTopic[t] || { c: 0, n: 0 };
      byTopic[t].n++; byTopic[t].c += E.attemptScore(byQ[x]);
    }

    return html`
      <div class="grid3">
        <div class="card center">
          <div class="label">${s.kind === 'exam' ? (s.custom ? 'Custom exam' : 'Exam') : 'Quiz'} score</div>
          <div class="big">${fmtPct(s.scorePct)}</div>
          <div class="muted small">${hasWritten ? `${fmtNum(earnedPts)} of ${fmtNum(totalPts)} points (self-graded)` : `${s.correct} of ${s.total} correct`} · ${fmtDur(usedSec)} used</div>
        </div>
        ${s.kind === 'exam' && html`<div class="card center level-card">
          <div class="label">Level</div>
          ${s.counted ? html`
            <div class="big">${s.levelAfter.toFixed(2)} <span class=${s.levelDelta > 0 ? 'up' : s.levelDelta < 0 ? 'down' : 'muted'}>(${sign(s.levelDelta)})</span></div>
            <div class="muted small explain">
              Exam difficulty ${s.actualDifficulty.toFixed(2)} vs. your level ${s.levelBefore.toFixed(2)}, so the thresholds were${' '}<strong>${s.hi}%</strong> (up) and${' '}<strong>${s.lo}%</strong> (down). You scored ${fmtPct(s.scorePct)}.
            </div>` : html`<div class="big muted">N/A</div><div class="muted small">${s.notCountedReason || ''}</div>`}
        </div>`}
        <div class="card">
          <div class="label">By topic</div>
          ${Object.entries(byTopic).map(([t, v]) => html`<div class="row small"><span>${topicName(st.exam, t)}</span><div class="spacer"></div><span>${fmtNum(v.c)}/${v.n}</span></div>`)}
        </div>
      </div>
      <div class="row gap">
        <h3 class="grow">Review</h3>
        <label class="small"><input type="checkbox" checked=${onlyWrong} onChange=${(e) => setOnlyWrong(e.target.checked)} /> Only show missed</label>
        <a class="btn" href="#/">Dashboard</a>
      </div>
      ${shown.map((x) => {
        const q = qById[x]; const a = byQ[x];
        const num = s.questionIds.indexOf(x) + 1;
        if (!q) return html`<div class="card muted">Question ${num} was deleted.</div>`;
        const isOpen = open[x] ?? !a.correct;
        if (E.isWritten(q)) {
          const sc = E.attemptScore(a);
          const view = { ...s, grades: { ...s.grades, [x]: a.partGrades || (s.grades || {})[x] } };
          return html`<div class=${'card review ' + (sc >= 0.75 ? 'ok' : sc >= 0.25 ? 'partly' : 'bad')}>
            <div class="row small">
              <strong>${num}.</strong>
              <span class=${'badge ' + (sc >= 0.75 ? 'ok' : sc >= 0.25 ? 'partly' : 'bad')}>${fmtNum(sc * E.totalPoints(q))} / ${fmtNum(E.totalPoints(q))} points</span>
              <span class="muted">${q.source || q.id} · ${topicName(st.exam, q.topics[0])} · difficulty ${q.rating.toFixed(1)} · ${fmtDur(a.seconds)}${a.flagged ? ' · ★ flagged' : ''}</span>
            </div>
            <${Md} src=${q.stem} />
            ${isOpen
              ? html`<${WrittenParts} q=${q} s=${view} setS=${() => {}} mode="review" />`
              : html`<div class="part-summary">${q.parts.map((p, i) => { const g = (a.partGrades || [])[i]; return html`<span class=${'badge ' + (g === 1 ? 'ok' : g === 0.5 ? 'partly' : 'bad')}>${p.label} ${g == null ? 'not graded' : gradeLabel(g)}</span>`; })}</div>`}
            <button class="btn ghost small" onClick=${() => setOpen({ ...open, [x]: !isOpen })}>${isOpen ? 'Hide parts and solutions' : 'Show parts and solutions'}</button>
          </div>`;
        }
        return html`<div class=${'card review ' + (a.correct ? 'ok' : 'bad')}>
          <div class="row small">
            <strong>${num}.</strong>
            <span class=${'badge ' + (a.correct ? 'ok' : 'bad')}>${a.correct ? 'Correct' : a.answer ? 'Incorrect' : 'Blank'}</span>
            <span class="muted">${q.source || q.id} · ${topicName(st.exam, q.topics[0])} · difficulty ${q.rating.toFixed(1)} · ${fmtDur(a.seconds)}${a.flagged ? ' · ★ flagged' : ''}</span>
          </div>
          <${Md} src=${q.stem} />
          <div class="choices static">${q.choices.map((c, i) => {
            const letter = L[i];
            let cls = 'choice';
            if (letter === q.answer) cls += ' correct';
            else if (letter === a.answer) cls += ' wrong';
            return html`<div class=${cls}><span class="letter">${letter}</span><${Md} src=${c} inline />${letter === a.answer ? html`<span class="you">your answer</span>` : ''}</div>`;
          })}</div>
          <button class="btn ghost small" onClick=${() => setOpen({ ...open, [x]: !isOpen })}>${isOpen ? 'Hide solution' : 'Show solution'}</button>
          ${isOpen && html`<div class="solution"><${Md} src=${q.solution || '_No solution provided._'} /></div>`}
        </div>`;
      })}`;
  }

  // ---- question bank ------------------------------------------------------
  function Bank({ st, reload }) {
    const { exam, questions, attempts } = st;
    const [text, setText] = useState('');
    const [topic, setTopic] = useState('');
    const [msg, setMsg] = useState(null);
    const fileRef = useRef(null);
    const restoreRef = useRef(null);
    const stats = useMemo(() => {
      const m = {};
      for (const a of attempts) { if (!a.answer) continue; const x = (m[a.questionId] = m[a.questionId] || { n: 0, c: 0 }); x.n++; x.c += E.attemptScore(a); }
      return m;
    }, [attempts]);
    const needle = text.trim().toLowerCase();
    const list = questions.filter((q) => (!topic || q.topics.includes(topic)) && (!needle || (q.id + ' ' + q.source + ' ' + q.stem).toLowerCase().includes(needle)));

    async function onImport(e) {
      const files = [...e.target.files];
      e.target.value = '';
      const lines = [];
      let total = 0;
      for (const f of files) {
        try {
          const data = JSON.parse(await f.text());
          const all = await db.getAll('questions');
          const existing = Object.fromEntries(all.map((q) => [q.id, q]));
          const r = E.parseQuestionFile(data, st.exams, st.examId, existing);
          if (r.questions.length) await db.bulkPut('questions', r.questions);
          total += r.questions.length;
          lines.push(`${f.name}: imported ${r.questions.length} question(s) into exam ${r.examId}.`);
          if (r.unknownTopics.length) lines.push(`  Unknown topic ids (questions kept, but they won't count toward a syllabus topic): ${r.unknownTopics.join(', ')}`);
          r.problems.forEach((p) => lines.push('  Skipped ' + p));
        } catch (err) {
          lines.push(`${f.name}: ${err.message}`);
        }
      }
      setMsg({ ok: total > 0, text: lines.join('\n') });
      await reload();
    }
    function onExport() {
      download(`questions-${exam.id}.json`, {
        format: 'adaptive/questions@1', exam: exam.id,
        questions: questions.map(({ examId, createdAt, ...q }) => q),
      });
    }
    async function onBackup() { download(`adaptive-backup-${new Date().toISOString().slice(0, 10)}.json`, await db.exportAll()); }
    async function onRestore(e) {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!confirm('Restoring replaces ALL data in this browser (every exam, question and result) with the backup. Continue?')) return;
      try { await db.importAll(JSON.parse(await f.text())); setMsg({ ok: true, text: 'Backup restored.' }); await reload(); }
      catch (err) { setMsg({ ok: false, text: err.message }); }
    }
    async function onDelete(q) {
      if (!confirm(`Delete ${q.source || q.id}? Your past results for it stay in your history.`)) return;
      await db.del('questions', q.id);
      await reload();
    }
    async function onDeleteAll() {
      if (!confirm(`Delete all ${questions.length} questions for ${exam.name}? This can't be undone (unless you have a backup).`)) return;
      await db.bulkDel('questions', questions.map((q) => q.id));
      await reload();
    }

    return html`
      <div class="card">
        <div class="row gap">
          <h2 class="grow">Question bank</h2>
          <a class="btn primary" href="#/bank/edit/new">Write a question</a>
          <button class="btn" onClick=${() => fileRef.current.click()}>Import JSON…</button>
          <input ref=${fileRef} type="file" accept=".json,application/json" multiple hidden onChange=${onImport} />
          <button class="btn" onClick=${onExport} disabled=${!questions.length}>Export</button>
        </div>
        ${msg && html`<pre class=${'msg ' + (msg.ok ? 'ok' : 'bad')}>${msg.text}</pre>`}
        <div class="row gap">
          <input class="grow" type="search" placeholder="Search text, source or id…" value=${text} onInput=${(e) => setText(e.target.value)} />
          <select value=${topic} onChange=${(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            ${exam.topics.map((t) => html`<option value=${t.id}>${t.name}</option>`)}
          </select>
        </div>
        <p class="muted small">${list.length} of ${questions.length} questions</p>
        <div class="table-scroll"><table class="tbl bank">
          <thead><tr><th>Source</th><th>Question</th><th>Topic</th><th title="Current difficulty rating (starting estimate in brackets)">Difficulty</th><th>Your record</th><th></th></tr></thead>
          <tbody>${list.slice(0, 400).map((q) => {
            const r = stats[q.id];
            return html`<tr>
              <td class="nowrap">${q.source || q.id}${q.needsReview ? html` <span class="tag warn">check</span>` : ''}</td>
              <td class="snippet">${E.isWritten(q) ? html`<span class="tag">written</span> ` : ''}${App.plainText(q.stem || (q.parts && q.parts[0] && q.parts[0].stem), 110)}</td>
              <td class="topic-cell">${q.topics.map((t) => topicName(exam, t)).join(', ')}</td>
              <td class="nowrap">${q.rating.toFixed(1)} <span class="muted">(${q.difficulty})</span></td>
              <td class="nowrap">${r ? `${fmtNum(r.c)}/${r.n}` : html`<span class="muted">—</span>`}</td>
              <td class="nowrap"><a href=${'#/bank/edit/' + encodeURIComponent(q.id)}>Edit</a> · <a href="javascript:void 0" onClick=${() => onDelete(q)}>Delete</a></td>
            </tr>`;
          })}</tbody>
        </table></div>
        ${list.length > 400 && html`<p class="muted small">Showing the first 400. Use search to narrow down.</p>`}
      </div>
      <div class="card">
        <h3>Backup</h3>
        <p class="muted">Everything is stored in this browser only. Clearing browser data deletes it, so download a backup now and then, or turn on <a href="#/settings">auto-save to a file</a> in Settings.</p>
        <div class="row gap">
          <button class="btn" onClick=${onBackup}>Download full backup</button>
          <button class="btn" onClick=${() => restoreRef.current.click()}>Restore from backup…</button>
          <input ref=${restoreRef} type="file" accept=".json,application/json" hidden onChange=${onRestore} />
          <div class="spacer"></div>
          <button class="btn danger" onClick=${onDeleteAll} disabled=${!questions.length}>Delete all questions for this exam</button>
        </div>
      </div>`;
  }

  function Editor({ st, id, reload }) {
    const { exam } = st;
    const existing = id !== 'new' && st.questions.find((q) => q.id === decodeURIComponent(id));
    const blankPart = (i) => ({ label: `(${String.fromCharCode(97 + i)})`, points: 2, stem: '', solution: '' });
    const [f, setF] = useState(() => existing
      ? { ...existing, type: existing.type || 'choice', choices: [...(existing.choices || [])], parts: (existing.parts || []).map((p) => ({ ...p })) }
      : { id: '', type: 'choice', source: 'My question', topics: [exam.topics[0].id], difficulty: 5, rating: null, stem: '', choices: ['', '', '', '', ''], answer: 'A', solution: '', parts: [blankPart(0)], excel: false });
    const [errs, setErrs] = useState([]);
    const set = (k, v) => setF({ ...f, [k]: v });
    const setChoice = (i, v) => { const c = [...f.choices]; c[i] = v; set('choices', c); };
    const setPart = (i, k, v) => set('parts', f.parts.map((p, j) => (j === i ? { ...p, [k]: k === 'points' ? Number(v) : v } : p)));
    const toggleTopic = (t) => set('topics', f.topics.includes(t) ? f.topics.filter((x) => x !== t) : [...f.topics, t]);
    const written = f.type === 'written';
    const setType = (t) => setF({ ...f, type: t, parts: f.parts && f.parts.length ? f.parts : [blankPart(0)], choices: f.choices && f.choices.length ? f.choices : ['', '', '', '', ''] });

    if (id !== 'new' && !existing) return html`<div class="card">Question not found. <a href="#/bank">Back</a></div>`;

    async function save() {
      const q = E.normalizeQuestion({ ...f, id: f.id || undefined }, st.examId, null);
      if (existing) {
        q.createdAt = existing.createdAt;
        q.ratingN = existing.ratingN;
        q.rating = f.rating != null && f.rating !== '' ? E.clamp(Number(f.rating), 0, 10) : existing.rating;
        if (Number(f.difficulty) !== existing.difficulty && !existing.ratingN) q.rating = q.difficulty;
      }
      const v = E.validateQuestion(q, exam);
      const problems = [...v.errs, ...(v.unknown.length ? [`unknown topics: ${v.unknown.join(', ')}`] : []), ...(q.topics.length ? [] : ['pick at least one topic'])];
      if (problems.length) return setErrs(problems);
      if (!existing && st.questions.some((x) => x.id === q.id)) return setErrs([`id "${q.id}" is already used`]);
      if (existing && q.id !== existing.id) await db.del('questions', existing.id);
      await db.put('questions', q);
      await reload();
      go('#/bank');
    }

    const letters = L.slice(0, f.choices.length);
    return html`
      <div class="editor">
        <div class="card">
          <h2>${existing ? 'Edit question' : 'New question'}</h2>
          <p class="muted small">Markdown with LaTeX: <code>$x^2$</code> inline, <code>$$...$$</code> display. Write money as <code>\\$500</code>.</p>
          <div class="form-grid">
            <label>Id <input value=${f.id} placeholder="auto" onInput=${(e) => set('id', e.target.value)} /></label>
            <label>Source <input value=${f.source} onInput=${(e) => set('source', e.target.value)} /></label>
            <label>Starting difficulty (1–10) <input type="number" min="0" max="10" step="0.5" value=${f.difficulty} onInput=${(e) => set('difficulty', e.target.value)} /></label>
            ${existing && html`<label>Current rating <input type="number" min="0" max="10" step="0.1" value=${f.rating} onInput=${(e) => set('rating', e.target.value)} /></label>`}
          </div>
          <h4>Topics <span class="muted small">(first checked = main topic)</span></h4>
          <div class="chips">${exam.topics.map((t) => html`<label class=${'chip' + (f.topics.includes(t.id) ? ' on' : '')}><input type="checkbox" checked=${f.topics.includes(t.id)} onChange=${() => toggleTopic(t.id)} />${t.name}</label>`)}</div>
          <h4>Question type</h4>
          <div class="seg">
            <button class=${!written ? 'on' : ''} onClick=${() => setType('choice')}>Multiple choice</button>
            <button class=${written ? 'on' : ''} onClick=${() => setType('written')}>Written answer (self-graded)</button>
          </div>
          <label class="block">${written ? 'Case text (shown before the parts; optional)' : 'Question'}<textarea rows="7" value=${f.stem} onInput=${(e) => set('stem', e.target.value)}></textarea></label>
          ${written ? html`
            ${f.parts.map((p, i) => html`<div class="part part-edit">
              <div class="form-grid">
                <label>Label <input value=${p.label} onInput=${(e) => setPart(i, 'label', e.target.value)} /></label>
                <label>Points <input type="number" min="0.5" step="0.5" value=${p.points} onInput=${(e) => setPart(i, 'points', e.target.value)} /></label>
              </div>
              <label class="block">Part text<textarea rows="4" value=${p.stem} onInput=${(e) => setPart(i, 'stem', e.target.value)}></textarea></label>
              <label class="block">Model solution<textarea rows="5" value=${p.solution} onInput=${(e) => setPart(i, 'solution', e.target.value)}></textarea></label>
            </div>`)}
            <div class="row gap small">
              <a href="javascript:void 0" onClick=${() => set('parts', [...f.parts, blankPart(f.parts.length)])}>+ add part</a>
              ${f.parts.length > 1 && html`<a href="javascript:void 0" onClick=${() => set('parts', f.parts.slice(0, -1))}>− remove last part</a>`}
              <span class="muted">Total: ${fmtNum(f.parts.reduce((a, p) => a + (Number(p.points) || 0), 0))} points</span>
            </div>
            <label class="small"><input type="checkbox" checked=${!!f.excel} onChange=${(e) => set('excel', e.target.checked)} /> Excel question (worked in a spreadsheet)</label>
          ` : html`
            ${f.choices.map((c, i) => html`<div class="choice-edit">
              <label class=${'radio' + (f.answer === L[i] ? ' on' : '')}><input type="radio" name="ans" checked=${f.answer === L[i]} onChange=${() => set('answer', L[i])} />${L[i]}</label>
              <input class="grow" value=${c} onInput=${(e) => setChoice(i, e.target.value)} />
            </div>`)}
            <div class="row gap small">
              ${f.choices.length < 6 && html`<a href="javascript:void 0" onClick=${() => set('choices', [...f.choices, ''])}>+ add choice</a>`}
              ${f.choices.length > 2 && html`<a href="javascript:void 0" onClick=${() => set('choices', f.choices.slice(0, -1))}>− remove last</a>`}
              <span class="muted">Select the radio button next to the correct answer.</span>
            </div>
            <label class="block">Solution<textarea rows="7" value=${f.solution} onInput=${(e) => set('solution', e.target.value)}></textarea></label>
          `}
          <label class="small"><input type="checkbox" checked=${!!f.needsReview} onChange=${(e) => set('needsReview', e.target.checked)} /> Needs review (shows a "check" tag in the list)</label>
          ${errs.length > 0 && html`<div class="msg bad">${errs.map((x) => html`<div>• ${x}</div>`)}</div>`}
          <div class="row gap"><button class="btn primary" onClick=${save}>Save</button><a class="btn" href="#/bank">Cancel</a></div>
        </div>
        <div class="card preview">
          <div class="label">Preview</div>
          ${written ? html`
            <${Md} src=${f.stem} />
            ${f.parts.map((p) => html`<div class="part">
              <div class="part-head"><strong>${p.label}</strong><span class="tag">${fmtNum(Number(p.points) || 0)} pts</span></div>
              <${Md} src=${p.stem || '_Part text._'} />
              <div class="solution"><div class="label">Model solution</div><${Md} src=${p.solution} /></div>
            </div>`)}
          ` : html`
            <${Md} src=${f.stem || '_Your question will appear here._'} />
            <div class="choices static">${f.choices.map((c, i) => html`<div class=${'choice' + (f.answer === letters[i] ? ' correct' : '')}><span class="letter">${letters[i]}</span><${Md} src=${c} inline /></div>`)}</div>
            <h4>Solution</h4>
            <${Md} src=${f.solution} />
          `}
        </div>
      </div>`;
  }

  // ---- settings -----------------------------------------------------------
  const SETTING_FIELDS = [
    ['startLevel', 'Starting level', 'Level before your first counted exam.'],
    ['high', 'Upper threshold (%)', 'Score above this to raise your level.'],
    ['low', 'Lower threshold (%)', 'Score below this and your level drops.'],
    ['stepPerPoint', 'Level change per point', 'Change per percentage point beyond a threshold.'],
    ['diffShift', 'Threshold shift per level', 'Points the thresholds move per level of difficulty difference.'],
    ['maxStep', 'Max change per exam', 'Cap on how much one exam can move your level.'],
    ['blankLimit', 'Blank limit (%)', 'Exams with more blanks than this don’t count.'],
    ['ratingK', 'Question rating speed', 'How fast a new question’s difficulty adapts to your results.'],
    ['abilityK', 'Practice rating speed', 'How fast your practice rating moves per question.'],
    ['slowFactor', 'Slow-answer factor', 'Correct answers slower than this × average time count as weaker evidence.'],
  ];

  function topicsToText(topics) { return topics.map((t) => `${t.id} | ${t.name} | ${t.min} | ${t.max}`).join('\n'); }
  function textToTopics(text) {
    return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [id, name, min, max] = l.split('|').map((x) => (x || '').trim());
      if (!id || !name) throw new Error(`Topic line "${l}" needs at least "id | name".`);
      return { id, name, min: Number(min) || 1, max: Number(max) || Number(min) || 1 };
    });
  }

  function Settings({ st, reload }) {
    const [s, setS] = useState({ ...st.settings });
    const [level, setLevel] = useState(st.profile.level);
    useEffect(() => setLevel(st.profile.level), [st.profile.level]); // e.g. after history is deleted or restored
    const [saved, setSaved] = useState('');
    const blankExam = { id: '', name: '', numQuestions: 30, durationMin: 180, topicsText: '' };
    const [ex, setEx] = useState({ ...st.exam, topicsText: topicsToText(st.exam.topics) });
    const [exErr, setExErr] = useState('');
    const uploadRefInput = useRef(null);
    const curDef = st.exams.find((x) => x.id === ex.id);
    const curRefs = (curDef && curDef.references) || [];

    async function updateRefs(refs) { await db.put('exams', { ...curDef, references: refs }); await reload(); }
    async function addBuiltin(key) {
      if (curRefs.some((r) => r.builtin === key)) return;
      await updateRefs([...curRefs, { id: E.uid(), type: 'builtin', builtin: key, name: App.tables.BUILTIN[key].name }]);
    }
    async function uploadRef(e) {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!/^(application\/pdf|image\/)/.test(f.type)) return alert('Choose a PDF or an image file.');
      if (f.size > 25e6) return alert('That file is larger than 25 MB.');
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
      const fileKey = 'ref:' + E.uid();
      await db.put('kv', { key: fileKey, value: dataUrl });
      await updateRefs([...curRefs, { id: E.uid(), type: 'file', name: f.name.replace(/\.[^.]+$/, ''), mime: f.type, fileKey }]);
      setSaved(`Added "${f.name}" to ${curDef.name}.`);
    }
    async function removeRef(r) {
      if (!confirm(`Remove "${r.name}" from ${curDef.name}?`)) return;
      if (r.type === 'file') await db.del('kv', r.fileKey);
      await updateRefs(curRefs.filter((x) => x.id !== r.id));
    }
    async function renameRef(r) {
      const name = prompt('Name shown on the tab:', r.name);
      if (name && name.trim()) await updateRefs(curRefs.map((x) => (x.id === r.id ? { ...x, name: name.trim() } : x)));
    }

    async function saveSettings() {
      const clean = {};
      for (const [k] of SETTING_FIELDS) clean[k] = Number(s[k]);
      await db.put('kv', { key: 'settings', value: clean });
      setSaved('Settings saved.');
      await reload();
    }
    async function resetSettings() { setS({ ...E.DEFAULT_SETTINGS }); await db.put('kv', { key: 'settings', value: { ...E.DEFAULT_SETTINGS } }); setSaved('Defaults restored.'); await reload(); }
    async function saveLevel() {
      await db.put('kv', { key: 'profile:' + st.examId, value: { ...st.profile, level: E.clamp(Number(level), 0, 10) } });
      setSaved('Level updated.');
      await reload();
    }
    async function saveExam() {
      try {
        const def = { id: ex.id.trim(), name: ex.name.trim(), numQuestions: Number(ex.numQuestions), durationMin: Number(ex.durationMin), topics: textToTopics(ex.topicsText), builtin: !!ex.builtin };
        const prev = st.exams.find((x) => x.id === def.id);
        def.references = (prev && prev.references) || [];
        if (!def.id || !def.name) throw new Error('Id and name are required.');
        if (!def.topics.length) throw new Error('Add at least one topic.');
        if (!(def.numQuestions > 0 && def.durationMin > 0)) throw new Error('Questions and minutes must be positive.');
        await db.put('exams', def);
        await db.put('kv', { key: 'currentExam', value: def.id });
        setExErr('');
        setSaved(`Exam ${def.id} saved.`);
        await reload();
      } catch (e) { setExErr(e.message); }
    }
    return html`
      ${saved && html`<div class="card notice">${saved}</div>`}
      <div class="card">
        <h2>Engine settings</h2>
        <p class="muted">Defaults follow what's known about ADAPT: 70%/50% thresholds, and step sizes estimated from a published exam history.</p>
        <div class="form-grid">${SETTING_FIELDS.map(([k, label, help]) => html`<label title=${help}>${label}<input type="number" step="any" value=${s[k]} onInput=${(e) => setS({ ...s, [k]: e.target.value })} /><span class="muted small">${help}</span></label>`)}</div>
        <div class="row gap"><button class="btn primary" onClick=${saveSettings}>Save settings</button><button class="btn" onClick=${resetSettings}>Restore defaults</button></div>
      </div>
      <div class="card">
        <h3>Your level for ${st.exam.name}</h3>
        <p class="muted">Set it by hand, for example to match where you already are elsewhere.</p>
        <div class="row gap"><input type="number" min="0" max="10" step="0.01" value=${level} onInput=${(e) => setLevel(e.target.value)} /><button class="btn" onClick=${saveLevel}>Set level</button></div>
      </div>
      <div class="card">
        <div class="row gap"><h3 class="grow">Exam definition</h3>
          <select value=${ex.id} onChange=${(e) => { const d = st.exams.find((x) => x.id === e.target.value); setEx(d ? { ...d, topicsText: topicsToText(d.topics) } : blankExam); }}>
            ${st.exams.map((e) => html`<option value=${e.id}>${e.name}</option>`)}
          </select>
          <button class="btn" onClick=${() => setEx(blankExam)}>New exam</button>
        </div>
        <div class="form-grid">
          <label>Id (used in question files)<input value=${ex.id} onInput=${(e) => setEx({ ...ex, id: e.target.value })} disabled=${st.exams.some((x) => x.id === ex.id && x.builtin)} /></label>
          <label>Name<input value=${ex.name} onInput=${(e) => setEx({ ...ex, name: e.target.value })} /></label>
          <label>Questions per exam<input type="number" value=${ex.numQuestions} onInput=${(e) => setEx({ ...ex, numQuestions: e.target.value })} /></label>
          <label>Minutes<input type="number" value=${ex.durationMin} onInput=${(e) => setEx({ ...ex, durationMin: e.target.value })} /></label>
        </div>
        <label class="block">Topics, one per line: <code>id | Name | min% | max%</code>
          <textarea rows="6" value=${ex.topicsText} onInput=${(e) => setEx({ ...ex, topicsText: e.target.value })} placeholder="interest | Time Value of Money | 10 | 15"></textarea></label>
        ${exErr && html`<div class="msg bad">${exErr}</div>`}
        <button class="btn primary" onClick=${saveExam}>Save exam</button>

        <h4>Reference material during exams</h4>
        ${curDef ? html`
          <p class="muted small">Opened with the <strong>Tables</strong> button while you take an exam or quiz. Use the built-in normal table, or upload the PDF or image the SOA provides for this exam (for example the FAM-L or FAM-S tables).</p>
          ${curRefs.length
            ? html`<ul class="reflist">${curRefs.map((r) => html`<li>
                <strong>${r.name}</strong> <span class="tag">${r.type === 'builtin' ? 'built-in' : r.mime === 'application/pdf' ? 'PDF' : 'image'}</span>
                <a href="javascript:void 0" onClick=${() => renameRef(r)}>Rename</a> · <a href="javascript:void 0" onClick=${() => removeRef(r)}>Remove</a>
              </li>`)}</ul>`
            : html`<p class="muted small">None. This exam's question screen won't show a Tables button.</p>`}
          <div class="row gap">
            ${Object.entries(App.tables.BUILTIN).map(([key, b]) => html`
              <button class="btn" onClick=${() => addBuiltin(key)} disabled=${curRefs.some((r) => r.builtin === key)}>Add ${b.name}</button>`)}
            <button class="btn" onClick=${() => uploadRefInput.current.click()}>Upload PDF or image…</button>
            <input ref=${uploadRefInput} type="file" accept="application/pdf,image/*" hidden onChange=${uploadRef} />
          </div>`
        : html`<p class="muted small">Save the exam first, then attach reference material here.</p>`}
      </div>
      <${AutoSaveCard} reload=${reload} />
      <${HistoryDanger} st=${st} reload=${reload} setSaved=${setSaved} />`;
  }

  // ---- your data: auto-save file, delete history ---------------------------
  function useFileSync() {
    const [fs, setFs] = useState(App.fileSync.get());
    useEffect(() => App.fileSync.subscribe(setFs), []);
    return fs;
  }

  // Shown above every page (outside exams) while auto-save waits for the user's OK or has failed.
  function AutoSaveBanner() {
    const fs = useFileSync();
    if (fs.status === 'paused') return html`<div class="alert warn row gap">
      <span class="grow">Auto-save to <strong>${fs.name}</strong> is paused: after a restart the browser needs your OK to write to the file again.</span>
      <button class="btn small" onClick=${() => App.fileSync.resume()}>Allow and resume</button>
    </div>`;
    if (fs.status === 'error') return html`<div class="alert bad row gap">
      <span class="grow">Auto-save stopped. ${fs.error}</span>
      <a class="btn small" href="#/settings">Open Settings</a>
    </div>`;
    return null;
  }

  const dataSummary = (d) => ({
    sessions: (d.sessions || []).filter((s) => s.status === 'done').length,
    questions: (d.questions || []).length,
    at: d.exportedAt,
  });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  function AutoSaveCard({ reload }) {
    const fs = useFileSync();
    const [pending, setPending] = useState(null); // a picked file that already holds Adaptive data
    const [err, setErr] = useState('');

    async function choose() {
      setErr('');
      try {
        const { handle, existing } = await App.fileSync.pick();
        const theirs = existing && dataSummary(existing);
        if (theirs && (theirs.sessions || theirs.questions)) setPending({ handle, existing, theirs, mine: dataSummary(await db.exportAll()) });
        else await App.fileSync.attach(handle);
      } catch (e) { if (!e || e.name !== 'AbortError') setErr(String((e && e.message) || e)); }
    }
    async function loadFile() {
      if (!confirm(`Replace ALL data in this browser with the contents of ${pending.handle.name}? Every exam, question and result here is replaced.`)) return;
      try { await App.fileSync.attach(pending.handle, { load: pending.existing }); setPending(null); await reload(); }
      catch (e) { setErr(String((e && e.message) || e)); }
    }
    async function overwriteFile() {
      if (pending.theirs.sessions > pending.mine.sessions
        && !confirm(`${pending.handle.name} has more history than this browser (${plural(pending.theirs.sessions, 'exam/quiz', 'exams/quizzes')} against ${pending.mine.sessions}). Overwrite it anyway?`)) return;
      await App.fileSync.attach(pending.handle);
      setPending(null);
    }
    async function stop() {
      if (!confirm(`Stop auto-saving to ${fs.name}? The file stays where it is, but it won't be updated anymore.`)) return;
      await App.fileSync.disconnect();
    }

    let body;
    if (!fs.supported) body = html`
      <p class="muted">This browser can't keep a file up to date automatically; it works in Chrome and Edge. Here, download a backup now and then from <a href="#/bank">Questions → Backup</a>.</p>`;
    else if (pending) body = html`
      <div class="alert warn">
        <p><strong>${pending.handle.name}</strong>${` already holds Adaptive data${pending.theirs.at ? ` saved ${fmtDate(pending.theirs.at)}` : ''}: `
          + `${plural(pending.theirs.sessions, 'finished exam or quiz', 'finished exams and quizzes')} and ${plural(pending.theirs.questions, 'question')}. `
          + `This browser has ${plural(pending.mine.sessions, 'finished exam or quiz', 'finished exams and quizzes')} and ${plural(pending.mine.questions, 'question')}.`}</p>
        <div class="row gap">
          <button class="btn" onClick=${loadFile}>Load the file into this browser</button>
          <button class="btn" onClick=${overwriteFile}>Overwrite the file with this browser's data</button>
          <button class="btn ghost" onClick=${() => setPending(null)}>Cancel</button>
        </div>
      </div>`;
    else if (fs.status === 'off') body = html`
      <p class="muted">Pick a JSON file once, for example in a OneDrive or Dropbox folder, and Adaptive rewrites it a couple of seconds after every change: answers, finished exams and quizzes, levels, questions and settings. It's a full backup, so <a href="#/bank">Restore from backup</a> can load it here or in another browser.</p>
      <button class="btn primary" onClick=${choose}>Choose a file…</button>`;
    else body = html`
      <div class="sync-status">
        <span class=${'sync-dot ' + fs.status}></span>
        <div class="grow">
          ${fs.status === 'on' && html`<div>Saving to <strong>${fs.name}</strong></div>
            <div class="muted small">${fs.saving ? 'Saving…' : fs.lastSaved ? 'Last saved ' + fmtDate(fs.lastSaved) : 'Not saved yet'}. The browser shows only the file's name, not its folder.</div>`}
          ${fs.status === 'paused' && html`<div>Paused: <strong>${fs.name}</strong></div>
            <div class="muted small">After a restart the browser asks again before a page can write to a file.</div>`}
          ${fs.status === 'error' && html`<div>Stopped</div><div class="muted small">${fs.error}</div>`}
        </div>
      </div>
      <div class="row gap">
        ${fs.status === 'on' && html`<button class="btn" onClick=${() => App.fileSync.save()} disabled=${fs.saving}>Save now</button>`}
        ${fs.status === 'paused' && html`<button class="btn primary" onClick=${() => App.fileSync.resume()}>Allow and resume</button>`}
        <button class="btn" onClick=${choose}>${fs.status === 'error' ? 'Choose a file…' : 'Use another file…'}</button>
        <button class="btn ghost" onClick=${stop}>Stop auto-saving</button>
      </div>`;

    return html`<div class="card">
      <h3>Auto-save to a file</h3>
      ${body}
      ${err && html`<div class="msg bad">${err}</div>`}
    </div>`;
  }

  const UNDO_KEY = 'local:undoHistory'; // kept in this browser only, not in backups or the auto-save file
  const UNDO_DAYS = 30;

  function HistoryDanger({ st, reload, setSaved }) {
    const [open, setOpen] = useState(false);
    const [undo, setUndo] = useState(null);
    async function loadUndo() {
      const u = (await db.get('kv', UNDO_KEY))?.value;
      if (u && Date.now() - u.at > UNDO_DAYS * 864e5) { await db.del('kv', UNDO_KEY); setUndo(null); }
      else setUndo(u || null);
    }
    useEffect(() => { loadUndo(); }, []);

    async function restore() {
      const later = (await db.getAll('sessions')).some((s) => undo.examIds.includes(s.examId) && s.startedAt > undo.at);
      if (!confirm(`Bring back the history deleted ${fmtDate(undo.at)} (${undo.label})?`
        + (later ? '\n\nExams and quizzes taken since then are kept, but your level and the question ratings go back to the values from before the deletion.' : ''))) return;
      await db.bulkPut('sessions', undo.sessions);
      await db.bulkPut('attempts', undo.attempts);
      if (undo.profiles.length) await db.bulkPut('kv', undo.profiles);
      const r = new Map(undo.ratings.map((x) => [x.id, x]));
      const qs = (await db.getAll('questions')).filter((q) => r.has(q.id));
      if (qs.length) await db.bulkPut('questions', qs.map((q) => ({ ...q, rating: r.get(q.id).rating, ratingN: r.get(q.id).ratingN })));
      await db.del('kv', UNDO_KEY);
      setUndo(null);
      setSaved('History restored.');
      await reload();
    }
    async function discardUndo() {
      if (!confirm('Discard the undo copy? The deleted history can then only come back from a backup file.')) return;
      await db.del('kv', UNDO_KEY);
      setUndo(null);
    }
    async function deleted(snapshot) {
      setOpen(false);
      setUndo(snapshot);
      setSaved(`Deleted the history for ${snapshot.label}. You can still bring it back below.`);
      window.scrollTo(0, 0);
      await reload();
    }

    return html`<div class="card danger-zone">
      <h3>Danger zone</h3>
      ${undo && html`<div class="alert row gap">
        <span class="grow">History for <strong>${undo.label}</strong> was deleted ${fmtDate(undo.at)}: ${plural(undo.sessions.length, 'exam or quiz', 'exams and quizzes')}, ${plural(undo.attempts.length, 'answer')}. You can bring it back until ${fmtDate(undo.at + UNDO_DAYS * 864e5)}.</span>
        <button class="btn small" onClick=${restore}>Bring it back</button>
        <button class="btn small ghost" onClick=${discardUndo}>Discard</button>
      </div>`}
      <div class="danger-row">
        <div class="grow">
          <strong>Delete history</strong>
          <div class="muted small">Deletes exams and quizzes (finished or not), your answers, your level and the question ratings they produced, for one exam or for all of them. Questions, exam definitions, reference material, settings and calculators are kept.</div>
        </div>
        <button class="btn danger" onClick=${() => setOpen(true)}>Delete history…</button>
      </div>
      ${open && html`<${DeleteHistoryDialog} st=${st} hasUndo=${!!undo} onClose=${() => setOpen(false)} onDeleted=${deleted} />`}
    </div>`;
  }

  const DELETE_WAIT = 8; // seconds before the final button works

  function DeleteHistoryDialog({ st, hasUndo, onClose, onDeleted }) {
    const fs = useFileSync();
    const [scope, setScope] = useState('exam');
    const [data, setData] = useState(null);
    const [backedUp, setBackedUp] = useState(false);
    const [skipBackup, setSkipBackup] = useState(false);
    const [phrase, setPhrase] = useState('');
    const [wait, setWait] = useState(DELETE_WAIT);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const cancelRef = useRef(null);

    useEffect(() => {
      Promise.all(['sessions', 'attempts', 'kv', 'questions'].map((s) => db.getAll(s)))
        .then(([sessions, attempts, kv, questions]) => setData({ sessions, attempts, kv, questions }));
      cancelRef.current && cancelRef.current.focus();
    }, []);
    // Changing what gets deleted restarts the wait and asks for the phrase again.
    useEffect(() => {
      setWait(DELETE_WAIT);
      setPhrase('');
      const t = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000);
      return () => clearInterval(t);
    }, [scope]);
    useEffect(() => {
      const k = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
      addEventListener('keydown', k);
      return () => removeEventListener('keydown', k);
    }, [busy]);

    const ids = scope === 'all' ? st.exams.map((e) => e.id) : [st.examId];
    const label = scope === 'all' ? 'all exams' : st.exam.name;
    const want = scope === 'all' ? 'delete all history' : 'delete ' + st.exam.id.toLowerCase();
    const inScope = (x) => ids.includes(x.examId);
    const sess = data ? data.sessions.filter(inScope) : [];
    const att = data ? data.attempts.filter(inScope) : [];
    const prof = data ? data.kv.filter((r) => r.key.startsWith('profile:') && ids.includes(r.key.slice(8))) : [];
    const rated = data ? data.questions.filter((q) => inScope(q) && (q.ratingN || q.rating !== q.difficulty)) : [];
    const rows = st.exams.filter((e) => ids.includes(e.id)).map((e) => {
      const ss = sess.filter((s) => s.examId === e.id);
      const p = prof.find((r) => r.key === 'profile:' + e.id);
      return {
        e, p,
        exams: ss.filter((s) => s.kind === 'exam' && s.status === 'done').length,
        quizzes: ss.filter((s) => s.kind === 'quiz' && s.status === 'done').length,
        openExams: ss.filter((s) => s.kind === 'exam' && s.status !== 'done').length,
        openQuizzes: ss.filter((s) => s.kind === 'quiz' && s.status !== 'done').length,
        answers: att.filter((a) => a.examId === e.id).length,
      };
    }).filter((r) => r.exams || r.quizzes || r.openExams || r.openQuizzes || r.answers || r.p);
    const openCount = rows.reduce((n, r) => n + r.openExams + r.openQuizzes, 0);
    const nothing = data && !rows.length && !rated.length;
    const phraseOk = phrase.trim().toLowerCase() === want;
    const backupOk = backedUp || skipBackup;
    const ready = data && !nothing && phraseOk && backupOk && wait === 0 && !busy;

    async function backup() {
      download(`adaptive-backup-${new Date().toISOString().slice(0, 10)}.json`, await db.exportAll());
      setBackedUp(true);
    }
    async function doDelete() {
      if (!ready) return;
      setBusy(true);
      try {
        const snapshot = {
          at: Date.now(), label, examIds: ids, sessions: sess, attempts: att, profiles: prof,
          ratings: rated.map((q) => ({ id: q.id, rating: q.rating, ratingN: q.ratingN || 0 })),
        };
        await db.put('kv', { key: UNDO_KEY, value: snapshot }); // the undo copy goes first
        await db.bulkDel('sessions', sess.map((s) => s.id));
        await db.bulkDel('attempts', att.map((a) => a.id));
        if (prof.length) await db.bulkDel('kv', prof.map((r) => r.key));
        if (rated.length) await db.bulkPut('questions', rated.map((q) => ({ ...q, rating: q.difficulty, ratingN: 0 })));
        await onDeleted(snapshot);
      } catch (e) { setErr(String((e && e.message) || e)); setBusy(false); }
    }

    return html`<div class="modal-scrim" onClick=${(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dh-title">
        <div class="modal-header"><h3 id="dh-title">Delete history</h3></div>
        <div class="modal-body">
          <ol class="steps">
            <li class=${data && !nothing ? 'done' : ''}>
              <div class="step-title">Choose what to delete</div>
              <div class="seg">
                <button class=${scope === 'exam' ? 'on' : ''} onClick=${() => setScope('exam')}>Only ${st.exam.name}</button>
                <button class=${scope === 'all' ? 'on' : ''} onClick=${() => setScope('all')}>All exams (${st.exams.length})</button>
              </div>
              ${!data ? html`<p class="muted small">Counting…</p>`
                : nothing ? html`<p class="muted small">There's no history to delete for ${label}.</p>`
                : html`<table class="tbl compact">
                  <thead><tr><th>Exam</th><th>Exams</th><th>Quizzes</th><th>Answers</th><th>Level</th></tr></thead>
                  <tbody>${rows.map((r) => html`<tr>
                    <td>${r.e.name}</td>
                    <td class="nowrap">${r.exams}${r.openExams ? html` <span class="tag warn">+${r.openExams} unfinished</span>` : ''}</td>
                    <td class="nowrap">${r.quizzes}${r.openQuizzes ? html` <span class="tag warn">+${r.openQuizzes} unfinished</span>` : ''}</td>
                    <td>${r.answers}</td>
                    <td class="nowrap">${r.p ? html`${r.p.value.level.toFixed(2)} → ${st.settings.startLevel.toFixed(2)}` : html`<span class="muted">start</span>`}</td>
                  </tr>`)}</tbody>
                </table>
                <p class="muted small">${rated.length ? `${plural(rated.length, 'question rating')} ${rated.length === 1 ? 'goes back to its' : 'go back to their'} starting estimate. ` : ''}Questions, exam definitions, reference material, settings and calculators are kept.</p>
                ${openCount > 0 && html`<div class="msg bad">${plural(openCount, 'exam or quiz', 'exams and quizzes')} still in progress will be deleted too.</div>`}`}
            </li>
            <li class=${backupOk ? 'done' : ''}>
              <div class="step-title">Keep a copy</div>
              <div class="row gap">
                <button class=${'btn' + (backedUp ? ' on' : '')} onClick=${backup}>${backedUp ? '✓ Backup downloaded' : 'Download a backup'}</button>
                <label class="small"><input type="checkbox" checked=${skipBackup} onChange=${(e) => setSkipBackup(e.target.checked)} /> Delete without a backup</label>
              </div>
              <p class="muted small">This browser also keeps an undo copy for ${UNDO_DAYS} days${hasUndo ? ', which replaces the undo copy of your earlier deletion' : ''}. Clearing the browser's data deletes it.
                ${fs.status === 'on' && html` Your auto-save file <strong>${fs.name}</strong> is updated too, so it won't keep the deleted history.`}</p>
            </li>
            <li class=${phraseOk ? 'done' : ''}>
              <div class="step-title">Type <code>${want}</code> to confirm</div>
              <input class="confirm-input" value=${phrase} onInput=${(e) => setPhrase(e.target.value)} placeholder=${want} autocomplete="off" spellcheck="false" disabled=${nothing} />
            </li>
          </ol>
          ${err && html`<div class="msg bad">${err}</div>`}
        </div>
        <div class="modal-footer">
          <button class="btn" ref=${cancelRef} onClick=${onClose} disabled=${busy}>Cancel</button>
          <button class="btn danger solid" onClick=${doDelete} disabled=${!ready}>
            ${busy ? 'Deleting…' : `Delete history for ${label}` + (wait > 0 ? ` (${wait})` : '')}
          </button>
        </div>
      </div>
    </div>`;
  }

  App.fileSync.init().catch((e) => console.error('Auto-save setup failed:', e));
  const rootEl = document.getElementById('root');
  rootEl.innerHTML = '';
  render(html`<${Root} />`, rootEl);
})();
