# Review criteria

Save a filled-in copy of this file as `.claude/review-criteria.md` in your project. The
reviewer, the architect and the audit prompt read it first, and it overrides their general
rules. Keep it short. Delete any section you have nothing for. The examples below are only
to show the shape: replace them with your own.

## What this codebase tends to get wrong

Known bug shapes here, so reviewers look for them on purpose.

- Example: a list is rebuilt on every render, so a long list freezes the page.
- Example: dates are stored as local time in one place and UTC in another.
- Example: an API call that fails is swallowed and the screen shows an empty state.

## What looks like a bug but is deliberate

Reviewers must not flag these.

- Example: the retry loop sleeps for a fixed time on purpose, the server rate-limits us.
- Example: `legacy/` is copied code and is left as it is.

## Severity vocabulary (optional override)

Leave this out to use the default: CRITICAL, HIGH, MEDIUM, LOW. Change it only if your
project already grades findings another way.

- Example: BLOCKER (stops a release), FIX SOON (next release), NOTE (no action).

## Test and check commands

What a reviewer runs, and what a pass looks like.

- Example: `npm test` passes with zero failures.
- Example: `npm run lint` prints no errors.
- Example: `npm run build` finishes with exit code 0.

## Off-limits

Files or areas a reviewer should not report on, and a builder should not touch without
asking.

- Example: `vendor/` and `dist/`.
- Example: `db/migrations/` (existing migrations are never edited, only added to).

## Rules promoted from reviews

When the same problem appears in a third review, it is a process problem: write it here as
a rule (or turn it into a hook) and log it. Reviewers check new code against this list.

| Date | Rule | Came from |
| --- | --- | --- |
| 2026-01-15 | Every new API call handles a failed response and shows an error. | Three reviews found a swallowed error. |
