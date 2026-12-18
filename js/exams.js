// Built-in exam definitions. Add more exams here or in the app (Settings → Exams).
// topics: id (used in question files), name, and the syllabus weight range in percent.
// Exam generation splits questions across topics in proportion to the middle of each range.
// references: material available during the exam, opened with the "Tables" button.
//   { id, type: 'builtin', builtin: 'normal-table', name }  computed in js/tables.js
//   { id, type: 'file', name, mime, fileKey }               an uploaded PDF/image (Settings → Exam definition)
window.App = window.App || {};

App.builtinExams = [
  {
    id: 'P',
    name: 'Exam P — Probability',
    numQuestions: 30,
    durationMin: 180,
    builtin: true,
    topics: [
      { id: 'general-probability', name: 'General Probability', min: 23, max: 30 },
      { id: 'univariate', name: 'Univariate Random Variables', min: 44, max: 50 },
      { id: 'multivariate', name: 'Multivariate Random Variables', min: 23, max: 30 },
    ],
    references: [
      { id: 'normal', type: 'builtin', builtin: 'normal-table', name: 'Normal table' },
    ],
  },
  {
    id: 'FM',
    name: 'Exam FM — Financial Mathematics',
    numQuestions: 35,
    durationMin: 150,
    builtin: true,
    topics: [
      { id: 'time-value', name: 'Time Value of Money', min: 10, max: 15 },
      { id: 'annuities', name: 'Annuities / Cash Flows with Non-Contingent Payments', min: 15, max: 20 },
      { id: 'loans', name: 'Loans', min: 10, max: 20 },
      { id: 'bonds', name: 'Bonds', min: 10, max: 20 },
      { id: 'cash-flows-portfolios', name: 'General Cash Flows and Portfolios', min: 15, max: 20 },
      { id: 'immunization', name: 'Immunization', min: 10, max: 15 },
      { id: 'swaps', name: 'Interest Rate Swaps', min: 0, max: 10 },
      { id: 'interest-determinants', name: 'Determinants of Interest Rates', min: 0, max: 10 },
    ],
    references: [],
  },
  {
    // Weights from the SOA FAM syllabus (February 2026). Topics 1-6 are the former FAM-S, 7-10 the former FAM-L.
    // The real exam provides "Tables for FAM" (upload the PDF in Settings) and a normal distribution calculator.
    id: 'FAM',
    name: 'Exam FAM — Fundamentals of Actuarial Mathematics',
    numQuestions: 34,
    durationMin: 210,
    builtin: true,
    topics: [
      { id: 'st-coverages', name: 'Short-Term Insurance and Reinsurance Coverages', min: 5, max: 10 },
      { id: 'sfa-models', name: 'Severity, Frequency, and Aggregate Models', min: 12.5, max: 17.5 },
      { id: 'parametric-estimation', name: 'Parametric Estimation', min: 2.5, max: 7.5 },
      { id: 'credibility', name: 'Introduction to Credibility', min: 2.5, max: 5 },
      { id: 'st-pricing-reserving', name: 'Pricing and Reserving for Short-Term Coverages', min: 10, max: 15 },
      { id: 'option-pricing', name: 'Option Pricing Fundamentals', min: 2.5, max: 7.5 },
      { id: 'lt-coverages', name: 'Long-Term Coverages and Retirement Programs', min: 2.5, max: 5 },
      { id: 'mortality-models', name: 'Mortality Models', min: 10, max: 15 },
      { id: 'pv-random-variables', name: 'Present Value Random Variables (Long-Term)', min: 12.5, max: 20 },
      { id: 'premiums-policy-values', name: 'Premium and Policy Value Calculation', min: 15, max: 22.5 },
    ],
    references: [
      { id: 'normal', type: 'builtin', builtin: 'normal-table', name: 'Normal table' },
    ],
  },
  {
    // Weights from the SOA SRM syllabus (May 2026). The real exam provides standard normal, t and chi-square tables.
    id: 'SRM',
    name: 'Exam SRM — Statistics for Risk Modeling',
    numQuestions: 35,
    durationMin: 210,
    builtin: true,
    topics: [
      { id: 'stat-learning-basics', name: 'Basics of Statistical Learning', min: 5, max: 10 },
      { id: 'linear-models', name: 'Linear Models', min: 40, max: 50 },
      { id: 'time-series', name: 'Time Series Models', min: 10, max: 15 },
      { id: 'decision-trees', name: 'Decision Trees', min: 20, max: 25 },
      { id: 'unsupervised-learning', name: 'Unsupervised Learning Techniques', min: 10, max: 15 },
    ],
    references: [
      { id: 'normal', type: 'builtin', builtin: 'normal-table', name: 'Normal table' },
      { id: 't', type: 'builtin', builtin: 't-table', name: 't table' },
      { id: 'chi2', type: 'builtin', builtin: 'chi-square-table', name: 'Chi-square table' },
    ],
  },
  {
    // Written-answer exam (self-graded in the app). SOA ASTAM syllabus, October 2026:
    // 3 hours, 6 questions worth 60 points (5 answered on paper, 1 in Excel).
    id: 'ASTAM',
    name: 'Exam ASTAM — Advanced Short-Term Actuarial Mathematics',
    numQuestions: 6,
    durationMin: 180,
    builtin: true,
    topics: [
      { id: 'severity-models', name: 'Severity Models', min: 8, max: 18 },
      { id: 'aggregate-models', name: 'Aggregate Models', min: 12, max: 22 },
      { id: 'coverage-modifications', name: 'Coverage Modifications', min: 8, max: 18 },
      { id: 'parametric-models', name: 'Construction and Selection of Parametric Models', min: 14, max: 24 },
      { id: 'credibility', name: 'Credibility', min: 12, max: 20 },
      { id: 'reserving-pricing', name: 'Reserving and Pricing for Short-Term Coverages', min: 15, max: 29 },
    ],
    references: [
      { id: 'normal', type: 'builtin', builtin: 'normal-table', name: 'Normal table' },
      { id: 't', type: 'builtin', builtin: 't-table', name: 't table' },
      { id: 'chi2', type: 'builtin', builtin: 'chi-square-table', name: 'Chi-square table' },
    ],
  },
];
