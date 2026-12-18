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
];
