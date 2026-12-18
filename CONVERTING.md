# Making question files

The app needs questions in its JSON format (see [README.md](README.md#question-file-format)). You have three options:

1. **Write them in the app:** Questions → Write a question. A live preview shows the rendered Markdown and LaTeX.
2. **Write JSON by hand:** copy [data/example-p.json](data/example-p.json) and edit it.
3. **Convert PDFs with an AI assistant** (for example, the free SOA sample question and solution PDFs). This is the fastest route for hundreds of questions. The rest of this page covers it.

Copyright: SOA sample questions are free to download but are © Society of Actuaries. Converting them for your own study is fine. Don't commit or publish the converted files. The `data/` folder is git-ignored for this reason.

## Converting PDFs with Claude (or any other LLM)

Plain PDF-to-text tools mangle math (fractions, integrals, subscripts), so give the assistant the PDF **pages as images**. Claude reads PDF pages directly, for example in Claude Code or by attaching the PDF on claude.ai.

Work in **batches of about 60 questions**: it keeps transcriptions accurate and makes problems easy to find. Use one output file per batch (`soa-p-001-060.json`, `soa-p-061-120.json`, …). Batches are independent, so several can run at once.

### Prompt template

Replace the parts in `<angle brackets>`.

> Convert questions `<first>`–`<last>` of the `<exam name>` sample questions, together with their official solutions, into a JSON question file.
>
> Questions PDF: `<path>`. Solutions PDF: `<path>`. Read the pages as images. Each solution starts with "N. Solution: X", where X is the correct letter. Skip any question number that doesn't exist and tell me which ones.
>
> Write the output to `<output path>` in exactly this format:
>
> ```json
> {
>   "format": "adaptive/questions@1",
>   "exam": "<exam id, e.g. P>",
>   "questions": [
>     {
>       "id": "<prefix>-001",
>       "source": "<e.g. SOA Exam P Sample #1>",
>       "topics": ["<primary topic id>"],
>       "difficulty": 3,
>       "stem": "Markdown + LaTeX",
>       "choices": ["A text", "B text", "C text", "D text", "E text"],
>       "answer": "D",
>       "solution": "Markdown + LaTeX"
>     }
>   ]
> }
> ```
>
> Rules:
> - ids are zero-padded to 3 digits and match the source number.
> - topics: the first entry is the primary topic, chosen from: `<topic ids with one-line descriptions>`.
> - difficulty: your estimate from 1 to 10 for this exam (5 = a typical exam question, 1–2 = one-step plug-in, 8–10 = long or tricky).
> - choices: exactly the five choices in order, without the "(A)" labels.
> - Math in LaTeX: inline `$...$`, display `$$...$$` on its own line, multi-line work in `\begin{aligned}...\end{aligned}`.
> - A literal dollar sign for money must be written `\$` (in JSON: `"\\$"`), because a bare `$` starts math. Inside math write `\%` for percent.
> - Lists like (i), (ii) become separate lines; tables become Markdown tables.
> - Keep the wording faithful. If a question relies on a graph you can't reproduce, describe it in words and add `"needsReview": true`.
> - In JSON, every LaTeX backslash is doubled (`"\\frac"`). Building the data in a Python script with raw strings and `json.dump` avoids escaping mistakes.
>
> Before finishing:
> 1. Run `python tools/validate_questions.py <output path> --topics <comma-separated topic ids>` and fix every error.
> 2. For as many questions as possible, recompute the answer from your transcribed numbers and confirm it matches the official letter. This catches typos in the given values.
> 3. Re-read at least 10 questions against the page images, comparing every number and all five choices.
>
> Report how many questions you wrote, any skipped numbers, anything marked needsReview, and anything you were unsure about.

Topic ids for Exam P: `general-probability` (set theory, counting, conditional probability, Bayes, independence), `univariate` (one random variable: distributions, expectation, variance, MGFs, percentiles, deductibles and limits), `multivariate` (joint distributions, conditional and marginal, covariance and correlation, sums, CLT, order statistics). For other exams, use the topic ids you set in Settings → Exam definition.

### After converting

1. Run the validator on every file:
   ```
   python tools/validate_questions.py data/*.json --topics general-probability,univariate,multivariate
   ```
2. Import the files in the app (Questions → Import JSON…, several at once is fine).
3. Skim a few questions in Quiz mode. Anything wrong can be fixed in the app (Questions → Edit), but fixing the JSON file keeps your source correct for the next import. Re-importing updates the question text and keeps what the app has learned about each question's difficulty.
