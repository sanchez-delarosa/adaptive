#!/usr/bin/env python3
"""Check Adaptive question files before importing them.

Usage:
    python tools/validate_questions.py data/my-file.json [more files...]
    python tools/validate_questions.py data/*.json --topics general-probability,univariate,multivariate

Checks every question for: unique id, non-empty stem, 2-6 non-empty choices,
an answer letter that matches a choice (or, for "type": "written" questions, a
parts list where every part has a stem, a model solution and positive points),
a difficulty between 0 and 10, topics
(against --topics if given), and balanced math delimiters ($ signs that are not
written as \\$ must come in pairs). Exits with status 1 if any error is found.
No third-party packages needed.
"""
import argparse
import json
import re
import sys

LETTERS = "ABCDEF"
# Current format first; the old name is still accepted.
QUESTION_FORMATS = ("adaptive/questions@1", "adaptive-practice/questions@1")
UNESCAPED_DOLLAR = re.compile(r"(?<!\\)\$")


def check_file(path, allowed_topics, seen_ids):
    errors, warnings = [], []
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:  # noqa: BLE001
        return [f"cannot read JSON: {e}"], [], 0

    if isinstance(data, list):
        questions = data
    elif isinstance(data, dict) and isinstance(data.get("questions"), list):
        questions = data["questions"]
        if data.get("format") not in QUESTION_FORMATS:
            warnings.append(f'missing or unexpected "format" (expected "{QUESTION_FORMATS[0]}")')
        if not data.get("exam"):
            warnings.append('no "exam" field: questions will go to the exam currently selected in the app')
    else:
        return ['expected a list of questions or an object with a "questions" list'], [], 0

    for i, q in enumerate(questions, 1):
        qid = q.get("id") or f"(question #{i}, no id)"
        problems = []

        if not q.get("id"):
            warnings.append(f"{qid}: no id; the app will generate one, so re-importing will create duplicates")
        elif qid in seen_ids:
            problems.append(f"duplicate id (also in {seen_ids[qid]})")
        else:
            seen_ids[qid] = path

        stem = q.get("stem", "")
        qtype = q.get("type", "choice")
        written = qtype == "written"
        if qtype not in ("choice", "written"):
            problems.append(f'unknown type "{qtype}" (use "choice" or "written")')

        if written:
            # Written-answer question: a case "stem" plus parts, each with points and a model solution.
            choices = []
            parts = q.get("parts")
            if not isinstance(parts, list) or not parts:
                problems.append("written questions need a non-empty parts list")
                parts = []
            for j, p in enumerate(parts):
                lab = (p or {}).get("label") or f"part {j + 1}"
                if not str((p or {}).get("stem", "")).strip():
                    problems.append(f"{lab}: empty stem")
                if not str((p or {}).get("solution", "")).strip():
                    problems.append(f"{lab}: empty solution")
                pts = (p or {}).get("points")
                if not isinstance(pts, (int, float)) or pts <= 0:
                    problems.append(f"{lab}: points must be a positive number")
            if not str(stem).strip() and not parts:
                problems.append("empty stem")
        else:
            parts = []
            if not str(stem).strip():
                problems.append("empty stem")
            choices = q.get("choices")
            if not isinstance(choices, list) or not 2 <= len(choices) <= 6:
                problems.append("choices must be a list of 2 to 6 items")
                choices = choices if isinstance(choices, list) else []
            elif any(not str(c).strip() for c in choices):
                problems.append("a choice is empty")

            ans = str(q.get("answer", "")).strip().upper()
            if ans not in LETTERS[: len(choices)] or not ans:
                problems.append(f'answer "{q.get("answer")}" does not match a choice')

        diff = q.get("difficulty")
        if diff is None:
            warnings.append(f"{qid}: no difficulty; the app will use 5")
        elif not isinstance(diff, (int, float)) or not 0 <= diff <= 10:
            problems.append(f"difficulty {diff!r} is not a number from 0 to 10")

        topics = q.get("topics")
        if not isinstance(topics, list) or not topics:
            problems.append("topics must be a non-empty list")
        elif allowed_topics:
            unknown = [t for t in topics if t not in allowed_topics]
            if unknown:
                problems.append(f"unknown topics {unknown}")

        if not written and not str(q.get("solution", "")).strip():
            warnings.append(f"{qid}: no solution")

        fields = [("stem", stem), ("solution", q.get("solution", ""))] + [(f"choice {LETTERS[j]}", c) for j, c in enumerate(choices)]
        for j, p in enumerate(parts):
            lab = (p or {}).get("label") or f"part {j + 1}"
            fields += [(f"{lab} stem", (p or {}).get("stem", "")), (f"{lab} solution", (p or {}).get("solution", ""))]
        for name, text in fields:
            if len(UNESCAPED_DOLLAR.findall(str(text))) % 2:
                problems.append(f"{name}: odd number of $ signs (write money as \\$)")

        errors.extend(f"{qid}: {p}" for p in problems)

    return errors, warnings, len(questions)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+")
    ap.add_argument("--topics", help="comma-separated list of allowed topic ids")
    args = ap.parse_args()
    allowed = set(t.strip() for t in args.topics.split(",")) if args.topics else None

    seen, total_err = {}, 0
    for path in args.files:
        errors, warnings, n = check_file(path, allowed, seen)
        status = "OK" if not errors else f"{len(errors)} error(s)"
        print(f"{path}: {n} question(s), {status}, {len(warnings)} warning(s)")
        for e in errors:
            print(f"  ERROR   {e}")
        for w in warnings:
            print(f"  warning {w}")
        total_err += len(errors)
    if not allowed:
        print("(topics not checked; pass --topics to check them)")
    sys.exit(1 if total_err else 0)


if __name__ == "__main__":
    main()
