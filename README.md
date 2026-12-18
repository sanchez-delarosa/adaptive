# Adaptive

A personal adaptive practice engine for actuarial exams, inspired by Coaching Actuaries' ADAPT (not affiliated with it). Practice exams adjust to your level; you bring the questions. Runs entirely in your browser, with no server and no account.

**No questions are included.** Each user loads their own question files, for example the free SOA sample questions converted with the guide in [CONVERTING.md](CONVERTING.md). Your questions, results and uploaded tables are stored only in your own browser. Nothing is uploaded anywhere, and nobody else using the app can see them.

## Running it

- **Online:** if this repository has GitHub Pages enabled, open its Pages URL. Nothing to install.
- **Locally:** download the repository and double-click `index.html` (Chrome or Edge recommended), or serve it with `python -m http.server 5173` and open http://localhost:5173.

The first load needs internet for the math and Markdown libraries (loaded from a CDN).

Your data lives in the browser's storage for that exact address. The online version, the local file and localhost each count as a separate place, and so does each browser and device. Use **Questions → Download full backup** regularly, and **Restore** to move your data to another browser or computer.

In Chrome and Edge, **Settings → Auto-save to a file** keeps a JSON file up to date for you: pick the file once (a OneDrive or Dropbox folder works well) and the app rewrites it a couple of seconds after every change. It's an ordinary full backup, so **Restore** reads it anywhere. After a browser restart the browser may ask again before the page can write to the file; a banner offers **Allow and resume**. Firefox and Safari don't support this, so download backups there.

**Settings → Delete history** erases exams and quizzes, answers, levels and the question ratings they produced, for one exam or for all of them (questions, exams, reference material and settings are kept). It asks you to review what goes, download a backup (or say you don't want one), type a confirmation phrase and wait a few seconds. The browser then keeps an undo copy for 30 days, shown in the same card.

## First steps

1. Go to **Questions → Import JSON…** and load your question files. To try the app first, load [data/example-p.json](data/example-p.json) (three sample questions).
2. Take an **Exam** (counts toward your level) or a **Quiz** (instant feedback, doesn't move your level).
3. To build a real question bank, follow [CONVERTING.md](CONVERTING.md). Check files with `python tools/validate_questions.py <file>` before importing.

## Publishing your own copy (GitHub Pages)

1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings → Pages**, set *Source* to *Deploy from a branch*, choose `main` and `/ (root)`, and save.
3. After a minute the app is live at `https://<your-user>.github.io/<repo-name>/`.

The site is static, so there's no server to run or pay for. `data/` is git-ignored except for the README and examples, so converted questions never get published by accident.

## How it works

- **Level (0–10):** after each full, non-custom exam:
  - threshold_up = 70% − 10 × (exam difficulty − your level)
  - threshold_down = 50% − 10 × (exam difficulty − your level)
  - above threshold_up → level += 0.12 × (score − threshold_up), capped at 2.5
  - below threshold_down → level −= 0.12 × (threshold_down − score), capped at 2.5
  - more than 25% blank → doesn't count
  All constants are editable in **Settings**.
- **Exam generation:** questions are split across topics in proportion to the syllabus weights, with average difficulty close to your level, preferring questions you haven't seen recently.
- **Question difficulty:** starts at the estimate in the question file, then adapts Elo-style to your results (an easy-rated question you miss gets harder; a hard one you get right gets easier). Correct answers that took more than 2× the average time per question count as weaker evidence.
- **Mastery (0–100):** per topic, recency- and difficulty-weighted accuracy × coverage (how many of the topic's questions you've seen, up to 25).

## Adding another exam

**Settings → Exam definition → New exam**: give it an id (e.g. `FM`), name, questions per exam, minutes, and topics, one per line:

```
interest | Interest Theory | 10 | 15
annuities | Annuities and Loans | 15 | 20
```

Topic ids are what question files refer to. Built-in exams live in `js/exams.js`.

## Reference tables during exams

Each exam can have reference material, opened with the **Tables** button on the exam and quiz screens (a side panel, like the on-screen tables in the real exam).

- **Built-in:** a standard normal table (Φ(z) for z = 0.00–3.49, plus common percentiles), computed exactly in `js/tables.js`. Exam P has it by default.
- **Uploaded:** in **Settings → Exam definition → Reference material**, upload any PDF or image, for example the SOA's tables for FAM-L or FAM-S. Several files per exam are fine; each gets its own tab.

Uploaded files are stored in the browser with everything else and are included in backups.

## Calculator

The calculator button in the top bar (and **Calculator** on the exam and quiz screens) opens simulators of two calculators the SOA allows; switch between them with the tabs at the top of the panel. It docks at the right; drag its title bar to move it. Click the keys, or type digits, `+ - * / ^ ( )`, Enter, Backspace, Esc (clear) and the arrow keys while it has focus. Each calculator's memory and settings are kept in the browser, like the real ones keep them when switched off.

- **TI-30XS MultiView:** MathPrint and Classic modes, exact answers (fractions, square roots, multiples of π) with the ◂▸ toggle, Float/Fix/Sci/Eng, angle modes and DMS, the PRB, angle, data, stat, table, recall, constant (K) and reset menus, three data lists with formulas, 1-Var and 2-Var statistics with linear regression.
- **BA II Plus Professional:** chain (Chn) and AOS calculation, TVM with P/Y, C/Y and BGN/END, and the amortization, cash flow (NPV, NFV, payback, discounted payback, IRR, MOD), bond (price, yield, accrued interest, modified duration), depreciation (SL, SYD, DB, DBX), statistics (LIN, Ln, EXP, PWR, 1-V), percent change, interest conversion, date, profit margin, breakeven, memory and format worksheets, plus the 10 memories, memory arithmetic, the constant (K), ANS, ROUND and the Error 1–7 messages. The French depreciation methods (SLF, DBF) aren't included.

Both follow TI's guidebooks and were checked against their worked examples. They are original code that models the calculators' behaviour, not TI software, so check anything surprising against your own calculator.

## Question file format

```json
{
  "format": "adaptive/questions@1",
  "exam": "P",
  "questions": [
    {
      "id": "soa-p-001",
      "source": "SOA Exam P Sample #1",
      "topics": ["general-probability"],
      "difficulty": 3,
      "stem": "Markdown with $\\LaTeX$. Money is written \\$500.",
      "choices": ["24%", "36%", "41%", "52%", "60%"],
      "answer": "D",
      "solution": "Markdown + LaTeX",
      "figure": "figures/optional-image.png",
      "needsReview": false
    }
  ]
}
```

- `topics`: the first one is the main topic used for syllabus weighting.
- `difficulty`: starting estimate on the 0–10 scale (5 = a typical exam question).
- Math: `$...$` inline, `$$...$$` display. A literal dollar sign must be `\$` (in JSON: `"\\$"`).
- Importing a file again updates question text but keeps each question's learned difficulty.

### Written-answer questions (self-graded)

For written exams such as ASTAM, a question can have parts instead of choices:

```json
{
  "id": "soa-astam-09",
  "type": "written",
  "source": "SOA Exam ASTAM Sample Question 9",
  "topics": ["credibility"],
  "difficulty": 5,
  "stem": "Case text and data shared by all parts",
  "parts": [
    { "label": "(a)", "points": 3, "stem": "Part text", "solution": "Model solution" },
    { "label": "(b)", "points": 7, "stem": "Part text", "solution": "Model solution" }
  ],
  "excel": false
}
```

- **In an exam** you work the parts (on paper, or in the optional boxes) with no solutions shown. After you submit, a self-grading screen shows each part's model solution; mark it **Got it** (full points), **Partly** (half) or **Missed**. The exam is scored, and your level updated, when you finish grading.
- **In a quiz** you reveal and grade one part at a time.
- A question's score is its graded points divided by its total points. Ratings, mastery and the level rule use that fraction in place of right/wrong.
- `"excel": true` marks a question meant to be worked in a spreadsheet.

## Files

- `index.html`: entry point
- `js/engine.js`: level rule, ratings, exam generator, mastery (no UI, easy to tweak)
- `js/app.js`: interface
- `js/db.js`: browser storage (IndexedDB)
- `js/filesync.js`: auto-save to a JSON file (Chrome and Edge)
- `js/render.js`: Markdown + LaTeX rendering
- `js/exams.js`: built-in exam definitions
- `js/calc/ti30xs.js`, `js/calc/ba2pro.js`, `css/calc.css`: calculator simulators (TI-30XS MultiView, BA II Plus Professional)
- `data/`: your question files (git-ignored, except the README and examples)
- `tools/validate_questions.py`: checks question files before import
- `CONVERTING.md`: how to turn PDFs into question files

## Notes

- The level rule's constants come from public information about ADAPT (70%/50% thresholds) and from fitting a few published exam results. They are estimates, and all of them are editable in Settings.
- The Exam P syllabus weights in `js/exams.js` are worth checking against the current SOA syllabus.
- SOA sample questions are © Society of Actuaries. Keep converted files for personal use; don't publish them.
