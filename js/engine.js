// The adaptive engine: level updates, question ratings, exam generation, mastery.
// Nothing here touches the DOM or the database, so it is easy to test and tweak.
window.App = window.App || {};

App.engine = (function () {
  const DEFAULT_SETTINGS = {
    startLevel: 3,      // level before your first counted exam
    high: 70,           // score (%) above which your level goes up
    low: 50,            // score (%) below which your level goes down
    stepPerPoint: 0.12, // level change per percentage point beyond a threshold
    diffShift: 10,      // thresholds move this many points per level the exam is harder/easier than your level
    maxStep: 2.5,       // cap on the level change from a single exam
    blankLimit: 25,     // exams with more than this % unanswered don't count
    slope: 0.42,        // rating model: how fast P(correct) changes per level of difficulty
    targetP: 0.6,       // rating model: P(correct) on a question whose rating equals your ability
    ratingK: 1.2,       // how fast a new question's rating moves (shrinks as it gets attempts)
    abilityK: 0.15,     // how fast your practice rating moves per question
    slowFactor: 2,      // a correct answer taking > slowFactor x the exam's average time per question counts as a weaker correct
  };

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const logit = (p) => Math.log(p / (1 - p));
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const topicWeight = (t) => (Number(t.min) + Number(t.max)) / 2 || 1;
  const primaryTopic = (q) => (q.topics && q.topics[0]) || '_none';
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---- Rating model -------------------------------------------------------
  // Probability that someone with ability `ability` answers a question of difficulty `diff` correctly.
  // Both are on the same 0-10 scale as the level.
  function pCorrect(ability, diff, s) {
    return 1 / (1 + Math.exp(-(s.slope * (ability - diff) + logit(s.targetP))));
  }

  // ---- Level update (the ADAPT-style threshold rule) ----------------------
  function levelChange({ level, scorePct, actualDifficulty, s }) {
    const shift = s.diffShift * (actualDifficulty - level); // harder exam => lower thresholds
    const hi = s.high - shift;
    const lo = s.low - shift;
    let delta = 0;
    if (scorePct > hi) delta = Math.min(s.maxStep, s.stepPerPoint * (scorePct - hi));
    else if (scorePct < lo) delta = -Math.min(s.maxStep, s.stepPerPoint * (lo - scorePct));
    const after = round(clamp(level + delta, 0, 10), 2);
    return { hi: round(hi, 1), lo: round(lo, 1), delta: round(after - level, 2), after };
  }

  // ---- History helpers ----------------------------------------------------
  function lastSeenMap(attempts) {
    const m = {};
    for (const a of attempts) if (!m[a.questionId] || a.at > m[a.questionId].at) m[a.questionId] = a;
    return m;
  }
  function recencyPenalty(q, last, now) {
    const a = last[q.id];
    if (!a) return 0;
    const days = (now - a.at) / 864e5;
    return days < 3 ? 3 : days < 14 ? 1.5 : 0.5;
  }

  // ---- Exam generation ----------------------------------------------------
  function topicQuotas(exam, n) {
    const ws = exam.topics.map(topicWeight);
    const tot = ws.reduce((a, b) => a + b, 0);
    const raw = ws.map((w) => (w / tot) * n);
    const base = raw.map(Math.floor);
    const rem = n - base.reduce((a, b) => a + b, 0);
    const order = raw.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0]);
    for (let k = 0; k < rem; k++) base[order[k % order.length][1]]++;
    const out = {};
    exam.topics.forEach((t, i) => (out[t.id] = base[i]));
    return out;
  }

  // Picks n questions following the syllabus weights, with average rating close to `target`,
  // preferring questions you haven't seen recently.
  function generateExam({ exam, questions, attempts, target, n }) {
    n = Math.min(n, questions.length);
    const now = Date.now();
    const last = lastSeenMap(attempts);
    const cost = new Map(questions.map((q) => [q.id, Math.abs(q.rating - target) + recencyPenalty(q, last, now) + Math.random() * 0.8]));
    const byCost = (a, b) => cost.get(a.id) - cost.get(b.id);
    const quotas = topicQuotas(exam, n);
    const chosen = new Set();
    const picked = [];

    for (const t of exam.topics) {
      const pool = questions.filter((q) => primaryTopic(q) === t.id).sort(byCost);
      for (const q of pool.slice(0, quotas[t.id])) { picked.push(q); chosen.add(q.id); }
    }
    if (picked.length < n) {
      const rest = questions.filter((q) => !chosen.has(q.id)).sort(byCost);
      for (const q of rest.slice(0, n - picked.length)) { picked.push(q); chosen.add(q.id); }
    }

    // Swap questions (within the same topic) to pull the average difficulty toward the target.
    for (let it = 0; it < 60; it++) {
      const err = avg(picked.map((q) => q.rating)) - target;
      if (Math.abs(err) < 0.05) break;
      let best = null;
      for (let i = 0; i < picked.length; i++) {
        const a = picked[i];
        for (const b of questions) {
          if (chosen.has(b.id) || primaryTopic(b) !== primaryTopic(a)) continue;
          const newErr = Math.abs(err + (b.rating - a.rating) / picked.length) + recencyPenalty(b, last, now) * 0.05;
          if (newErr < Math.abs(err) - 0.01 && (!best || newErr < best.score)) best = { i, b, score: newErr };
        }
      }
      if (!best) break;
      chosen.delete(picked[best.i].id);
      picked[best.i] = best.b;
      chosen.add(best.b.id);
    }

    shuffle(picked);
    return { questionIds: picked.map((q) => q.id), actualDifficulty: round(avg(picked.map((q) => q.rating)), 2) };
  }

  // ---- Quiz building ------------------------------------------------------
  function quizPool({ questions, attempts, topics, dmin, dmax, filter }) {
    const last = lastSeenMap(attempts);
    const flagged = new Set(attempts.filter((a) => a.flagged).map((a) => a.questionId));
    let pool = questions.filter((q) => (!topics.length || q.topics.some((t) => topics.includes(t))) && q.rating >= dmin && q.rating <= dmax);
    if (filter === 'unseen') pool = pool.filter((q) => !last[q.id]);
    if (filter === 'missed') pool = pool.filter((q) => last[q.id] && !last[q.id].correct);
    if (filter === 'flagged') pool = pool.filter((q) => flagged.has(q.id));
    return pool;
  }
  function buildQuiz(opts) {
    const last = lastSeenMap(opts.attempts);
    const now = Date.now();
    const pool = quizPool(opts).map((q) => [recencyPenalty(q, last, now) + Math.random() * 2, q]);
    pool.sort((a, b) => a[0] - b[0]);
    return pool.slice(0, opts.n).map((x) => x[1].id);
  }

  // ---- Finishing a session ------------------------------------------------
  // Scores the session, updates question ratings and your practice rating, and (for real exams) your level.
  function finishSession({ session, exam, questionsById, profile, s }) {
    const ids = session.questionIds;
    const n = ids.length;
    const expSec = (exam.durationMin * 60) / exam.numQuestions;
    const now = Date.now();
    let ability = profile.ability;
    let correct = 0;
    let answered = 0;
    const attempts = [];
    const qUpdates = [];

    for (const qid of ids) {
      const q = questionsById[qid];
      if (!q) continue;
      const secs = Math.round((session.timeSpent && session.timeSpent[qid]) || 0);
      let ans, attempted, score, partGrades;
      if (isWritten(q)) {
        // Self-graded written question: score = graded points / total points.
        partGrades = writtenGrades(session, q);
        const graded = partGrades.some((g) => g != null);
        attempted = writtenAttempted(session, qid) || partGrades.some((g) => g > 0);
        if (session.kind === 'quiz' && !graded) continue; // only parts you graded count in a quiz
        score = writtenScore(q, partGrades);
        ans = attempted || graded ? 'written' : null;
      } else {
        ans = session.answers[qid] || null;
        if (session.kind === 'quiz' && !ans) continue; // unanswered quiz questions are simply skipped
        attempted = !!ans;
        score = ans !== null && ans === q.answer ? 1 : 0;
      }
      if (attempted) {
        answered++;
        const y = isWritten(q) ? score : score === 1 ? (secs > s.slowFactor * expSec ? 0.8 : 1) : 0;
        const p = pCorrect(ability, q.rating, s);
        const k = Math.max(0.15, s.ratingK / (1 + 0.3 * (q.ratingN || 0)));
        qUpdates.push({ ...q, rating: round(clamp(q.rating - k * (y - p), 0, 10), 2), ratingN: (q.ratingN || 0) + 1 });
        ability = clamp(ability + s.abilityK * (y - p), 0, 10);
      }
      correct += score;
      attempts.push({
        id: uid(), sessionId: session.id, examId: session.examId, questionId: qid, kind: session.kind,
        answer: ans, correct: score >= 0.5, score: round(score, 4), partGrades,
        seconds: secs, flagged: !!(session.flagged && session.flagged[qid]), at: now,
      });
    }

    correct = round(correct, 2);
    const total = session.kind === 'quiz' ? attempts.length : n;
    const scorePct = total ? round((correct / total) * 100, 1) : 0;
    const out = { ...session, status: 'done', finishedAt: now, correct, total, answered, scorePct, counted: false };
    const newProfile = { ...profile, ability: round(ability, 3) };

    if (session.kind === 'exam') {
      out.levelBefore = profile.level;
      if (session.custom) out.notCountedReason = 'Custom exams don’t count toward your level.';
      else if (((n - answered) / n) * 100 > s.blankLimit) out.notCountedReason = `More than ${s.blankLimit}% of the questions were left blank.`;
      else {
        const c = levelChange({ level: profile.level, scorePct, actualDifficulty: session.actualDifficulty, s });
        Object.assign(out, { counted: true, levelAfter: c.after, levelDelta: c.delta, hi: c.hi, lo: c.lo });
        newProfile.level = c.after;
      }
    }
    return { session: out, attempts, qUpdates, profile: newProfile };
  }

  // ---- Mastery (0-100) ----------------------------------------------------
  // Per topic: recency- and difficulty-weighted accuracy, scaled down until you've covered enough of the topic.
  function mastery({ exam, questions, attempts }) {
    const now = Date.now();
    const qById = Object.fromEntries(questions.map((q) => [q.id, q]));
    const per = {};
    for (const t of exam.topics) per[t.id] = { w: 0, wy: 0, seen: new Set(), pool: 0 };
    for (const q of questions) for (const t of q.topics) if (per[t]) per[t].pool++;
    for (const a of attempts) {
      if (!a.answer) continue;
      const q = qById[a.questionId];
      if (!q) continue;
      const w = Math.pow(0.5, (now - a.at) / 864e5 / 21) * (0.6 + q.rating / 10);
      const y = attemptScore(a);
      for (const t of q.topics) { const p = per[t]; if (!p) continue; p.w += w; p.wy += y * w; p.seen.add(q.id); }
    }
    const topics = exam.topics.map((t) => {
      const p = per[t.id];
      const accuracy = p.w ? p.wy / p.w : 0;
      const coverage = p.pool ? Math.min(1, p.seen.size / Math.min(p.pool, 25)) : 0;
      return { id: t.id, name: t.name, score: Math.round(100 * accuracy * coverage), accuracy, seen: p.seen.size, pool: p.pool };
    });
    const ws = exam.topics.map(topicWeight);
    const overall = Math.round(topics.reduce((sum, t, i) => sum + t.score * ws[i], 0) / ws.reduce((a, b) => a + b, 0));
    return { overall, topics };
  }

  // ---- Written-answer questions ------------------------------------------
  // A written question has a case stem plus parts [{label, points, stem, solution}]. You self-grade
  // each part: 1 = got it, 0.5 = partly, 0 = missed. Its score is the graded share of its points.
  const GRADES = [
    { value: 1, label: 'Got it', cls: 'ok' },
    { value: 0.5, label: 'Partly', cls: 'partly' },
    { value: 0, label: 'Missed', cls: 'bad' },
  ];
  const isWritten = (q) => q && q.type === 'written';
  const writtenGrades = (session, q) => q.parts.map((_, i) => {
    const g = session.grades && session.grades[q.id] && session.grades[q.id][i];
    return g === undefined || g === null ? null : Number(g);
  });
  const totalPoints = (q) => q.parts.reduce((a, p) => a + p.points, 0);
  const writtenScore = (q, grades) => {
    const tot = totalPoints(q);
    return tot ? q.parts.reduce((a, p, i) => a + p.points * (grades[i] || 0), 0) / tot : 0;
  };
  function writtenAttempted(session, qid) {
    const w = session.work && session.work[qid];
    return !!(w && (w.attempted || (w.notes || []).some((t) => t && t.trim())));
  }
  // Questions in a session still waiting for a self-grade on at least one part.
  function ungradedParts(session, questionsById) {
    let n = 0;
    for (const qid of session.questionIds) {
      const q = questionsById[qid];
      if (isWritten(q)) n += writtenGrades(session, q).filter((g) => g == null).length;
    }
    return n;
  }
  const attemptScore = (a) => (a.score != null ? a.score : a.correct ? 1 : 0);

  // ---- Question import ----------------------------------------------------
  function normalizeQuestion(raw, examId, existing) {
    const diff = clamp(Number(raw.difficulty ?? 5) || 5, 0, 10);
    const written = raw.type === 'written';
    const choices = written ? [] : (raw.choices || []).map((c) => String(c ?? '').trim());
    while (choices.length && !choices[choices.length - 1]) choices.pop();
    let answer = raw.answer;
    if (typeof answer === 'number') answer = LETTERS[answer];
    answer = written ? '' : String(answer || '').trim().toUpperCase();
    const q = {
      id: String(raw.id || uid()),
      examId,
      type: written ? 'written' : 'choice',
      source: String(raw.source || ''),
      topics: Array.isArray(raw.topics) ? raw.topics.map(String) : raw.topics ? [String(raw.topics)] : [],
      difficulty: diff,
      rating: existing ? existing.rating : raw.rating != null ? Number(raw.rating) : diff,
      ratingN: existing ? existing.ratingN : Number(raw.ratingN || 0),
      stem: String(raw.stem || ''),
      choices,
      answer,
      solution: String(raw.solution || ''),
      figure: raw.figure || null,
      needsReview: !!raw.needsReview,
      createdAt: existing ? existing.createdAt : Date.now(),
    };
    if (written) {
      q.parts = (raw.parts || []).map((p, i) => ({
        label: String((p && p.label) || `(${String.fromCharCode(97 + i)})`),
        points: Number(p && p.points) || 0,
        stem: String((p && p.stem) || ''),
        solution: String((p && p.solution) || ''),
      }));
      q.excel = !!raw.excel;
    }
    return q;
  }
  function validateQuestion(q, exam) {
    const errs = [];
    if (isWritten(q)) {
      if (!q.parts.length) errs.push('no parts');
      q.parts.forEach((p) => {
        if (!p.stem.trim()) errs.push(`${p.label}: empty text`);
        if (!p.solution.trim()) errs.push(`${p.label}: empty solution`);
        if (!(p.points > 0)) errs.push(`${p.label}: points must be positive`);
      });
    } else {
      if (!q.stem.trim()) errs.push('empty stem');
      if (q.choices.length < 2) errs.push('fewer than 2 choices');
      if (q.choices.some((c) => !c)) errs.push('an empty choice');
      const ai = LETTERS.indexOf(q.answer);
      if (ai < 0 || ai >= q.choices.length) errs.push(`answer "${q.answer}" is not one of the choices`);
    }
    const unknown = q.topics.filter((t) => !exam.topics.some((x) => x.id === t));
    return { errs, unknown };
  }
  // Accepts {exam, questions:[...]} or a bare array. Returns questions ready to save plus messages.
  function parseQuestionFile(data, exams, currentExamId, existingById) {
    const arr = Array.isArray(data) ? data : data && Array.isArray(data.questions) ? data.questions : null;
    if (!arr) throw new Error('Expected a list of questions (or an object with a "questions" list).');
    const examId = (!Array.isArray(data) && data.exam) || currentExamId;
    const exam = exams.find((e) => e.id === examId);
    if (!exam) throw new Error(`The file is for exam "${examId}", which isn't defined yet. Add it in Settings first.`);
    const ok = [];
    const problems = [];
    const unknownTopics = new Set();
    arr.forEach((raw, i) => {
      const q = normalizeQuestion(raw, examId, existingById[raw.id]);
      const v = validateQuestion(q, exam);
      v.unknown.forEach((t) => unknownTopics.add(t));
      if (v.errs.length) problems.push(`#${i + 1} (${raw.id || 'no id'}): ${v.errs.join(', ')}`);
      else ok.push(q);
    });
    return { examId, questions: ok, problems, unknownTopics: [...unknownTopics] };
  }

  return {
    DEFAULT_SETTINGS, LETTERS, uid, round, clamp, primaryTopic, topicWeight,
    pCorrect, levelChange, generateExam, quizPool, buildQuiz, finishSession, mastery,
    normalizeQuestion, validateQuestion, parseQuestionFile, lastSeenMap,
    GRADES, isWritten, writtenGrades, writtenScore, writtenAttempted, ungradedParts, totalPoints, attemptScore,
  };
})();
